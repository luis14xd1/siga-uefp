const express = require('express');
const { getDb, generateCode } = require('../db');
const { requireAuth } = require('../auth');
const { determineTrimestre, getConfig } = require('../normativa');
const { broadcast } = require('../realtime');
const { mirrorTableRows } = require('../cloudSync');

const router = express.Router();

router.get('/', requireAuth, (req, res) => {
  const db = getDb();
  const { estado, tipo_fuga, curso_id, sin_notificar } = req.query;
  const where = [];
  const params = [];

  if (estado && estado !== 'TODOS') {
    where.push('f.estado = ?');
    params.push(estado);
  }
  if (tipo_fuga && tipo_fuga !== 'TODOS') {
    where.push('f.tipo_fuga = ?');
    params.push(tipo_fuga);
  }
  if (curso_id) {
    where.push('f.curso_id = ?');
    params.push(Number(curso_id));
  }
  if (sin_notificar === '1') {
    where.push('f.notificado_representante = 0');
  }

  const whereSql = where.length > 0 ? `WHERE ${where.join(' AND ')}` : '';
  const fugas = db
    .prepare(`
      SELECT f.*,
        e.apellidos, e.nombres, e.cedula, e.representante_nombre, e.representante_telefono,
        c.grado, c.especialidad, c.paralelo, c.jornada,
        asig.nombre as asignatura_nombre,
        u1.nombre as reportado_por_nombre, u1.cargo as reportado_por_cargo, u1.rol as reportado_por_rol,
        u2.nombre as notificado_por_nombre, u2.cargo as notificado_por_cargo
      FROM incidentes_fuga f
      JOIN estudiantes e ON e.id = f.estudiante_id
      JOIN cursos c ON c.id = f.curso_id
      LEFT JOIN asignaturas asig ON asig.id = f.asignatura_id
      LEFT JOIN usuarios u1 ON u1.id = f.reportado_por
      LEFT JOIN usuarios u2 ON u2.id = f.notificado_por
      ${whereSql}
      ORDER BY f.notificado_representante ASC, f.fecha DESC, f.hora_incidente DESC
      LIMIT 200
    `)
    .all(...params);

  res.json({ fugas });
});

router.post('/', requireAuth, (req, res) => {
  const db = getDb();
  const config = getConfig(db);
  const b = req.body || {};

  if (!b.estudiante_id || !b.fecha || !b.hora_incidente || !b.tipo_fuga || !b.lugar_reportado || !b.descripcion) {
    return res.status(400).json({ error: 'Complete todos los campos obligatorios del reporte de fuga.' });
  }

  const est = db.prepare('SELECT * FROM estudiantes WHERE id = ?').get(Number(b.estudiante_id));
  if (!est) return res.status(404).json({ error: 'Estudiante no encontrado.' });

  const trimestre = determineTrimestre(b.fecha, config);
  const asigId = b.asignatura_id ? Number(b.asignatura_id) : null;
  const horaClase = String(b.hora_clase || 'JORNADA');
  const notif = b.notificado_representante ? 1 : 0;

  let created = null;
  let asisRow = null;

  db.exec('BEGIN TRANSACTION;');
  try {
    db.prepare(`
      INSERT INTO asistencias (
        estudiante_id, curso_id, asignatura_id, fecha, trimestre, hora_clase,
        estado, minutos_atraso, observacion, notificado_representante,
        medio_notificacion, fecha_notificacion, registrado_por
      ) VALUES (?, ?, ?, ?, ?, ?, 'FG', 0, ?, ?, ?, ?, ?)
      ON CONFLICT (estudiante_id, fecha, COALESCE(asignatura_id, 0), hora_clase)
      DO UPDATE SET
        estado = 'FG',
        observacion = excluded.observacion,
        notificado_representante = excluded.notificado_representante,
        updated_at = datetime('now', 'localtime')
    `).run(
      est.id,
      est.curso_id,
      asigId,
      b.fecha,
      trimestre,
      horaClase,
      `FUGA (${b.tipo_fuga}): ${b.descripcion}`,
      notif,
      notif ? b.medio_notificacion || 'TELEFONO' : null,
      notif ? new Date().toISOString().slice(0, 16).replace('T', ' ') : null,
      req.user.id
    );

    asisRow = db
      .prepare('SELECT * FROM asistencias WHERE estudiante_id = ? AND fecha = ? AND COALESCE(asignatura_id, 0) = ? AND hora_clase = ?')
      .get(est.id, b.fecha, asigId || 0, horaClase);

    const codigo = generateCode(db, 'FUG', 'incidentes_fuga');
    const info = db
      .prepare(`
        INSERT INTO incidentes_fuga (
          codigo, asistencia_id, estudiante_id, curso_id, asignatura_id,
          fecha, hora_incidente, tipo_fuga, lugar_reportado, descripcion,
          reportado_por, notificado_representante, notificado_por, fecha_notificacion,
          medio_notificacion, persona_contactada, accion_inmediata, estado
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
      `)
      .run(
        codigo,
        asisRow ? asisRow.id : null,
        est.id,
        est.curso_id,
        asigId,
        b.fecha,
        b.hora_incidente,
        b.tipo_fuga,
        String(b.lugar_reportado).trim(),
        String(b.descripcion).trim(),
        req.user.id,
        notif,
        notif ? req.user.id : null,
        notif ? new Date().toISOString().slice(0, 16).replace('T', ' ') : null,
        notif ? b.medio_notificacion || 'TELEFONO' : null,
        notif ? b.persona_contactada || est.representante_nombre : null,
        b.accion_inmediata || '',
        notif ? 'NOTIFICADO' : 'ABIERTO'
      );

    db.exec('COMMIT;');
    created = db.prepare('SELECT * FROM incidentes_fuga WHERE id = ?').get(info.lastInsertRowid);
  } catch (err) {
    db.exec('ROLLBACK;');
    return res.status(500).json({ error: 'Error al registrar fuga: ' + err.message });
  }

  broadcast('fuga:created', {
    urgente: true,
    mensaje: `ALERTA DE FUGA (${created.codigo}): ${est.apellidos} ${est.nombres} — ${b.lugar_reportado}`,
  });
  if (asisRow) mirrorTableRows('asistencias', [asisRow]).catch(() => {});
  mirrorTableRows('incidentes_fuga', [created]).catch(() => {});

  return res.status(201).json({ fuga: created });
});

router.patch('/:id/notificar', requireAuth, (req, res) => {
  const db = getDb();
  const id = Number(req.params.id);
  const { medio_notificacion, persona_contactada, accion_inmediata } = req.body || {};

  const fuga = db.prepare('SELECT * FROM incidentes_fuga WHERE id = ?').get(id);
  if (!fuga) return res.status(404).json({ error: 'Incidente de fuga no encontrado.' });

  const nowStr = new Date().toISOString().slice(0, 16).replace('T', ' ');
  const medio = medio_notificacion || 'TELEFONO';

  db.exec('BEGIN TRANSACTION;');
  try {
    db.prepare(`
      UPDATE incidentes_fuga
      SET notificado_representante = 1,
          notificado_por = ?,
          fecha_notificacion = ?,
          medio_notificacion = ?,
          persona_contactada = ?,
          accion_inmediata = CASE WHEN ? != '' THEN ? ELSE accion_inmediata END,
          estado = CASE WHEN estado = 'ABIERTO' THEN 'NOTIFICADO' ELSE estado END
      WHERE id = ?
    `).run(req.user.id, nowStr, medio, persona_contactada || '', accion_inmediata || '', accion_inmediata || '', id);

    if (fuga.asistencia_id) {
      db.prepare(`
        UPDATE asistencias
        SET notificado_representante = 1, medio_notificacion = ?, fecha_notificacion = ?
        WHERE id = ?
      `).run(medio, nowStr, fuga.asistencia_id);
    }

    const est = db.prepare('SELECT apellidos, nombres, representante_nombre FROM estudiantes WHERE id = ?').get(fuga.estudiante_id);
    const notifCode = generateCode(db, 'NOT', 'notificaciones_representante');
    db.prepare(`
      INSERT INTO notificaciones_representante (
        codigo, estudiante_id, curso_id, tipo, asunto, mensaje, medio, enviado_por, fecha_envio, acuse_recibo
      ) VALUES (?, ?, ?, 'FUGA_URGENTE', ?, ?, ?, ?, ?, 1)
    `).run(
      notifCode,
      fuga.estudiante_id,
      fuga.curso_id,
      `Notificación Urgente por Fuga (${fuga.codigo} — Art. 172 LOEI)`,
      `Se notificó a ${persona_contactada || est.representante_nombre} sobre el abandono sin autorización de ${est.apellidos} ${est.nombres} ocurrido el ${fuga.fecha} a las ${fuga.hora_incidente} (${fuga.lugar_reportado}).`,
      medio,
      req.user.id,
      nowStr
    );

    db.exec('COMMIT;');
  } catch (err) {
    db.exec('ROLLBACK;');
    return res.status(500).json({ error: err.message });
  }

  const updated = db.prepare('SELECT * FROM incidentes_fuga WHERE id = ?').get(id);
  broadcast('fuga:notified', { mensaje: `Fuga ${updated.codigo} notificada al representante legal.` });
  mirrorTableRows('incidentes_fuga', [updated]).catch(() => {});
  if (fuga.asistencia_id) {
    const updatedAsis = db.prepare('SELECT * FROM asistencias WHERE id = ?').get(fuga.asistencia_id);
    if (updatedAsis) mirrorTableRows('asistencias', [updatedAsis]).catch(() => {});
  }
  const latestNotif = db
    .prepare('SELECT * FROM notificaciones_representante WHERE estudiante_id = ? ORDER BY id DESC LIMIT 1')
    .get(fuga.estudiante_id);
  if (latestNotif) mirrorTableRows('notificaciones_representante', [latestNotif]).catch(() => {});
  res.json({ fuga: updated });
});

router.patch('/:id/estado', requireAuth, (req, res) => {
  const db = getDb();
  const id = Number(req.params.id);
  const { estado, accion_inmediata } = req.body || {};
  const valid = ['ABIERTO', 'NOTIFICADO', 'ACTA_FIRMADA', 'DERIVADO_DECE', 'CERRADO'];
  if (!valid.includes(estado)) return res.status(400).json({ error: 'Estado no válido.' });
  db.prepare(`
    UPDATE incidentes_fuga
    SET estado = ?, accion_inmediata = COALESCE(NULLIF(?, ''), accion_inmediata)
    WHERE id = ?
  `).run(estado, accion_inmediata || '', id);
  const updated = db.prepare('SELECT * FROM incidentes_fuga WHERE id = ?').get(id);
  broadcast('fuga:updated', { mensaje: `Estado de fuga ${updated.codigo} actualizado a ${estado}.` });
  mirrorTableRows('incidentes_fuga', [updated]).catch(() => {});
  res.json({ fuga: updated });
});

module.exports = router;
