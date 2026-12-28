const express = require('express');
const { getDb } = require('../db');
const { requireAuth, requireRoles } = require('../auth');
const { computeBatchStudentMetrics, computeStudentNormativeMetrics, getConfig } = require('../normativa');
const { broadcast } = require('../realtime');
const { mirrorTableRows, deleteRemoteRow } = require('../cloudSync');
const { generateStudentDossierPdf } = require('../pdfExpediente');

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

// Descargar Expediente Oficial del Estudiante en PDF A4 (con logos, QR, Regla 10 % y firmas)
router.get('/:id/expediente.pdf', requireAuth, async (req, res) => {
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

  const config = getConfig(db);
  const metricas = computeStudentNormativeMetrics(db, id, trimestre);

  const historial_asistencia = db
    .prepare(`
      SELECT a.*, asig.nombre as asignatura_nombre, asig.codigo as asignatura_codigo,
             u.nombre as registrado_por_nombre, u.cargo as registrado_por_cargo
      FROM asistencias a
      LEFT JOIN asignaturas asig ON asig.id = a.asignatura_id
      LEFT JOIN usuarios u ON u.id = a.registrado_por
      WHERE a.estudiante_id = ?
      ORDER BY a.fecha DESC, a.hora_clase ASC
      LIMIT 40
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
             u2.nombre as notificado_por_nombre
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

  try {
    const { buffer, filename } = await generateStudentDossierPdf({
      config,
      estudiante,
      metricas,
      historial_asistencia,
      justificaciones,
      fugas,
      actas,
      derivaciones_dece,
      emitidoPor: `${req.user.nombre} (${req.user.cargo || req.user.rol})`,
    });

    res.setHeader('Content-Type', 'application/pdf');
    res.setHeader('Content-Disposition', `attachment; filename="${filename}"`);
    res.setHeader('Content-Length', String(buffer.length));
    res.send(buffer);
  } catch (err) {
    console.error('[PDF Expediente Error]', err);
    res.status(500).json({ error: 'No se pudo generar el expediente PDF: ' + err.message });
  }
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

function normalizeSubjectName(str) {
  return String(str || '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .trim()
    .toLowerCase();
}

/**
 * Traslada a un estudiante a otro curso/paralelo/jornada preservando 100% de su historial
 * (asistencias, faltas, atrasos, fugas, justificaciones, actas, DECE y notificaciones)
 * y remapeando sus asignaturas equivalentes para mantener exacta la Regla del 10% MINEDEC.
 */
function transferStudentCourseAtomic(db, estudianteId, newCursoId) {
  const existing = db.prepare('SELECT * FROM estudiantes WHERE id = ?').get(estudianteId);
  if (!existing) throw new Error('Estudiante no encontrado.');
  const targetCurso = db.prepare('SELECT * FROM cursos WHERE id = ? AND activo = 1').get(newCursoId);
  if (!targetCurso) throw new Error('El curso/paralelo de destino no existe o está inactivo.');

  const oldCursoId = Number(existing.curso_id);
  if (oldCursoId === Number(newCursoId)) {
    return { moved: false, targetCurso, counts: {} };
  }

  const oldAsigs = db.prepare('SELECT id, codigo, nombre FROM asignaturas WHERE curso_id = ?').all(oldCursoId);
  const newAsigs = db.prepare('SELECT id, codigo, nombre FROM asignaturas WHERE curso_id = ? AND activo = 1').all(newCursoId);

  const newByCode = new Map();
  const newByName = new Map();
  for (const a of newAsigs) {
    if (a.codigo) newByCode.set(String(a.codigo).trim().toUpperCase(), a.id);
    newByName.set(normalizeSubjectName(a.nombre), a.id);
  }

  const asigMap = new Map();
  for (const oa of oldAsigs) {
    const byCode = oa.codigo ? newByCode.get(String(oa.codigo).trim().toUpperCase()) : null;
    const byName = newByName.get(normalizeSubjectName(oa.nombre)) || null;
    asigMap.set(oa.id, byCode || byName || null);
  }

  const counts = {
    asistencias: 0,
    justificaciones: 0,
    fugas: 0,
    actas: 0,
    dece: 0,
    notificaciones: 0,
  };

  db.exec('BEGIN TRANSACTION;');
  try {
    db.prepare('UPDATE estudiantes SET curso_id = ? WHERE id = ?').run(newCursoId, estudianteId);

    // Migrar asistencias remapeando asignatura_id al equivalente en el nuevo curso
    const asisRows = db.prepare('SELECT id, asignatura_id, fecha, hora_clase FROM asistencias WHERE estudiante_id = ?').all(estudianteId);
    const updAsis = db.prepare('UPDATE asistencias SET curso_id = ?, asignatura_id = ?, updated_at = datetime(\'now\', \'localtime\') WHERE id = ?');
    const checkCollision = db.prepare(
      'SELECT id FROM asistencias WHERE estudiante_id = ? AND fecha = ? AND COALESCE(asignatura_id, 0) = ? AND hora_clase = ? AND id != ?'
    );
    for (const r of asisRows) {
      let nextAsig = r.asignatura_id ? (asigMap.has(r.asignatura_id) ? asigMap.get(r.asignatura_id) : null) : null;
      if (checkCollision.get(estudianteId, r.fecha, nextAsig || 0, r.hora_clase, r.id)) {
        // Evitar violación de índice único si ya había otro registro sin asignatura en la misma fecha/hora
        nextAsig = r.asignatura_id;
      }
      updAsis.run(newCursoId, nextAsig, r.id);
      counts.asistencias += 1;
    }

    // Migrar fugas remapeando asignatura_id
    const fugaRows = db.prepare('SELECT id, asignatura_id FROM incidentes_fuga WHERE estudiante_id = ?').all(estudianteId);
    const updFuga = db.prepare('UPDATE incidentes_fuga SET curso_id = ?, asignatura_id = ? WHERE id = ?');
    for (const f of fugaRows) {
      const nextAsig = f.asignatura_id ? (asigMap.has(f.asignatura_id) ? asigMap.get(f.asignatura_id) : null) : null;
      updFuga.run(newCursoId, nextAsig, f.id);
      counts.fugas += 1;
    }

    counts.justificaciones = Number(db.prepare('UPDATE justificaciones SET curso_id = ? WHERE estudiante_id = ?').run(newCursoId, estudianteId).changes || 0);
    counts.actas = Number(db.prepare('UPDATE actas_compromiso SET curso_id = ? WHERE estudiante_id = ?').run(newCursoId, estudianteId).changes || 0);
    counts.dece = Number(db.prepare('UPDATE derivaciones_dece SET curso_id = ? WHERE estudiante_id = ?').run(newCursoId, estudianteId).changes || 0);
    counts.notificaciones = Number(db.prepare('UPDATE notificaciones_representante SET curso_id = ? WHERE estudiante_id = ?').run(newCursoId, estudianteId).changes || 0);

    db.exec('COMMIT;');
  } catch (err) {
    db.exec('ROLLBACK;');
    throw err;
  }

  return { moved: true, oldCursoId, targetCurso, counts };
}

async function mirrorStudentTransferToCloud(db, estudianteId) {
  const est = db.prepare('SELECT * FROM estudiantes WHERE id = ?').get(estudianteId);
  if (est) await mirrorTableRows('estudiantes', [est]).catch(() => {});
  const tables = [
    'asistencias',
    'justificaciones',
    'incidentes_fuga',
    'actas_compromiso',
    'derivaciones_dece',
    'notificaciones_representante',
  ];
  for (const t of tables) {
    const rows = db.prepare(`SELECT * FROM ${t} WHERE estudiante_id = ?`).all(estudianteId);
    if (rows.length > 0) {
      await mirrorTableRows(t, rows).catch(() => {});
    }
  }
}

router.put('/:id', requireAuth, requireRoles('ADMINISTRADOR'), async (req, res) => {
  const db = getDb();
  const id = Number(req.params.id);
  const b = req.body || {};
  const existing = db.prepare('SELECT * FROM estudiantes WHERE id = ?').get(id);
  if (!existing) return res.status(404).json({ error: 'Estudiante no encontrado.' });

  const requestedCursoId = b.curso_id ? Number(b.curso_id) : Number(existing.curso_id);
  const courseChanged = requestedCursoId !== Number(existing.curso_id);

  try {
    db.prepare(`
      UPDATE estudiantes SET
        cedula = ?, apellidos = ?, nombres = ?, fecha_nacimiento = ?, genero = ?, direccion = ?,
        representante_nombre = ?, representante_cedula = ?, representante_parentesco = ?,
        representante_telefono = ?, representante_email = ?, estado = ?, observaciones_medicas = ?
      WHERE id = ?
    `).run(
      b.cedula ? String(b.cedula).trim() : existing.cedula,
      b.apellidos ?? existing.apellidos,
      b.nombres ?? existing.nombres,
      b.fecha_nacimiento ?? existing.fecha_nacimiento,
      b.genero ?? existing.genero,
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
  } catch {
    return res.status(400).json({ error: 'No se pudo actualizar. Verifique que la cédula no esté duplicada.' });
  }

  let transferResult = null;
  if (courseChanged) {
    try {
      transferResult = transferStudentCourseAtomic(db, id, requestedCursoId);
      await mirrorStudentTransferToCloud(db, id);
    } catch (err) {
      return res.status(400).json({ error: err.message });
    }
  } else {
    const row = db.prepare('SELECT * FROM estudiantes WHERE id = ?').get(id);
    await mirrorTableRows('estudiantes', [row]).catch(() => {});
  }

  const updated = db.prepare('SELECT * FROM estudiantes WHERE id = ?').get(id);
  broadcast(courseChanged ? 'estudiantes:transferred' : 'estudiantes:updated', {
    mensaje: courseChanged
      ? `Traslado de curso: ${updated.apellidos} ${updated.nombres} → ${transferResult.targetCurso.grado} "${transferResult.targetCurso.paralelo}" (${transferResult.targetCurso.jornada}) con todo su historial.`
      : `Datos actualizados: ${updated.apellidos} ${updated.nombres}`,
  });
  res.json({ estudiante: updated, traslado: transferResult?.counts || null });
});

// Cambio dedicado de curso / paralelo / jornada preservando todo el historial (EXCLUSIVO ADMINISTRADOR)
router.post('/:id/cambiar-curso', requireAuth, requireRoles('ADMINISTRADOR'), async (req, res) => {
  const db = getDb();
  const id = Number(req.params.id);
  const { nuevo_curso_id } = req.body || {};
  if (!nuevo_curso_id) {
    return res.status(400).json({ error: 'Debe seleccionar el curso / paralelo de destino.' });
  }
  try {
    const result = transferStudentCourseAtomic(db, id, Number(nuevo_curso_id));
    if (!result.moved) {
      return res.status(400).json({ error: 'El estudiante ya pertenece a ese mismo curso y paralelo.' });
    }
    await mirrorStudentTransferToCloud(db, id);
    const updated = db.prepare('SELECT * FROM estudiantes WHERE id = ?').get(id);
    broadcast('estudiantes:transferred', {
      mensaje: `Estudiante trasladado: ${updated.apellidos} ${updated.nombres} → ${result.targetCurso.grado} "${result.targetCurso.paralelo}" (${result.targetCurso.jornada})`,
    });
    res.json({
      ok: true,
      estudiante: updated,
      curso_destino: result.targetCurso,
      historial_trasladado: result.counts,
    });
  } catch (err) {
    res.status(400).json({ error: err.message });
  }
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
