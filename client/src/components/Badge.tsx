import React from 'react';
import { EstadoAsistencia, EstadoRiesgo10 } from '../types';
import { ASISTENCIA_META, RIESGO_META } from '../lib/format';

export const AsistenciaBadge: React.FC<{ estado: EstadoAsistencia; showFull?: boolean }> = ({
  estado,
  showFull = false,
}) => {
  const m = ASISTENCIA_META[estado] || ASISTENCIA_META.A;
  return (
    <span
      className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-xs font-semibold border ${m.bg} ${m.text} ${m.border}`}
    >
      <span>{m.code}</span>
      {showFull && <span className="font-medium">· {m.short}</span>}
    </span>
  );
};

export const RiesgoBadge: React.FC<{ estado: EstadoRiesgo10; pct?: number }> = ({ estado, pct }) => {
  const m = RIESGO_META[estado] || RIESGO_META.NORMAL;
  return (
    <span
      className={`inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-xs font-semibold border tabular-nums ${m.bg} ${m.text} ${m.border}`}
    >
      <span
        className={`w-1.5 h-1.5 rounded-full ${
          estado === 'REPROBACION_10PCT'
            ? 'bg-rose-600'
            : estado === 'RIESGO_CRITICO'
            ? 'bg-orange-500'
            : estado === 'ALERTA_PREVENTIVA'
            ? 'bg-amber-500'
            : 'bg-emerald-500'
        }`}
      />
      <span>{pct !== undefined ? `${pct.toFixed(1)}% · ` : ''}{m.label}</span>
    </span>
  );
};

export const StatusPill: React.FC<{
  label: string;
  tone?: 'slate' | 'emerald' | 'amber' | 'rose' | 'sky' | 'purple' | 'orange';
}> = ({ label, tone = 'slate' }) => {
  const tones: Record<string, string> = {
    slate: 'bg-slate-100 text-slate-700 border-slate-200',
    emerald: 'bg-emerald-50 text-emerald-700 border-emerald-200',
    amber: 'bg-amber-50 text-amber-800 border-amber-200',
    rose: 'bg-rose-50 text-rose-700 border-rose-200',
    sky: 'bg-sky-50 text-sky-700 border-sky-200',
    purple: 'bg-purple-50 text-purple-800 border-purple-200',
    orange: 'bg-orange-50 text-orange-800 border-orange-200',
  };
  return (
    <span className={`inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-semibold border ${tones[tone]}`}>
      {label}
    </span>
  );
};
