const express = require('express');
const { getDb, generateCode } = require('../db');
const { requireAuth } = require('../auth');
const { determineTrimestre, computeBatchStudentMetrics, getConfig } = require('../normativa');
const { broadcast } = require('../realtime');
const { mirrorTableRows } = require('../cloudSync');

const router = express.Router();

// Obtener nómina y asistencias existentes para un curso / fecha / asignatura / hora_clase
router.get('/sesion', requireAuth, (req, res) => {
  const db = getDb();
  const cursoId = Number(req.query.curso_id);
  const fecha = String(req.query.fecha || new Date().toISOString().slice(0, 10));
  const asignaturaId = req.query.asignatura_id ? Number(req.query.asignatura_id) : null;
  const horaClase = String(req.query.hora_clase || '1');

  if (!cursoId) {
    return res.status(400).json({ error: 'Debe seleccionar un curso/paralelo.' });
  }

  const config = getConfig(db);
  const trimestre = determineTrimestre(fecha, config);

  const estudiantes = db
    .prepare(`
      SELECT id, cedula, apellidos, nombres, representante_nombre, representante_telefono, observaciones_medicas
      FROM estudiantes
      WHERE curso_id = ? AND estado = 'ACTIVO'
      ORDER BY apellidos, nombres
    `)
    .all(cursoId);

  const existentes = db
    .prepare(`
      SELECT a.*, u.nombre as registrado_por_nombre, u.cargo as registrado_por_cargo, u.rol as registrado_por_rol
      FROM asistencias a
      LEFT JOIN usuarios u ON u.id = a.registrado_por
      WHERE a.curso_id = ? AND a.fecha = ? AND COALESCE(a.asignatura_id, 0) = ? AND a.hora_clase = ?
    `)
    .all(cursoId, fecha, asignaturaId || 0, horaClase);

  const mapEx = new Map();
  let ultimoResponsable = null;
  for (const r of existentes) {
    mapEx.set(r.estudiante_id, r);
    if (!ultimoResponsable || (r.updated_at && r.updated_at > (ultimoResponsable.updated_at || ''))) {
      ultimoResponsable = {
        id: r.registrado_por,
        nombre: r.registrado_por_nombre || 'Sin registro',
        cargo: r.registrado_por_cargo || '',
        rol: r.registrado_por_rol || '',
        updated_at: r.updated_at,
      };
    }
  }

  // Cálculo masivo O(N) en 1 sola pasada para todo el curso
  const metricsMap = computeBatchStudentMetrics(db, { cursoId });

  const nomina = estudiantes.map((est) => {
    const reg = mapEx.get(est.id) || null;
    const m = metricsMap.get(est.id);
    return {
      ...est,
      registro: reg,
      resumen_riesgo: m
        ? {
            max_pct: m.max_pct_injustificadas_asignatura,
            estado_normativo: m.estado_normativo_general,
            faltas_injustificadas: m.totales.faltas_injustificadas,
            atrasos: m.totales.atrasos,
            fugas: m.totales.fugas,
            faltas_consecutivas: 0,
          }
        : {
            max_pct: 0,
            estado_normativo: 'NORMAL',
            faltas_injustificadas: 0,
            atrasos: 0,
            fugas: 0,
            faltas_consecutivas: 0,
          },
    };
  });

  res.json({
    curso_id: cursoId,
    fecha,
    trimestre,
    asignatura_id: asignaturaId,
    hora_clase: horaClase,
    ya_registrada: existentes.length > 0,
    ultimo_responsable: ultimoResponsable,
    nomina,
  });
});

// Historial de sesiones de asistencia tomadas con responsable visible (Inspector, Subinspector, Docente)
router.get('/sesiones-recientes', requireAuth, (req, res) => {
  const db = getDb();
  const cursoId = req.query.curso_id ? Number(req.query.curso_id) : null;
  const whereSql = cursoId ? 'WHERE a.curso_id = ?' : '';
  const params = cursoId ? [cursoId] : [];

  const sesiones = db
    .prepare(`
      SELECT a.fecha, a.curso_id, a.asignatura_id, a.hora_clase, MAX(a.updated_at) as ultima_actualizacion,
             c.grado, c.especialidad, c.paralelo, c.jornada,
             COALESCE(asig.nombre, 'Control General de Jornada') as asignatura_nombre,
             u.id as responsable_id, COALESCE(u.nombre, 'Sin registro') as responsable_nombre,
             COALESCE(u.cargo, '') as responsable_cargo, COALESCE(u.rol, '') as responsable_rol,
             COUNT(*) as total,
             SUM(CASE WHEN a.estado = 'A' THEN 1 ELSE 0 END) as presentes,
             SUM(CASE WHEN a.estado = 'AT' THEN 1 ELSE 0 END) as atrasos,
             SUM(CASE WHEN a.estado = 'FI' THEN 1 ELSE 0 END) as faltas_injust,
             SUM(CASE WHEN a.estado = 'FJ' THEN 1 ELSE 0 END) as faltas_just,
             SUM(CASE WHEN a.estado = 'FG' THEN 1 ELSE 0 END) as fugas
      FROM asistencias a
      JOIN cursos c ON c.id = a.curso_id
      LEFT JOIN asignaturas asig ON asig.id = a.asignatura_id
      LEFT JOIN usuarios u ON u.id = a.registrado_por
      ${whereSql}
      GROUP BY a.fecha, a.curso_id, COALESCE(a.asignatura_id, 0), a.hora_clase, a.registrado_por
      ORDER BY a.fecha DESC, ultima_actualizacion DESC
      LIMIT 40
    `)
    .all(...params);

  res.json({ sesiones });
});

// Guardar asistencia en lote (soporta sincronización offline diferida desde teléfonos + broadcast SSE + nube)
router.post('/lote', requireAuth, (req, res) => {
  const db = getDb();
  const { curso_id, asignatura_id, fecha, hora_clase, registros } = req.body || {};

  if (!curso_id || !fecha || !Array.isArray(registros) || registros.length === 0) {
    return res.status(400).json({ error: 'Datos incompletos para registrar la asistencia.' });
  }

  const config = getConfig(db);
  const trimestre = determineTrimestre(fecha, config);
  const horaStr = String(hora_clase || '1');
  const asigId = asignatura_id ? Number(asignatura_id) : null;

  const upsertStmt = db.prepare(`
    INSERT INTO asistencias (
      estudiante_id, curso_id, asignatura_id, fecha, trimestre, hora_clase,
      estado, minutos_atraso, observacion, notificado_representante, registrado_por, updated_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, datetime('now', 'localtime'))
    ON CONFLICT (estudiante_id, fecha, COALESCE(asignatura_id, 0), hora_clase)
    DO UPDATE SET
      estado = excluded.estado,
      minutos_atraso = excluded.minutos_atraso,
      observacion = excluded.observacion,
      notificado_representante = CASE WHEN excluded.notificado_representante = 1 THEN 1 ELSE asistencias.notificado_representante END,
      registrado_por = excluded.registrado_por,
      updated_at = datetime('now', 'localtime')
  `);

  const findAsis = db.prepare(`
    SELECT * FROM asistencias
    WHERE estudiante_id = ? AND fecha = ? AND COALESCE(asignatura_id, 0) = ? AND hora_clase = ?
  `);

  const findFuga = db.prepare('SELECT id FROM incidentes_fuga WHERE asistencia_id = ?');

  const insertFuga = db.prepare(`
    INSERT INTO incidentes_fuga (
      codigo, asistencia_id, estudiante_id, curso_id, asignatura_id,
      fecha, hora_incidente, tipo_fuga, lugar_reportado, descripcion,
      reportado_por, notificado_representante, accion_inmediata, estado
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `);

  const savedAsistRows = [];
  const createdFugaRows = [];

  db.exec('BEGIN TRANSACTION;');
  try {
    for (const r of registros) {
      const estId = Number(r.estudiante_id);
      const estado = ['A', 'AT', 'FI', 'FJ', 'FG', 'PE'].includes(r.estado) ? r.estado : 'A';
      const mins = estado === 'AT' ? Math.max(1, Number(r.minutos_atraso || 5)) : 0;
      const obs = String(r.observacion || '').trim();
      const notif = r.notificado_representante ? 1 : 0;

      upsertStmt.run(estId, Number(curso_id), asigId, fecha, trimestre, horaStr, estado, mins, obs, notif, req.user.id);

      const asisRow = findAsis.get(estId, fecha, asigId || 0, horaStr);
      if (asisRow) savedAsistRows.push(asisRow);

      if (estado === 'FG' && asisRow && !findFuga.get(asisRow.id)) {
        const codigoFuga = generateCode(db, 'FUG', 'incidentes_fuga');
        const horaNow = r.hora_incidente || new Date().toTimeString().slice(0, 5);
        const infoF = insertFuga.run(
          codigoFuga,
          asisRow.id,
          estId,
          Number(curso_id),
          asigId,
          fecha,
          horaNow,
          r.tipo_fuga === 'ESTABLECIMIENTO' ? 'ESTABLECIMIENTO' : 'HORA_CLASE',
          r.lugar_reportado || `Aula — Hora clase ${horaStr}`,
          obs || 'Ausencia injustificada durante la jornada sin autorización (Art. 172 Reglamento General LOEI).',
          req.user.id,
          notif,
          notif ? 'Notificado al representante durante el registro.' : 'Pendiente notificación inmediata al representante legal.',
          notif ? 'NOTIFICADO' : 'ABIERTO'
        );
        const fRow = db.prepare('SELECT * FROM incidentes_fuga WHERE id = ?').get(infoF.lastInsertRowid);
        if (fRow) createdFugaRows.push(fRow);
      }
    }
    db.exec('COMMIT;');
  } catch (err) {
    db.exec('ROLLBACK;');
    return res.status(500).json({ error: 'No se pudo guardar el registro de asistencia: ' + err.message });
  }

  // Evaluar alertas en lote para estudiantes con novedades (FI, FG, AT)
  const novedadIds = registros.filter((r) => ['FI', 'FG', 'AT'].includes(r.estado)).map((r) => Number(r.estudiante_id));
  const alertasGeneradas = [];
  if (novedadIds.length > 0) {
    const metricsMap = computeBatchStudentMetrics(db, { estudianteIds: novedadIds });
    const estRows = db
      .prepare(`SELECT id, apellidos, nombres FROM estudiantes WHERE id IN (${novedadIds.map(() => '?').join(',')})`)
      .all(...novedadIds);
    const estNameMap = new Map(estRows.map((e) => [e.id, `${e.apellidos} ${e.nombres}`]));

    for (const r of registros) {
      if (!['FI', 'FG', 'AT'].includes(r.estado)) continue;
      const m = metricsMap.get(Number(r.estudiante_id));
      if (m && m.alertas.length > 0) {
        alertasGeneradas.push({
          estudiante_id: Number(r.estudiante_id),
          estudiante_nombre: estNameMap.get(Number(r.estudiante_id)) || '',
          estado_marcado: r.estado,
          alerta_principal: m.alertas[0],
        });
      }
    }
  }

  const curso = db.prepare('SELECT grado, paralelo, jornada FROM cursos WHERE id = ?').get(Number(curso_id));
  broadcast('asistencia:saved', {
    curso_id: Number(curso_id),
    fecha,
    mensaje: `Asistencia sincronizada: ${curso?.grado || ''} "${curso?.paralelo || ''}" (${registros.length} est.)${
      createdFugaRows.length > 0 ? ` · ¡${createdFugaRows.length} FUGA reportada!` : ''
    }`,
    por: req.user.nombre,
  });

  // Espejo asíncrono a Supabase
  mirrorTableRows('asistencias', savedAsistRows).catch(() => {});
  if (createdFugaRows.length > 0) {
    mirrorTableRows('incidentes_fuga', createdFugaRows).catch(() => {});
  }

  res.json({
    ok: true,
    guardados: registros.length,
    trimestre,
    responsable: {
      id: req.user.id,
      nombre: req.user.nombre,
      cargo: req.user.cargo,
      rol: req.user.rol,
    },
    alertas_generadas: alertasGeneradas,
  });
});

router.get('/historial', requireAuth, (req, res) => {
  const db = getDb();
  const { curso_id, fecha_inicio, fecha_fin, estado, limite } = req.query;
  const where = [];
  const params = [];

  if (curso_id) {
    where.push('a.curso_id = ?');
    params.push(Number(curso_id));
  }
  if (fecha_inicio) {
    where.push('a.fecha >= ?');
    params.push(fecha_inicio);
  }
  if (fecha_fin) {
    where.push('a.fecha <= ?');
    params.push(fecha_fin);
  }
  if (estado && estado !== 'TODOS') {
    where.push('a.estado = ?');
    params.push(estado);
  }

  const whereSql = where.length > 0 ? `WHERE ${where.join(' AND ')}` : '';
  const lim = Math.min(300, Number(limite || 100));

  const registros = db
    .prepare(`
      SELECT a.*,
        e.apellidos, e.nombres, e.cedula,
        c.grado, c.paralelo, c.jornada,
        asig.nombre as asignatura_nombre,
        u.nombre as registrado_por_nombre
      FROM asistencias a
      JOIN estudiantes e ON e.id = a.estudiante_id
      JOIN cursos c ON c.id = a.curso_id
      LEFT JOIN asignaturas asig ON asig.id = a.asignatura_id
      LEFT JOIN usuarios u ON u.id = a.registrado_por
      ${whereSql}
      ORDER BY a.fecha DESC, a.id DESC
      LIMIT ?
    `)
    .all(...params, lim);

  res.json({ registros });
});

module.exports = router;
