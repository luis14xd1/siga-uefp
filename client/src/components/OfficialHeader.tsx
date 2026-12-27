import React from 'react';
import { InstitucionConfig } from '../types';
import { EscudoUefp } from './EscudoUefp';

interface OfficialHeaderProps {
  config: InstitucionConfig;
  tituloDocumento: string;
  subtitulo?: string;
  codigoDocumento?: string;
}

export const OfficialHeader: React.FC<OfficialHeaderProps> = ({
  config,
  tituloDocumento,
  subtitulo,
  codigoDocumento,
}) => {
  return (
    <div className="border-b-2 border-navy-900 pb-4 mb-5">
      <div className="tricolor-bar mb-3 rounded-full" />
      <div className="flex items-center justify-between gap-4">
        <div className="flex items-center gap-3">
          <EscudoUefp config={config} size="md" />
          <div>
            <p className="text-[11px] font-bold uppercase tracking-wider text-slate-600">
              República del Ecuador · Ministerio de Educación
            </p>
            <h2 className="text-base sm:text-lg font-extrabold text-navy-900 uppercase leading-tight">
              {config.nombre}
            </h2>
            <p className="text-[11px] text-slate-600">
              {config.zona} · Distrito {config.distrito} · Código AMIE: <strong>{config.codigo_amie}</strong>
            </p>
            <p className="text-[11px] text-slate-500">
              {config.direccion} · {config.canton} – {config.provincia}
            </p>
          </div>
        </div>

        <div className="text-right shrink-0">
          <div className="inline-block bg-navy-50 border border-navy-200 rounded-lg px-3 py-1.5 text-right">
            <p className="text-[10px] font-bold uppercase tracking-wider text-navy-700">
              Año Lectivo {config.anio_lectivo}
            </p>
            <p className="text-[11px] font-semibold text-slate-700">Régimen {config.regimen}</p>
            {codigoDocumento && (
              <p className="text-[11px] font-mono font-bold text-navy-900 mt-0.5">{codigoDocumento}</p>
            )}
          </div>
        </div>
      </div>

      <div className="mt-4 bg-navy-900 text-white px-4 py-2 rounded-lg flex flex-wrap items-center justify-between gap-2">
        <h3 className="text-xs sm:text-sm font-bold uppercase tracking-wide">{tituloDocumento}</h3>
        {subtitulo && <span className="text-xs text-navy-100 font-medium">{subtitulo}</span>}
      </div>
    </div>
  );
};
