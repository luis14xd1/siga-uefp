const { getDb, closeDb } = require('./db');
const { hashPassword } = require('./auth');
const { determineTrimestre } = require('./normativa');

function getDefaultSubjectsForCourse(nivel, especialidad = '') {
  const espLower = String(especialidad || '').toLowerCase();
  if (nivel === 'BGU_TECNICO') {
    const common = [
      ['MAT', 'Matemática', 4, 160],
      ['LYL', 'Lengua y Literatura', 4, 160],
      ['ING', 'Lengua Extranjera (Inglés)', 3, 120],
      ['CIU', 'Educación para la Ciudadanía', 2, 80],
    ];
    if (espLower.includes('inform')) {
      return [
        ...common,
        ['PRO', 'Programación y Bases de Datos', 5, 200],
        ['SOP', 'Soporte Técnico y Redes', 4, 160],
        ['DIS', 'Diseño y Desarrollo Web', 3, 120],
      ];
    }
    if (espLower.includes('contab')) {
      return [
        ...common,
        ['CON', 'Contabilidad General', 5, 200],
        ['TRI', 'Tributación y Legislación', 3, 120],
        ['PAQ', 'Paquetes Contables y Tributarios', 4, 160],
      ];
    }
    return [
      ...common,
      ['MOD1', 'Módulo Formativo Técnico I', 5, 200],
      ['MOD2', 'Módulo Formativo Técnico II', 4, 160],
      ['FOL', 'Formación y Orientación Laboral (FOL)', 2, 80],
    ];
  }
  if (nivel === 'BGU') {
    return [
      ['MAT', 'Matemática', 4, 160],
      ['LYL', 'Lengua y Literatura', 4, 160],
      ['FIS', 'Física', 3, 120],
      ['HIS', 'Historia', 3, 120],
      ['ING', 'Lengua Extranjera (Inglés)', 3, 120],
      ['CIU', 'Educación para la Ciudadanía', 2, 80],
    ];
  }
  return [
    ['MAT', 'Matemática', 5, 200],
    ['LYL', 'Lengua y Literatura', 5, 200],
    ['CNN', 'Ciencias Naturales', 4, 160],
    ['EES', 'Estudios Sociales', 3, 120],
    ['ING', 'Lengua Extranjera (Inglés)', 3, 120],
    ['ECA', 'Educación Cultural y Artística', 2, 80],
  ];
}

function seedDatabase(forceReset = false) {
  const db = getDb();

  if (forceReset) {
    db.exec(`
      PRAGMA foreign_keys = OFF;
      DELETE FROM notificaciones_representante;
      DELETE FROM derivaciones_dece;
      DELETE FROM actas_compromiso;
      DELETE FROM incidentes_fuga;
      DELETE FROM justificaciones;
      DELETE FROM asistencias;
      DELETE FROM estudiantes;
      DELETE FROM asignaturas;
      DELETE FROM cursos;
      DELETE FROM usuarios;
      DELETE FROM institucion_config;
      DELETE FROM sqlite_sequence;
      PRAGMA foreign_keys = ON;
    `);
  }

  const existingConfig = db.prepare('SELECT id FROM institucion_config WHERE id = 1').get();
  if (existingConfig) {
    return { seeded: false };
  }

  db.exec('BEGIN TRANSACTION;');
  try {
    // 1. Configuración Institucional — Unidad Educativa Fiscal "Portoviejo"
    db.prepare(`
      INSERT INTO institucion_config (
        id, nombre, codigo_amie, zona, distrito, provincia, canton, parroquia,
        direccion, sostenimiento, regimen, anio_lectivo,
        rector_nombre, vicerrector_nombre, inspector_general_nombre, subinspector_general_nombre, coordinador_dece_nombre,
        trimestre1_inicio, trimestre1_fin, trimestre2_inicio, trimestre2_fin, trimestre3_inicio, trimestre3_fin,
        limite_reprobacion_pct, alerta_preventiva_pct, alerta_critica_pct,
        plazo_justificacion_horas, dias_max_tutor, atrasos_alerta, atrasos_citacion,
        faltas_justificadas_alerta_dece, dias_laborables_anio,
        escudo_data_url, supabase_url, supabase_anon_key, supabase_enabled
      ) VALUES (
        1,
        'Unidad Educativa Fiscal "Portoviejo"',
        '13H00288',
        'Zona 4 (Manabí - Santo Domingo)',
        '13D01 - Portoviejo',
        'Manabí',
        'Portoviejo',
        '12 de Marzo',
        'Av. Universitaria, entre calles Alajuela y Francisco de Paula Moreira',
        'Fiscal - Educación Ordinaria (Matutina y Vespertina)',
        'Costa - Galápagos',
        '2026 - 2027',
        'Dra. María Elena Cedeño Vélez',
        'Mgs. Roberto Xavier Delgado Castro',
        'Mgs. Carlos Alberto Zambrano Mera',
        'Lcdo. Eduardo Javier Mendoza Vera',
        'Psic. Andrea Carolina Intriago Briones',
        '2026-05-04', '2026-08-07',
        '2026-08-17', '2026-11-20',
        '2026-11-23', '2027-02-26',
        10.0, 5.0, 8.0,
        48, 2, 3, 5, 5, 200,
        '', 'https://gbnjkmijdtjrrwwihxxg.supabase.co', '', 1
      )
    `).run();

    const config = db.prepare('SELECT * FROM institucion_config WHERE id = 1').get();

    // 2. Usuarios institucionales (incluye cuenta Administrador solicitada: ID 1310837578 / clave 1985)
    const defaultPwdHash = hashPassword('uefp2026');
    const adminPwdHash = hashPassword('1985');
    const insertUser = db.prepare(`
      INSERT INTO usuarios (nombre, email, password_hash, rol, cedula, cargo, jornada_asignada, telefono)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?)
    `);

    insertUser.run(
      'Administrador General — UEFP',
      'admin@uefp.edu.ec',
      adminPwdHash,
      'ADMINISTRADOR',
      '1310837578',
      'Administrador del Sistema SIGA-UEFP',
      'Ambas',
      ''
    );

    const uInspector = insertUser.run(
      'Mgs. Carlos Alberto Zambrano Mera',
      'inspector@uefp.edu.ec',
      defaultPwdHash,
      'INSPECTOR_GENERAL',
      '1308452194',
      'Inspector General',
      'Ambas',
      '0991100201'
    ).lastInsertRowid;

    const uSubInspector = insertUser.run(
      'Lcdo. Eduardo Javier Mendoza Vera',
      'subinspector@uefp.edu.ec',
      defaultPwdHash,
      'SUBINSPECTOR_GENERAL',
      '1309128745',
      'Subinspector General',
      'Ambas',
      '0991100202'
    ).lastInsertRowid;

    const uInspectorMat = insertUser.run(
      'Tlgo. Marcos Vinicio Loor Cedeño',
      'inspector.mat@uefp.edu.ec',
      defaultPwdHash,
      'INSPECTOR',
      '1311456723',
      'Inspector de Curso — Sección Matutina (Bachillerato)',
      'Matutina',
      '0984455101'
    ).lastInsertRowid;

    const uInspectorVesp = insertUser.run(
      'Lcda. Martha Cecilia Ponce Briones',
      'inspector.vesp@uefp.edu.ec',
      defaultPwdHash,
      'INSPECTOR',
      '1310394812',
      'Inspectora de Curso — Sección Vespertina (EGB Superior y Técnico)',
      'Vespertina',
      '0984455102'
    ).lastInsertRowid;

    const uRector = insertUser.run(
      'Dra. María Elena Cedeño Vélez',
      'rector@uefp.edu.ec',
      defaultPwdHash,
      'RECTOR',
      '1306729148',
      'Rectora',
      'Ambas',
      '0991100200'
    ).lastInsertRowid;

    const uTutorBgu = insertUser.run(
      'Lcdo. Luis Fernando Moreira Loor',
      'tutor.bgu@uefp.edu.ec',
      defaultPwdHash,
      'DOCENTE_TUTOR',
      '1311294853',
      'Docente Tutor — 2.º BGU Ciencias "A"',
      'Matutina',
      '0987711223'
    ).lastInsertRowid;

    const uTutorEgb = insertUser.run(
      'Lcda. Carmen Patricia Alcívar Macías',
      'tutor.egb@uefp.edu.ec',
      defaultPwdHash,
      'DOCENTE_TUTOR',
      '1309813426',
      'Docente Tutora — 10.º EGB "A"',
      'Vespertina',
      '0987711224'
    ).lastInsertRowid;

    const uDece = insertUser.run(
      'Psic. Andrea Carolina Intriago Briones',
      'dece@uefp.edu.ec',
      defaultPwdHash,
      'DECE',
      '1312547891',
      'Analista DECE Institucional',
      'Ambas',
      '0993344551'
    ).lastInsertRowid;

    const uDocente1 = insertUser.run(
      'Ing. Jorge Patricio Mendoza Solórzano',
      'docente.mat@uefp.edu.ec',
      defaultPwdHash,
      'DOCENTE',
      '1310482917',
      'Docente de Matemática e Informática',
      'Matutina',
      '0986622331'
    ).lastInsertRowid;

    // 3. Cursos UEFP (Matutina y Vespertina — EGB Superior, BGU Ciencias, BI y Bachillerato Técnico; SIN Nocturna)
    const insertCurso = db.prepare(`
      INSERT INTO cursos (nivel, grado, especialidad, paralelo, jornada, tutor_id, inspector_id, anio_lectivo)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?)
    `);

    const cursosSpec = [
      ['EGB_SUPERIOR', '8.º EGB', 'Educación General Básica', 'A', 'Vespertina', uTutorEgb, uInspectorVesp],
      ['EGB_SUPERIOR', '9.º EGB', 'Educación General Básica', 'A', 'Vespertina', uTutorEgb, uInspectorVesp],
      ['EGB_SUPERIOR', '10.º EGB', 'Educación General Básica', 'A', 'Vespertina', uTutorEgb, uInspectorVesp],
      ['BGU', '1.º BGU', 'Ciencias', 'A', 'Matutina', uDocente1, uInspectorMat],
      ['BGU', '2.º BGU', 'Ciencias', 'A', 'Matutina', uTutorBgu, uInspectorMat],
      ['BGU', '3.º BGU', 'Ciencias', 'A', 'Matutina', uTutorBgu, uInspectorMat],
      ['BGU', '2.º BGU', 'Bachillerato Internacional', 'A', 'Matutina', uDocente1, uInspectorMat],
      ['BGU_TECNICO', '1.º Bach. Técnico', 'Informática', 'A', 'Matutina', uDocente1, uInspectorMat],
      ['BGU_TECNICO', '2.º Bach. Técnico', 'Contabilidad', 'A', 'Vespertina', uTutorBgu, uInspectorVesp],
    ];

    const cursoIds = {};
    const subjectsByCurso = {};
    const insertAsig = db.prepare(`
      INSERT INTO asignaturas (curso_id, codigo, nombre, docente_id, horas_semanales, horas_anuales_planificadas)
      VALUES (?, ?, ?, ?, ?, ?)
    `);

    for (const [nivel, grado, esp, par, jor, tut, insp] of cursosSpec) {
      const cid = insertCurso.run(nivel, grado, esp, par, jor, tut, insp, '2026 - 2027').lastInsertRowid;
      cursoIds[`${grado}|${esp}|${par}`] = cid;
      subjectsByCurso[cid] = {};
      for (const [cod, nom, hs, ha] of getDefaultSubjectsForCourse(nivel, esp)) {
        const aid = insertAsig.run(cid, cod, nom, tut, hs, ha).lastInsertRowid;
        subjectsByCurso[cid][cod] = aid;
      }
    }

    const c8A = cursoIds['8.º EGB|Educación General Básica|A'];
    const c9A = cursoIds['9.º EGB|Educación General Básica|A'];
    const c10A = cursoIds['10.º EGB|Educación General Básica|A'];
    const c1BguA = cursoIds['1.º BGU|Ciencias|A'];
    const c2BguA = cursoIds['2.º BGU|Ciencias|A'];
    const c3BguA = cursoIds['3.º BGU|Ciencias|A'];
    const c2BiA = cursoIds['2.º BGU|Bachillerato Internacional|A'];
    const c1TecInf = cursoIds['1.º Bach. Técnico|Informática|A'];
    const c2TecCon = cursoIds['2.º Bach. Técnico|Contabilidad|A'];

    // 4. Estudiantes (datos auténticos de Portoviejo / Manabí)
    const insertEst = db.prepare(`
      INSERT INTO estudiantes (
        cedula, apellidos, nombres, fecha_nacimiento, genero, curso_id, direccion,
        representante_nombre, representante_cedula, representante_parentesco,
        representante_telefono, representante_email, observaciones_medicas
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `);

    const roster = [
      // 2.º BGU Ciencias "A" (Matutina)
      ['1350481921', 'Párraga Mendoza', 'Mateo Sebastián', '2009-04-12', 'M', c2BguA, 'Cdla. Los Tamarindos, Mz. B Villa 14', 'Rosa Narcisa Mendoza Loor', '1309124578', 'Madre', '0994128734', 'rosa.mendoza@correo.ec', ''],
      ['1350918274', 'Anchundia Ponce', 'Kevin Andrés', '2009-07-23', 'M', c2BguA, 'Av. Reales Tamarindos y Tennis Club', 'Héctor Fabián Anchundia Vera', '1308341290', 'Padre', '0987654321', 'hector.anchundia@correo.ec', ''],
      ['1351029384', 'Zambrano Cedeño', 'Valentina Sofía', '2009-02-18', 'F', c2BguA, 'Cdla. San Jorge, Calle 2', 'Mónica Isabel Cedeño Briones', '1309876123', 'Madre', '0991827364', 'monica.cedeno@correo.ec', ''],
      ['1351192837', 'Moreira Alcívar', 'Josué Alejandro', '2009-09-05', 'M', c2BguA, 'Parroquia Andrés de Vera, Av. 15 de Abril', 'Patricio Javier Moreira Saltos', '1307654892', 'Padre', '0983412987', 'patricio.moreira@correo.ec', 'Asma leve (inhalador en mochila)'],
      ['1351348920', 'Loor Basurto', 'Camila Alejandra', '2009-11-30', 'F', c2BguA, 'Cdla. Universitaria, Calle Principal', 'Verónica Lucía Basurto Mera', '1310293847', 'Madre', '0995671234', 'veronica.basurto@correo.ec', ''],
      ['1351472915', 'Vélez Macías', 'Diego Fernando', '2009-06-14', 'M', c2BguA, 'Calle Chile y Pedro Gual', 'Fernando Gabriel Vélez Pino', '1308912345', 'Padre', '0981239876', 'fernando.velez@correo.ec', ''],
      ['1351583926', 'Mera Intriago', 'Doménica Elizabeth', '2009-03-27', 'F', c2BguA, 'Cdla. Municipal, Mz. D', 'Silvia Maricela Intriago Loor', '1309234561', 'Madre', '0998765123', 'silvia.intriago@correo.ec', ''],
      ['1351694037', 'Briones Delgado', 'Cristopher Isaac', '2009-08-09', 'M', c2BguA, 'Sector El Florón, Etapa 2', 'Carmen Elena Delgado Pico', '1311345678', 'Madre', '0989012345', 'carmen.delgado@correo.ec', ''],

      // 1.º BGU Ciencias "A" (Matutina)
      ['1352104829', 'Solórzano Pico', 'Bryan Josué', '2010-05-19', 'M', c1BguA, 'Parroquia Simón Bolívar, Calle 5 de Junio', 'Gloria Esperanza Pico Zambrano', '1309567812', 'Madre', '0992348765', 'gloria.pico@correo.ec', ''],
      ['1352215930', 'Cevallos Mendoza', 'María José', '2010-01-22', 'F', c1BguA, 'Cdla. California, Av. América', 'Carlos Eduardo Cevallos Vera', '1308123498', 'Padre', '0984567123', 'carlos.cevallos@correo.ec', ''],
      ['1352326041', 'Arteaga Ponce', 'Anthony Gabriel', '2010-10-11', 'M', c1BguA, 'Sector La Pradera, Mz. F', 'Marisol Fernanda Ponce Macías', '1310678923', 'Madre', '0996781234', 'marisol.ponce@correo.ec', ''],
      ['1352437152', 'Castro Loor', 'Emily Nathaly', '2010-03-04', 'F', c1BguA, 'Cdla. Los Bosques', 'Wilmer Alfonso Castro Vélez', '1307891234', 'Padre', '0982345678', 'wilmer.castro@correo.ec', ''],
      ['1352548263', 'Pinargote Mera', 'Sebastián David', '2010-07-17', 'M', c1BguA, 'Av. Manabí y Granda Centeno', 'Ana Gabriela Mera Cedeño', '1311456789', 'Madre', '0993456781', 'ana.mera@correo.ec', ''],
      ['1352659374', 'Saltos Briones', 'Paula Andrea', '2010-12-01', 'F', c1BguA, 'Cdla. Fátima', 'Luis Enrique Saltos Alcívar', '1308567890', 'Padre', '0985678901', 'luis.saltos@correo.ec', ''],

      // 3.º BGU Ciencias "A" (Matutina)
      ['1350012345', 'Macías Zambrano', 'Adrián Alejandro', '2008-06-15', 'M', c3BguA, 'Cdla. 15 de Abril', 'Lourdes Patricia Zambrano Pico', '1307456123', 'Madre', '0991122334', 'lourdes.zambrano@correo.ec', ''],
      ['1350123456', 'Giler Cedeño', 'Sofía Carolina', '2008-02-28', 'F', c3BguA, 'Av. Universitaria y Che Guevara', 'Jorge Luis Giler Moreira', '1306987654', 'Padre', '0982233445', 'jorge.giler@correo.ec', ''],
      ['1350234567', 'Quijije Vélez', 'Jonathan Ricardo', '2008-09-12', 'M', c3BguA, 'Sector San Pablo', 'Miriam Lorena Vélez Loor', '1308765432', 'Madre', '0993344556', 'miriam.velez@correo.ec', ''],
      ['1350345678', 'Demera Intriago', 'Kerly Dayanara', '2008-11-04', 'F', c3BguA, 'Cdla. El Maestro', 'Marco Antonio Demera Vera', '1307123987', 'Padre', '0984455667', 'marco.demera@correo.ec', ''],
      ['1350456789', 'Mendoza Alcívar', 'Esteban Nicolás', '2008-04-20', 'M', c3BguA, 'Parroquia Picoazá, Calle Principal', 'Jenny Maribel Alcívar Ponce', '1309345671', 'Madre', '0995566778', 'jenny.alcivar@correo.ec', ''],

      // 2.º BGU Bachillerato Internacional "A" (Matutina)
      ['1351711223', 'Cedeño Palacios', 'Isabella Victoria', '2009-01-10', 'F', c2BiA, 'Urb. Los Olivos', 'Gustavo Adolfo Cedeño Mera', '1308012345', 'Padre', '0996677889', 'gustavo.cedeno@correo.ec', ''],
      ['1351822334', 'Alcívar Santana', 'Gabriel Eduardo', '2009-05-03', 'M', c2BiA, 'Cdla. Nuevo Portoviejo', 'Diana Carolina Santana Loor', '1310123456', 'Madre', '0987788990', 'diana.santana@correo.ec', ''],
      ['1351933445', 'Ponce Murillo', 'Ariana Lucía', '2009-08-21', 'F', c2BiA, 'Av. Urbina y Rocafuerte', 'Segundo Bolívar Ponce Castro', '1307234567', 'Padre', '0998899001', 'bolivar.ponce@correo.ec', ''],
      ['1351944556', 'Vera Cantos', 'Samuel Emiliano', '2009-10-16', 'M', c2BiA, 'Cdla. Las Orquídeas', 'Elsa Beatriz Cantos Zambrano', '1309456789', 'Madre', '0989900112', 'elsa.cantos@correo.ec', ''],

      // 1.º Bachillerato Técnico Informática "A" (Matutina)
      ['1352771122', 'Rivas Zambrano', 'Jean Carlos', '2010-04-19', 'M', c1TecInf, 'Cdla. Los Ángeles, Calle 4', 'Nelly Patricia Zambrano Mera', '1309981122', 'Madre', '0994433221', 'nelly.zambrano@correo.ec', ''],
      ['1352772233', 'Molina Cedeño', 'Scarlett Fiorella', '2010-08-14', 'F', c1TecInf, 'Av. del Ejército y España', 'Segundo Arturo Molina Vélez', '1308872233', 'Padre', '0985544332', 'arturo.molina@correo.ec', ''],
      ['1352773344', 'Burgos Moreira', 'Axel Leonardo', '2010-11-27', 'M', c1TecInf, 'Sector San Alejo Norte', 'Evelyn Johana Moreira Loor', '1311223344', 'Madre', '0996655443', 'evelyn.moreira@correo.ec', ''],
      ['1352774455', 'Tuárez Macías', 'Keyla Nayeli', '2010-02-09', 'F', c1TecInf, 'Cdla. San Cristóbal', 'César Augusto Tuárez Pico', '1307764455', 'Padre', '0987766554', 'cesar.tuarez@correo.ec', ''],

      // 2.º Bachillerato Técnico Contabilidad "A" (Vespertina)
      ['1351881122', 'Bravo Alcívar', 'Melanie Cristina', '2009-06-11', 'F', c2TecCon, 'Parroquia 18 de Octubre', 'Sonia Margoth Alcívar Vera', '1308334455', 'Madre', '0998877665', 'sonia.alcivar@correo.ec', ''],
      ['1351882233', 'Lázaro Vélez', 'Damián Alejandro', '2009-09-29', 'M', c2TecCon, 'Sector El Progreso', 'Holger Vinicio Lázaro Mendoza', '1307998877', 'Padre', '0989988776', 'holger.lazaro@correo.ec', ''],
      ['1351883344', 'Farfán Intriago', 'Valeria Nicole', '2009-03-18', 'F', c2TecCon, 'Calle Morales y Ricaurte', 'Mayra Elizabeth Intriago Briones', '1310445566', 'Madre', '0991100223', 'mayra.intriago@correo.ec', ''],

      // 10.º EGB "A" (Vespertina)
      ['1353012345', 'Cevallos Arteaga', 'Dayana Lisbeth', '2011-03-14', 'F', c10A, 'Parroquia Colón, Calle Sucre', 'Martha Lucía Arteaga Mendoza', '1310567891', 'Madre', '0991234987', 'martha.arteaga@correo.ec', 'Seguimiento médico por migraña crónica (MSP)'],
      ['1353123456', 'Mera Zambrano', 'Erick Ronaldo', '2011-06-25', 'M', c10A, 'Sector El Progreso', 'Pedro José Mera Cedeño', '1309678902', 'Padre', '0982345098', 'pedro.mera@correo.ec', ''],
      ['1353234567', 'Intriago Loor', 'Génesis Jamileth', '2011-09-08', 'F', c10A, 'Cdla. Briones', 'Rocío del Pilar Loor Vélez', '1311789013', 'Madre', '0993456109', 'rocio.loor@correo.ec', ''],
      ['1353345678', 'Pico Moreira', 'Jostin Alexander', '2011-11-19', 'M', c10A, 'Sector San Alejo', 'Ramón Enrique Pico Macías', '1308890124', 'Padre', '0984567210', 'ramon.pico@correo.ec', ''],
      ['1353456789', 'Delgado Ponce', 'Mía Antonella', '2011-02-07', 'F', c10A, 'Calle Olmedo y Córdova', 'Johanna Paola Ponce Briones', '1312901235', 'Madre', '0995678321', 'johanna.ponce@correo.ec', ''],
      ['1353567890', 'Basurto Vélez', 'Dereck Santiago', '2011-08-30', 'M', c10A, 'Sector Las Amazonas', 'Miguel Ángel Basurto Saltos', '1309012346', 'Padre', '0986789432', 'miguel.basurto@correo.ec', ''],

      // 9.º EGB "A" (Vespertina)
      ['1353801122', 'Espinoza Loor', 'Matías Rafael', '2012-05-12', 'M', c9A, 'Cdla. Municipal', 'Karla Vanessa Loor Cedeño', '1311882233', 'Madre', '0992211334', 'karla.loor@correo.ec', ''],
      ['1353802233', 'Guerrero Mera', 'Salomé Abigail', '2012-10-03', 'F', c9A, 'Sector La Piñonada', 'Byron Javier Guerrero Pico', '1308773344', 'Padre', '0983322445', 'byron.guerrero@correo.ec', ''],
      ['1353803344', 'Párraga Vera', 'Iker Sebastián', '2012-01-24', 'M', c9A, 'Cdla. El Maestro', 'Lorena Beatriz Vera Alcívar', '1310664455', 'Madre', '0994433556', 'lorena.vera@correo.ec', ''],

      // 8.º EGB "A" (Vespertina)
      ['1354012345', 'Santana Macías', 'Thiago Nicolás', '2013-04-02', 'M', c8A, 'Cdla. Fabián Palacios', 'Katiuska Yadira Macías Loor', '1313123457', 'Madre', '0997890543', 'katiuska.macias@correo.ec', ''],
      ['1354123456', 'Palacios Loor', 'Renata Valentina', '2013-07-11', 'F', c8A, 'Sector Pacheco', 'Víctor Manuel Palacios Mera', '1310234568', 'Padre', '0988901654', 'victor.palacios@correo.ec', ''],
      ['1354234567', 'Murillo Cedeño', 'Dylan Matías', '2013-09-29', 'M', c8A, 'Parroquia 18 de Octubre', 'Gabriela Fernanda Cedeño Vera', '1312345679', 'Madre', '0999012765', 'gabriela.cedeno@correo.ec', ''],
      ['1354345678', 'Cantos Zambrano', 'Luciana Sofía', '2013-01-16', 'F', c8A, 'Cdla. El Maestro', 'Edgar Danilo Cantos Ponce', '1309456780', 'Padre', '0980123876', 'edgar.cantos@correo.ec', ''],
      ['1354456789', 'Chávez Briones', 'Liam Alexander', '2013-10-05', 'M', c8A, 'Sector El Guabito', 'Sandra Lorena Briones Mendoza', '1311567891', 'Madre', '0991234980', 'sandra.briones@correo.ec', ''],
    ];

    const estByName = {};
    const allStudents = [];
    for (const row of roster) {
      const id = insertEst.run(...row).lastInsertRowid;
      const obj = { id, cedula: row[0], apellidos: row[1], nombres: row[2], curso_id: row[5], rep: row[7] };
      estByName[`${row[1]} ${row[2]}`] = obj;
      allStudents.push(obj);
    }

    // 5. Registros de Asistencia (Nov–Dic 2026)
    const insertAsis = db.prepare(`
      INSERT OR REPLACE INTO asistencias (
        estudiante_id, curso_id, asignatura_id, fecha, trimestre, hora_clase,
        estado, minutos_atraso, observacion, notificado_representante,
        medio_notificacion, fecha_notificacion, registrado_por
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `);

    const schoolDatesDec = [
      '2026-12-01', '2026-12-02', '2026-12-03', '2026-12-04',
      '2026-12-07', '2026-12-08', '2026-12-09', '2026-12-10', '2026-12-11',
      '2026-12-14', '2026-12-15', '2026-12-16', '2026-12-17', '2026-12-18',
      '2026-12-21', '2026-12-22', '2026-12-23',
    ];
    const historicalNovDates = [
      '2026-11-04', '2026-11-06', '2026-11-10', '2026-11-12', '2026-11-16', '2026-11-19',
      '2026-11-24', '2026-11-26', '2026-11-30',
    ];
    const allDates = [...historicalNovDates, ...schoolDatesDec];

    for (const est of allStudents) {
      const subs = subjectsByCurso[est.curso_id];
      const subCodes = Object.keys(subs);
      const primarySub = subs[subCodes[0]];
      const secondSub = subs[subCodes[subCodes.length - 1]];
      const thirdSub = subs[subCodes[3] || subCodes[1]];

      for (const fecha of allDates) {
        const trim = determineTrimestre(fecha, config);
        insertAsis.run(est.id, est.curso_id, primarySub, fecha, trim, '1', 'A', 0, '', 0, null, null, uTutorBgu);
        if (['01', '03', '07', '09', '11', '14', '16', '18', '21', '23', '04', '10', '16', '24', '30'].includes(fecha.slice(8))) {
          insertAsis.run(est.id, est.curso_id, secondSub, fecha, trim, '3', 'A', 0, '', 0, null, null, uTutorBgu);
        }
        if (['02', '04', '08', '10', '15', '17', '22', '06', '12', '19', '26'].includes(fecha.slice(8))) {
          insertAsis.run(est.id, est.curso_id, thirdSub, fecha, trim, '4', 'A', 0, '', 0, null, null, uDocente1);
        }
      }
    }

    // Escenarios normativos MINEDUC realistas
    const estMateo = estByName['Párraga Mendoza Mateo Sebastián'];
    const ciu2Bgu = subjectsByCurso[c2BguA].CIU;
    const mat2Bgu = subjectsByCurso[c2BguA].MAT;
    for (const f of ['2026-11-04', '2026-11-10', '2026-11-16', '2026-11-24', '2026-12-01', '2026-12-07', '2026-12-14']) {
      insertAsis.run(estMateo.id, c2BguA, ciu2Bgu, f, determineTrimestre(f, config), '3', 'FI', 0, 'Ausencia sin justificativo', 1, 'WHATSAPP', f, uTutorBgu);
    }
    const fugaMateo1Id = insertAsis.run(estMateo.id, c2BguA, ciu2Bgu, '2026-12-16', 3, '3', 'FG', 0, 'Abandonó el aula al cambio de hora sin permiso', 1, 'TELEFONO', '2026-12-16 10:15', uInspector).lastInsertRowid;
    const fugaMateo2Id = insertAsis.run(estMateo.id, c2BguA, ciu2Bgu, '2026-12-21', 3, '3', 'FG', 0, 'Salió del establecimiento por puerta posterior', 1, 'TELEFONO', '2026-12-21 10:05', uInspector).lastInsertRowid;
    insertAsis.run(estMateo.id, c2BguA, mat2Bgu, '2026-12-22', 3, '1', 'FI', 0, 'Falta injustificada consecutiva', 1, 'WHATSAPP', '2026-12-22', uTutorBgu);
    insertAsis.run(estMateo.id, c2BguA, mat2Bgu, '2026-12-23', 3, '1', 'FI', 0, 'Falta injustificada consecutiva', 0, null, null, uTutorBgu);

    const estKevin = estByName['Anchundia Ponce Kevin Andrés'];
    for (const [f, mins] of [['2026-12-01', 12], ['2026-12-03', 15], ['2026-12-08', 10], ['2026-12-11', 18], ['2026-12-15', 11], ['2026-12-18', 12]]) {
      insertAsis.run(estKevin.id, c2BguA, mat2Bgu, f, 3, '1', 'AT', mins, `Ingreso tardío (${mins} min)`, 0, null, null, uInspector);
    }
    insertAsis.run(estKevin.id, c2BguA, mat2Bgu, '2026-12-21', 3, '1', 'FI', 0, 'Ausencia reportada (en trámite de justificación)', 1, 'TELEFONO', '2026-12-21', uTutorBgu);
    insertAsis.run(estKevin.id, c2BguA, mat2Bgu, '2026-12-22', 3, '1', 'FI', 0, 'Ausencia reportada (en trámite de justificación)', 1, 'TELEFONO', '2026-12-22', uTutorBgu);

    const estBryan = estByName['Solórzano Pico Bryan Josué'];
    const his1Bgu = subjectsByCurso[c1BguA].HIS;
    for (const f of ['2026-11-06', '2026-11-12', '2026-11-19', '2026-11-26', '2026-12-02', '2026-12-04', '2026-12-08', '2026-12-10', '2026-12-15']) {
      insertAsis.run(estBryan.id, c1BguA, his1Bgu, f, determineTrimestre(f, config), '4', 'FI', 0, 'Inasistencia sin respaldo', 1, 'WHATSAPP', f, uDocente1);
    }
    const fugaBryanId = insertAsis.run(estBryan.id, c1BguA, his1Bgu, '2026-12-22', 3, '4', 'FG', 0, 'No ingresó a 4.ª hora; visto fuera del bloque de aulas', 0, null, null, uDocente1).lastInsertRowid;

    const estCristopher = estByName['Briones Delgado Cristopher Isaac'];
    for (const f of ['2026-12-15', '2026-12-16', '2026-12-17', '2026-12-18']) {
      insertAsis.run(estCristopher.id, c2BguA, mat2Bgu, f, 3, '1', 'FI', 0, 'Ausencia prolongada — pendiente Inspección General', 1, 'TELEFONO', f, uTutorBgu);
    }

    const estDayana = estByName['Cevallos Arteaga Dayana Lisbeth'];
    const mat10 = subjectsByCurso[c10A].MAT;
    for (const f of ['2026-11-10', '2026-11-12', '2026-12-02', '2026-12-03', '2026-12-14', '2026-12-15']) {
      insertAsis.run(estDayana.id, c10A, mat10, f, determineTrimestre(f, config), '1', 'FJ', 0, 'Justificado con certificado médico MSP (migraña)', 1, 'ESCRITO_PRESENCIAL', f, uTutorEgb);
    }

    const estErick = estByName['Mera Zambrano Erick Ronaldo'];
    const eca10 = subjectsByCurso[c10A].ECA;
    for (const f of ['2026-11-24', '2026-12-01', '2026-12-07', '2026-12-11', '2026-12-14']) {
      insertAsis.run(estErick.id, c10A, eca10, f, 3, '3', 'FI', 0, 'Falta sin justificar', 1, 'WHATSAPP', f, uTutorEgb);
    }
    for (const [f, mins] of [['2026-12-02', 8], ['2026-12-09', 14], ['2026-12-16', 10], ['2026-12-22', 9]]) {
      insertAsis.run(estErick.id, c10A, mat10, f, 3, '1', 'AT', mins, `Atraso jornada vespertina (${mins} min)`, 0, null, null, uInspector);
    }

    const estJonathan = estByName['Quijije Vélez Jonathan Ricardo'];
    const ciu3 = subjectsByCurso[c3BguA].CIU;
    const mat3 = subjectsByCurso[c3BguA].MAT;
    const fugaJonathanId = insertAsis.run(estJonathan.id, c3BguA, ciu3, '2026-12-18', 3, '3', 'FG', 0, 'Se retiró de aula sin permiso del docente', 1, 'TELEFONO', '2026-12-18 11:20', uInspector).lastInsertRowid;
    for (const [f, mins] of [['2026-12-04', 7], ['2026-12-10', 11], ['2026-12-17', 15]]) {
      insertAsis.run(estJonathan.id, c3BguA, mat3, f, 3, '1', 'AT', mins, `Atraso ingreso (${mins} min)`, 0, null, null, uInspector);
    }

    // Justificaciones
    const insertJust = db.prepare(`
      INSERT INTO justificaciones (
        codigo_tramite, estudiante_id, curso_id, fecha_inicio, fecha_fin, dias_ausencia,
        fecha_retorno, fecha_solicitud, dentro_plazo_48h, instancia_competente,
        motivo_categoria, descripcion, tipo_respaldo, referencia_documento,
        representante_solicitante, estado, registrado_por, revisado_por, fecha_revision, observacion_revision
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `);

    insertJust.run('JUS-2026-0001', estKevin.id, c2BguA, '2026-12-21', '2026-12-22', 2, '2026-12-23', '2026-12-23', 1, 'DOCENTE_TUTOR', 'MEDICO', 'Cuadro gripal agudo con reposo domiciliario indicado por centro de salud.', 'Certificado Médico MSP', 'MSP-PVO-2026-8841', 'Héctor Fabián Anchundia Vera', 'PENDIENTE', uInspectorMat, null, null, '');
    insertJust.run('JUS-2026-0002', estCristopher.id, c2BguA, '2026-12-15', '2026-12-18', 4, '2026-12-21', '2026-12-22', 1, 'INSPECTOR_GENERAL', 'MEDICO', 'Hospitalización ambulatoria por dengue sin signos de alarma — Hospital Verdi Cevallos Balda.', 'Certificado Médico Hospital Público (MSP)', 'HVCB-2026-44120', 'Carmen Elena Delgado Pico', 'PENDIENTE', uSubInspector, null, null, '');
    insertJust.run('JUS-2026-0003', estErick.id, c10A, '2026-12-14', '2026-12-14', 1, '2026-12-15', '2026-12-21', 0, 'DOCENTE_TUTOR', 'CALAMIDAD_DOMESTICA', 'Representante presenta oficio tardío por viaje familiar de emergencia a Chone.', 'Oficio firmado por representante', 'OF-REP-2026-119', 'Pedro José Mera Cedeño', 'PENDIENTE', uInspectorVesp, null, null, '');
    insertJust.run('JUS-2026-0004', estDayana.id, c10A, '2026-12-14', '2026-12-15', 2, '2026-12-16', '2026-12-16', 1, 'DOCENTE_TUTOR', 'MEDICO', 'Episodio de migraña severa con prescripción neurológica MSP.', 'Certificado Médico IESS / MSP', 'MSP-MAN-2026-3912', 'Martha Lucía Arteaga Mendoza', 'APROBADA', uInspectorVesp, uTutorEgb, '2026-12-16 14:30', 'Justificación aprobada dentro de 48h. Seguimiento DECE sugerido (Art. 171).');

    // Fugas
    const insertFuga = db.prepare(`
      INSERT INTO incidentes_fuga (
        codigo, asistencia_id, estudiante_id, curso_id, asignatura_id,
        fecha, hora_incidente, tipo_fuga, lugar_reportado, descripcion,
        reportado_por, notificado_representante, notificado_por, fecha_notificacion,
        medio_notificacion, persona_contactada, accion_inmediata, estado
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `);
    insertFuga.run('FUG-2026-0001', fugaMateo1Id, estMateo.id, c2BguA, ciu2Bgu, '2026-12-16', '09:40', 'HORA_CLASE', 'Bloque B — Canchas posteriores', 'Estudiante no ingresó a 3.ª hora de Educación para la Ciudadanía.', uInspectorMat, 1, uSubInspector, '2026-12-16 10:15', 'TELEFONO', 'Rosa Narcisa Mendoza Loor (Madre)', 'Retorno al aula, registro como falta injustificada (Art. 172) y llamada a la madre.', 'ACTA_FIRMADA');
    insertFuga.run('FUG-2026-0002', fugaMateo2Id, estMateo.id, c2BguA, ciu2Bgu, '2026-12-21', '09:35', 'ESTABLECIMIENTO', 'Puerta posterior Av. Universitaria', 'Reincidencia: abandonó el establecimiento sin autorización.', uInspector, 1, uInspector, '2026-12-21 10:05', 'TELEFONO', 'Rosa Narcisa Mendoza Loor (Madre)', 'Notificación urgente y derivación inmediata al DECE.', 'DERIVADO_DECE');
    insertFuga.run('FUG-2026-0003', fugaBryanId, estBryan.id, c1BguA, his1Bgu, '2026-12-22', '10:30', 'HORA_CLASE', 'Pasillo Bloque A — Bachillerato', 'Salió del salón al inicio de 4.ª hora de Historia sin autorización docente.', uDocente1, 0, null, null, null, null, 'Pendiente confirmación telefónica con representante legal.', 'ABIERTO');
    insertFuga.run('FUG-2026-0004', fugaJonathanId, estJonathan.id, c3BguA, ciu3, '2026-12-18', '10:15', 'HORA_CLASE', 'Bar escolar / patios centrales', 'Permaneció fuera del aula durante 3.ª hora sin pase de salida.', uSubInspector, 1, uInspectorMat, '2026-12-18 11:20', 'TELEFONO', 'Miriam Lorena Vélez Loor (Madre)', 'Diálogo reflexivo y notificación telefónica.', 'NOTIFICADO');

    // Actas
    const insertActa = db.prepare(`
      INSERT INTO actas_compromiso (
        codigo, estudiante_id, curso_id, fecha, motivo, antecedentes,
        compromisos_estudiante, compromisos_representante, seguimiento_institucional,
        firmado_representante, firmado_estudiante, emitido_por, estado
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `);
    insertActa.run('ACT-2026-0001', estMateo.id, c2BguA, '2026-12-17', 'FUGA', 'Acumulación de faltas injustificadas y fuga registrada el 16/12/2026 (FUG-2026-0001).', 'Asistir puntualmente a todas las horas de clase y permanecer dentro del aula.', 'Realizar seguimiento diario de asistencia y acudir a los llamados de Inspección General.', 'Control diario por Docente Tutor e Inspección General durante 30 días.', 1, 1, uInspector, 'INCUMPLIDA');
    insertActa.run('ACT-2026-0002', estKevin.id, c2BguA, '2026-12-18', 'ATRASOS_REITERADOS', 'Acumulación de 6 atrasos en Tercer Trimestre (78 min).', 'Ingresar al establecimiento antes de las 07:00 en jornada matutina.', 'Garantizar la salida oportuna del hogar y verificar puntualidad semanal.', 'Verificación semanal en Inspección General.', 1, 1, uInspector, 'VIGENTE');

    // DECE
    const insertDece = db.prepare(`
      INSERT INTO derivaciones_dece (
        codigo, estudiante_id, curso_id, fecha_derivacion, motivo, urgencia,
        descripcion, derivado_por, asignado_a, estado, acciones_realizadas,
        requiere_visita_domiciliaria, fecha_ultimo_seguimiento
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `);
    insertDece.run('DECE-2026-0001', estMateo.id, c2BguA, '2026-12-21', 'RIESGO_REPROBACION_10PCT', 'URGENTE', 'Estudiante supera el 10% de inasistencias injustificadas en Educación para la Ciudadanía (11.25%) con reincidencia de fugas.', uInspector, uDece, 'VISITA_DOMICILIARIA', 'Entrevista inicial realizada el 22/12/2026. Visita domiciliaria y plan psicosocial programados.', 1, '2026-12-22');
    insertDece.run('DECE-2026-0002', estDayana.id, c10A, '2026-12-16', 'INASISTENCIA_RECURRENTE_ART171', 'MEDIA', 'Inasistencias recurrentes justificadas (6 faltas médicas MSP). Se activa Art. 171 LOEI.', uTutorEgb, uDece, 'EN_ATENCION', 'Coordinación de tutorías académicas de apoyo con docentes de 10.º EGB "A".', 0, '2026-12-19');

    // Notificaciones
    const insertNotif = db.prepare(`
      INSERT INTO notificaciones_representante (
        codigo, estudiante_id, curso_id, tipo, asunto, mensaje,
        medio, enviado_por, fecha_envio, acuse_recibo
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `);
    insertNotif.run('NOT-2026-0001', estMateo.id, c2BguA, 'ALERTA_10_PORCIENTO', 'Alerta Crítica MINEDUC: Superación del 10% de inasistencias injustificadas', 'Estimada Sra. Rosa Mendoza, la Unidad Educativa Fiscal "Portoviejo" comunica que su representado Mateo Párraga Mendoza supera el 10% de inasistencias injustificadas en Educación para la Ciudadanía.', 'WHATSAPP', uInspector, '2026-12-21 10:25', 1);
    insertNotif.run('NOT-2026-0002', estKevin.id, c2BguA, 'CITACION_INSPECCION', 'Citación a Inspección General por reiteración de atrasos', 'Estimado Sr. Héctor Anchundia, se convoca a usted a Inspección General para suscribir Acta de Compromiso por acumulación de 6 atrasos.', 'TELEFONO', uInspector, '2026-12-18 08:30', 1);

    db.exec('COMMIT;');
    return { seeded: true };
  } catch (err) {
    db.exec('ROLLBACK;');
    throw err;
  }
}

if (require.main === module) {
  const forceReset = process.argv.includes('--reset');
  const res = seedDatabase(forceReset);
  console.log(res.seeded ? 'Base de datos UEFP inicializada (Matutina y Vespertina).' : 'La base de datos ya contiene datos.');
  closeDb();
}

module.exports = { seedDatabase, getDefaultSubjectsForCourse };
