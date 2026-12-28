const express = require('express');
const { getDb, generateCode } = require('../db');
const { requireAuth } = require('../auth');
const { evaluateJustificationRule, getConfig } = require('../normativa');
const { broadcast } = require('../realtime');
const { mirrorTableRows } = require('../cloudSync');

const router = express.Router();

router.post('/evaluar', requireAuth, (req, res) => {
  const db = getDb();
  const config = getConfig(db);
  const { fecha_inicio, fecha_fin, fecha_retorno, fecha_solicitud } = req.body || {};
  const evalResult = evaluateJustificationRule({
    fecha_inicio,
    fecha_fin: fecha_fin || fecha_inicio,
    fecha_retorno: fecha_retorno || fecha_fin || fecha_inicio,
    fecha_solicitud: fecha_solicitud || new Date().toISOString().slice(0, 10),
    config,
  });
  res.json({ evaluacion: evalResult });
});

router.get('/', requireAuth, (req, res) => {
  const db = getDb();
  const { estado, instancia_competente, curso_id } = req.query;
  const where = [];
  const params = [];

  if (estado && estado !== 'TODOS') {
    where.push('j.estado = ?');
    params.push(estado);
  }
  if (instancia_competente && instancia_competente !== 'TODOS') {
    where.push('j.instancia_competente = ?');
    params.push(instancia_competente);
  }
  if (curso_id) {
    where.push('j.curso_id = ?');
    params.push(Number(curso_id));
  }

  const whereSql = where.length > 0 ? `WHERE ${where.join(' AND ')}` : '';
  const justificaciones = db
    .prepare(`
      SELECT j.*,
        e.apellidos, e.nombres, e.cedula, e.representante_telefono,
        c.grado, c.especialidad, c.paralelo, c.jornada,
        u1.nombre as registrado_por_nombre, u1.cargo as registrado_por_cargo, u1.rol as registrado_por_rol,
        u2.nombre as revisado_por_nombre, u2.cargo as revisado_por_cargo, u2.rol as revisado_por_rol
      FROM justificaciones j
      JOIN estudiantes e ON e.id = j.estudiante_id
      JOIN cursos c ON c.id = j.curso_id
      LEFT JOIN usuarios u1 ON u1.id = j.registrado_por
      LEFT JOIN usuarios u2 ON u2.id = j.revisado_por
      ${whereSql}
      ORDER BY
        CASE j.estado WHEN 'PENDIENTE' THEN 0 ELSE 1 END,
        j.created_at DESC
      LIMIT 200
    `)
    .all(...params);

  res.json({ justificaciones });
});

router.post('/', requireAuth, (req, res) => {
  const db = getDb();
  const config = getConfig(db);
  const b = req.body || {};

  if (!b.estudiante_id || !b.fecha_inicio || !b.fecha_retorno || !b.motivo_categoria || !b.descripcion) {
    return res.status(400).json({ error: 'Complete todos los campos obligatorios de la solicitud de justificación.' });
  }

  const est = db.prepare('SELECT * FROM estudiantes WHERE id = ?').get(Number(b.estudiante_id));
  if (!est) return res.status(404).json({ error: 'Estudiante no encontrado.' });

  const fechaFin = b.fecha_fin || b.fecha_inicio;
  const fechaSolicitud = b.fecha_solicitud || new Date().toISOString().slice(0, 10);

  const rule = evaluateJustificationRule({
    fecha_inicio: b.fecha_inicio,
    fecha_fin: fechaFin,
    fecha_retorno: b.fecha_retorno,
    fecha_solicitud: fechaSolicitud,
    config,
  });

  const codigo = generateCode(db, 'JUS', 'justificaciones');
  const info = db
    .prepare(`
      INSERT INTO justificaciones (
        codigo_tramite, estudiante_id, curso_id, fecha_inicio, fecha_fin,
        dias_ausencia, fecha_retorno, fecha_solicitud, dentro_plazo_48h,
        instancia_competente, motivo_categoria, descripcion, tipo_respaldo,
        referencia_documento, representante_solicitante, estado, registrado_por
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'PENDIENTE', ?)
    `)
    .run(
      codigo,
      est.id,
      est.curso_id,
      b.fecha_inicio,
      fechaFin,
      rule.dias_ausencia,
      b.fecha_retorno,
      fechaSolicitud,
      rule.dentro_plazo_48h ? 1 : 0,
      rule.instancia_competente,
      b.motivo_categoria,
      String(b.descripcion).trim(),
      b.tipo_respaldo || 'Oficio del Representante Legal',
      b.referencia_documento || '',
      b.representante_solicitante || est.representante_nombre,
      req.user.id
    );

  const created = db.prepare('SELECT * FROM justificaciones WHERE id = ?').get(info.lastInsertRowid);
  broadcast('justificacion:created', { mensaje: `Nueva solicitud de justificación ${codigo} (${est.apellidos} ${est.nombres})` });
  mirrorTableRows('justificaciones', [created]).catch(() => {});
  res.status(201).json({ justificacion: created, evaluacion: rule });
});

router.patch('/:id/resolver', requireAuth, (req, res) => {
  const db = getDb();
  const id = Number(req.params.id);
  const { estado, observacion_revision } = req.body || {};

  if (!['APROBADA', 'RECHAZADA'].includes(estado)) {
    return res.status(400).json({ error: 'Estado de resolución inválido (APROBADA o RECHAZADA).' });
  }

  const just = db.prepare('SELECT * FROM justificaciones WHERE id = ?').get(id);
  if (!just) return res.status(404).json({ error: 'Trámite de justificación no encontrado.' });

  const INSPECTION_AUTHORITIES = ['ADMINISTRADOR', 'RECTOR', 'VICERRECTOR', 'INSPECTOR_GENERAL', 'SUBINSPECTOR_GENERAL'];

  if (
    just.instancia_competente === 'INSPECTOR_GENERAL' &&
    !INSPECTION_AUTHORITIES.includes(req.user.rol)
  ) {
    return res.status(403).json({
      error:
        'Conforme al Art. 46 y Art. 171 del Reglamento General a la LOEI, las inasistencias mayores a 2 días continuos solo pueden ser resueltas por el Inspector General, Subinspector General o el Rector/a.',
    });
  }

  if (
    just.dentro_plazo_48h === 0 &&
    estado === 'APROBADA' &&
    !INSPECTION_AUTHORITIES.includes(req.user.rol)
  ) {
    return res.status(403).json({
      error:
        'Esta solicitud es extemporánea (supera el plazo de 48 horas tras el retorno). Solo Inspección General, Subinspección General o Rectorado puede autorizar una excepción motivada.',
    });
  }

  let registrosActualizados = 0;

  db.exec('BEGIN TRANSACTION;');
  try {
    db.prepare(`
      UPDATE justificaciones
      SET estado = ?, revisado_por = ?, fecha_revision = datetime('now', 'localtime'), observacion_revision = ?
      WHERE id = ?
    `).run(estado, req.user.id, String(observacion_revision || '').trim(), id);

    if (estado === 'APROBADA') {
      const upd = db
        .prepare(`
          UPDATE asistencias
          SET estado = 'FJ',
              justificacion_id = ?,
              observacion = CASE
                WHEN observacion = '' THEN 'Justificada (' || ? || ')'
                ELSE observacion || ' | Justificada (' || ? || ')'
              END,
              updated_at = datetime('now', 'localtime')
          WHERE estudiante_id = ?
            AND fecha >= ?
            AND fecha <= ?
            AND estado = 'FI'
        `)
        .run(id, just.codigo_tramite, just.codigo_tramite, just.estudiante_id, just.fecha_inicio, just.fecha_fin);
      registrosActualizados = Number(upd.changes || 0);
    }

    db.exec('COMMIT;');
  } catch (err) {
    db.exec('ROLLBACK;');
    return res.status(500).json({ error: 'Error al resolver justificación: ' + err.message });
  }

  const updated = db.prepare('SELECT * FROM justificaciones WHERE id = ?').get(id);
  broadcast('justificacion:resolved', { mensaje: `Justificación ${updated.codigo_tramite} ${estado} por ${req.user.nombre}` });
  mirrorTableRows('justificaciones', [updated]).catch(() => {});
  if (estado === 'APROBADA' && registrosActualizados > 0) {
    const convertedAsist = db.prepare('SELECT * FROM asistencias WHERE justificacion_id = ?').all(id);
    if (convertedAsist.length > 0) {
      mirrorTableRows('asistencias', convertedAsist).catch(() => {});
    }
  }

  res.json({
    justificacion: updated,
    registros_asistencia_convertidos_a_FJ: registrosActualizados,
  });
});

module.exports = router;
