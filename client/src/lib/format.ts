import { EstadoAsistencia, EstadoRiesgo10, RolUsuario } from '../types';

export const ASISTENCIA_META: Record<
  EstadoAsistencia,
  { code: EstadoAsistencia; label: string; short: string; bg: string; text: string; border: string; activeBg: string }
> = {
  A: {
    code: 'A',
    label: 'Asistencia',
    short: 'Presente',
    bg: 'bg-emerald-50',
    text: 'text-emerald-700',
    border: 'border-emerald-200',
    activeBg: 'bg-emerald-600 text-white border-emerald-600',
  },
  AT: {
    code: 'AT',
    label: 'Atraso',
    short: 'Atraso',
    bg: 'bg-amber-50',
    text: 'text-amber-800',
    border: 'border-amber-200',
    activeBg: 'bg-amber-500 text-white border-amber-500',
  },
  FI: {
    code: 'FI',
    label: 'Falta Injustificada',
    short: 'F. Injust.',
    bg: 'bg-rose-50',
    text: 'text-rose-700',
    border: 'border-rose-200',
    activeBg: 'bg-rose-600 text-white border-rose-600',
  },
  FJ: {
    code: 'FJ',
    label: 'Falta Justificada',
    short: 'F. Justif.',
    bg: 'bg-sky-50',
    text: 'text-sky-700',
    border: 'border-sky-200',
    activeBg: 'bg-sky-600 text-white border-sky-600',
  },
  FG: {
    code: 'FG',
    label: 'Fuga (Art. 172)',
    short: 'Fuga',
    bg: 'bg-purple-50',
    text: 'text-purple-800',
    border: 'border-purple-300',
    activeBg: 'bg-purple-700 text-white border-purple-700',
  },
  PE: {
    code: 'PE',
    label: 'Permiso Autorizado',
    short: 'Permiso',
    bg: 'bg-teal-50',
    text: 'text-teal-700',
    border: 'border-teal-200',
    activeBg: 'bg-teal-600 text-white border-teal-600',
  },
};

export const RIESGO_META: Record<
  EstadoRiesgo10,
  { label: string; bg: string; text: string; border: string }
> = {
  NORMAL: {
    label: 'Normal (< 5%)',
    bg: 'bg-emerald-50',
    text: 'text-emerald-700',
    border: 'border-emerald-200',
  },
  ALERTA_PREVENTIVA: {
    label: 'Alerta Preventiva (5%–7.9%)',
    bg: 'bg-amber-50',
    text: 'text-amber-800',
    border: 'border-amber-200',
  },
  RIESGO_CRITICO: {
    label: 'Riesgo Crítico (8%–9.9%)',
    bg: 'bg-orange-50',
    text: 'text-orange-800',
    border: 'border-orange-300',
  },
  REPROBACION_10PCT: {
    label: 'Excede 10% (Riesgo Reprobación)',
    bg: 'bg-rose-100',
    text: 'text-rose-800',
    border: 'border-rose-300',
  },
};

export const ROL_LABELS: Record<RolUsuario, string> = {
  ADMINISTRADOR: 'Administrador',
  RECTOR: 'Rector / Rectora',
  VICERRECTOR: 'Vicerrector / Vicerrectora',
  INSPECTOR_GENERAL: 'Inspector General',
  SUBINSPECTOR_GENERAL: 'Subinspector General',
  INSPECTOR: 'Inspector de Curso',
  DOCENTE_TUTOR: 'Docente Tutor',
  DOCENTE: 'Docente de Asignatura',
  DECE: 'Personal DECE (Coord. / Analista)',
};

export const MOTIVO_JUSTIFICACION_LABELS: Record<string, string> = {
  MEDICO: 'Salud / Certificado Médico',
  CALAMIDAD_DOMESTICA: 'Calamidad Doméstica',
  FUERZA_MAYOR: 'Fuerza Mayor / Caso Fortuito',
  CITACION_OFICIAL: 'Citación Judicial o Pública',
  REPRESENTACION_INSTITUCIONAL: 'Representación Institucional',
  OTRO: 'Otro Motivo Documentado',
};

export const MOTIVO_ACTA_LABELS: Record<string, string> = {
  ATRASOS_REITERADOS: 'Reincidencia en Atrasos',
  FALTAS_INJUSTIFICADAS: 'Faltas Injustificadas Reiteradas',
  FUGA: 'Fuga / Abandono de Jornada (Art. 172)',
  RIESGO_10_PORCIENTO: 'Riesgo de Reprobación por Límite del 10%',
  CONVIVENCIA: 'Acuerdo de Convivencia Escolar',
};

export const MOTIVO_DECE_LABELS: Record<string, string> = {
  INASISTENCIA_RECURRENTE_ART171: 'Inasistencia Recurrente Justificada (Art. 171)',
  RIESGO_REPROBACION_10PCT: 'Riesgo de Reprobación por Faltas (> 8% / 10%)',
  FUGAS_REITERADAS: 'Fugas Reiteradas / Riesgo de Abandono',
  ATRASOS_CRONICOS: 'Atrasos Crónicos / Factores Familiares',
  ALERTA_VULNERABILIDAD: 'Alerta de Vulnerabilidad Psicosocial',
};

export function formatCursoLabel(c: { grado?: string; especialidad?: string; paralelo?: string; jornada?: string }) {
  if (!c.grado) return '';
  const esp = c.especialidad && c.especialidad !== 'Educación General Básica' ? ` ${c.especialidad}` : '';
  return `${c.grado}${esp} "${c.paralelo || ''}"${c.jornada ? ` · ${c.jornada}` : ''}`;
}

export function formatFechaEC(fecha?: string | null) {
  if (!fecha) return '—';
  const clean = fecha.slice(0, 10);
  const parts = clean.split('-');
  if (parts.length !== 3) return fecha;
  const meses = ['ene', 'feb', 'mar', 'abr', 'may', 'jun', 'jul', 'ago', 'sep', 'oct', 'nov', 'dic'];
  const mIdx = Number(parts[1]) - 1;
  return `${parts[2]} ${meses[mIdx] || parts[1]} ${parts[0]}`;
}

export function buildWhatsAppMessage(params: {
  representante: string;
  estudiante: string;
  curso: string;
  asunto: string;
  detalle: string;
}) {
  return `Estimado/a ${params.representante},\n\nLa Unidad Educativa Fiscal "Portoviejo" (Código AMIE 13H00288) le informa respecto a su representado/a *${params.estudiante}* (${params.curso}):\n\n*${params.asunto}*\n${params.detalle}\n\nDe conformidad con el Reglamento General a la LOEI (Arts. 170–172), solicitamos su pronta atención y acercamiento a Inspección General / Docente Tutor.\n\nAtentamente,\nInspección General — Unidad Educativa Fiscal "Portoviejo"`;
}
