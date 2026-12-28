const express = require('express');
const ExcelJS = require('exceljs');
const { getDb } = require('../db');
const { requireAuth, requireRoles } = require('../auth');
const { getDefaultSubjectsForCourse } = require('../seed');
const { broadcast } = require('../realtime');
const { mirrorTableRows } = require('../cloudSync');

const router = express.Router();

function normalizeHeader(str) {
  return String(str || '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '_')
    .replace(/^_|_$/g, '');
}

function normalizeJornada(val) {
  const s = String(val || '').trim().toLowerCase();
  if (s.startsWith('mat')) return 'Matutina';
  if (s.startsWith('ves')) return 'Vespertina';
  if (s.startsWith('noc')) return 'NOCTURNA_NO_PERMITIDA';
  return '';
}

function inferNivel(nivelRaw, gradoRaw, espRaw) {
  const n = String(nivelRaw || '').toUpperCase().trim();
  if (['EGB_ELEMENTAL', 'EGB_MEDIA', 'EGB_SUPERIOR', 'BGU', 'BGU_TECNICO'].includes(n)) return n;
  const g = String(gradoRaw || '').toLowerCase();
  const e = String(espRaw || '').toLowerCase();
  if (g.includes('téc') || g.includes('tec') || e.includes('inform') || e.includes('contab') || e.includes('electro')) {
    return 'BGU_TECNICO';
  }
  if (g.includes('bgu') || g.includes('bach')) return 'BGU';
  if (g.includes('8') || g.includes('9') || g.includes('10')) return 'EGB_SUPERIOR';
  if (g.includes('5') || g.includes('6') || g.includes('7')) return 'EGB_MEDIA';
  return 'EGB_SUPERIOR';
}

function parseCsvText(text) {
  const clean = text.replace(/^\uFEFF/, '');
  const lines = clean.split(/\r?\n/).filter((l) => l.trim().length > 0);
  if (lines.length < 2) return [];
  const sep = lines[0].includes(';') && !lines[0].includes(',') ? ';' : ',';

  const splitLine = (line) => {
    const out = [];
    let cur = '';
    let inQuotes = false;
    for (let i = 0; i < line.length; i++) {
      const ch = line[i];
      if (ch === '"') {
        if (inQuotes && line[i + 1] === '"') {
          cur += '"';
          i++;
        } else {
          inQuotes = !inQuotes;
        }
      } else if (ch === sep && !inQuotes) {
        out.push(cur.trim());
        cur = '';
      } else {
        cur += ch;
      }
    }
    out.push(cur.trim());
    return out;
  };

  const headers = splitLine(lines[0]).map(normalizeHeader);
  const rows = [];
  for (let i = 1; i < lines.length; i++) {
    const vals = splitLine(lines[i]);
    const obj = {};
    headers.forEach((h, idx) => {
      obj[h] = vals[idx] ?? '';
    });
    rows.push({ fila: i + 1, raw: obj });
  }
  return rows;
}

async function parseUploadedSpreadsheet(filename, base64Content) {
  const buf = Buffer.from(base64Content, 'base64');
  const lower = String(filename || '').toLowerCase();

  if (lower.endsWith('.csv') || lower.endsWith('.txt')) {
    return parseCsvText(buf.toString('utf8'));
  }

  const wb = new ExcelJS.Workbook();
  await wb.xlsx.load(buf);
  const ws = wb.worksheets[0];
  if (!ws) return [];

  const headers = [];
  const rows = [];

  ws.eachRow((row, rowNumber) => {
    const values = [];
    row.eachCell({ includeEmpty: true }, (cell, colNumber) => {
      let v = cell.value;
      if (v && typeof v === 'object') {
        if (v.text) v = v.text;
        else if (v.result !== undefined) v = v.result;
        else if (v instanceof Date) v = v.toISOString().slice(0, 10);
      }
      values[colNumber - 1] = String(v ?? '').trim();
    });

    if (rowNumber === 1) {
      values.forEach((h, i) => {
        headers[i] = normalizeHeader(h);
      });
    } else {
      const hasData = values.some((v) => v && v.length > 0);
      if (!hasData) return;
      const obj = {};
      headers.forEach((h, i) => {
        if (h) obj[h] = values[i] ?? '';
      });
      rows.push({ fila: rowNumber, raw: obj });
    }
  });

  return rows;
}

function mapAndValidateRows(db, parsedRows) {
  const existingCedulas = new Set(
    db.prepare('SELECT cedula FROM estudiantes').all().map((r) => String(r.cedula).trim())
  );
  const existingCursos = new Set(
    db
      .prepare('SELECT grado, especialidad, paralelo, jornada FROM cursos WHERE activo = 1')
      .all()
      .map((c) => `${c.grado}|${c.especialidad}|${c.paralelo}|${c.jornada}`.toLowerCase())
  );

  const nuevosCursosSet = new Set();
  const seenCedulasInFile = new Set();
  const validRows = [];
  const errores = [];

  const pick = (raw, keys) => {
    for (const k of keys) {
      if (raw[k] !== undefined && String(raw[k]).trim() !== '') return String(raw[k]).trim();
    }
    return '';
  };

  for (const { fila, raw } of parsedRows) {
    const cedula = pick(raw, ['cedula', 'ci', 'identificacion', 'codigo_unico', 'cedula_estudiante']);
    const apellidos = pick(raw, ['apellidos', 'apellido', 'apellidos_estudiante']);
    const nombres = pick(raw, ['nombres', 'nombre', 'nombres_estudiante']);
    const grado = pick(raw, ['grado', 'curso', 'anio', 'curso_grado']);
    const especialidad = pick(raw, ['especialidad', 'oferta', 'figura_profesional']) || (grado.toLowerCase().includes('egb') ? 'Educación General Básica' : 'Ciencias');
    const paralelo = (pick(raw, ['paralelo', 'seccion']) || 'A').toUpperCase();
    const jornadaRaw = pick(raw, ['jornada', 'horario']);
    const jornada = normalizeJornada(jornadaRaw);
    const nivel = inferNivel(pick(raw, ['nivel', 'subnivel']), grado, especialidad);

    const representante_nombre = pick(raw, ['representante_nombre', 'representante', 'nombre_representante', 'padre_madre']);
    const representante_cedula = pick(raw, ['representante_cedula', 'cedula_representante', 'ci_representante']) || '0000000000';
    const representante_parentesco = pick(raw, ['representante_parentesco', 'parentesco']) || 'Representante Legal';
    const representante_telefono = pick(raw, ['representante_telefono', 'telefono_representante', 'telefono', 'celular', 'whatsapp']) || '0999999999';
    const representante_email = pick(raw, ['representante_email', 'correo_representante', 'email']) || '';
    const direccion = pick(raw, ['direccion', 'domicilio']) || 'Portoviejo, Manabí';
    const generoRaw = pick(raw, ['genero', 'sexo']).toUpperCase();
    const genero = generoRaw.startsWith('F') ? 'F' : generoRaw.startsWith('O') ? 'O' : 'M';
    const observaciones_medicas = pick(raw, ['observaciones_medicas', 'observacion_medica', 'salud']) || '';

    const rowErrors = [];
    if (!cedula) rowErrors.push('Falta cédula/código único');
    if (!apellidos) rowErrors.push('Faltan apellidos');
    if (!nombres) rowErrors.push('Faltan nombres');
    if (!grado) rowErrors.push('Falta curso/grado');
    if (jornada === 'NOCTURNA_NO_PERMITIDA') {
      rowErrors.push('Jornada Nocturna deshabilitada en UEFP (use Matutina o Vespertina)');
    } else if (!jornada) {
      rowErrors.push('Jornada inválida (use Matutina o Vespertina)');
    }
    if (!representante_nombre) rowErrors.push('Falta nombre del representante legal');
    if (cedula && seenCedulasInFile.has(cedula)) rowErrors.push(`Cédula duplicada en archivo (${cedula})`);

    if (rowErrors.length > 0) {
      errores.push({ fila, cedula, estudiante: `${apellidos} ${nombres}`.trim(), errores: rowErrors });
      continue;
    }

    seenCedulasInFile.add(cedula);
    const cursoKey = `${grado}|${especialidad}|${paralelo}|${jornada}`.toLowerCase();
    if (!existingCursos.has(cursoKey)) {
      nuevosCursosSet.add(`${grado} · ${especialidad} "${paralelo}" (${jornada})`);
    }

    validRows.push({
      fila,
      accion: existingCedulas.has(cedula) ? 'ACTUALIZAR' : 'NUEVO',
      cedula,
      apellidos,
      nombres,
      genero,
      nivel,
      grado,
      especialidad,
      paralelo,
      jornada,
      direccion,
      representante_nombre,
      representante_cedula,
      representante_parentesco,
      representante_telefono,
      representante_email,
      observaciones_medicas,
    });
  }

  return {
    total_filas: parsedRows.length,
    validas: validRows.length,
    con_errores: errores.length,
    nuevos: validRows.filter((r) => r.accion === 'NUEVO').length,
    actualizaciones: validRows.filter((r) => r.accion === 'ACTUALIZAR').length,
    cursos_nuevos_a_crear: Array.from(nuevosCursosSet),
    muestra: validRows.slice(0, 25),
    errores: errores.slice(0, 50),
    validRows,
  };
}

// 1. Descargar Plantilla Excel Oficial (.xlsx) lista para 2.000+ estudiantes
router.get('/plantilla', requireAuth, async (req, res) => {
  const wb = new ExcelJS.Workbook();
  wb.creator = 'SIGA-UEFP · Unidad Educativa Fiscal Portoviejo';

  const ws = wb.addWorksheet('Nomina_Estudiantes_UEFP');
  ws.columns = [
    { header: 'cedula', key: 'cedula', width: 15 },
    { header: 'apellidos', key: 'apellidos', width: 24 },
    { header: 'nombres', key: 'nombres', width: 24 },
    { header: 'genero', key: 'genero', width: 10 },
    { header: 'grado', key: 'grado', width: 18 },
    { header: 'especialidad', key: 'especialidad', width: 26 },
    { header: 'paralelo', key: 'paralelo', width: 11 },
    { header: 'jornada', key: 'jornada', width: 14 },
    { header: 'representante_nombre', key: 'representante_nombre', width: 28 },
    { header: 'representante_cedula', key: 'representante_cedula', width: 18 },
    { header: 'representante_parentesco', key: 'representante_parentesco', width: 18 },
    { header: 'representante_telefono', key: 'representante_telefono', width: 18 },
    { header: 'direccion', key: 'direccion', width: 30 },
    { header: 'observaciones_medicas', key: 'observaciones_medicas', width: 26 },
  ];

  const headerRow = ws.getRow(1);
  headerRow.eachCell((cell) => {
    cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF0F294A' } };
    cell.font = { bold: true, color: { argb: 'FFFFFFFF' }, size: 10 };
    cell.alignment = { vertical: 'middle', horizontal: 'center' };
  });
  headerRow.height = 24;

  ws.addRows([
    {
      cedula: '1355000001',
      apellidos: 'Zambrano Loor',
      nombres: 'Camila Estefanía',
      genero: 'F',
      grado: '2.º BGU',
      especialidad: 'Ciencias',
      paralelo: 'B',
      jornada: 'Matutina',
      representante_nombre: 'Rosa Elena Loor Mera',
      representante_cedula: '1309112233',
      representante_parentesco: 'Madre',
      representante_telefono: '0991234567',
      direccion: 'Cdla. Los Tamarindos, Portoviejo',
      observaciones_medicas: '',
    },
    {
      cedula: '1355000002',
      apellidos: 'Cedeño Macías',
      nombres: 'Mateo Alejandro',
      genero: 'M',
      grado: '1.º Bach. Técnico',
      especialidad: 'Informática',
      paralelo: 'B',
      jornada: 'Matutina',
      representante_nombre: 'Carlos Alberto Cedeño Vera',
      representante_cedula: '1308445566',
      representante_parentesco: 'Padre',
      representante_telefono: '0987654321',
      direccion: 'Av. Reales Tamarindos',
      observaciones_medicas: '',
    },
    {
      cedula: '1355000003',
      apellidos: 'Alcívar Ponce',
      nombres: 'Valentina Sofía',
      genero: 'F',
      grado: '9.º EGB',
      especialidad: 'Educación General Básica',
      paralelo: 'B',
      jornada: 'Vespertina',
      representante_nombre: 'Patricia Ponce Briones',
      representante_cedula: '1310778899',
      representante_parentesco: 'Madre',
      representante_telefono: '0994455667',
      direccion: 'Parroquia Andrés de Vera',
      observaciones_medicas: 'Alergia al polvo',
    },
  ]);

  const infoSheet = wb.addWorksheet('Instrucciones_UEFP');
  infoSheet.getColumn(1).width = 90;
  infoSheet.addRows([
    ['INSTRUCCIONES DE CARGA MASIVA — UNIDAD EDUCATIVA FISCAL "PORTOVIEJO" (AMIE 13H00288)'],
    [''],
    ['1. Jornadas válidas únicamente: Matutina o Vespertina (la sección Nocturna no está habilitada).'],
    ['2. Capacidad optimizada: puede cargar los ~2.000 estudiantes en un solo archivo Excel (.xlsx) o CSV.'],
    ['3. Si un curso/paralelo nuevo aparece en el Excel, el sistema lo crea automáticamente junto con su malla MINEDEC.'],
    ['4. Si una cédula ya existe en la base de datos, el sistema actualiza sus datos sin duplicar el estudiante.'],
    ['5. Especialidades soportadas: Educación General Básica, Ciencias, Bachillerato Internacional, Informática, Contabilidad, Electromecánica, etc.'],
  ]);
  infoSheet.getRow(1).font = { bold: true, size: 12, color: { argb: 'FF0F294A' } };

  res.setHeader(
    'Content-Type',
    'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'
  );
  res.setHeader('Content-Disposition', 'attachment; filename="Plantilla_Nomina_UEFP_MINEDEC.xlsx"');
  await wb.xlsx.write(res);
  res.end();
});

// 2. Previsualizar y validar Excel / CSV antes de importar (EXCLUSIVO ADMINISTRADOR)
router.post('/preview', requireAuth, requireRoles('ADMINISTRADOR'), async (req, res) => {
  try {
    const { filename, content_base64 } = req.body || {};
    if (!content_base64) {
      return res.status(400).json({ error: 'Debe adjuntar un archivo Excel (.xlsx) o CSV.' });
    }
    const parsed = await parseUploadedSpreadsheet(filename || 'archivo.xlsx', content_base64);
    if (parsed.length === 0) {
      return res.status(400).json({ error: 'El archivo está vacío o no contiene filas de datos.' });
    }
    const db = getDb();
    const result = mapAndValidateRows(db, parsed);
    const { validRows, ...previewPayload } = result;
    res.json(previewPayload);
  } catch (err) {
    res.status(400).json({ error: `No se pudo leer el archivo: ${err.message}` });
  }
});

// 3. Ejecutar carga masiva atómica (EXCLUSIVO ADMINISTRADOR)
router.post('/confirmar', requireAuth, requireRoles('ADMINISTRADOR'), async (req, res) => {
  try {
    const { filename, content_base64 } = req.body || {};
    if (!content_base64) {
      return res.status(400).json({ error: 'Archivo no recibido.' });
    }
    const t0 = Date.now();
    const parsed = await parseUploadedSpreadsheet(filename || 'archivo.xlsx', content_base64);
    const db = getDb();
    const result = mapAndValidateRows(db, parsed);

    if (result.validRows.length === 0) {
      return res.status(400).json({ error: 'No hay filas válidas para importar.', errores: result.errores });
    }

    const config = db.prepare('SELECT anio_lectivo FROM institucion_config WHERE id = 1').get();
    const findCurso = db.prepare(
      'SELECT id FROM cursos WHERE lower(grado)=lower(?) AND lower(especialidad)=lower(?) AND lower(paralelo)=lower(?) AND jornada=? AND anio_lectivo=?'
    );
    const insertCurso = db.prepare(
      'INSERT INTO cursos (nivel, grado, especialidad, paralelo, jornada, anio_lectivo) VALUES (?, ?, ?, ?, ?, ?)'
    );
    const insertAsig = db.prepare(
      'INSERT INTO asignaturas (curso_id, codigo, nombre, horas_semanales, horas_anuales_planificadas) VALUES (?, ?, ?, ?, ?)'
    );
    const upsertEst = db.prepare(`
      INSERT INTO estudiantes (
        cedula, apellidos, nombres, genero, curso_id, direccion,
        representante_nombre, representante_cedula, representante_parentesco,
        representante_telefono, representante_email, observaciones_medicas, estado
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'ACTIVO')
      ON CONFLICT(cedula) DO UPDATE SET
        apellidos = excluded.apellidos,
        nombres = excluded.nombres,
        genero = excluded.genero,
        curso_id = excluded.curso_id,
        direccion = excluded.direccion,
        representante_nombre = excluded.representante_nombre,
        representante_cedula = excluded.representante_cedula,
        representante_parentesco = excluded.representante_parentesco,
        representante_telefono = excluded.representante_telefono,
        representante_email = excluded.representante_email,
        observaciones_medicas = excluded.observaciones_medicas,
        estado = 'ACTIVO'
    `);

    const cursoCache = new Map();
    let cursosCreados = 0;

    db.exec('BEGIN TRANSACTION;');
    try {
      for (const r of result.validRows) {
        const cKey = `${r.grado}|${r.especialidad}|${r.paralelo}|${r.jornada}`.toLowerCase();
        let cursoId = cursoCache.get(cKey);
        if (!cursoId) {
          const existing = findCurso.get(r.grado, r.especialidad, r.paralelo, r.jornada, config.anio_lectivo);
          if (existing) {
            cursoId = existing.id;
          } else {
            cursoId = insertCurso.run(r.nivel, r.grado, r.especialidad, r.paralelo, r.jornada, config.anio_lectivo).lastInsertRowid;
            for (const [cod, nom, hs, ha] of getDefaultSubjectsForCourse(r.nivel, r.especialidad)) {
              insertAsig.run(cursoId, cod, nom, hs, ha);
            }
            cursosCreados += 1;
          }
          cursoCache.set(cKey, cursoId);
        }

        upsertEst.run(
          r.cedula,
          r.apellidos,
          r.nombres,
          r.genero,
          cursoId,
          r.direccion,
          r.representante_nombre,
          r.representante_cedula,
          r.representante_parentesco,
          r.representante_telefono,
          r.representante_email,
          r.observaciones_medicas
        );
      }
      db.exec('COMMIT;');
    } catch (err) {
      db.exec('ROLLBACK;');
      throw err;
    }

    const elapsedMs = Date.now() - t0;
    broadcast('estudiantes:imported', {
      mensaje: `Carga masiva completada: ${result.validRows.length} estudiantes (${result.nuevos} nuevos, ${result.actualizaciones} actualizados).`,
      por: req.user.nombre,
    });

    // Espejo asíncrono a Supabase si está activo
    const allCursos = db.prepare('SELECT * FROM cursos').all();
    const allEst = db.prepare('SELECT * FROM estudiantes').all();
    mirrorTableRows('cursos', allCursos).then(() => mirrorTableRows('estudiantes', allEst)).catch(() => {});

    res.json({
      ok: true,
      importados: result.validRows.length,
      nuevos: result.nuevos,
      actualizaciones: result.actualizaciones,
      cursos_creados: cursosCreados,
      errores_omitidos: result.con_errores,
      duracion_ms: elapsedMs,
    });
  } catch (err) {
    res.status(500).json({ error: `Error durante la carga masiva: ${err.message}` });
  }
});

module.exports = router;
