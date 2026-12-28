const express = require('express');
const { getDb } = require('../db');
const { hashPassword, verifyPassword, signToken, requireAuth, requireRoles } = require('../auth');
const { broadcast } = require('../realtime');
const { mirrorTableRows, deleteRemoteRow } = require('../cloudSync');

const router = express.Router();

const VALID_ROLES = [
  'ADMINISTRADOR',
  'RECTOR',
  'VICERRECTOR',
  'INSPECTOR_GENERAL',
  'SUBINSPECTOR_GENERAL',
  'INSPECTOR',
  'DOCENTE_TUTOR',
  'DOCENTE',
  'DECE',
];

const ROLE_TO_CONFIG_FIELD = {
  INSPECTOR_GENERAL: 'inspector_general_nombre',
  SUBINSPECTOR_GENERAL: 'subinspector_general_nombre',
  RECTOR: 'rector_nombre',
  DECE: 'coordinador_dece_nombre',
};

function syncAuthorityToConfig(db, userRow) {
  if (!userRow || userRow.activo !== 1) return;
  let field = ROLE_TO_CONFIG_FIELD[userRow.rol];
  if (userRow.rol === 'VICERRECTOR') {
    field = userRow.jornada_asignada === 'Vespertina' ? 'vicerrector_vespertina_nombre' : 'vicerrector_nombre';
  }
  if (!field) return;
  const nowIso = new Date().toISOString();
  db.prepare(`UPDATE institucion_config SET ${field} = ?, updated_at = ? WHERE id = 1`).run(userRow.nombre, nowIso);
  const cfg = db.prepare('SELECT * FROM institucion_config WHERE id = 1').get();
  if (cfg) {
    mirrorTableRows('institucion_config', [cfg]).catch(() => {});
  }
  broadcast('config:updated', {
    mensaje: `Autoridad actualizada en reportes y configuración: ${userRow.nombre} (${userRow.cargo})`,
  });
}

// Inicio de sesión por correo institucional O número de cédula
router.post('/login', (req, res) => {
  const { email, identifier, password } = req.body || {};
  const loginKey = String(identifier || email || '').trim();
  if (!loginKey || !password) {
    return res.status(400).json({ error: 'Ingrese su correo institucional o número de cédula y su contraseña.' });
  }
  const db = getDb();
  const user = db
    .prepare('SELECT * FROM usuarios WHERE (lower(email) = lower(?) OR cedula = ?) AND activo = 1')
    .get(loginKey, loginKey);

  if (!user || !verifyPassword(String(password), user.password_hash)) {
    return res.status(401).json({ error: 'Credenciales incorrectas o usuario inactivo.' });
  }

  const token = signToken({ userId: user.id, rol: user.rol, email: user.email });
  return res.json({
    token,
    user: {
      id: user.id,
      nombre: user.nombre,
      email: user.email,
      rol: user.rol,
      cedula: user.cedula,
      cargo: user.cargo,
      jornada_asignada: user.jornada_asignada,
      telefono: user.telefono,
    },
  });
});

router.get('/me', requireAuth, (req, res) => {
  res.json({ user: req.user });
});

// Listado completo del personal (Inspector General, Subinspector, Inspectores, Docentes, DECE, Rectorado) con métricas de responsabilidad
router.get('/usuarios', requireAuth, (req, res) => {
  const db = getDb();
  const { rol, jornada, q, incluir_inactivos } = req.query;
  const where = [];
  const params = [];

  if (incluir_inactivos !== '1') {
    where.push('u.activo = 1');
  }
  if (rol && rol !== 'TODOS') {
    where.push('u.rol = ?');
    params.push(rol);
  }
  if (jornada && jornada !== 'TODAS') {
    where.push("(u.jornada_asignada = ? OR u.jornada_asignada = 'Ambas')");
    params.push(jornada);
  }
  if (q && String(q).trim()) {
    const like = `%${String(q).trim()}%`;
    where.push('(u.nombre LIKE ? OR u.email LIKE ? OR u.cedula LIKE ? OR u.cargo LIKE ?)');
    params.push(like, like, like, like);
  }

  const whereSql = where.length > 0 ? `WHERE ${where.join(' AND ')}` : '';
  const usuarios = db
    .prepare(`
      SELECT u.id, u.nombre, u.email, u.rol, u.cedula, u.cargo, u.jornada_asignada, u.telefono, u.activo, u.created_at,
        (SELECT COUNT(DISTINCT fecha || '|' || curso_id || '|' || COALESCE(asignatura_id,0) || '|' || hora_clase)
         FROM asistencias a WHERE a.registrado_por = u.id) as sesiones_asistencia_tomadas,
        (SELECT COUNT(*) FROM incidentes_fuga f WHERE f.reportado_por = u.id) as fugas_reportadas,
        (SELECT COUNT(*) FROM justificaciones j WHERE j.revisado_por = u.id) as justificaciones_resueltas,
        (SELECT COUNT(*) FROM justificaciones j WHERE j.registrado_por = u.id) as justificaciones_ingresadas,
        (SELECT COUNT(*) FROM actas_compromiso ac WHERE ac.emitido_por = u.id) as actas_emitidas
      FROM usuarios u
      ${whereSql}
      ORDER BY
        CASE u.rol
          WHEN 'ADMINISTRADOR' THEN 0
          WHEN 'RECTOR' THEN 1
          WHEN 'VICERRECTOR' THEN 2
          WHEN 'INSPECTOR_GENERAL' THEN 3
          WHEN 'SUBINSPECTOR_GENERAL' THEN 4
          WHEN 'INSPECTOR' THEN 5
          WHEN 'DECE' THEN 6
          WHEN 'DOCENTE_TUTOR' THEN 7
          WHEN 'DOCENTE' THEN 8
          ELSE 9
        END,
        CASE u.jornada_asignada WHEN 'Ambas' THEN 0 WHEN 'Matutina' THEN 1 ELSE 2 END,
        u.nombre COLLATE NOCASE
    `)
    .all(...params);

  res.json({ usuarios });
});

// Crear usuario institucional (EXCLUSIVO ADMINISTRADOR)
router.post(
  '/usuarios',
  requireAuth,
  requireRoles('ADMINISTRADOR'),
  (req, res) => {
    const b = req.body || {};
    if (!b.nombre || !b.email || !b.cedula || !b.rol || !b.password) {
      return res.status(400).json({ error: 'Nombre, cédula, correo, rol y contraseña inicial son obligatorios.' });
    }
    if (!VALID_ROLES.includes(b.rol)) {
      return res.status(400).json({ error: 'Rol institucional no válido.' });
    }
    if (String(b.password).length < 4) {
      return res.status(400).json({ error: 'La contraseña debe tener al menos 4 caracteres.' });
    }

    const db = getDb();
    const jornada = ['Matutina', 'Vespertina', 'Ambas'].includes(b.jornada_asignada)
      ? b.jornada_asignada
      : 'Ambas';

    try {
      const info = db
        .prepare(`
          INSERT INTO usuarios (nombre, email, password_hash, rol, cedula, cargo, jornada_asignada, telefono, activo)
          VALUES (?, ?, ?, ?, ?, ?, ?, ?, 1)
        `)
        .run(
          String(b.nombre).trim(),
          String(b.email).trim().toLowerCase(),
          hashPassword(String(b.password)),
          b.rol,
          String(b.cedula).trim(),
          String(b.cargo || b.rol).trim(),
          jornada,
          String(b.telefono || '').trim()
        );

      const created = db
        .prepare('SELECT id, nombre, email, rol, cedula, cargo, jornada_asignada, telefono, activo, created_at FROM usuarios WHERE id = ?')
        .get(info.lastInsertRowid);
      const createdPwd = db.prepare('SELECT id as usuario_id, password_hash FROM usuarios WHERE id = ?').get(info.lastInsertRowid);

      syncAuthorityToConfig(db, created);
      broadcast('usuarios:created', {
        mensaje: `Nuevo acceso registrado: ${created.nombre} (${created.cargo})`,
      });
      mirrorTableRows('personal_institucional', [created])
        .then(() => createdPwd && mirrorTableRows('usuarios_credenciales', [{ ...createdPwd, updated_at: new Date().toISOString() }]))
        .catch(() => {});
      res.status(201).json({ usuario: created });
    } catch {
      res.status(400).json({ error: 'Ya existe un usuario con ese correo institucional o número de cédula.' });
    }
  }
);

// Editar usuario, cambiar rol, activar/desactivar o restablecer contraseña (EXCLUSIVO ADMINISTRADOR)
router.put(
  '/usuarios/:id',
  requireAuth,
  requireRoles('ADMINISTRADOR'),
  async (req, res) => {
    const db = getDb();
    const id = Number(req.params.id);
    const b = req.body || {};
    const existing = db.prepare('SELECT * FROM usuarios WHERE id = ?').get(id);
    if (!existing) return res.status(404).json({ error: 'Usuario no encontrado.' });

    const newRol = b.rol && VALID_ROLES.includes(b.rol) ? b.rol : existing.rol;
    const newJornada = ['Matutina', 'Vespertina', 'Ambas'].includes(b.jornada_asignada)
      ? b.jornada_asignada
      : existing.jornada_asignada;
    const newPwdHash =
      b.password && String(b.password).trim().length >= 4
        ? hashPassword(String(b.password).trim())
        : existing.password_hash;

    try {
      db.prepare(`
        UPDATE usuarios
        SET nombre = ?, email = ?, password_hash = ?, rol = ?, cedula = ?,
            cargo = ?, jornada_asignada = ?, telefono = ?, activo = ?
        WHERE id = ?
      `).run(
        b.nombre ? String(b.nombre).trim() : existing.nombre,
        b.email ? String(b.email).trim().toLowerCase() : existing.email,
        newPwdHash,
        newRol,
        b.cedula ? String(b.cedula).trim() : existing.cedula,
        b.cargo ? String(b.cargo).trim() : existing.cargo,
        newJornada,
        b.telefono !== undefined ? String(b.telefono).trim() : existing.telefono,
        b.activo !== undefined ? (b.activo ? 1 : 0) : existing.activo,
        id
      );

      const updated = db
        .prepare('SELECT id, nombre, email, rol, cedula, cargo, jornada_asignada, telefono, activo, created_at FROM usuarios WHERE id = ?')
        .get(id);
      const updatedPwd = db.prepare('SELECT id as usuario_id, password_hash FROM usuarios WHERE id = ?').get(id);

      syncAuthorityToConfig(db, updated);
      await mirrorTableRows('personal_institucional', [updated]).catch(() => {});
      if (updatedPwd) {
        await mirrorTableRows('usuarios_credenciales', [{ ...updatedPwd, updated_at: new Date().toISOString() }]).catch(() => {});
      }
      broadcast('usuarios:updated', { mensaje: `Personal actualizado: ${updated.nombre} (${updated.cargo})` });
      res.json({ usuario: updated });
    } catch {
      res.status(400).json({ error: 'Correo o cédula duplicada con otro usuario.' });
    }
  }
);

// Eliminar cuenta de personal (EXCLUSIVO ADMINISTRADOR; no permite eliminarse a sí mismo)
router.delete(
  '/usuarios/:id',
  requireAuth,
  requireRoles('ADMINISTRADOR'),
  async (req, res) => {
    const db = getDb();
    const id = Number(req.params.id);
    if (id === req.user.id) {
      return res.status(400).json({ error: 'No puede eliminar su propia cuenta de Administrador.' });
    }
    const existing = db.prepare('SELECT id, nombre, rol FROM usuarios WHERE id = ?').get(id);
    if (!existing) return res.status(404).json({ error: 'Usuario no encontrado.' });
    if (existing.rol === 'ADMINISTRADOR') {
      return res.status(400).json({ error: 'No se puede eliminar una cuenta con rol Administrador.' });
    }
    db.exec('BEGIN TRANSACTION;');
    try {
      db.prepare('UPDATE cursos SET tutor_id = NULL WHERE tutor_id = ?').run(id);
      db.prepare('UPDATE cursos SET inspector_id = NULL WHERE inspector_id = ?').run(id);
      db.prepare('UPDATE asignaturas SET docente_id = NULL WHERE docente_id = ?').run(id);
      db.prepare('UPDATE asistencias SET registrado_por = NULL WHERE registrado_por = ?').run(id);
      db.prepare('UPDATE justificaciones SET registrado_por = NULL WHERE registrado_por = ?').run(id);
      db.prepare('UPDATE justificaciones SET revisado_por = NULL WHERE revisado_por = ?').run(id);
      db.prepare('UPDATE incidentes_fuga SET reportado_por = NULL WHERE reportado_por = ?').run(id);
      db.prepare('UPDATE incidentes_fuga SET notificado_por = NULL WHERE notificado_por = ?').run(id);
      db.prepare('UPDATE actas_compromiso SET emitido_por = NULL WHERE emitido_por = ?').run(id);
      db.prepare('UPDATE derivaciones_dece SET derivado_por = NULL WHERE derivado_por = ?').run(id);
      db.prepare('UPDATE derivaciones_dece SET asignado_a = NULL WHERE asignado_a = ?').run(id);
      db.prepare('UPDATE notificaciones_representante SET enviado_por = NULL WHERE enviado_por = ?').run(id);
      db.prepare('DELETE FROM usuarios WHERE id = ?').run(id);
      db.exec('COMMIT;');
    } catch (err) {
      db.exec('ROLLBACK;');
      return res.status(500).json({ error: 'No se pudo eliminar la cuenta: ' + err.message });
    }
    const cloudRes = await deleteRemoteRow('personal_institucional', id).catch(() => ({ synced: false }));
    broadcast('usuarios:deleted', { mensaje: `Cuenta eliminada: ${existing.nombre}` });
    res.json({ ok: true, id, cloud_synced: Boolean(cloudRes?.synced) });
  }
);

// Bitácora Unificada de Responsables (quién tomó asistencia, quién justificó, quién reportó fuga, quién emitió acta)
router.get('/auditoria', requireAuth, (req, res) => {
  const db = getDb();
  const usuarioId = req.query.usuario_id ? Number(req.query.usuario_id) : null;
  const tipo = String(req.query.tipo || 'TODOS');

  const eventos = [];

  if (tipo === 'TODOS' || tipo === 'ASISTENCIA') {
    const whereU = usuarioId ? 'WHERE a.registrado_por = ?' : '';
    const params = usuarioId ? [usuarioId] : [];
    const sesiones = db
      .prepare(`
        SELECT a.fecha, a.hora_clase, MAX(a.updated_at) as fecha_hora,
               c.grado, c.especialidad, c.paralelo, c.jornada,
               COALESCE(asig.nombre, 'Control General de Jornada') as asignatura_nombre,
               u.id as responsable_id, COALESCE(u.nombre, 'Sin registro') as responsable_nombre,
               COALESCE(u.cargo, '') as responsable_cargo, COALESCE(u.rol, '') as responsable_rol,
               COUNT(*) as total_alumnos,
               SUM(CASE WHEN a.estado IN ('FI','FG') THEN 1 ELSE 0 END) as faltas,
               SUM(CASE WHEN a.estado = 'AT' THEN 1 ELSE 0 END) as atrasos,
               SUM(CASE WHEN a.estado = 'FG' THEN 1 ELSE 0 END) as fugas
        FROM asistencias a
        JOIN cursos c ON c.id = a.curso_id
        LEFT JOIN asignaturas asig ON asig.id = a.asignatura_id
        LEFT JOIN usuarios u ON u.id = a.registrado_por
        ${whereU}
        GROUP BY a.fecha, a.curso_id, COALESCE(a.asignatura_id, 0), a.hora_clase, a.registrado_por
        ORDER BY fecha_hora DESC, a.fecha DESC
        LIMIT 80
      `)
      .all(...params);

    for (const s of sesiones) {
      eventos.push({
        tipo: 'ASISTENCIA',
        fecha_hora: s.fecha_hora || s.fecha,
        responsable_id: s.responsable_id,
        responsable_nombre: s.responsable_nombre,
        responsable_cargo: s.responsable_cargo,
        responsable_rol: s.responsable_rol,
        titulo: `Toma de asistencia: ${s.grado} "${s.paralelo}" (${s.jornada})`,
        detalle: `${s.asignatura_nombre} · Hora ${s.hora_clase} · ${s.total_alumnos} est. (${s.faltas} faltas, ${s.atrasos} atrasos, ${s.fugas} fugas)`,
      });
    }
  }

  if (tipo === 'TODOS' || tipo === 'JUSTIFICACION') {
    const whereU = usuarioId ? 'WHERE (j.registrado_por = ? OR j.revisado_por = ?)' : '';
    const params = usuarioId ? [usuarioId, usuarioId] : [];
    const justs = db
      .prepare(`
        SELECT j.codigo_tramite, j.estado, j.fecha_inicio, j.fecha_fin, j.dias_ausencia,
               COALESCE(j.fecha_revision, j.created_at) as fecha_hora,
               e.apellidos, e.nombres, c.grado, c.paralelo,
               u1.id as reg_id, u1.nombre as reg_nombre, u1.cargo as reg_cargo, u1.rol as reg_rol,
               u2.id as rev_id, u2.nombre as rev_nombre, u2.cargo as rev_cargo, u2.rol as rev_rol
        FROM justificaciones j
        JOIN estudiantes e ON e.id = j.estudiante_id
        JOIN cursos c ON c.id = j.curso_id
        LEFT JOIN usuarios u1 ON u1.id = j.registrado_por
        LEFT JOIN usuarios u2 ON u2.id = j.revisado_por
        ${whereU}
        ORDER BY fecha_hora DESC
        LIMIT 60
      `)
      .all(...params);

    for (const j of justs) {
      const respId = j.rev_id || j.reg_id;
      const respNombre = j.rev_nombre || j.reg_nombre || 'Sin registro';
      const respCargo = j.rev_cargo || j.reg_cargo || '';
      const respRol = j.rev_rol || j.reg_rol || '';
      eventos.push({
        tipo: 'JUSTIFICACION',
        fecha_hora: j.fecha_hora,
        responsable_id: respId,
        responsable_nombre: respNombre,
        responsable_cargo: respCargo,
        responsable_rol: respRol,
        titulo: `Justificación ${j.codigo_tramite} (${j.estado}) — ${j.apellidos} ${j.nombres}`,
        detalle: `${j.grado} "${j.paralelo}" · ${j.dias_ausencia} día(s) (${j.fecha_inicio} a ${j.fecha_fin})${
          j.reg_nombre && j.rev_nombre ? ` · Ingresado por ${j.reg_nombre}` : ''
        }`,
      });
    }
  }

  if (tipo === 'TODOS' || tipo === 'FUGA') {
    const whereU = usuarioId ? 'WHERE (f.reportado_por = ? OR f.notificado_por = ?)' : '';
    const params = usuarioId ? [usuarioId, usuarioId] : [];
    const fugas = db
      .prepare(`
        SELECT f.codigo, f.fecha, f.hora_incidente, f.tipo_fuga, f.lugar_reportado, f.estado, f.created_at,
               e.apellidos, e.nombres, c.grado, c.paralelo,
               u1.id as rep_id, u1.nombre as rep_nombre, u1.cargo as rep_cargo, u1.rol as rep_rol,
               u2.nombre as not_nombre, u2.cargo as not_cargo
        FROM incidentes_fuga f
        JOIN estudiantes e ON e.id = f.estudiante_id
        JOIN cursos c ON c.id = f.curso_id
        LEFT JOIN usuarios u1 ON u1.id = f.reportado_por
        LEFT JOIN usuarios u2 ON u2.id = f.notificado_por
        ${whereU}
        ORDER BY f.fecha DESC, f.hora_incidente DESC
        LIMIT 60
      `)
      .all(...params);

    for (const f of fugas) {
      eventos.push({
        tipo: 'FUGA',
        fecha_hora: `${f.fecha} ${f.hora_incidente}`,
        responsable_id: f.rep_id,
        responsable_nombre: f.rep_nombre || 'Sin registro',
        responsable_cargo: f.rep_cargo || '',
        responsable_rol: f.rep_rol || '',
        titulo: `Fuga reportada ${f.codigo} — ${f.apellidos} ${f.nombres}`,
        detalle: `${f.grado} "${f.paralelo}" · ${f.lugar_reportado} · Estado: ${f.estado}${
          f.not_nombre ? ` · Notificado por ${f.not_nombre} (${f.not_cargo})` : ''
        }`,
      });
    }
  }

  if (tipo === 'TODOS' || tipo === 'SEGUIMIENTO') {
    const whereA = usuarioId ? 'WHERE a.emitido_por = ?' : '';
    const actas = db
      .prepare(`
        SELECT a.codigo, a.fecha, a.motivo, a.estado, e.apellidos, e.nombres, c.grado, c.paralelo,
               u.id as uid, u.nombre as unombre, u.cargo as ucargo, u.rol as urol
        FROM actas_compromiso a
        JOIN estudiantes e ON e.id = a.estudiante_id
        JOIN cursos c ON c.id = a.curso_id
        LEFT JOIN usuarios u ON u.id = a.emitido_por
        ${whereA}
        ORDER BY a.fecha DESC
        LIMIT 40
      `)
      .all(...(usuarioId ? [usuarioId] : []));

    for (const a of actas) {
      eventos.push({
        tipo: 'SEGUIMIENTO',
        fecha_hora: a.fecha,
        responsable_id: a.uid,
        responsable_nombre: a.unombre || 'Sin registro',
        responsable_cargo: a.ucargo || '',
        responsable_rol: a.urol || '',
        titulo: `Acta de Compromiso ${a.codigo} — ${a.apellidos} ${a.nombres}`,
        detalle: `${a.grado} "${a.paralelo}" · Motivo: ${a.motivo} · Estado: ${a.estado}`,
      });
    }
  }

  eventos.sort((a, b) => (a.fecha_hora < b.fecha_hora ? 1 : -1));
  res.json({ eventos: eventos.slice(0, 120) });
});

module.exports = router;
