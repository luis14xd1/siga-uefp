import React from 'react';
import { InstitucionConfig } from '../types';

interface EscudoUefpProps {
  config?: InstitucionConfig | null;
  size?: 'sm' | 'md' | 'lg';
  className?: string;
}

export const EscudoUefp: React.FC<EscudoUefpProps> = ({ config, size = 'md', className = '' }) => {
  const sizes = {
    sm: 'w-10 h-10',
    md: 'w-14 h-14',
    lg: 'w-20 h-20',
  };

  const hasCustom = Boolean(config?.escudo_data_url);
  const src = config?.escudo_data_url || '/icons/uefp-escudo.svg';

  return (
    <div
      className={`${sizes[size]} rounded-xl overflow-hidden shrink-0 flex items-center justify-center ${
        hasCustom ? 'bg-white border border-amber-400/70' : 'bg-navy-900 border border-amber-400/60'
      } shadow-sm ${className}`}
    >
      <img
        src={src}
        alt="Escudo Unidad Educativa Fiscal Portoviejo"
        className="w-full h-full object-contain p-0.5"
      />
    </div>
  );
};
