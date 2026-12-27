const express = require('express');
const { getDb } = require('../db');
const { requireAuth } = require('../auth');
const { computeBatchStudentMetrics } = require('../normativa');
const { getConnectedCount } = require('../realtime');
const { getCloudSettings } = require('../cloudSync');

const router = express.Router();

router.get('/', requireAuth, (req, res) => {
  const db = getDb();
  const trimestre = req.query.trimestre ? Number(req.query.trimestre) : null;
  const jornada = req.query.jornada || null;

  const config = db.prepare('SELECT * FROM institucion_config WHERE id = 1').get();

  const whereEst = ["e.estado = 'ACTIVO'"];
  const estParams = [];
  if (jornada && jornada !== 'TODAS') {
    whereEst.push('c.jornada = ?');
    estParams.push(jornada);
  }

  const estudiantes = db
    .prepare(`
      SELECT e.id, e.cedula, e.apellidos, e.nombres, e.curso_id, e.representante_nombre, e.representante_telefono,
             c.grado, c.especialidad, c.paralelo, c.jornada, c.nivel
      FROM estudiantes e
      JOIN cursos c ON c.id = e.curso_id
      WHERE ${whereEst.join(' AND ')}
    `)
    .all(...estParams);

  // Motor masivo O(N): 3 consultas totales incluso con 2.000+ estudiantes
  const metricsMap = computeBatchStudentMetrics(db, { trimestre, jornada });

  let totalAsistencias = 0;
  let totalAtrasos = 0;
  let totalFaltasInj = 0;
  let totalFaltasJust = 0;
  let totalFugas = 0;
  let totalPermisos = 0;
  let estudiantesRiesgo10 = 0;
  let estudiantesRiesgoCritico = 0;
  let estudiantesAlertaPreventiva = 0;

  const alertasUrgentes = [];
  const courseStatsMap = new Map();

  for (const est of estudiantes) {
    const m = metricsMap.get(est.id);
    if (!m) continue;

    totalAsistencias += m.totales.asistencias;
    totalAtrasos += m.totales.atrasos;
    totalFaltasInj += m.totales.faltas_injustificadas;
    totalFaltasJust += m.totales.faltas_justificadas;
    totalFugas += m.totales.fugas;
    totalPermisos += m.totales.permisos;

    if (m.estado_normativo_general === 'REPROBACION_10PCT') estudiantesRiesgo10 += 1;
    else if (m.estado_normativo_general === 'RIESGO_CRITICO') estudiantesRiesgoCritico += 1;
    else if (m.estado_normativo_general === 'ALERTA_PREVENTIVA') estudiantesAlertaPreventiva += 1;

    if (!courseStatsMap.has(est.curso_id)) {
      const gradoShort = est.grado.replace('Bach. Técnico', 'Téc.');
      const espShort =
        est.especialidad === 'Educación General Básica' || est.especialidad === 'Ciencias'
          ? ''
          : est.especialidad === 'Bachillerato Internacional'
          ? 'BI '
          : `${est.especialidad.slice(0, 4)}. `;
      courseStatsMap.set(est.curso_id, {
        curso_id: est.curso_id,
        nombre: `${gradoShort} ${espShort}"${est.paralelo}"`.trim(),
        nombre_completo: `${est.grado} ${est.especialidad} "${est.paralelo}" (${est.jornada})`,
        jornada: est.jornada,
        estudiantes: 0,
        asistencias: 0,
        atrasos: 0,
        faltas_injustificadas: 0,
        faltas_justificadas: 0,
        fugas: 0,
        en_riesgo: 0,
      });
    }
    const cs = courseStatsMap.get(est.curso_id);
    cs.estudiantes += 1;
    cs.asistencias += m.totales.asistencias;
    cs.atrasos += m.totales.atrasos;
    cs.faltas_injustificadas += m.totales.faltas_injustificadas;
    cs.faltas_justificadas += m.totales.faltas_justificadas;
    cs.fugas += m.totales.fugas;
    if (m.estado_normativo_general === 'REPROBACION_10PCT' || m.estado_normativo_general === 'RIESGO_CRITICO') {
      cs.en_riesgo += 1;
    }

    for (const al of m.alertas) {
      if (al.nivel === 'CRITICA' || al.nivel === 'ALTA') {
        alertasUrgentes.push({
          estudiante_id: est.id,
          estudiante_nombre: `${est.apellidos} ${est.nombres}`,
          curso: `${est.grado} "${est.paralelo}" (${est.jornada})`,
          representante_telefono: est.representante_telefono,
          max_pct: m.max_pct_injustificadas_asignatura,
          ...al,
        });
      }
    }
  }

  alertasUrgentes.sort((a, b) => {
    const order = { CRITICA: 0, ALTA: 1, MEDIA: 2 };
    return (order[a.nivel] ?? 9) - (order[b.nivel] ?? 9);
  });

  const totalRegistros =
    totalAsistencias + totalAtrasos + totalFaltasInj + totalFaltasJust + totalFugas + totalPermisos;
  const tasaAsistenciaGlobal =
    totalRegistros > 0
      ? Number((((totalAsistencias + totalAtrasos + totalPermisos) / totalRegistros) * 100).toFixed(1))
      : 100;

  const justificacionesPendientes = db
    .prepare("SELECT COUNT(*) as total FROM justificaciones WHERE estado = 'PENDIENTE'")
    .get().total;
  const fugasSinNotificar = db
    .prepare('SELECT COUNT(*) as total FROM incidentes_fuga WHERE notificado_representante = 0')
    .get().total;
  const casosDeceActivos = db
    .prepare("SELECT COUNT(*) as total FROM derivaciones_dece WHERE estado != 'CERRADO'")
    .get().total;
  const actasVigentes = db
    .prepare("SELECT COUNT(*) as total FROM actas_compromiso WHERE estado IN ('VIGENTE', 'INCUMPLIDA')")
    .get().total;

  const trendWhere = [];
  const trendParams = [];
  if (trimestre) {
    trendWhere.push('a.trimestre = ?');
    trendParams.push(trimestre);
  }
  if (jornada && jornada !== 'TODAS') {
    trendWhere.push('c.jornada = ?');
    trendParams.push(jornada);
  }
  const whereClause = trendWhere.length > 0 ? `WHERE ${trendWhere.join(' AND ')}` : '';

  const tendenciaRaw = db
    .prepare(`
      SELECT a.fecha,
        SUM(CASE WHEN a.estado = 'A' THEN 1 ELSE 0 END) as asistencias,
        SUM(CASE WHEN a.estado = 'AT' THEN 1 ELSE 0 END) as atrasos,
        SUM(CASE WHEN a.estado = 'FI' THEN 1 ELSE 0 END) as faltas_injustificadas,
        SUM(CASE WHEN a.estado = 'FJ' THEN 1 ELSE 0 END) as faltas_justificadas,
        SUM(CASE WHEN a.estado = 'FG' THEN 1 ELSE 0 END) as fugas,
        COUNT(*) as total
      FROM asistencias a
      JOIN cursos c ON c.id = a.curso_id
      ${whereClause}
      GROUP BY a.fecha
      ORDER BY a.fecha DESC
      LIMIT 14
    `)
    .all(...trendParams)
    .reverse()
    .map((r) => ({
      ...r,
      fecha_corta: r.fecha.slice(5),
      pct_asistencia: r.total > 0 ? Number((((r.asistencias + r.atrasos) / r.total) * 100).toFixed(1)) : 100,
    }));

  // Top 12 cursos con más novedades para mantener clara la gráfica incluso con 60+ paralelos
  const porCurso = Array.from(courseStatsMap.values())
    .map((cs) => {
      const tot = cs.asistencias + cs.atrasos + cs.faltas_injustificadas + cs.faltas_justificadas + cs.fugas;
      return {
        ...cs,
        novedades: cs.faltas_injustificadas + cs.atrasos + cs.fugas,
        pct_asistencia: tot > 0 ? Number((((cs.asistencias + cs.atrasos) / tot) * 100).toFixed(1)) : 100,
      };
    })
    .sort((a, b) => b.novedades - a.novedades || a.nombre.localeCompare(b.nombre))
    .slice(0, 12);

  const cloud = getCloudSettings(db);

  res.json({
    config,
    sync: {
      dispositivos_conectados: getConnectedCount(),
      cloud_enabled: cloud.enabled,
      last_cloud_sync: cloud.last_cloud_sync,
    },
    resumen: {
      total_estudiantes: estudiantes.length,
      total_cursos: courseStatsMap.size,
      tasa_asistencia_global: tasaAsistenciaGlobal,
      total_asistencias: totalAsistencias,
      total_atrasos: totalAtrasos,
      total_faltas_injustificadas: totalFaltasInj,
      total_faltas_justificadas: totalFaltasJust,
      total_fugas: totalFugas,
      total_permisos: totalPermisos,
      estudiantes_riesgo_10pct: estudiantesRiesgo10,
      estudiantes_riesgo_critico: estudiantesRiesgoCritico,
      estudiantes_alerta_preventiva: estudiantesAlertaPreventiva,
      justificaciones_pendientes: justificacionesPendientes,
      fugas_sin_notificar: fugasSinNotificar,
      casos_dece_activos: casosDeceActivos,
      actas_vigentes: actasVigentes,
    },
    tendencia_diaria: tendenciaRaw,
    por_curso: porCurso,
    alertas_urgentes: alertasUrgentes.slice(0, 20),
  });
});

module.exports = router;
