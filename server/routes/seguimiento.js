const express = require('express');
const { getDb, generateCode } = require('../db');
const { requireAuth } = require('../auth');
const { broadcast } = require('../realtime');
const { mirrorTableRows } = require('../cloudSync');

const router = express.Router();

// --- ACTAS DE COMPROMISO ---
router.get('/actas', requireAuth, (req, res) => {
  const db = getDb();
  const actas = db
    .prepare(`
      SELECT a.*,
        e.apellidos, e.nombres, e.cedula, e.representante_nombre, e.representante_cedula, e.representante_telefono,
        c.grado, c.especialidad, c.paralelo, c.jornada,
        u.nombre as emitido_por_nombre
      FROM actas_compromiso a
      JOIN estudiantes e ON e.id = a.estudiante_id
      JOIN cursos c ON c.id = a.curso_id
      LEFT JOIN usuarios u ON u.id = a.emitido_por
      ORDER BY a.fecha DESC, a.id DESC
      LIMIT 200
    `)
    .all();
  res.json({ actas });
});

router.post('/actas', requireAuth, (req, res) => {
  const db = getDb();
  const b = req.body || {};
  if (!b.estudiante_id || !b.motivo || !b.antecedentes || !b.compromisos_estudiante || !b.compromisos_representante) {
    return res.status(400).json({ error: 'Complete los antecedentes y compromisos del acta.' });
  }
  const est = db.prepare('SELECT * FROM estudiantes WHERE id = ?').get(Number(b.estudiante_id));
  if (!est) return res.status(404).json({ error: 'Estudiante no encontrado.' });

  const codigo = generateCode(db, 'ACT', 'actas_compromiso');
  const fecha = b.fecha || new Date().toISOString().slice(0, 10);
  const info = db
    .prepare(`
      INSERT INTO actas_compromiso (
        codigo, estudiante_id, curso_id, fecha, motivo, antecedentes,
        compromisos_estudiante, compromisos_representante, seguimiento_institucional,
        firmado_representante, firmado_estudiante, emitido_por, estado
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'VIGENTE')
    `)
    .run(
      codigo,
      est.id,
      est.curso_id,
      fecha,
      b.motivo,
      b.antecedentes,
      b.compromisos_estudiante,
      b.compromisos_representante,
      b.seguimiento_institucional || 'Seguimiento semanal por Docente Tutor e Inspección General.',
      b.firmado_representante ? 1 : 0,
      b.firmado_estudiante ? 1 : 0,
      req.user.id
    );
  const created = db.prepare('SELECT * FROM actas_compromiso WHERE id = ?').get(info.lastInsertRowid);
  broadcast('seguimiento:acta', { mensaje: `Acta de Compromiso ${codigo} emitida para ${est.apellidos} ${est.nombres}` });
  mirrorTableRows('actas_compromiso', [created]).catch(() => {});
  res.status(201).json({ acta: created });
});

router.patch('/actas/:id', requireAuth, (req, res) => {
  const db = getDb();
  const id = Number(req.params.id);
  const { estado, firmado_representante, firmado_estudiante } = req.body || {};
  const existing = db.prepare('SELECT * FROM actas_compromiso WHERE id = ?').get(id);
  if (!existing) return res.status(404).json({ error: 'Acta no encontrada.' });

  db.prepare(`
    UPDATE actas_compromiso
    SET estado = ?, firmado_representante = ?, firmado_estudiante = ?
    WHERE id = ?
  `).run(
    estado || existing.estado,
    firmado_representante !== undefined ? (firmado_representante ? 1 : 0) : existing.firmado_representante,
    firmado_estudiante !== undefined ? (firmado_estudiante ? 1 : 0) : existing.firmado_estudiante,
    id
  );
  const updated = db.prepare('SELECT * FROM actas_compromiso WHERE id = ?').get(id);
  broadcast('seguimiento:acta', { mensaje: `Acta ${updated.codigo} actualizada.` });
  mirrorTableRows('actas_compromiso', [updated]).catch(() => {});
  res.json({ acta: updated });
});

// --- DERIVACIONES AL DECE ---
router.get('/dece', requireAuth, (req, res) => {
  const db = getDb();
  const derivaciones = db
    .prepare(`
      SELECT d.*,
        e.apellidos, e.nombres, e.cedula, e.representante_nombre, e.representante_telefono,
        c.grado, c.especialidad, c.paralelo, c.jornada,
        u1.nombre as derivado_por_nombre,
        u2.nombre as asignado_a_nombre
      FROM derivaciones_dece d
      JOIN estudiantes e ON e.id = d.estudiante_id
      JOIN cursos c ON c.id = d.curso_id
      LEFT JOIN usuarios u1 ON u1.id = d.derivado_por
      LEFT JOIN usuarios u2 ON u2.id = d.asignado_a
      ORDER BY
        CASE d.urgencia WHEN 'URGENTE' THEN 0 WHEN 'ALTA' THEN 1 ELSE 2 END,
        d.fecha_derivacion DESC
      LIMIT 200
    `)
    .all();
  res.json({ derivaciones });
});

router.post('/dece', requireAuth, (req, res) => {
  const db = getDb();
  const b = req.body || {};
  if (!b.estudiante_id || !b.motivo || !b.descripcion) {
    return res.status(400).json({ error: 'Complete el estudiante, motivo y descripción de la derivación al DECE.' });
  }
  const est = db.prepare('SELECT * FROM estudiantes WHERE id = ?').get(Number(b.estudiante_id));
  if (!est) return res.status(404).json({ error: 'Estudiante no encontrado.' });

  const deceUser = db.prepare("SELECT id FROM usuarios WHERE rol = 'DECE' AND activo = 1 LIMIT 1").get();
  const codigo = generateCode(db, 'DECE', 'derivaciones_dece');
  const fecha = b.fecha_derivacion || new Date().toISOString().slice(0, 10);

  const info = db
    .prepare(`
      INSERT INTO derivaciones_dece (
        codigo, estudiante_id, curso_id, fecha_derivacion, motivo, urgencia,
        descripcion, derivado_por, asignado_a, estado, acciones_realizadas,
        requiere_visita_domiciliaria, fecha_ultimo_seguimiento
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 'PENDIENTE', ?, ?, ?)
    `)
    .run(
      codigo,
      est.id,
      est.curso_id,
      fecha,
      b.motivo,
      b.urgencia || 'ALTA',
      b.descripcion,
      req.user.id,
      b.asignado_a || (deceUser ? deceUser.id : null),
      b.acciones_realizadas || '',
      b.requiere_visita_domiciliaria ? 1 : 0,
      fecha
    );

  const created = db.prepare('SELECT * FROM derivaciones_dece WHERE id = ?').get(info.lastInsertRowid);
  broadcast('seguimiento:dece', { mensaje: `Derivación DECE ${codigo} creada (${est.apellidos} ${est.nombres})` });
  mirrorTableRows('derivaciones_dece', [created]).catch(() => {});
  res.status(201).json({ derivacion: created });
});

router.patch('/dece/:id', requireAuth, (req, res) => {
  const db = getDb();
  const id = Number(req.params.id);
  const b = req.body || {};
  const existing = db.prepare('SELECT * FROM derivaciones_dece WHERE id = ?').get(id);
  if (!existing) return res.status(404).json({ error: 'Derivación DECE no encontrada.' });

  const today = new Date().toISOString().slice(0, 10);
  db.prepare(`
    UPDATE derivaciones_dece
    SET estado = ?, acciones_realizadas = ?, requiere_visita_domiciliaria = ?, fecha_ultimo_seguimiento = ?
    WHERE id = ?
  `).run(
    b.estado || existing.estado,
    b.acciones_realizadas !== undefined ? b.acciones_realizadas : existing.acciones_realizadas,
    b.requiere_visita_domiciliaria !== undefined
      ? (b.requiere_visita_domiciliaria ? 1 : 0)
      : existing.requiere_visita_domiciliaria,
    today,
    id
  );
  const updated = db.prepare('SELECT * FROM derivaciones_dece WHERE id = ?').get(id);
  broadcast('seguimiento:dece', { mensaje: `Seguimiento DECE ${updated.codigo} actualizado.` });
  mirrorTableRows('derivaciones_dece', [updated]).catch(() => {});
  res.json({ derivacion: updated });
});

// --- NOTIFICACIONES A REPRESENTANTES LEGALES ---
router.get('/notificaciones', requireAuth, (req, res) => {
  const db = getDb();
  const notificaciones = db
    .prepare(`
      SELECT n.*,
        e.apellidos, e.nombres, e.cedula, e.representante_nombre, e.representante_telefono,
        c.grado, c.paralelo, c.jornada,
        u.nombre as enviado_por_nombre
      FROM notificaciones_representante n
      JOIN estudiantes e ON e.id = n.estudiante_id
      JOIN cursos c ON c.id = n.curso_id
      LEFT JOIN usuarios u ON u.id = n.enviado_por
      ORDER BY n.fecha_envio DESC, n.id DESC
      LIMIT 150
    `)
    .all();
  res.json({ notificaciones });
});

router.post('/notificaciones', requireAuth, (req, res) => {
  const db = getDb();
  const b = req.body || {};
  if (!b.estudiante_id || !b.tipo || !b.asunto || !b.mensaje) {
    return res.status(400).json({ error: 'Complete todos los campos de la notificación.' });
  }
  const est = db.prepare('SELECT * FROM estudiantes WHERE id = ?').get(Number(b.estudiante_id));
  if (!est) return res.status(404).json({ error: 'Estudiante no encontrado.' });

  const codigo = generateCode(db, 'NOT', 'notificaciones_representante');
  const fechaEnvio = new Date().toISOString().slice(0, 16).replace('T', ' ');
  const info = db
    .prepare(`
      INSERT INTO notificaciones_representante (
        codigo, estudiante_id, curso_id, tipo, asunto, mensaje, medio, enviado_por, fecha_envio, acuse_recibo
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `)
    .run(
      codigo,
      est.id,
      est.curso_id,
      b.tipo,
      b.asunto,
      b.mensaje,
      b.medio || 'WHATSAPP',
      req.user.id,
      fechaEnvio,
      b.acuse_recibo ? 1 : 0
    );

  const created = db.prepare('SELECT * FROM notificaciones_representante WHERE id = ?').get(info.lastInsertRowid);
  broadcast('seguimiento:notificacion', { mensaje: `Notificación ${codigo} enviada a representante.` });
  mirrorTableRows('notificaciones_representante', [created]).catch(() => {});
  res.status(201).json({ notificacion: created });
});

module.exports = router;
