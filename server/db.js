const fs = require('node:fs');
const path = require('node:path');
const { DatabaseSync } = require('node:sqlite');

const DATA_DIR = path.join(__dirname, '..', 'data');
const DB_PATH = path.join(DATA_DIR, 'uefp_asistencia.db');

let dbInstance = null;

function getDb() {
  if (!dbInstance) {
    if (!fs.existsSync(DATA_DIR)) {
      fs.mkdirSync(DATA_DIR, { recursive: true });
    }
    dbInstance = new DatabaseSync(DB_PATH);
    dbInstance.exec('PRAGMA foreign_keys = ON;');
    dbInstance.exec('PRAGMA journal_mode = WAL;');
    dbInstance.exec('PRAGMA synchronous = NORMAL;');
    dbInstance.exec('PRAGMA temp_store = MEMORY;');
    initSchema(dbInstance);
  }
  return dbInstance;
}

function closeDb() {
  if (dbInstance) {
    dbInstance.close();
    dbInstance = null;
  }
}

function initSchema(db) {
  db.exec(`
    CREATE TABLE IF NOT EXISTS institucion_config (
      id INTEGER PRIMARY KEY CHECK (id = 1),
      nombre TEXT NOT NULL,
      codigo_amie TEXT NOT NULL,
      zona TEXT NOT NULL,
      distrito TEXT NOT NULL,
      provincia TEXT NOT NULL,
      canton TEXT NOT NULL,
      parroquia TEXT NOT NULL,
      direccion TEXT NOT NULL,
      sostenimiento TEXT NOT NULL,
      regimen TEXT NOT NULL,
      anio_lectivo TEXT NOT NULL,
      rector_nombre TEXT NOT NULL,
      vicerrector_nombre TEXT NOT NULL,
      vicerrector_vespertina_nombre TEXT NOT NULL DEFAULT '',
      inspector_general_nombre TEXT NOT NULL,
      subinspector_general_nombre TEXT NOT NULL DEFAULT 'Lcdo. Eduardo Javier Mendoza Vera',
      coordinador_dece_nombre TEXT NOT NULL,
      trimestre1_inicio TEXT NOT NULL,
      trimestre1_fin TEXT NOT NULL,
      trimestre2_inicio TEXT NOT NULL,
      trimestre2_fin TEXT NOT NULL,
      trimestre3_inicio TEXT NOT NULL,
      trimestre3_fin TEXT NOT NULL,
      limite_reprobacion_pct REAL NOT NULL DEFAULT 10.0,
      alerta_preventiva_pct REAL NOT NULL DEFAULT 5.0,
      alerta_critica_pct REAL NOT NULL DEFAULT 8.0,
      plazo_justificacion_horas INTEGER NOT NULL DEFAULT 48,
      dias_max_tutor INTEGER NOT NULL DEFAULT 2,
      atrasos_alerta INTEGER NOT NULL DEFAULT 3,
      atrasos_citacion INTEGER NOT NULL DEFAULT 5,
      faltas_justificadas_alerta_dece INTEGER NOT NULL DEFAULT 5,
      dias_laborables_anio INTEGER NOT NULL DEFAULT 200,
      escudo_data_url TEXT DEFAULT '',
      supabase_url TEXT DEFAULT '',
      supabase_anon_key TEXT DEFAULT '',
      supabase_enabled INTEGER NOT NULL DEFAULT 0,
      last_cloud_sync TEXT DEFAULT '',
      updated_at TEXT NOT NULL DEFAULT (datetime('now', 'localtime'))
    );

    -- Roles institucionales completos UEFP: Administrador, Rector, Vicerrector (Matutina/Vespertina), Inspector General, Subinspector General, Inspectores, Docentes Tutores, Docentes y Personal DECE
    CREATE TABLE IF NOT EXISTS usuarios (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      nombre TEXT NOT NULL,
      email TEXT NOT NULL UNIQUE,
      password_hash TEXT NOT NULL,
      rol TEXT NOT NULL CHECK (rol IN (
        'ADMINISTRADOR', 'RECTOR', 'VICERRECTOR', 'INSPECTOR_GENERAL', 'SUBINSPECTOR_GENERAL',
        'INSPECTOR', 'DOCENTE_TUTOR', 'DOCENTE', 'DECE'
      )),
      cedula TEXT NOT NULL UNIQUE,
      cargo TEXT NOT NULL,
      jornada_asignada TEXT NOT NULL DEFAULT 'Ambas' CHECK (jornada_asignada IN ('Matutina', 'Vespertina', 'Ambas')),
      telefono TEXT DEFAULT '',
      activo INTEGER NOT NULL DEFAULT 1,
      created_at TEXT NOT NULL DEFAULT (datetime('now', 'localtime'))
    );

    CREATE TABLE IF NOT EXISTS cursos (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      nivel TEXT NOT NULL CHECK (nivel IN ('EGB_ELEMENTAL', 'EGB_MEDIA', 'EGB_SUPERIOR', 'BGU', 'BGU_TECNICO')),
      grado TEXT NOT NULL,
      especialidad TEXT NOT NULL DEFAULT 'Educación General Básica',
      paralelo TEXT NOT NULL,
      jornada TEXT NOT NULL CHECK (jornada IN ('Matutina', 'Vespertina')),
      tutor_id INTEGER REFERENCES usuarios(id) ON DELETE SET NULL,
      inspector_id INTEGER REFERENCES usuarios(id) ON DELETE SET NULL,
      anio_lectivo TEXT NOT NULL,
      activo INTEGER NOT NULL DEFAULT 1,
      UNIQUE (grado, especialidad, paralelo, jornada, anio_lectivo)
    );

    CREATE TABLE IF NOT EXISTS asignaturas (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      curso_id INTEGER NOT NULL REFERENCES cursos(id) ON DELETE CASCADE,
      codigo TEXT NOT NULL,
      nombre TEXT NOT NULL,
      docente_id INTEGER REFERENCES usuarios(id) ON DELETE SET NULL,
      horas_semanales INTEGER NOT NULL DEFAULT 4,
      horas_anuales_planificadas INTEGER NOT NULL DEFAULT 160,
      activo INTEGER NOT NULL DEFAULT 1
    );

    CREATE TABLE IF NOT EXISTS estudiantes (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      cedula TEXT NOT NULL UNIQUE,
      apellidos TEXT NOT NULL,
      nombres TEXT NOT NULL,
      fecha_nacimiento TEXT,
      genero TEXT CHECK (genero IN ('M', 'F', 'O')) DEFAULT 'M',
      curso_id INTEGER NOT NULL REFERENCES cursos(id) ON DELETE RESTRICT,
      direccion TEXT,
      representante_nombre TEXT NOT NULL,
      representante_cedula TEXT NOT NULL,
      representante_parentesco TEXT NOT NULL DEFAULT 'Madre',
      representante_telefono TEXT NOT NULL,
      representante_email TEXT,
      estado TEXT NOT NULL CHECK (estado IN ('ACTIVO', 'TRASLADADO', 'RETIRADO')) DEFAULT 'ACTIVO',
      observaciones_medicas TEXT,
      created_at TEXT NOT NULL DEFAULT (datetime('now', 'localtime'))
    );

    CREATE TABLE IF NOT EXISTS asistencias (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      estudiante_id INTEGER NOT NULL REFERENCES estudiantes(id) ON DELETE CASCADE,
      curso_id INTEGER NOT NULL REFERENCES cursos(id) ON DELETE CASCADE,
      asignatura_id INTEGER REFERENCES asignaturas(id) ON DELETE SET NULL,
      fecha TEXT NOT NULL,
      trimestre INTEGER NOT NULL CHECK (trimestre IN (1, 2, 3)) DEFAULT 1,
      hora_clase TEXT NOT NULL DEFAULT '1',
      estado TEXT NOT NULL CHECK (estado IN ('A', 'AT', 'FI', 'FJ', 'FG', 'PE')),
      minutos_atraso INTEGER NOT NULL DEFAULT 0,
      observacion TEXT DEFAULT '',
      notificado_representante INTEGER NOT NULL DEFAULT 0,
      medio_notificacion TEXT,
      fecha_notificacion TEXT,
      justificacion_id INTEGER,
      registrado_por INTEGER REFERENCES usuarios(id) ON DELETE SET NULL,
      created_at TEXT NOT NULL DEFAULT (datetime('now', 'localtime')),
      updated_at TEXT NOT NULL DEFAULT (datetime('now', 'localtime'))
    );

    CREATE UNIQUE INDEX IF NOT EXISTS idx_asistencias_unique
      ON asistencias (estudiante_id, fecha, COALESCE(asignatura_id, 0), hora_clase);
    CREATE INDEX IF NOT EXISTS idx_asistencias_curso_fecha
      ON asistencias (curso_id, fecha);
    CREATE INDEX IF NOT EXISTS idx_asistencias_est_asig_estado
      ON asistencias (estudiante_id, asignatura_id, estado, trimestre);
    CREATE INDEX IF NOT EXISTS idx_asistencias_trim_estado_fecha
      ON asistencias (trimestre, estado, fecha);
    CREATE INDEX IF NOT EXISTS idx_asistencias_registrado_por
      ON asistencias (registrado_por, fecha);
    CREATE INDEX IF NOT EXISTS idx_estudiantes_curso_estado
      ON estudiantes (curso_id, estado, apellidos, nombres);
    CREATE INDEX IF NOT EXISTS idx_estudiantes_apellidos
      ON estudiantes (apellidos, nombres);
    CREATE INDEX IF NOT EXISTS idx_asignaturas_curso
      ON asignaturas (curso_id, activo);

    CREATE TABLE IF NOT EXISTS justificaciones (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      codigo_tramite TEXT NOT NULL UNIQUE,
      estudiante_id INTEGER NOT NULL REFERENCES estudiantes(id) ON DELETE CASCADE,
      curso_id INTEGER NOT NULL REFERENCES cursos(id) ON DELETE CASCADE,
      fecha_inicio TEXT NOT NULL,
      fecha_fin TEXT NOT NULL,
      dias_ausencia INTEGER NOT NULL DEFAULT 1,
      fecha_retorno TEXT NOT NULL,
      fecha_solicitud TEXT NOT NULL,
      dentro_plazo_48h INTEGER NOT NULL DEFAULT 1,
      instancia_competente TEXT NOT NULL CHECK (instancia_competente IN ('DOCENTE_TUTOR', 'INSPECTOR_GENERAL')),
      motivo_categoria TEXT NOT NULL CHECK (motivo_categoria IN (
        'MEDICO', 'CALAMIDAD_DOMESTICA', 'FUERZA_MAYOR',
        'CITACION_OFICIAL', 'REPRESENTACION_INSTITUCIONAL', 'OTRO'
      )),
      descripcion TEXT NOT NULL,
      tipo_respaldo TEXT NOT NULL,
      referencia_documento TEXT DEFAULT '',
      representante_solicitante TEXT NOT NULL,
      estado TEXT NOT NULL CHECK (estado IN ('PENDIENTE', 'APROBADA', 'RECHAZADA')) DEFAULT 'PENDIENTE',
      registrado_por INTEGER REFERENCES usuarios(id) ON DELETE SET NULL,
      revisado_por INTEGER REFERENCES usuarios(id) ON DELETE SET NULL,
      fecha_revision TEXT,
      observacion_revision TEXT DEFAULT '',
      created_at TEXT NOT NULL DEFAULT (datetime('now', 'localtime'))
    );

    CREATE TABLE IF NOT EXISTS incidentes_fuga (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      codigo TEXT NOT NULL UNIQUE,
      asistencia_id INTEGER REFERENCES asistencias(id) ON DELETE SET NULL,
      estudiante_id INTEGER NOT NULL REFERENCES estudiantes(id) ON DELETE CASCADE,
      curso_id INTEGER NOT NULL REFERENCES cursos(id) ON DELETE CASCADE,
      asignatura_id INTEGER REFERENCES asignaturas(id) ON DELETE SET NULL,
      fecha TEXT NOT NULL,
      hora_incidente TEXT NOT NULL,
      tipo_fuga TEXT NOT NULL CHECK (tipo_fuga IN ('HORA_CLASE', 'ESTABLECIMIENTO')),
      lugar_reportado TEXT NOT NULL,
      descripcion TEXT NOT NULL,
      reportado_por INTEGER REFERENCES usuarios(id) ON DELETE SET NULL,
      notificado_representante INTEGER NOT NULL DEFAULT 0,
      notificado_por INTEGER REFERENCES usuarios(id) ON DELETE SET NULL,
      fecha_notificacion TEXT,
      medio_notificacion TEXT,
      persona_contactada TEXT,
      accion_inmediata TEXT DEFAULT '',
      estado TEXT NOT NULL CHECK (estado IN ('ABIERTO', 'NOTIFICADO', 'ACTA_FIRMADA', 'DERIVADO_DECE', 'CERRADO')) DEFAULT 'ABIERTO',
      created_at TEXT NOT NULL DEFAULT (datetime('now', 'localtime'))
    );

    CREATE INDEX IF NOT EXISTS idx_fugas_est_notif
      ON incidentes_fuga (estudiante_id, notificado_representante);

    CREATE TABLE IF NOT EXISTS actas_compromiso (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      codigo TEXT NOT NULL UNIQUE,
      estudiante_id INTEGER NOT NULL REFERENCES estudiantes(id) ON DELETE CASCADE,
      curso_id INTEGER NOT NULL REFERENCES cursos(id) ON DELETE CASCADE,
      fecha TEXT NOT NULL,
      motivo TEXT NOT NULL CHECK (motivo IN (
        'ATRASOS_REITERADOS', 'FALTAS_INJUSTIFICADAS', 'FUGA',
        'RIESGO_10_PORCIENTO', 'CONVIVENCIA'
      )),
      antecedentes TEXT NOT NULL,
      compromisos_estudiante TEXT NOT NULL,
      compromisos_representante TEXT NOT NULL,
      seguimiento_institucional TEXT NOT NULL,
      firmado_representante INTEGER NOT NULL DEFAULT 0,
      firmado_estudiante INTEGER NOT NULL DEFAULT 0,
      emitido_por INTEGER REFERENCES usuarios(id) ON DELETE SET NULL,
      estado TEXT NOT NULL CHECK (estado IN ('VIGENTE', 'CUMPLIDA', 'INCUMPLIDA')) DEFAULT 'VIGENTE',
      created_at TEXT NOT NULL DEFAULT (datetime('now', 'localtime'))
    );

    CREATE TABLE IF NOT EXISTS derivaciones_dece (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      codigo TEXT NOT NULL UNIQUE,
      estudiante_id INTEGER NOT NULL REFERENCES estudiantes(id) ON DELETE CASCADE,
      curso_id INTEGER NOT NULL REFERENCES cursos(id) ON DELETE CASCADE,
      fecha_derivacion TEXT NOT NULL,
      motivo TEXT NOT NULL CHECK (motivo IN (
        'INASISTENCIA_RECURRENTE_ART171', 'RIESGO_REPROBACION_10PCT',
        'FUGAS_REITERADAS', 'ATRASOS_CRONICOS', 'ALERTA_VULNERABILIDAD'
      )),
      urgencia TEXT NOT NULL CHECK (urgencia IN ('MEDIA', 'ALTA', 'URGENTE')) DEFAULT 'ALTA',
      descripcion TEXT NOT NULL,
      derivado_por INTEGER REFERENCES usuarios(id) ON DELETE SET NULL,
      asignado_a INTEGER REFERENCES usuarios(id) ON DELETE SET NULL,
      estado TEXT NOT NULL CHECK (estado IN (
        'PENDIENTE', 'EN_ATENCION', 'VISITA_DOMICILIARIA', 'SEGUIMIENTO', 'CERRADO'
      )) DEFAULT 'PENDIENTE',
      acciones_realizadas TEXT DEFAULT '',
      requiere_visita_domiciliaria INTEGER NOT NULL DEFAULT 0,
      fecha_ultimo_seguimiento TEXT,
      created_at TEXT NOT NULL DEFAULT (datetime('now', 'localtime'))
    );

    CREATE TABLE IF NOT EXISTS notificaciones_representante (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      codigo TEXT NOT NULL UNIQUE,
      estudiante_id INTEGER NOT NULL REFERENCES estudiantes(id) ON DELETE CASCADE,
      curso_id INTEGER NOT NULL REFERENCES cursos(id) ON DELETE CASCADE,
      tipo TEXT NOT NULL CHECK (tipo IN (
        'FALTA_DIARIA', 'FUGA_URGENTE', 'ATRASOS_ACUMULADOS',
        'ALERTA_10_PORCIENTO', 'CITACION_INSPECCION', 'INASISTENCIA_RECURRENTE'
      )),
      asunto TEXT NOT NULL,
      mensaje TEXT NOT NULL,
      medio TEXT NOT NULL CHECK (medio IN ('TELEFONO', 'WHATSAPP', 'CORREO', 'ESCRITO_PRESENCIAL')),
      enviado_por INTEGER REFERENCES usuarios(id) ON DELETE SET NULL,
      fecha_envio TEXT NOT NULL,
      acuse_recibo INTEGER NOT NULL DEFAULT 0,
      created_at TEXT NOT NULL DEFAULT (datetime('now', 'localtime'))
    );
  `);

  // Migración segura para bases existentes
  const ensureCol = (table, col, def) => {
    const cols = db.prepare(`PRAGMA table_info(${table})`).all().map((c) => c.name);
    if (!cols.includes(col)) {
      db.exec(`ALTER TABLE ${table} ADD COLUMN ${col} ${def};`);
    }
  };
  ensureCol('institucion_config', 'subinspector_general_nombre', "TEXT NOT NULL DEFAULT 'Lcdo. Eduardo Javier Mendoza Vera'");
  ensureCol('institucion_config', 'vicerrector_vespertina_nombre', "TEXT NOT NULL DEFAULT ''");
  ensureCol('cursos', 'inspector_id', 'INTEGER');
  ensureCol('justificaciones', 'registrado_por', 'INTEGER');
  ensureCol('incidentes_fuga', 'notificado_por', 'INTEGER');

  // Migración segura de CHECK de roles en tablas SQLite existentes para admitir VICERRECTOR
  const usuariosMeta = db.prepare("SELECT sql FROM sqlite_master WHERE type = 'table' AND name = 'usuarios'").get();
  if (usuariosMeta && usuariosMeta.sql && !usuariosMeta.sql.includes("'VICERRECTOR'")) {
    db.exec('PRAGMA foreign_keys = OFF;');
    db.exec('BEGIN TRANSACTION;');
    try {
      db.exec(`
        CREATE TABLE usuarios_new (
          id INTEGER PRIMARY KEY AUTOINCREMENT,
          nombre TEXT NOT NULL,
          email TEXT NOT NULL UNIQUE,
          password_hash TEXT NOT NULL,
          rol TEXT NOT NULL CHECK (rol IN (
            'ADMINISTRADOR', 'RECTOR', 'VICERRECTOR', 'INSPECTOR_GENERAL', 'SUBINSPECTOR_GENERAL',
            'INSPECTOR', 'DOCENTE_TUTOR', 'DOCENTE', 'DECE'
          )),
          cedula TEXT NOT NULL UNIQUE,
          cargo TEXT NOT NULL,
          jornada_asignada TEXT NOT NULL DEFAULT 'Ambas' CHECK (jornada_asignada IN ('Matutina', 'Vespertina', 'Ambas')),
          telefono TEXT DEFAULT '',
          activo INTEGER NOT NULL DEFAULT 1,
          created_at TEXT NOT NULL DEFAULT (datetime('now', 'localtime'))
        );
        INSERT INTO usuarios_new (id, nombre, email, password_hash, rol, cedula, cargo, jornada_asignada, telefono, activo, created_at)
        SELECT id, nombre, email, password_hash, rol, cedula, cargo, jornada_asignada, telefono, activo, created_at FROM usuarios;
        DROP TABLE usuarios;
        ALTER TABLE usuarios_new RENAME TO usuarios;
      `);
      db.exec('COMMIT;');
    } catch (err) {
      db.exec('ROLLBACK;');
      throw err;
    } finally {
      db.exec('PRAGMA foreign_keys = ON;');
    }
  }
}

function generateCode(db, prefix, table) {
  const year = new Date().getFullYear();
  const row = db.prepare(`SELECT COUNT(*) as total FROM ${table}`).get();
  const nextNum = (row ? Number(row.total) : 0) + 1;
  return `${prefix}-${year}-${String(nextNum).padStart(4, '0')}`;
}

module.exports = {
  DB_PATH,
  getDb,
  closeDb,
  initSchema,
  generateCode,
};
