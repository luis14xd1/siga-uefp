/**
 * Motor Normativo MINEDUC Ecuador — Optimizado para 2.000+ estudiantes
 * Basado en LOEI, Reglamento General (Decreto Ejecutivo N.° 675 y reformas)
 * y Acuerdo Ministerial MINEDUC-MINEDUC-2024-00031-A (3 Trimestres).
 */

function getConfig(db) {
  return db.prepare('SELECT * FROM institucion_config WHERE id = 1').get();
}

function parseDateUTC(dateStr) {
  const [y, m, d] = dateStr.split('-').map(Number);
  return new Date(Date.UTC(y, m - 1, d));
}

function countBusinessDaysInclusive(startStr, endStr) {
  if (!startStr || !endStr) return 1;
  const start = parseDateUTC(startStr);
  const end = parseDateUTC(endStr);
  if (end < start) return 1;
  let count = 0;
  const cursor = new Date(start.getTime());
  while (cursor <= end) {
    const day = cursor.getUTCDay();
    if (day !== 0 && day !== 6) count += 1;
    cursor.setUTCDate(cursor.getUTCDate() + 1);
  }
  return Math.max(1, count);
}

function countBusinessDaysElapsed(fromStr, toStr) {
  if (!fromStr || !toStr) return 0;
  const from = parseDateUTC(fromStr);
  const to = parseDateUTC(toStr);
  if (to <= from) return 0;
  let count = 0;
  const cursor = new Date(from.getTime());
  cursor.setUTCDate(cursor.getUTCDate() + 1);
  while (cursor <= to) {
    const day = cursor.getUTCDay();
    if (day !== 0 && day !== 6) count += 1;
    cursor.setUTCDate(cursor.getUTCDate() + 1);
  }
  return count;
}

function determineTrimestre(fecha, config) {
  if (!config || !fecha) return 1;
  if (fecha >= config.trimestre3_inicio) return 3;
  if (fecha >= config.trimestre2_inicio) return 2;
  return 1;
}

function evaluateJustificationRule({ fecha_inicio, fecha_fin, fecha_retorno, fecha_solicitud, config }) {
  const diasMaxTutor = config?.dias_max_tutor ?? 2;
  const plazoHoras = config?.plazo_justificacion_horas ?? 48;
  const plazoDiasHabiles = Math.max(1, Math.ceil(plazoHoras / 24));

  const dias_ausencia = countBusinessDaysInclusive(fecha_inicio, fecha_fin);
  const dias_habiles_desde_retorno = countBusinessDaysElapsed(fecha_retorno, fecha_solicitud);
  const dentro_plazo_48h = dias_habiles_desde_retorno <= plazoDiasHabiles;
  const instancia_competente = dias_ausencia <= diasMaxTutor ? 'DOCENTE_TUTOR' : 'INSPECTOR_GENERAL';

  const fundamento_legal =
    instancia_competente === 'DOCENTE_TUTOR'
      ? `Inasistencia de ${dias_ausencia} día(s): competencia del Docente Tutor / Guía de Curso. Plazo máximo de ${plazoHoras} horas (${plazoDiasHabiles} días laborables) tras el retorno (Reglamento General a la LOEI, Art. 171 / conc. Art. 170).`
      : `Inasistencia de ${dias_ausencia} días continuos (> ${diasMaxTutor} días): competencia del Inspector General o Máxima Autoridad con respaldo documental obligatorio (Reglamento General a la LOEI, Art. 46 y Art. 171).`;

  return {
    dias_ausencia,
    dias_habiles_desde_retorno,
    dentro_plazo_48h,
    instancia_competente,
    requiere_respaldo_documental: dias_ausencia > diasMaxTutor,
    fundamento_legal,
  };
}

function classifyTenPercentStatus(pct, config) {
  const limite = config?.limite_reprobacion_pct ?? 10.0;
  const critica = config?.alerta_critica_pct ?? 8.0;
  const preventiva = config?.alerta_preventiva_pct ?? 5.0;

  if (pct >= limite) return 'REPROBACION_10PCT';
  if (pct >= critica) return 'RIESGO_CRITICO';
  if (pct >= preventiva) return 'ALERTA_PREVENTIVA';
  return 'NORMAL';
}

function appliesTenPercentLevel(nivel) {
  return nivel === 'EGB_SUPERIOR' || nivel === 'BGU' || nivel === 'BGU_TECNICO';
}

/**
 * MOTOR MASIVO O(N) EN MEMORIA (4 consultas SQL totales incluso para 2.000+ estudiantes)
 * Evita por completo el problema N+1 en tablero, nóminas y reportes institucionales.
 */
function computeBatchStudentMetrics(db, options = {}) {
  const { trimestre = null, jornada = null, cursoId = null, estudianteIds = null } = options;
  const config = getConfig(db);

  const whereEst = ["e.estado = 'ACTIVO'"];
  const paramsEst = [];
  if (jornada && jornada !== 'TODAS') {
    whereEst.push('c.jornada = ?');
    paramsEst.push(jornada);
  }
  if (cursoId) {
    whereEst.push('e.curso_id = ?');
    paramsEst.push(Number(cursoId));
  }
  if (Array.isArray(estudianteIds) && estudianteIds.length > 0) {
    whereEst.push(`e.id IN (${estudianteIds.map(() => '?').join(',')})`);
    paramsEst.push(...estudianteIds.map(Number));
  }

  const students = db
    .prepare(`
      SELECT e.id, e.curso_id, c.nivel
      FROM estudiantes e
      JOIN cursos c ON c.id = e.curso_id
      WHERE ${whereEst.join(' AND ')}
    `)
    .all(...paramsEst);

  const resultMap = new Map();
  if (students.length === 0) return resultMap;

  // 1. Mapa de asignaturas por curso
  const asignaturas = db
    .prepare('SELECT id, curso_id, nombre, horas_anuales_planificadas FROM asignaturas WHERE activo = 1')
    .all();
  const asigById = new Map();
  for (const a of asignaturas) asigById.set(a.id, a);

  // 2. Agregación única de asistencias por estudiante, asignatura y estado
  const whereAsis = [];
  const paramsAsis = [];
  if (trimestre && [1, 2, 3].includes(Number(trimestre))) {
    whereAsis.push('a.trimestre = ?');
    paramsAsis.push(Number(trimestre));
  }
  if (jornada && jornada !== 'TODAS') {
    whereAsis.push('c.jornada = ?');
    paramsAsis.push(jornada);
  }
  if (cursoId) {
    whereAsis.push('a.curso_id = ?');
    paramsAsis.push(Number(cursoId));
  }
  if (Array.isArray(estudianteIds) && estudianteIds.length > 0) {
    whereAsis.push(`a.estudiante_id IN (${estudianteIds.map(() => '?').join(',')})`);
    paramsAsis.push(...estudianteIds.map(Number));
  }

  const whereAsisSql = whereAsis.length > 0 ? `WHERE ${whereAsis.join(' AND ')}` : '';
  const aggRows = db
    .prepare(`
      SELECT a.estudiante_id, a.asignatura_id, a.estado,
             COUNT(*) as cnt,
             SUM(a.minutos_atraso) as mins
      FROM asistencias a
      JOIN cursos c ON c.id = a.curso_id
      ${whereAsisSql}
      GROUP BY a.estudiante_id, a.asignatura_id, a.estado
    `)
    .all(...paramsAsis);

  // 3. Fugas sin notificar por estudiante
  const fugasUnnotifiedRows = db
    .prepare(`
      SELECT estudiante_id, COUNT(*) as total
      FROM incidentes_fuga
      WHERE notificado_representante = 0
      GROUP BY estudiante_id
    `)
    .all();
  const fugasUnnotifiedMap = new Map();
  for (const r of fugasUnnotifiedRows) fugasUnnotifiedMap.set(r.estudiante_id, Number(r.total));

  // Inicializar acumulador para cada estudiante
  const accMap = new Map();
  for (const st of students) {
    accMap.set(st.id, {
      nivel: st.nivel,
      totales: {
        total_registros: 0,
        asistencias: 0,
        atrasos: 0,
        minutos_atraso_total: 0,
        faltas_injustificadas: 0,
        faltas_justificadas: 0,
        fugas: 0,
        permisos: 0,
        total_injustificadas_computables: 0,
      },
      unjustByAsig: new Map(), // asignatura_id -> count(FI + FG)
    });
  }

  for (const r of aggRows) {
    const acc = accMap.get(r.estudiante_id);
    if (!acc) continue;
    const cnt = Number(r.cnt || 0);
    const mins = Number(r.mins || 0);
    acc.totales.total_registros += cnt;

    if (r.estado === 'A') acc.totales.asistencias += cnt;
    else if (r.estado === 'AT') {
      acc.totales.atrasos += cnt;
      acc.totales.minutos_atraso_total += mins;
    } else if (r.estado === 'FI') {
      acc.totales.faltas_injustificadas += cnt;
      acc.totales.total_injustificadas_computables += cnt;
      if (r.asignatura_id) {
        acc.unjustByAsig.set(r.asignatura_id, (acc.unjustByAsig.get(r.asignatura_id) || 0) + cnt);
      }
    } else if (r.estado === 'FJ') {
      acc.totales.faltas_justificadas += cnt;
    } else if (r.estado === 'FG') {
      acc.totales.fugas += cnt;
      acc.totales.total_injustificadas_computables += cnt;
      if (r.asignatura_id) {
        acc.unjustByAsig.set(r.asignatura_id, (acc.unjustByAsig.get(r.asignatura_id) || 0) + cnt);
      }
    } else if (r.estado === 'PE') {
      acc.totales.permisos += cnt;
    }
  }

  // Calcular semáforo y alertas en memoria O(1) por estudiante
  for (const st of students) {
    const acc = accMap.get(st.id);
    const t = acc.totales;
    const applies10 = appliesTenPercentLevel(acc.nivel);

    let maxPct = 0;
    let worstAsig = null;
    for (const [asigId, injustCnt] of acc.unjustByAsig.entries()) {
      const asig = asigById.get(asigId);
      if (!asig) continue;
      const denom = Math.max(1, Number(asig.horas_anuales_planificadas));
      const pct = Number(((injustCnt / denom) * 100).toFixed(2));
      if (pct > maxPct) {
        maxPct = pct;
        worstAsig = {
          id: asig.id,
          nombre: asig.nombre,
          porcentaje: pct,
          injustificadas: injustCnt,
          horas_anuales: denom,
        };
      }
    }

    const estado_normativo_general = applies10 ? classifyTenPercentStatus(maxPct, config) : 'NORMAL';
    const pctAsistencia =
      t.total_registros > 0
        ? Number((((t.asistencias + t.atrasos + t.permisos) / t.total_registros) * 100).toFixed(1))
        : 100;

    const fugasSinNotif = fugasUnnotifiedMap.get(st.id) || 0;
    const alertas = [];

    if (applies10 && estado_normativo_general === 'REPROBACION_10PCT') {
      alertas.push({
        codigo: 'LIMITE_10_EXCEDIDO',
        nivel: 'CRITICA',
        titulo: `Excede el ${config.limite_reprobacion_pct}% de faltas injustificadas`,
        detalle: `Registra ${maxPct}% en ${worstAsig?.nombre} (${worstAsig?.injustificadas}/${worstAsig?.horas_anuales}h). Riesgo de reprobación.`,
        articulo_loei: 'Reglamento General a la LOEI (Límite 10% EGB Superior y Bachillerato)',
        accion_recomendada: 'Emitir Informe Técnico para Junta de Curso/Rectorado y derivar al DECE.',
      });
    } else if (applies10 && estado_normativo_general === 'RIESGO_CRITICO') {
      alertas.push({
        codigo: 'RIESGO_CRITICO_10',
        nivel: 'ALTA',
        titulo: `Riesgo crítico cercano al ${config.limite_reprobacion_pct}%`,
        detalle: `Acumula ${maxPct}% en ${worstAsig?.nombre} (${worstAsig?.injustificadas}/${worstAsig?.horas_anuales}h).`,
        articulo_loei: 'Reglamento General a la LOEI — Alerta Temprana',
        accion_recomendada: 'Citación urgente a Inspección General y derivación preventiva al DECE.',
      });
    } else if (applies10 && estado_normativo_general === 'ALERTA_PREVENTIVA') {
      alertas.push({
        codigo: 'ALERTA_PREVENTIVA_5',
        nivel: 'MEDIA',
        titulo: `Alerta preventiva (≥ ${config.alerta_preventiva_pct}%)`,
        detalle: `Acumula ${maxPct}% en ${worstAsig?.nombre}.`,
        articulo_loei: 'Reglamento General a la LOEI — Arts. 170–171',
        accion_recomendada: 'Notificar al Docente Tutor y contactar al representante legal.',
      });
    }

    if (fugasSinNotif > 0) {
      alertas.push({
        codigo: 'FUGA_SIN_NOTIFICAR',
        nivel: 'CRITICA',
        titulo: `${fugasSinNotif} fuga(s) sin notificar al representante`,
        detalle: 'Abandono sin autorización pendiente de comunicación inmediata al representante legal.',
        articulo_loei: 'Reglamento General a la LOEI, Art. 172',
        accion_recomendada: 'Notificar de inmediato por teléfono/WhatsApp y registrar constancia.',
      });
    }

    if (t.fugas >= 2) {
      alertas.push({
        codigo: 'FUGAS_REITERADAS',
        nivel: 'ALTA',
        titulo: `Reincidencia en fugas (${t.fugas} eventos)`,
        detalle: 'Cómputo automático como falta injustificada + conflicto de convivencia escolar.',
        articulo_loei: 'Reglamento General a la LOEI, Art. 172 y Código de Convivencia',
        accion_recomendada: 'Suscribir Acta de Compromiso en Inspección General y derivar al DECE.',
      });
    }

    if (t.faltas_justificadas >= (config.faltas_justificadas_alerta_dece ?? 5)) {
      alertas.push({
        codigo: 'INASISTENCIA_RECURRENTE_ART171',
        nivel: 'MEDIA',
        titulo: `Inasistencia recurrente justificada (${t.faltas_justificadas} FJ)`,
        detalle: 'Requiere medidas de apoyo psicopedagógico y tutorías académicas.',
        articulo_loei: 'Reglamento General a la LOEI, Art. 171',
        accion_recomendada: 'Activar acompañamiento DECE y plan de nivelación.',
      });
    }

    if (t.atrasos >= (config.atrasos_citacion ?? 5)) {
      alertas.push({
        codigo: 'ATRASOS_CITACION',
        nivel: 'ALTA',
        titulo: `Reincidencia de atrasos (${t.atrasos} atrasos — ${t.minutos_atraso_total} min)`,
        detalle: `Supera el umbral institucional de ${config.atrasos_citacion} atrasos.`,
        articulo_loei: 'Art. 46 Reglamento LOEI y Código de Convivencia',
        accion_recomendada: 'Convocar al representante y suscribir Acta de Compromiso.',
      });
    } else if (t.atrasos >= (config.atrasos_alerta ?? 3)) {
      alertas.push({
        codigo: 'ATRASOS_ALERTA',
        nivel: 'MEDIA',
        titulo: `Alerta preventiva de puntualidad (${t.atrasos} atrasos)`,
        detalle: `Acumula ${t.minutos_atraso_total} minutos de retraso.`,
        articulo_loei: 'Código de Convivencia Institucional',
        accion_recomendada: 'Diálogo formativo con Docente Tutor.',
      });
    }

    resultMap.set(st.id, {
      totales: t,
      porcentaje_asistencia_efectiva: pctAsistencia,
      max_pct_injustificadas_asignatura: maxPct,
      asignatura_mayor_riesgo: worstAsig,
      estado_normativo_general,
      fugas_sin_notificar: fugasSinNotif,
      total_alertas: alertas.length,
      alerta_principal: alertas[0] || null,
      alertas,
    });
  }

  return resultMap;
}

function computeConsecutiveUnjustifiedDays(records) {
  const dateMap = new Map();
  for (const r of records) {
    const prev = dateMap.get(r.fecha);
    const isUnjust = r.estado === 'FI' || r.estado === 'FG';
    if (!prev || isUnjust) dateMap.set(r.fecha, isUnjust);
  }
  const sortedDates = Array.from(dateMap.keys()).sort((a, b) => (a < b ? 1 : -1));
  let consecutive = 0;
  for (const d of sortedDates) {
    if (dateMap.get(d)) consecutive += 1;
    else break;
  }
  return consecutive;
}

function computeStudentNormativeMetrics(db, estudianteId, trimestre = null) {
  const config = getConfig(db);
  const estudiante = db
    .prepare(`
      SELECT e.*, c.nivel, c.grado, c.especialidad, c.paralelo, c.jornada
      FROM estudiantes e
      JOIN cursos c ON c.id = e.curso_id
      WHERE e.id = ?
    `)
    .get(estudianteId);

  if (!estudiante) return null;

  const appliesTenPercentRule = appliesTenPercentLevel(estudiante.nivel);

  const asignaturas = db
    .prepare(`
      SELECT a.*, u.nombre as docente_nombre
      FROM asignaturas a
      LEFT JOIN usuarios u ON u.id = a.docente_id
      WHERE a.curso_id = ? AND a.activo = 1
      ORDER BY a.nombre
    `)
    .all(estudiante.curso_id);

  const params = [estudianteId];
  let whereTrim = '';
  if (trimestre && [1, 2, 3].includes(Number(trimestre))) {
    whereTrim = ' AND trimestre = ?';
    params.push(Number(trimestre));
  }

  const registros = db
    .prepare(`
      SELECT id, asignatura_id, fecha, trimestre, hora_clase, estado, minutos_atraso, notificado_representante
      FROM asistencias
      WHERE estudiante_id = ? ${whereTrim}
      ORDER BY fecha DESC, hora_clase ASC
    `)
    .all(...params);

  const totales = {
    total_registros: registros.length,
    asistencias: 0,
    atrasos: 0,
    minutos_atraso_total: 0,
    faltas_injustificadas: 0,
    faltas_justificadas: 0,
    fugas: 0,
    permisos: 0,
    total_injustificadas_computables: 0,
  };

  const subjMap = new Map();
  for (const a of asignaturas) {
    subjMap.set(a.id, {
      asignatura_id: a.id,
      codigo: a.codigo,
      nombre: a.nombre,
      docente_nombre: a.docente_nombre || 'Sin asignar',
      horas_semanales: a.horas_semanales,
      horas_anuales_planificadas: a.horas_anuales_planificadas,
      registradas: 0,
      asistencias: 0,
      atrasos: 0,
      faltas_injustificadas: 0,
      faltas_justificadas: 0,
      fugas: 0,
      injustificadas_computables: 0,
      porcentaje_injustificadas: 0,
      horas_limite_10pct: Math.floor(a.horas_anuales_planificadas * (config.limite_reprobacion_pct / 100)),
      horas_restantes_antes_limite: 0,
      estado_10pct: 'NORMAL',
    });
  }

  for (const r of registros) {
    if (r.estado === 'A') totales.asistencias += 1;
    else if (r.estado === 'AT') {
      totales.atrasos += 1;
      totales.minutos_atraso_total += Number(r.minutos_atraso || 0);
    } else if (r.estado === 'FI') {
      totales.faltas_injustificadas += 1;
      totales.total_injustificadas_computables += 1;
    } else if (r.estado === 'FJ') totales.faltas_justificadas += 1;
    else if (r.estado === 'FG') {
      totales.fugas += 1;
      totales.total_injustificadas_computables += 1;
    } else if (r.estado === 'PE') totales.permisos += 1;

    if (r.asignatura_id && subjMap.has(r.asignatura_id)) {
      const s = subjMap.get(r.asignatura_id);
      s.registradas += 1;
      if (r.estado === 'A') s.asistencias += 1;
      else if (r.estado === 'AT') s.atrasos += 1;
      else if (r.estado === 'FI') {
        s.faltas_injustificadas += 1;
        s.injustificadas_computables += 1;
      } else if (r.estado === 'FJ') s.faltas_justificadas += 1;
      else if (r.estado === 'FG') {
        s.fugas += 1;
        s.injustificadas_computables += 1;
      }
    }
  }

  const por_asignatura = [];
  let maxPctAsignatura = 0;
  let asignaturaMayorRiesgo = null;

  for (const s of subjMap.values()) {
    const denom = Math.max(1, Number(s.horas_anuales_planificadas));
    const pct = Number(((s.injustificadas_computables / denom) * 100).toFixed(2));
    s.porcentaje_injustificadas = pct;
    const maxHorasAllowed = Math.floor(denom * (config.limite_reprobacion_pct / 100));
    s.horas_limite_10pct = maxHorasAllowed;
    s.horas_restantes_antes_limite = Math.max(0, maxHorasAllowed - s.injustificadas_computables);
    s.estado_10pct = appliesTenPercentRule ? classifyTenPercentStatus(pct, config) : 'NORMAL';
    if (pct > maxPctAsignatura) {
      maxPctAsignatura = pct;
      asignaturaMayorRiesgo = s;
    }
    por_asignatura.push(s);
  }

  const totalHorasPlanificadasAnio =
    asignaturas.reduce((acc, a) => acc + Number(a.horas_anuales_planificadas || 0), 0) ||
    Number(config.dias_laborables_anio || 200);

  const porcentaje_asistencia_efectiva =
    totales.total_registros > 0
      ? Number((((totales.asistencias + totales.atrasos + totales.permisos) / totales.total_registros) * 100).toFixed(1))
      : 100;

  const porcentaje_injustificadas_global = Number(
    ((totales.total_injustificadas_computables / totalHorasPlanificadasAnio) * 100).toFixed(2)
  );

  const faltas_consecutivas = computeConsecutiveUnjustifiedDays(registros);
  const fugasSinNotificar = db
    .prepare('SELECT COUNT(*) as total FROM incidentes_fuga WHERE estudiante_id = ? AND notificado_representante = 0')
    .get(estudianteId).total;

  const alertas = [];
  if (appliesTenPercentRule) {
    const reprobadas = por_asignatura.filter((s) => s.estado_10pct === 'REPROBACION_10PCT');
    const criticas = por_asignatura.filter((s) => s.estado_10pct === 'RIESGO_CRITICO');
    const preventivas = por_asignatura.filter((s) => s.estado_10pct === 'ALERTA_PREVENTIVA');

    if (reprobadas.length > 0) {
      alertas.push({
        codigo: 'LIMITE_10_EXCEDIDO',
        nivel: 'CRITICA',
        titulo: `Excede el ${config.limite_reprobacion_pct}% de faltas injustificadas`,
        detalle: `Supera el límite en: ${reprobadas.map((s) => `${s.nombre} (${s.porcentaje_injustificadas}%)`).join(', ')}. Riesgo normativo de reprobación.`,
        articulo_loei: 'Reglamento General a la LOEI (Límite 10% EGB Superior y Bachillerato)',
        accion_recomendada: 'Emitir Informe Técnico para Junta de Curso/Rectorado, citar al representante y derivar al DECE.',
      });
    } else if (criticas.length > 0) {
      alertas.push({
        codigo: 'RIESGO_CRITICO_10',
        nivel: 'ALTA',
        titulo: `Riesgo crítico de alcanzar el ${config.limite_reprobacion_pct}%`,
        detalle: `Acumula entre ${config.alerta_critica_pct}% y ${config.limite_reprobacion_pct}% en: ${criticas.map((s) => `${s.nombre} (${s.porcentaje_injustificadas}%)`).join(', ')}.`,
        articulo_loei: 'Reglamento General a la LOEI — Alerta Temprana de Reprobación',
        accion_recomendada: 'Citar urgentemente al representante legal a Inspección General y activar seguimiento DECE.',
      });
    } else if (preventivas.length > 0) {
      alertas.push({
        codigo: 'ALERTA_PREVENTIVA_5',
        nivel: 'MEDIA',
        titulo: `Alerta preventiva de inasistencias (≥ ${config.alerta_preventiva_pct}%)`,
        detalle: `Seguimiento preventivo en: ${preventivas.map((s) => `${s.nombre} (${s.porcentaje_injustificadas}%)`).join(', ')}.`,
        articulo_loei: 'Reglamento General a la LOEI — Arts. 170–171',
        accion_recomendada: 'Notificar al Docente Tutor y comunicarse con el representante legal.',
      });
    }
  }

  if (fugasSinNotificar > 0) {
    alertas.push({
      codigo: 'FUGA_SIN_NOTIFICAR',
      nivel: 'CRITICA',
      titulo: `${fugasSinNotificar} incidente(s) de fuga pendiente(s) de notificar`,
      detalle: 'El estudiante abandonó clase o el plantel sin autorización y aún no consta la notificación obligatoria al representante.',
      articulo_loei: 'Reglamento General a la LOEI, Art. 172 (Prohibición de ausencia)',
      accion_recomendada: 'Contactar de inmediato al representante legal y registrar el reporte en Inspección.',
    });
  }

  if (totales.fugas >= 2) {
    alertas.push({
      codigo: 'FUGAS_REITERADAS',
      nivel: 'ALTA',
      titulo: `Reincidencia en fugas (${totales.fugas} eventos)`,
      detalle: 'Las fugas se computan como faltas injustificadas y configuran un conflicto escolar de convivencia.',
      articulo_loei: 'Reglamento General a la LOEI, Art. 172 y Código de Convivencia',
      accion_recomendada: 'Suscribir Acta de Compromiso en Inspección General y derivar al DECE.',
    });
  }

  if (faltas_consecutivas >= 2) {
    alertas.push({
      codigo: 'INASISTENCIA_CONSECUTIVA',
      nivel: 'ALTA',
      titulo: `${faltas_consecutivas} días consecutivos con faltas injustificadas`,
      detalle: 'Requiere notificación inmediata al representante legal y verificación de posible abandono escolar.',
      articulo_loei: 'Reglamento General a la LOEI, Art. 171',
      accion_recomendada: 'Enviar notificación formal al representante; si supera 2 días continuos, justificación solo ante Inspector General.',
    });
  }

  if (totales.faltas_justificadas >= (config.faltas_justificadas_alerta_dece ?? 5)) {
    alertas.push({
      codigo: 'INASISTENCIA_RECURRENTE_ART171',
      nivel: 'MEDIA',
      titulo: `Inasistencias justificadas recurrentes (${totales.faltas_justificadas})`,
      detalle: 'Aun estando justificadas, las ausencias reiteradas requieren apoyo psicopedagógico y tutorías académicas.',
      articulo_loei: 'Reglamento General a la LOEI, Art. 171 (Inasistencia recurrente)',
      accion_recomendada: 'Solicitar acompañamiento del DECE y plan de tutorías de nivelación.',
    });
  }

  if (totales.atrasos >= (config.atrasos_citacion ?? 5)) {
    alertas.push({
      codigo: 'ATRASOS_CITACION',
      nivel: 'ALTA',
      titulo: `Reincidencia de atrasos (${totales.atrasos} atrasos — ${totales.minutos_atraso_total} min)`,
      detalle: `Supera el umbral institucional de ${config.atrasos_citacion} atrasos para citación de Inspección General.`,
      articulo_loei: 'Art. 46 Reglamento LOEI y Código de Convivencia Institucional',
      accion_recomendada: 'Convocar al representante legal y suscribir Acta de Compromiso de puntualidad.',
    });
  } else if (totales.atrasos >= (config.atrasos_alerta ?? 3)) {
    alertas.push({
      codigo: 'ATRASOS_ALERTA',
      nivel: 'MEDIA',
      titulo: `Alerta preventiva de puntualidad (${totales.atrasos} atrasos)`,
      detalle: `Ha acumulado ${totales.atrasos} atrasos (${totales.minutos_atraso_total} min acumulados).`,
      articulo_loei: 'Código de Convivencia Institucional — Puntualidad',
      accion_recomendada: 'Diálogo formativo con Docente Tutor y aviso preventivo al representante.',
    });
  }

  return {
    estudiante_id: estudianteId,
    aplica_regla_10pct: appliesTenPercentRule,
    totales,
    porcentaje_asistencia_efectiva,
    porcentaje_injustificadas_global,
    max_pct_injustificadas_asignatura: maxPctAsignatura,
    asignatura_mayor_riesgo: asignaturaMayorRiesgo
      ? {
          id: asignaturaMayorRiesgo.asignatura_id,
          nombre: asignaturaMayorRiesgo.nombre,
          porcentaje: asignaturaMayorRiesgo.porcentaje_injustificadas,
          injustificadas: asignaturaMayorRiesgo.injustificadas_computables,
          horas_anuales: asignaturaMayorRiesgo.horas_anuales_planificadas,
        }
      : null,
    estado_normativo_general: appliesTenPercentRule ? classifyTenPercentStatus(maxPctAsignatura, config) : 'NORMAL',
    faltas_consecutivas,
    fugas_sin_notificar: fugasSinNotificar,
    por_asignatura,
    alertas,
  };
}

module.exports = {
  getConfig,
  countBusinessDaysInclusive,
  countBusinessDaysElapsed,
  determineTrimestre,
  evaluateJustificationRule,
  classifyTenPercentStatus,
  computeBatchStudentMetrics,
  computeStudentNormativeMetrics,
};
