const express = require('express');
const { getDb } = require('../db');
const { requireAuth, requireRoles } = require('../auth');
const { computeBatchStudentMetrics, computeStudentNormativeMetrics } = require('../normativa');
const { broadcast } = require('../realtime');
const { mirrorTableRows, deleteRemoteRow } = require('../cloudSync');

const router = express.Router();

// Listado paginado y optimizado para 2.000+ estudiantes
router.get('/', requireAuth, (req, res) => {
  const db = getDb();
  const { curso_id, jornada, q, estado_riesgo, trimestre, compact } = req.query;
  const page = Math.max(1, Number(req.query.page || 1));
  const limit = compact === '1' ? 500 : Math.min(200, Math.max(10, Number(req.query.limit || 50)));

  const where = ["e.estado = 'ACTIVO'"];
  const params = [];

  if (curso_id) {
    where.push('e.curso_id = ?');
    params.push(Number(curso_id));
  }
  if (jornada) {
    where.push('c.jornada = ?');
    params.push(jornada);
  }
  if (q && String(q).trim()) {
    const like = `%${String(q).trim()}%`;
    where.push('(e.apellidos LIKE ? OR e.nombres LIKE ? OR e.cedula LIKE ? OR e.representante_nombre LIKE ?)');
    params.push(like, like, like, like);
  }

  // Modo liviano para selectores de modales (Justificaciones, Fugas, Actas, DECE)
  if (compact === '1') {
    const rows = db
      .prepare(`
        SELECT e.id, e.cedula, e.apellidos, e.nombres, e.curso_id,
               e.representante_nombre, e.representante_telefono,
               c.grado, c.especialidad, c.paralelo, c.jornada
        FROM estudiantes e
        JOIN cursos c ON c.id = e.curso_id
        WHERE ${where.join(' AND ')}
        ORDER BY e.apellidos, e.nombres
        LIMIT ?
      `)
      .all(...params, limit);
    return res.json({ estudiantes: rows });
  }

  const allMatching = db
    .prepare(`
      SELECT e.*, c.nivel, c.grado, c.especialidad, c.paralelo, c.jornada
      FROM estudiantes e
      JOIN cursos c ON c.id = e.curso_id
      WHERE ${where.join(' AND ')}
      ORDER BY c.grado, c.paralelo, e.apellidos, e.nombres
    `)
    .all(...params);

  // Si hay filtro por estado de riesgo normativo, calculamos batch sobre el conjunto filtrado antes de paginar
  const hasRiskFilter = estado_riesgo && estado_riesgo !== 'TODOS';

  if (hasRiskFilter) {
    const metricsMap = computeBatchStudentMetrics(db, {
      trimestre: trimestre ? Number(trimestre) : null,
      jornada: jornada || null,
      cursoId: curso_id ? Number(curso_id) : null,
    });

    let enriched = allMatching.map((est) => ({
      ...est,
      metricas: metricsMap.get(est.id),
    }));

    if (estado_riesgo === 'CON_ALERTAS') {
      enriched = enriched.filter((e) => (e.metricas?.total_alertas || 0) > 0);
    } else {
      enriched = enriched.filter((e) => e.metricas?.estado_normativo_general === estado_riesgo);
    }

    const total = enriched.length;
    const totalPages = Math.max(1, Math.ceil(total / limit));
    const sliced = enriched.slice((page - 1) * limit, page * limit);
    return res.json({
      estudiantes: sliced,
      pagination: { total, page, limit, totalPages },
    });
  }

  // Sin filtro de riesgo: paginamos primero y calculamos métricas solo de la página visible (ultra rápido!)
  const total = allMatching.length;
  const totalPages = Math.max(1, Math.ceil(total / limit));
  const pageRows = allMatching.slice((page - 1) * limit, page * limit);
  const pageIds = pageRows.map((r) => r.id);

  const metricsMap = computeBatchStudentMetrics(db, {
    trimestre: trimestre ? Number(trimestre) : null,
    estudianteIds: pageIds,
  });

  const enriched = pageRows.map((est) => ({
    ...est,
    metricas: metricsMap.get(est.id),
  }));

  res.json({
    estudiantes: enriched,
    pagination: { total, page, limit, totalPages },
  });
});

router.get('/:id', requireAuth, (req, res) => {
  const db = getDb();
  const id = Number(req.params.id);
  const trimestre = req.query.trimestre ? Number(req.query.trimestre) : null;

  const estudiante = db
    .prepare(`
      SELECT e.*, c.nivel, c.grado, c.especialidad, c.paralelo, c.jornada, u.nombre as tutor_nombre
      FROM estudiantes e
      JOIN cursos c ON c.id = e.curso_id
      LEFT JOIN usuarios u ON u.id = c.tutor_id
      WHERE e.id = ?
    `)
    .get(id);

  if (!estudiante) return res.status(404).json({ error: 'Estudiante no encontrado.' });

  const metricas = computeStudentNormativeMetrics(db, id, trimestre);

  const historial_asistencia = db
    .prepare(`
      SELECT a.*, asig.nombre as asignatura_nombre, asig.codigo as asignatura_codigo,
             u.nombre as registrado_por_nombre, u.cargo as registrado_por_cargo, u.rol as registrado_por_rol
      FROM asistencias a
      LEFT JOIN asignaturas asig ON asig.id = a.asignatura_id
      LEFT JOIN usuarios u ON u.id = a.registrado_por
      WHERE a.estudiante_id = ?
      ORDER BY a.fecha DESC, a.hora_clase ASC
      LIMIT 60
    `)
    .all(id);

  const justificaciones = db
    .prepare(`
      SELECT j.*,
             u1.nombre as registrado_por_nombre, u1.cargo as registrado_por_cargo,
             u2.nombre as revisado_por_nombre, u2.cargo as revisado_por_cargo
      FROM justificaciones j
      LEFT JOIN usuarios u1 ON u1.id = j.registrado_por
      LEFT JOIN usuarios u2 ON u2.id = j.revisado_por
      WHERE j.estudiante_id = ?
      ORDER BY j.created_at DESC
    `)
    .all(id);

  const fugas = db
    .prepare(`
      SELECT f.*, asig.nombre as asignatura_nombre,
             u1.nombre as reportado_por_nombre, u1.cargo as reportado_por_cargo,
             u2.nombre as notificado_por_nombre, u2.cargo as notificado_por_cargo
      FROM incidentes_fuga f
      LEFT JOIN asignaturas asig ON asig.id = f.asignatura_id
      LEFT JOIN usuarios u1 ON u1.id = f.reportado_por
      LEFT JOIN usuarios u2 ON u2.id = f.notificado_por
      WHERE f.estudiante_id = ?
      ORDER BY f.fecha DESC, f.hora_incidente DESC
    `)
    .all(id);

  const actas = db
    .prepare(`
      SELECT a.*, u.nombre as emitido_por_nombre
      FROM actas_compromiso a
      LEFT JOIN usuarios u ON u.id = a.emitido_por
      WHERE a.estudiante_id = ?
      ORDER BY a.fecha DESC
    `)
    .all(id);

  const derivaciones_dece = db
    .prepare(`
      SELECT d.*, u1.nombre as derivado_por_nombre, u2.nombre as asignado_a_nombre
      FROM derivaciones_dece d
      LEFT JOIN usuarios u1 ON u1.id = d.derivado_por
      LEFT JOIN usuarios u2 ON u2.id = d.asignado_a
      WHERE d.estudiante_id = ?
      ORDER BY d.fecha_derivacion DESC
    `)
    .all(id);

  const notificaciones = db
    .prepare(`
      SELECT n.*, u.nombre as enviado_por_nombre
      FROM notificaciones_representante n
      LEFT JOIN usuarios u ON u.id = n.enviado_por
      WHERE n.estudiante_id = ?
      ORDER BY n.fecha_envio DESC
    `)
    .all(id);

  res.json({
    estudiante,
    metricas,
    historial_asistencia,
    justificaciones,
    fugas,
    actas,
    derivaciones_dece,
    notificaciones,
  });
});

// Alta y edición de estudiantes EXCLUSIVO ADMINISTRADOR
router.post('/', requireAuth, requireRoles('ADMINISTRADOR'), (req, res) => {
  const b = req.body || {};
  if (!b.cedula || !b.apellidos || !b.nombres || !b.curso_id || !b.representante_nombre || !b.representante_telefono) {
    return res.status(400).json({ error: 'Complete los campos obligatorios del estudiante y representante legal.' });
  }
  const db = getDb();
  try {
    const info = db
      .prepare(`
        INSERT INTO estudiantes (
          cedula, apellidos, nombres, fecha_nacimiento, genero, curso_id, direccion,
          representante_nombre, representante_cedula, representante_parentesco,
          representante_telefono, representante_email, observaciones_medicas
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
      `)
      .run(
        String(b.cedula).trim(),
        String(b.apellidos).trim(),
        String(b.nombres).trim(),
        b.fecha_nacimiento || null,
        b.genero || 'M',
        Number(b.curso_id),
        b.direccion || '',
        String(b.representante_nombre).trim(),
        String(b.representante_cedula || '').trim(),
        b.representante_parentesco || 'Madre',
        String(b.representante_telefono).trim(),
        b.representante_email || '',
        b.observaciones_medicas || ''
      );
    const created = db.prepare('SELECT * FROM estudiantes WHERE id = ?').get(info.lastInsertRowid);
    broadcast('estudiantes:created', { mensaje: `Nuevo estudiante matriculado: ${created.apellidos} ${created.nombres}` });
    mirrorTableRows('estudiantes', [created]).catch(() => {});
    res.status(201).json({ estudiante: created });
  } catch {
    res.status(400).json({ error: 'Error al registrar estudiante. Verifique que la cédula no esté duplicada.' });
  }
});

router.put('/:id', requireAuth, requireRoles('ADMINISTRADOR'), (req, res) => {
  const db = getDb();
  const id = Number(req.params.id);
  const b = req.body || {};
  const existing = db.prepare('SELECT * FROM estudiantes WHERE id = ?').get(id);
  if (!existing) return res.status(404).json({ error: 'Estudiante no encontrado.' });

  db.prepare(`
    UPDATE estudiantes SET
      apellidos = ?, nombres = ?, fecha_nacimiento = ?, genero = ?, curso_id = ?, direccion = ?,
      representante_nombre = ?, representante_cedula = ?, representante_parentesco = ?,
      representante_telefono = ?, representante_email = ?, estado = ?, observaciones_medicas = ?
    WHERE id = ?
  `).run(
    b.apellidos ?? existing.apellidos,
    b.nombres ?? existing.nombres,
    b.fecha_nacimiento ?? existing.fecha_nacimiento,
    b.genero ?? existing.genero,
    b.curso_id ? Number(b.curso_id) : existing.curso_id,
    b.direccion ?? existing.direccion,
    b.representante_nombre ?? existing.representante_nombre,
    b.representante_cedula ?? existing.representante_cedula,
    b.representante_parentesco ?? existing.representante_parentesco,
    b.representante_telefono ?? existing.representante_telefono,
    b.representante_email ?? existing.representante_email,
    b.estado ?? existing.estado,
    b.observaciones_medicas ?? existing.observaciones_medicas,
    id
  );

  const updated = db.prepare('SELECT * FROM estudiantes WHERE id = ?').get(id);
  broadcast('estudiantes:updated', { mensaje: `Datos actualizados: ${updated.apellidos} ${updated.nombres}` });
  mirrorTableRows('estudiantes', [updated]).catch(() => {});
  res.json({ estudiante: updated });
});

// Eliminar estudiante (EXCLUSIVO ADMINISTRADOR, sincronizado con Supabase Cloud)
router.delete('/:id', requireAuth, requireRoles('ADMINISTRADOR'), async (req, res) => {
  const db = getDb();
  const id = Number(req.params.id);
  const existing = db.prepare('SELECT id, apellidos, nombres, cedula FROM estudiantes WHERE id = ?').get(id);
  if (!existing) return res.status(404).json({ error: 'Estudiante no encontrado.' });

  try {
    db.prepare('DELETE FROM estudiantes WHERE id = ?').run(id);
  } catch (err) {
    return res.status(500).json({ error: 'No se pudo eliminar el estudiante: ' + err.message });
  }

  const cloudRes = await deleteRemoteRow('estudiantes', id).catch(() => ({ synced: false }));
  broadcast('estudiantes:deleted', {
    mensaje: `Estudiante eliminado: ${existing.apellidos} ${existing.nombres}`,
  });
  res.json({ ok: true, id, cloud_synced: Boolean(cloudRes?.synced) });
});

module.exports = router;
