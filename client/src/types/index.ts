export type RolUsuario =
  | 'ADMINISTRADOR'
  | 'RECTOR'
  | 'VICERRECTOR'
  | 'INSPECTOR_GENERAL'
  | 'SUBINSPECTOR_GENERAL'
  | 'INSPECTOR'
  | 'DOCENTE_TUTOR'
  | 'DOCENTE'
  | 'DECE';

export type EstadoAsistencia = 'A' | 'AT' | 'FI' | 'FJ' | 'FG' | 'PE';

export type EstadoRiesgo10 = 'NORMAL' | 'ALERTA_PREVENTIVA' | 'RIESGO_CRITICO' | 'REPROBACION_10PCT';

export interface User {
  id: number;
  nombre: string;
  email: string;
  rol: RolUsuario;
  cedula: string;
  cargo: string;
  jornada_asignada?: 'Matutina' | 'Vespertina' | 'Ambas';
  telefono?: string;
  activo?: number;
}

export interface InstitucionConfig {
  id: number;
  nombre: string;
  codigo_amie: string;
  zona: string;
  distrito: string;
  provincia: string;
  canton: string;
  parroquia: string;
  direccion: string;
  sostenimiento: string;
  regimen: string;
  anio_lectivo: string;
  rector_nombre: string;
  vicerrector_nombre: string;
  vicerrector_vespertina_nombre?: string;
  inspector_general_nombre: string;
  subinspector_general_nombre?: string;
  coordinador_dece_nombre: string;
  trimestre1_inicio: string;
  trimestre1_fin: string;
  trimestre2_inicio: string;
  trimestre2_fin: string;
  trimestre3_inicio: string;
  trimestre3_fin: string;
  limite_reprobacion_pct: number;
  alerta_preventiva_pct: number;
  alerta_critica_pct: number;
  plazo_justificacion_horas: number;
  dias_max_tutor: number;
  atrasos_alerta: number;
  atrasos_citacion: number;
  faltas_justificadas_alerta_dece: number;
  dias_laborables_anio: number;
  escudo_data_url?: string;
  updated_at?: string;
  supabase_url?: string;
  supabase_anon_key?: string;
  supabase_enabled?: number;
  last_cloud_sync?: string;
}

export interface Asignatura {
  id: number;
  curso_id: number;
  codigo: string;
  nombre: string;
  docente_id: number | null;
  docente_nombre?: string;
  horas_semanales: number;
  horas_anuales_planificadas: number;
}

export interface Curso {
  id: number;
  nivel: 'EGB_ELEMENTAL' | 'EGB_MEDIA' | 'EGB_SUPERIOR' | 'BGU' | 'BGU_TECNICO';
  grado: string;
  especialidad: string;
  paralelo: string;
  jornada: 'Matutina' | 'Vespertina';
  tutor_id: number | null;
  tutor_nombre?: string;
  anio_lectivo: string;
  total_estudiantes?: number;
  asignaturas: Asignatura[];
}

export interface AlertaNormativa {
  codigo: string;
  nivel: 'CRITICA' | 'ALTA' | 'MEDIA';
  titulo: string;
  detalle: string;
  articulo_loei: string;
  accion_recomendada: string;
}

export interface MetricaAsignatura {
  asignatura_id: number;
  codigo: string;
  nombre: string;
  docente_nombre: string;
  horas_semanales: number;
  horas_anuales_planificadas: number;
  registradas: number;
  asistencias: number;
  atrasos: number;
  faltas_injustificadas: number;
  faltas_justificadas: number;
  fugas: number;
  injustificadas_computables: number;
  porcentaje_injustificadas: number;
  horas_limite_10pct: number;
  horas_restantes_antes_limite: number;
  estado_10pct: EstadoRiesgo10;
}

export interface TotalesAsistencia {
  total_registros: number;
  asistencias: number;
  atrasos: number;
  minutos_atraso_total: number;
  faltas_injustificadas: number;
  faltas_justificadas: number;
  fugas: number;
  permisos: number;
  total_injustificadas_computables: number;
}

export interface EstudianteResumen {
  id: number;
  cedula: string;
  apellidos: string;
  nombres: string;
  fecha_nacimiento?: string;
  genero?: string;
  curso_id: number;
  nivel: string;
  grado: string;
  especialidad: string;
  paralelo: string;
  jornada: string;
  direccion?: string;
  representante_nombre: string;
  representante_cedula: string;
  representante_parentesco: string;
  representante_telefono: string;
  representante_email?: string;
  estado: string;
  observaciones_medicas?: string;
  tutor_nombre?: string;
  metricas: {
    totales: TotalesAsistencia;
    porcentaje_asistencia_efectiva: number;
    max_pct_injustificadas_asignatura: number;
    asignatura_mayor_riesgo: {
      id: number;
      nombre: string;
      porcentaje: number;
      injustificadas: number;
      horas_anuales: number;
    } | null;
    estado_normativo_general: EstadoRiesgo10;
    faltas_consecutivas: number;
    fugas_sin_notificar: number;
    total_alertas: number;
    alerta_principal: AlertaNormativa | null;
  };
}

export interface Justificacion {
  id: number;
  codigo_tramite: string;
  estudiante_id: number;
  curso_id: number;
  apellidos?: string;
  nombres?: string;
  cedula?: string;
  representante_telefono?: string;
  grado?: string;
  especialidad?: string;
  paralelo?: string;
  jornada?: string;
  fecha_inicio: string;
  fecha_fin: string;
  dias_ausencia: number;
  fecha_retorno: string;
  fecha_solicitud: string;
  dentro_plazo_48h: number;
  instancia_competente: 'DOCENTE_TUTOR' | 'INSPECTOR_GENERAL';
  motivo_categoria: string;
  descripcion: string;
  tipo_respaldo: string;
  referencia_documento: string;
  representante_solicitante: string;
  estado: 'PENDIENTE' | 'APROBADA' | 'RECHAZADA';
  registrado_por_nombre?: string;
  registrado_por_cargo?: string;
  revisado_por_nombre?: string;
  revisado_por_cargo?: string;
  fecha_revision?: string;
  observacion_revision?: string;
}

export interface IncidenteFuga {
  id: number;
  codigo: string;
  asistencia_id: number | null;
  estudiante_id: number;
  curso_id: number;
  asignatura_id: number | null;
  apellidos?: string;
  nombres?: string;
  cedula?: string;
  representante_nombre?: string;
  representante_telefono?: string;
  grado?: string;
  especialidad?: string;
  paralelo?: string;
  jornada?: string;
  asignatura_nombre?: string;
  reportado_por_nombre?: string;
  reportado_por_cargo?: string;
  reportado_por_rol?: string;
  notificado_por_nombre?: string;
  notificado_por_cargo?: string;
  fecha: string;
  hora_incidente: string;
  tipo_fuga: 'HORA_CLASE' | 'ESTABLECIMIENTO';
  lugar_reportado: string;
  descripcion: string;
  notificado_representante: number;
  fecha_notificacion?: string;
  medio_notificacion?: string;
  persona_contactada?: string;
  accion_inmediata?: string;
  estado: 'ABIERTO' | 'NOTIFICADO' | 'ACTA_FIRMADA' | 'DERIVADO_DECE' | 'CERRADO';
}

export interface ActaCompromiso {
  id: number;
  codigo: string;
  estudiante_id: number;
  curso_id: number;
  apellidos?: string;
  nombres?: string;
  cedula?: string;
  representante_nombre?: string;
  representante_cedula?: string;
  representante_telefono?: string;
  grado?: string;
  especialidad?: string;
  paralelo?: string;
  jornada?: string;
  fecha: string;
  motivo: string;
  antecedentes: string;
  compromisos_estudiante: string;
  compromisos_representante: string;
  seguimiento_institucional: string;
  firmado_representante: number;
  firmado_estudiante: number;
  emitido_por_nombre?: string;
  estado: 'VIGENTE' | 'CUMPLIDA' | 'INCUMPLIDA';
}

export interface DerivacionDece {
  id: number;
  codigo: string;
  estudiante_id: number;
  curso_id: number;
  apellidos?: string;
  nombres?: string;
  cedula?: string;
  representante_nombre?: string;
  representante_telefono?: string;
  grado?: string;
  especialidad?: string;
  paralelo?: string;
  jornada?: string;
  fecha_derivacion: string;
  motivo: string;
  urgencia: 'MEDIA' | 'ALTA' | 'URGENTE';
  descripcion: string;
  derivado_por_nombre?: string;
  asignado_a_nombre?: string;
  estado: 'PENDIENTE' | 'EN_ATENCION' | 'VISITA_DOMICILIARIA' | 'SEGUIMIENTO' | 'CERRADO';
  acciones_realizadas: string;
  requiere_visita_domiciliaria: number;
  fecha_ultimo_seguimiento?: string;
}

export interface NotificacionRepresentante {
  id: number;
  codigo: string;
  estudiante_id: number;
  curso_id: number;
  apellidos?: string;
  nombres?: string;
  cedula?: string;
  representante_nombre?: string;
  representante_telefono?: string;
  grado?: string;
  paralelo?: string;
  jornada?: string;
  tipo: string;
  asunto: string;
  mensaje: string;
  medio: string;
  enviado_por_nombre?: string;
  fecha_envio: string;
  acuse_recibo: number;
}
