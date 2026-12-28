const express = require('express');
const { getDb } = require('../db');
const { requireAuth } = require('../auth');
const { computeBatchStudentMetrics, getConfig } = require('../normativa');

const router = express.Router();

// 1. Matriz Mensual de Asistencia por Curso (Formato Oficial MINEDEC)
router.get('/matriz-mensual', requireAuth, (req, res) => {
  const db = getDb();
  const cursoId = Number(req.query.curso_id);
  const mes = String(req.query.mes || '2026-12');

  if (!cursoId) return res.status(400).json({ error: 'Seleccione un curso.' });

  const config = getConfig(db);
  const curso = db
    .prepare(`
      SELECT c.*, u.nombre as tutor_nombre
      FROM cursos c
      LEFT JOIN usuarios u ON u.id = c.tutor_id
      WHERE c.id = ?
    `)
    .get(cursoId);
  if (!curso) return res.status(404).json({ error: 'Curso no encontrado.' });

  const estudiantes = db
    .prepare(`
      SELECT id, cedula, apellidos, nombres, representante_nombre, representante_telefono
      FROM estudiantes
      WHERE curso_id = ? AND estado = 'ACTIVO'
      ORDER BY apellidos, nombres
    `)
    .all(cursoId);

  const registros = db
    .prepare(`
      SELECT estudiante_id, fecha, estado, minutos_atraso
      FROM asistencias
      WHERE curso_id = ? AND substr(fecha, 1, 7) = ?
      ORDER BY fecha ASC, hora_clase ASC
    `)
    .all(cursoId, mes);

  const fechas = Array.from(new Set(registros.map((r) => r.fecha))).sort();
  const priority = { FG: 6, FI: 5, FJ: 4, AT: 3, PE: 2, A: 1 };

  const byEstDate = new Map();
  for (const r of registros) {
    const key = `${r.estudiante_id}|${r.fecha}`;
    const prev = byEstDate.get(key);
    if (!prev || (priority[r.estado] || 0) > (priority[prev] || 0)) {
      byEstDate.set(key, r.estado);
    }
  }

  const filas = estudiantes.map((est, index) => {
    const dias = {};
    let A = 0, AT = 0, FI = 0, FJ = 0, FG = 0, PE = 0;
    for (const f of fechas) {
      const code = byEstDate.get(`${est.id}|${f}`) || '-';
      dias[f] = code;
      if (code === 'A') A++;
      else if (code === 'AT') AT++;
      else if (code === 'FI') FI++;
      else if (code === 'FJ') FJ++;
      else if (code === 'FG') FG++;
      else if (code === 'PE') PE++;
    }
    const tot = A + AT + FI + FJ + FG + PE;
    const pctAsist = tot > 0 ? Number((((A + AT + PE) / tot) * 100).toFixed(1)) : 100;
    return {
      numero: index + 1,
      ...est,
      dias,
      resumen: { A, AT, FI, FJ, FG, PE, total_dias: tot, pct_asistencia: pctAsist },
    };
  });

  res.json({ config, curso, mes, fechas, filas });
});

// 2. Informe Consolidado Trimestral / Anual MINEDEC (Motor masivo O(N) para 2.000+ estudiantes)
router.get('/consolidado-trimestral', requireAuth, (req, res) => {
  const db = getDb();
  const config = getConfig(db);
  const cursoId = req.query.curso_id ? Number(req.query.curso_id) : null;
  const trimestre = req.query.trimestre && req.query.trimestre !== 'ANUAL' ? Number(req.query.trimestre) : null;
  const soloRiesgo = req.query.solo_riesgo === '1';

  const where = ["e.estado = 'ACTIVO'"];
  const params = [];
  if (cursoId) {
    where.push('e.curso_id = ?');
    params.push(cursoId);
  }

  const curso = cursoId
    ? db
        .prepare('SELECT c.*, u.nombre as tutor_nombre FROM cursos c LEFT JOIN usuarios u ON u.id = c.tutor_id WHERE c.id = ?')
        .get(cursoId)
    : null;

  const estudiantes = db
    .prepare(`
      SELECT e.id, e.cedula, e.apellidos, e.nombres, e.representante_nombre, e.representante_telefono,
             c.grado, c.especialidad, c.paralelo, c.jornada, c.nivel
      FROM estudiantes e
      JOIN cursos c ON c.id = e.curso_id
      WHERE ${where.join(' AND ')}
      ORDER BY c.grado, c.paralelo, e.apellidos, e.nombres
    `)
    .all(...params);

  const metricsMap = computeBatchStudentMetrics(db, { trimestre, cursoId });

  let filas = estudiantes.map((est, idx) => {
    const m = metricsMap.get(est.id);
    return {
      numero: idx + 1,
      ...est,
      totales: m.totales,
      porcentaje_asistencia_efectiva: m.porcentaje_asistencia_efectiva,
      max_pct_injustificadas_asignatura: m.max_pct_injustificadas_asignatura,
      asignatura_mayor_riesgo: m.asignatura_mayor_riesgo,
      estado_normativo: m.estado_normativo_general,
      alertas_count: m.total_alertas,
    };
  });

  if (soloRiesgo) {
    filas = filas
      .filter((f) => f.estado_normativo !== 'NORMAL' || f.alertas_count > 0)
      .map((f, i) => ({ ...f, numero: i + 1 }));
  }

  const totalGeneral = filas.length;
  // Limitar render en pantalla a 250 filas si no se filtró curso (la exportación Excel/CSV incluye los 2.000+ completos!)
  const truncated = !cursoId && filas.length > 250;
  const filasVisibles = truncated ? filas.slice(0, 250) : filas;

  res.json({
    config,
    curso,
    periodo: trimestre ? `Trimestre ${trimestre}` : 'Año Lectivo Completo (Consolidado Anual)',
    total_estudiantes_reporte: totalGeneral,
    truncado_vista: truncated,
    filas: filasVisibles,
  });
});

// 3. Reporte Especial de Fugas y Atrasos (Inspección General)
router.get('/fugas-atrasos', requireAuth, (req, res) => {
  const db = getDb();
  const config = getConfig(db);
  const { fecha_inicio, fecha_fin, jornada } = req.query;

  const whereF = [];
  const paramsF = [];
  if (fecha_inicio) {
    whereF.push('f.fecha >= ?');
    paramsF.push(fecha_inicio);
  }
  if (fecha_fin) {
    whereF.push('f.fecha <= ?');
    paramsF.push(fecha_fin);
  }
  if (jornada && jornada !== 'TODAS') {
    whereF.push('c.jornada = ?');
    paramsF.push(jornada);
  }

  const fugas = db
    .prepare(`
      SELECT f.*, e.apellidos, e.nombres, e.cedula, e.representante_nombre, e.representante_telefono,
             c.grado, c.paralelo, c.jornada, asig.nombre as asignatura_nombre,
             u1.nombre as reportado_por_nombre, u1.cargo as reportado_por_cargo,
             u2.nombre as notificado_por_nombre
      FROM incidentes_fuga f
      JOIN estudiantes e ON e.id = f.estudiante_id
      JOIN cursos c ON c.id = f.curso_id
      LEFT JOIN asignaturas asig ON asig.id = f.asignatura_id
      LEFT JOIN usuarios u1 ON u1.id = f.reportado_por
      LEFT JOIN usuarios u2 ON u2.id = f.notificado_por
      ${whereF.length > 0 ? 'WHERE ' + whereF.join(' AND ') : ''}
      ORDER BY f.fecha DESC, f.hora_incidente DESC
      LIMIT 300
    `)
    .all(...paramsF);

  const whereA = ["a.estado = 'AT'"];
  const paramsA = [];
  if (fecha_inicio) {
    whereA.push('a.fecha >= ?');
    paramsA.push(fecha_inicio);
  }
  if (fecha_fin) {
    whereA.push('a.fecha <= ?');
    paramsA.push(fecha_fin);
  }
  if (jornada && jornada !== 'TODAS') {
    whereA.push('c.jornada = ?');
    paramsA.push(jornada);
  }

  const atrasosPorEstudiante = db
    .prepare(`
      SELECT e.id as estudiante_id, e.cedula, e.apellidos, e.nombres,
             c.grado, c.paralelo, c.jornada,
             e.representante_nombre, e.representante_telefono,
             COUNT(*) as total_atrasos,
             SUM(a.minutos_atraso) as total_minutos,
             MAX(a.fecha) as ultimo_atraso
      FROM asistencias a
      JOIN estudiantes e ON e.id = a.estudiante_id
      JOIN cursos c ON c.id = a.curso_id
      WHERE ${whereA.join(' AND ')}
      GROUP BY e.id
      ORDER BY total_atrasos DESC, total_minutos DESC
      LIMIT 200
    `)
    .all(...paramsA);

  res.json({ config, fugas, atrasos_por_estudiante: atrasosPorEstudiante });
});

// 4. Exportación CSV compatible con Excel Ecuador (2.000+ estudiantes completos en milisegundos)
router.get('/export-csv', requireAuth, (req, res) => {
  const db = getDb();
  const { tipo, curso_id, trimestre } = req.query;
  const config = getConfig(db);

  const escapeCsv = (val) => {
    const s = String(val ?? '').replace(/\r?\n/g, ' ');
    return `"${s.replace(/"/g, '""')}"`;
  };

  let filename = `reporte-minedec-uefp-${new Date().toISOString().slice(0, 10)}.csv`;
  const lines = [];

  lines.push([`MINEDEC ECUADOR — ${config.nombre} (AMIE: ${config.codigo_amie})`].map(escapeCsv).join(';'));
  lines.push(
    [
      `Zona: ${config.zona}`,
      `Distrito: ${config.distrito}`,
      `Año Lectivo: ${config.anio_lectivo}`,
      `Régimen: ${config.regimen}`,
      `Inspector General: ${config.inspector_general_nombre}`,
      `Rector/a: ${config.rector_nombre}`,
    ]
      .map(escapeCsv)
      .join(';')
  );
  lines.push('');

  if (tipo === 'fugas') {
    filename = `reporte-fugas-uefp-${new Date().toISOString().slice(0, 10)}.csv`;
    lines.push(
      ['Código', 'Fecha', 'Hora', 'Cédula', 'Estudiante', 'Curso', 'Jornada', 'Tipo de Fuga', 'Lugar', 'Responsable que Reportó', 'Cargo', 'Notificado Rep.', 'Estado', 'Descripción']
        .map(escapeCsv)
        .join(';')
    );
    const rows = db
      .prepare(`
        SELECT f.*, e.cedula, e.apellidos, e.nombres, c.grado, c.paralelo, c.jornada,
               u.nombre as reportado_por_nombre, u.cargo as reportado_por_cargo
        FROM incidentes_fuga f
        JOIN estudiantes e ON e.id = f.estudiante_id
        JOIN cursos c ON c.id = f.curso_id
        LEFT JOIN usuarios u ON u.id = f.reportado_por
        ORDER BY f.fecha DESC
      `)
      .all();
    for (const r of rows) {
      lines.push(
        [
          r.codigo, r.fecha, r.hora_incidente, r.cedula, `${r.apellidos} ${r.nombres}`,
          `${r.grado} "${r.paralelo}"`, r.jornada, r.tipo_fuga, r.lugar_reportado,
          r.reportado_por_nombre || 'Sin registro', r.reportado_por_cargo || '',
          r.notificado_representante ? 'SÍ' : 'PENDIENTE', r.estado, r.descripcion,
        ]
          .map(escapeCsv)
          .join(';')
      );
    }
  } else {
    filename = `consolidado-asistencia-minedec-uefp-${new Date().toISOString().slice(0, 10)}.csv`;
    lines.push(
      [
        'N°', 'Cédula', 'Apellidos y Nombres', 'Curso', 'Especialidad', 'Jornada', 'Representante Legal', 'Teléfono',
        'Asistencias (A)', 'Atrasos (AT)', 'Min. Atraso', 'Faltas Injust. (FI)', 'Faltas Just. (FJ)',
        'Fugas (FG)', 'Total Injust. Computables (FI+FG)', '% Asistencia Efectiva',
        'Máx. % Injust. Asignatura', 'Asignatura Mayor Riesgo', 'Estado Normativo (Regla 10% LOEI)',
      ]
        .map(escapeCsv)
        .join(';')
    );
    const where = ["e.estado = 'ACTIVO'"];
    const params = [];
    if (curso_id) {
      where.push('e.curso_id = ?');
      params.push(Number(curso_id));
    }
    const estudiantes = db
      .prepare(`
        SELECT e.*, c.grado, c.especialidad, c.paralelo, c.jornada
        FROM estudiantes e
        JOIN cursos c ON c.id = e.curso_id
        WHERE ${where.join(' AND ')}
        ORDER BY c.grado, c.paralelo, e.apellidos, e.nombres
      `)
      .all(...params);

    const trimNum = trimestre && trimestre !== 'ANUAL' ? Number(trimestre) : null;
    const metricsMap = computeBatchStudentMetrics(db, {
      trimestre: trimNum,
      cursoId: curso_id ? Number(curso_id) : null,
    });

    estudiantes.forEach((est, i) => {
      const m = metricsMap.get(est.id);
      lines.push(
        [
          i + 1, est.cedula, `${est.apellidos} ${est.nombres}`, `${est.grado} "${est.paralelo}"`,
          est.especialidad, est.jornada, est.representante_nombre, est.representante_telefono,
          m.totales.asistencias, m.totales.atrasos, m.totales.minutos_atraso_total,
          m.totales.faltas_injustificadas, m.totales.faltas_justificadas, m.totales.fugas,
          m.totales.total_injustificadas_computables, `${m.porcentaje_asistencia_efectiva}%`,
          `${m.max_pct_injustificadas_asignatura}%`,
          m.asignatura_mayor_riesgo ? m.asignatura_mayor_riesgo.nombre : 'Ninguna',
          m.estado_normativo_general,
        ]
          .map(escapeCsv)
          .join(';')
      );
    });
  }

  const csvBody = '\uFEFF' + lines.join('\r\n');
  res.setHeader('Content-Type', 'text/csv; charset=utf-8');
  res.setHeader('Content-Disposition', `attachment; filename="${filename}"`);
  res.send(csvBody);
});

module.exports = router;
