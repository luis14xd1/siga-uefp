const express = require('express');
const { getDb } = require('../db');
const { requireAuth, requireRoles } = require('../auth');
const { getDefaultSubjectsForCourse } = require('../seed');
const { broadcast } = require('../realtime');
const { mirrorTableRows } = require('../cloudSync');

const router = express.Router();

router.get('/', requireAuth, (req, res) => {
  const db = getDb();
  const cursos = db
    .prepare(`
      SELECT c.*, u.nombre as tutor_nombre, ui.nombre as inspector_nombre,
        (SELECT COUNT(*) FROM estudiantes e WHERE e.curso_id = c.id AND e.estado = 'ACTIVO') as total_estudiantes
      FROM cursos c
      LEFT JOIN usuarios u ON u.id = c.tutor_id
      LEFT JOIN usuarios ui ON ui.id = c.inspector_id
      WHERE c.activo = 1
      ORDER BY
        CASE c.jornada WHEN 'Matutina' THEN 1 ELSE 2 END,
        CASE c.nivel WHEN 'EGB_ELEMENTAL' THEN 1 WHEN 'EGB_MEDIA' THEN 2 WHEN 'EGB_SUPERIOR' THEN 3 WHEN 'BGU' THEN 4 ELSE 5 END,
        c.grado, c.especialidad, c.paralelo
    `)
    .all();

  const asignaturas = db
    .prepare(`
      SELECT a.*, u.nombre as docente_nombre
      FROM asignaturas a
      LEFT JOIN usuarios u ON u.id = a.docente_id
      WHERE a.activo = 1
      ORDER BY a.nombre
    `)
    .all();

  const byCurso = new Map();
  for (const a of asignaturas) {
    if (!byCurso.has(a.curso_id)) byCurso.set(a.curso_id, []);
    byCurso.get(a.curso_id).push(a);
  }

  const result = cursos.map((c) => ({
    ...c,
    asignaturas: byCurso.get(c.id) || [],
  }));

  res.json({ cursos: result });
});

router.post('/', requireAuth, requireRoles('ADMINISTRADOR', 'RECTOR', 'VICERRECTOR', 'INSPECTOR_GENERAL', 'SUBINSPECTOR_GENERAL'), (req, res) => {
  const { nivel, grado, especialidad, paralelo, jornada, tutor_id } = req.body || {};
  if (!nivel || !grado || !paralelo || !jornada) {
    return res.status(400).json({ error: 'Nivel, grado, paralelo y jornada son obligatorios.' });
  }
  if (!['Matutina', 'Vespertina'].includes(jornada)) {
    return res.status(400).json({ error: 'La institución opera únicamente en jornadas Matutina y Vespertina.' });
  }
  const db = getDb();
  const config = db.prepare('SELECT anio_lectivo FROM institucion_config WHERE id = 1').get();
  const esp = (especialidad || 'Educación General Básica').trim();

  try {
    const info = db
      .prepare(`
        INSERT INTO cursos (nivel, grado, especialidad, paralelo, jornada, tutor_id, anio_lectivo)
        VALUES (?, ?, ?, ?, ?, ?, ?)
      `)
      .run(
        nivel,
        grado.trim(),
        esp,
        paralelo.trim().toUpperCase(),
        jornada,
        tutor_id || null,
        config.anio_lectivo
      );

    const baseSubjects = getDefaultSubjectsForCourse(nivel, esp);
    const insertAsig = db.prepare(`
      INSERT INTO asignaturas (curso_id, codigo, nombre, docente_id, horas_semanales, horas_anuales_planificadas)
      VALUES (?, ?, ?, ?, ?, ?)
    `);
    const createdAsigs = [];
    for (const [cod, nom, hs, ha] of baseSubjects) {
      const aid = insertAsig.run(info.lastInsertRowid, cod, nom, tutor_id || null, hs, ha).lastInsertRowid;
      createdAsigs.push(db.prepare('SELECT * FROM asignaturas WHERE id = ?').get(aid));
    }

    const curso = db.prepare('SELECT * FROM cursos WHERE id = ?').get(info.lastInsertRowid);
    broadcast('cursos:created', { mensaje: `Nuevo curso creado: ${curso.grado} ${curso.especialidad} "${curso.paralelo}" (${curso.jornada})` });
    mirrorTableRows('cursos', [curso]).then(() => mirrorTableRows('asignaturas', createdAsigs)).catch(() => {});
    res.status(201).json({ curso });
  } catch {
    res.status(400).json({ error: 'Ya existe un curso con esos mismos datos en el año lectivo actual.' });
  }
});

module.exports = router;
