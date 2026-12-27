-- =============================================================================
-- SIGA-UEFP · Unidad Educativa Fiscal "Portoviejo" (AMIE 13H00288)
-- Esquema PostgreSQL 17 + RLS Estricto + Índices 2.000+ estudiantes + Realtime
-- Aplicado en proyecto Supabase: siga-uefp-portoviejo (gbnjkmijdtjrrwwihxxg)
-- =============================================================================

CREATE TABLE IF NOT EXISTS public.perfiles_institucionales (
  user_id UUID PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
  nombre TEXT NOT NULL,
  email TEXT NOT NULL UNIQUE,
  rol TEXT NOT NULL CHECK (rol IN ('RECTOR', 'INSPECTOR_GENERAL', 'DOCENTE_TUTOR', 'DOCENTE', 'DECE')),
  cargo TEXT NOT NULL DEFAULT 'Personal Institucional',
  activo BOOLEAN NOT NULL DEFAULT TRUE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS public.institucion_config (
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
  inspector_general_nombre TEXT NOT NULL,
  coordinador_dece_nombre TEXT NOT NULL,
  trimestre1_inicio TEXT NOT NULL,
  trimestre1_fin TEXT NOT NULL,
  trimestre2_inicio TEXT NOT NULL,
  trimestre2_fin TEXT NOT NULL,
  trimestre3_inicio TEXT NOT NULL,
  trimestre3_fin TEXT NOT NULL,
  limite_reprobacion_pct NUMERIC(5,2) NOT NULL DEFAULT 10.0,
  alerta_preventiva_pct NUMERIC(5,2) NOT NULL DEFAULT 5.0,
  alerta_critica_pct NUMERIC(5,2) NOT NULL DEFAULT 8.0,
  plazo_justificacion_horas INTEGER NOT NULL DEFAULT 48,
  dias_max_tutor INTEGER NOT NULL DEFAULT 2,
  atrasos_alerta INTEGER NOT NULL DEFAULT 3,
  atrasos_citacion INTEGER NOT NULL DEFAULT 5,
  faltas_justificadas_alerta_dece INTEGER NOT NULL DEFAULT 5,
  dias_laborables_anio INTEGER NOT NULL DEFAULT 200,
  escudo_data_url TEXT DEFAULT '',
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS public.cursos (
  id BIGINT PRIMARY KEY,
  nivel TEXT NOT NULL CHECK (nivel IN ('EGB_ELEMENTAL', 'EGB_MEDIA', 'EGB_SUPERIOR', 'BGU', 'BGU_TECNICO')),
  grado TEXT NOT NULL,
  especialidad TEXT NOT NULL DEFAULT 'Educación General Básica',
  paralelo TEXT NOT NULL,
  jornada TEXT NOT NULL CHECK (jornada IN ('Matutina', 'Vespertina')),
  tutor_id BIGINT,
  anio_lectivo TEXT NOT NULL,
  activo INTEGER NOT NULL DEFAULT 1,
  UNIQUE (grado, especialidad, paralelo, jornada, anio_lectivo)
);

CREATE TABLE IF NOT EXISTS public.asignaturas (
  id BIGINT PRIMARY KEY,
  curso_id BIGINT NOT NULL REFERENCES public.cursos(id) ON DELETE CASCADE,
  codigo TEXT NOT NULL,
  nombre TEXT NOT NULL,
  docente_id BIGINT,
  horas_semanales INTEGER NOT NULL DEFAULT 4,
  horas_anuales_planificadas INTEGER NOT NULL DEFAULT 160,
  activo INTEGER NOT NULL DEFAULT 1
);

CREATE TABLE IF NOT EXISTS public.estudiantes (
  id BIGINT PRIMARY KEY,
  cedula TEXT NOT NULL UNIQUE,
  apellidos TEXT NOT NULL,
  nombres TEXT NOT NULL,
  fecha_nacimiento TEXT,
  genero TEXT CHECK (genero IN ('M', 'F', 'O')) DEFAULT 'M',
  curso_id BIGINT NOT NULL REFERENCES public.cursos(id) ON DELETE RESTRICT,
  direccion TEXT,
  representante_nombre TEXT NOT NULL,
  representante_cedula TEXT NOT NULL,
  representante_parentesco TEXT NOT NULL DEFAULT 'Madre',
  representante_telefono TEXT NOT NULL,
  representante_email TEXT,
  estado TEXT NOT NULL CHECK (estado IN ('ACTIVO', 'TRASLADADO', 'RETIRADO')) DEFAULT 'ACTIVO',
  observaciones_medicas TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS public.asistencias (
  id BIGINT PRIMARY KEY,
  estudiante_id BIGINT NOT NULL REFERENCES public.estudiantes(id) ON DELETE CASCADE,
  curso_id BIGINT NOT NULL REFERENCES public.cursos(id) ON DELETE CASCADE,
  asignatura_id BIGINT REFERENCES public.asignaturas(id) ON DELETE SET NULL,
  fecha TEXT NOT NULL,
  trimestre INTEGER NOT NULL CHECK (trimestre IN (1, 2, 3)) DEFAULT 1,
  hora_clase TEXT NOT NULL DEFAULT '1',
  estado TEXT NOT NULL CHECK (estado IN ('A', 'AT', 'FI', 'FJ', 'FG', 'PE')),
  minutos_atraso INTEGER NOT NULL DEFAULT 0,
  observacion TEXT DEFAULT '',
  notificado_representante INTEGER NOT NULL DEFAULT 0,
  medio_notificacion TEXT,
  fecha_notificacion TEXT,
  justificacion_id BIGINT,
  registrado_por BIGINT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS public.justificaciones (
  id BIGINT PRIMARY KEY,
  codigo_tramite TEXT NOT NULL UNIQUE,
  estudiante_id BIGINT NOT NULL REFERENCES public.estudiantes(id) ON DELETE CASCADE,
  curso_id BIGINT NOT NULL REFERENCES public.cursos(id) ON DELETE CASCADE,
  fecha_inicio TEXT NOT NULL,
  fecha_fin TEXT NOT NULL,
  dias_ausencia INTEGER NOT NULL DEFAULT 1,
  fecha_retorno TEXT NOT NULL,
  fecha_solicitud TEXT NOT NULL,
  dentro_plazo_48h INTEGER NOT NULL DEFAULT 1,
  instancia_competente TEXT NOT NULL CHECK (instancia_competente IN ('DOCENTE_TUTOR', 'INSPECTOR_GENERAL')),
  motivo_categoria TEXT NOT NULL,
  descripcion TEXT NOT NULL,
  tipo_respaldo TEXT NOT NULL,
  referencia_documento TEXT DEFAULT '',
  representante_solicitante TEXT NOT NULL,
  estado TEXT NOT NULL CHECK (estado IN ('PENDIENTE', 'APROBADA', 'RECHAZADA')) DEFAULT 'PENDIENTE',
  revisado_por BIGINT,
  fecha_revision TEXT,
  observacion_revision TEXT DEFAULT '',
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS public.incidentes_fuga (
  id BIGINT PRIMARY KEY,
  codigo TEXT NOT NULL UNIQUE,
  asistencia_id BIGINT REFERENCES public.asistencias(id) ON DELETE SET NULL,
  estudiante_id BIGINT NOT NULL REFERENCES public.estudiantes(id) ON DELETE CASCADE,
  curso_id BIGINT NOT NULL REFERENCES public.cursos(id) ON DELETE CASCADE,
  asignatura_id BIGINT REFERENCES public.asignaturas(id) ON DELETE SET NULL,
  fecha TEXT NOT NULL,
  hora_incidente TEXT NOT NULL,
  tipo_fuga TEXT NOT NULL CHECK (tipo_fuga IN ('HORA_CLASE', 'ESTABLECIMIENTO')),
  lugar_reportado TEXT NOT NULL,
  descripcion TEXT NOT NULL,
  reportado_por BIGINT,
  notificado_representante INTEGER NOT NULL DEFAULT 0,
  fecha_notificacion TEXT,
  medio_notificacion TEXT,
  persona_contactada TEXT,
  accion_inmediata TEXT DEFAULT '',
  estado TEXT NOT NULL CHECK (estado IN ('ABIERTO', 'NOTIFICADO', 'ACTA_FIRMADA', 'DERIVADO_DECE', 'CERRADO')) DEFAULT 'ABIERTO',
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS public.actas_compromiso (
  id BIGINT PRIMARY KEY,
  codigo TEXT NOT NULL UNIQUE,
  estudiante_id BIGINT NOT NULL REFERENCES public.estudiantes(id) ON DELETE CASCADE,
  curso_id BIGINT NOT NULL REFERENCES public.cursos(id) ON DELETE CASCADE,
  fecha TEXT NOT NULL,
  motivo TEXT NOT NULL,
  antecedentes TEXT NOT NULL,
  compromisos_estudiante TEXT NOT NULL,
  compromisos_representante TEXT NOT NULL,
  seguimiento_institucional TEXT NOT NULL,
  firmado_representante INTEGER NOT NULL DEFAULT 0,
  firmado_estudiante INTEGER NOT NULL DEFAULT 0,
  emitido_por BIGINT,
  estado TEXT NOT NULL CHECK (estado IN ('VIGENTE', 'CUMPLIDA', 'INCUMPLIDA')) DEFAULT 'VIGENTE',
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS public.derivaciones_dece (
  id BIGINT PRIMARY KEY,
  codigo TEXT NOT NULL UNIQUE,
  estudiante_id BIGINT NOT NULL REFERENCES public.estudiantes(id) ON DELETE CASCADE,
  curso_id BIGINT NOT NULL REFERENCES public.cursos(id) ON DELETE CASCADE,
  fecha_derivacion TEXT NOT NULL,
  motivo TEXT NOT NULL,
  urgencia TEXT NOT NULL CHECK (urgencia IN ('MEDIA', 'ALTA', 'URGENTE')) DEFAULT 'ALTA',
  descripcion TEXT NOT NULL,
  derivado_por BIGINT,
  asignado_a BIGINT,
  estado TEXT NOT NULL CHECK (estado IN ('PENDIENTE', 'EN_ATENCION', 'VISITA_DOMICILIARIA', 'SEGUIMIENTO', 'CERRADO')) DEFAULT 'PENDIENTE',
  acciones_realizadas TEXT DEFAULT '',
  requiere_visita_domiciliaria INTEGER NOT NULL DEFAULT 0,
  fecha_ultimo_seguimiento TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS public.notificaciones_representante (
  id BIGINT PRIMARY KEY,
  codigo TEXT NOT NULL UNIQUE,
  estudiante_id BIGINT NOT NULL REFERENCES public.estudiantes(id) ON DELETE CASCADE,
  curso_id BIGINT NOT NULL REFERENCES public.cursos(id) ON DELETE CASCADE,
  tipo TEXT NOT NULL,
  asunto TEXT NOT NULL,
  mensaje TEXT NOT NULL,
  medio TEXT NOT NULL,
  enviado_por BIGINT,
  fecha_envio TEXT NOT NULL,
  acuse_recibo INTEGER NOT NULL DEFAULT 0,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_pg_asignaturas_curso_id ON public.asignaturas (curso_id);
CREATE INDEX IF NOT EXISTS idx_pg_estudiantes_curso_estado ON public.estudiantes (curso_id, estado);
CREATE INDEX IF NOT EXISTS idx_pg_estudiantes_apellidos ON public.estudiantes (apellidos, nombres);
CREATE INDEX IF NOT EXISTS idx_pg_asistencias_est_asig_estado ON public.asistencias (estudiante_id, asignatura_id, estado, trimestre);
CREATE INDEX IF NOT EXISTS idx_pg_asistencias_curso_fecha ON public.asistencias (curso_id, fecha);
CREATE INDEX IF NOT EXISTS idx_pg_asistencias_asignatura_id ON public.asistencias (asignatura_id);
CREATE INDEX IF NOT EXISTS idx_pg_justificaciones_estudiante_id ON public.justificaciones (estudiante_id);
CREATE INDEX IF NOT EXISTS idx_pg_justificaciones_curso_id ON public.justificaciones (curso_id);
CREATE INDEX IF NOT EXISTS idx_pg_fugas_asistencia_id ON public.incidentes_fuga (asistencia_id);
CREATE INDEX IF NOT EXISTS idx_pg_fugas_estudiante_notif ON public.incidentes_fuga (estudiante_id, notificado_representante);
CREATE INDEX IF NOT EXISTS idx_pg_fugas_curso_id ON public.incidentes_fuga (curso_id);
CREATE INDEX IF NOT EXISTS idx_pg_fugas_asignatura_id ON public.incidentes_fuga (asignatura_id);
CREATE INDEX IF NOT EXISTS idx_pg_actas_estudiante_id ON public.actas_compromiso (estudiante_id);
CREATE INDEX IF NOT EXISTS idx_pg_actas_curso_id ON public.actas_compromiso (curso_id);
CREATE INDEX IF NOT EXISTS idx_pg_dece_estudiante_id ON public.derivaciones_dece (estudiante_id);
CREATE INDEX IF NOT EXISTS idx_pg_dece_curso_id ON public.derivaciones_dece (curso_id);
CREATE INDEX IF NOT EXISTS idx_pg_notif_estudiante_id ON public.notificaciones_representante (estudiante_id);
CREATE INDEX IF NOT EXISTS idx_pg_notif_curso_id ON public.notificaciones_representante (curso_id);

ALTER TABLE public.perfiles_institucionales ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.institucion_config ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.cursos ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.asignaturas ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.estudiantes ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.asistencias ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.justificaciones ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.incidentes_fuga ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.actas_compromiso ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.derivaciones_dece ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.notificaciones_representante ENABLE ROW LEVEL SECURITY;

CREATE POLICY "perfiles_select_own" ON public.perfiles_institucionales
  FOR SELECT TO authenticated
  USING (user_id = (SELECT auth.uid()));

CREATE POLICY "config_select_staff" ON public.institucion_config
  FOR SELECT TO authenticated
  USING (EXISTS (SELECT 1 FROM public.perfiles_institucionales p WHERE p.user_id = (SELECT auth.uid()) AND p.activo = true));

CREATE POLICY "config_insert_admin" ON public.institucion_config
  FOR INSERT TO authenticated
  WITH CHECK (EXISTS (SELECT 1 FROM public.perfiles_institucionales p WHERE p.user_id = (SELECT auth.uid()) AND p.activo = true AND p.rol IN ('RECTOR', 'INSPECTOR_GENERAL')));

CREATE POLICY "config_update_admin" ON public.institucion_config
  FOR UPDATE TO authenticated
  USING (EXISTS (SELECT 1 FROM public.perfiles_institucionales p WHERE p.user_id = (SELECT auth.uid()) AND p.activo = true AND p.rol IN ('RECTOR', 'INSPECTOR_GENERAL')))
  WITH CHECK (EXISTS (SELECT 1 FROM public.perfiles_institucionales p WHERE p.user_id = (SELECT auth.uid()) AND p.activo = true AND p.rol IN ('RECTOR', 'INSPECTOR_GENERAL')));

DO $$
DECLARE
  tbl TEXT;
BEGIN
  FOREACH tbl IN ARRAY ARRAY[
    'cursos', 'asignaturas', 'estudiantes', 'asistencias',
    'justificaciones', 'incidentes_fuga', 'actas_compromiso',
    'derivaciones_dece', 'notificaciones_representante'
  ] LOOP
    EXECUTE format(
      'CREATE POLICY "%s_select_staff" ON public.%I FOR SELECT TO authenticated USING (EXISTS (SELECT 1 FROM public.perfiles_institucionales p WHERE p.user_id = (SELECT auth.uid()) AND p.activo = true))',
      tbl, tbl
    );
    EXECUTE format(
      'CREATE POLICY "%s_insert_staff" ON public.%I FOR INSERT TO authenticated WITH CHECK (EXISTS (SELECT 1 FROM public.perfiles_institucionales p WHERE p.user_id = (SELECT auth.uid()) AND p.activo = true))',
      tbl, tbl
    );
    EXECUTE format(
      'CREATE POLICY "%s_update_staff" ON public.%I FOR UPDATE TO authenticated USING (EXISTS (SELECT 1 FROM public.perfiles_institucionales p WHERE p.user_id = (SELECT auth.uid()) AND p.activo = true)) WITH CHECK (EXISTS (SELECT 1 FROM public.perfiles_institucionales p WHERE p.user_id = (SELECT auth.uid()) AND p.activo = true))',
      tbl, tbl
    );
    EXECUTE format(
      'CREATE POLICY "%s_delete_admin" ON public.%I FOR DELETE TO authenticated USING (EXISTS (SELECT 1 FROM public.perfiles_institucionales p WHERE p.user_id = (SELECT auth.uid()) AND p.activo = true AND p.rol IN (''RECTOR'', ''INSPECTOR_GENERAL'')))',
      tbl, tbl
    );
  END LOOP;
END $$;

ALTER PUBLICATION supabase_realtime ADD TABLE public.cursos;
ALTER PUBLICATION supabase_realtime ADD TABLE public.estudiantes;
ALTER PUBLICATION supabase_realtime ADD TABLE public.asistencias;
ALTER PUBLICATION supabase_realtime ADD TABLE public.justificaciones;
ALTER PUBLICATION supabase_realtime ADD TABLE public.incidentes_fuga;
ALTER PUBLICATION supabase_realtime ADD TABLE public.actas_compromiso;
ALTER PUBLICATION supabase_realtime ADD TABLE public.derivaciones_dece;
ALTER PUBLICATION supabase_realtime ADD TABLE public.notificaciones_representante;
