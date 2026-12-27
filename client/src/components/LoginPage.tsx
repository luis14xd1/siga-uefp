import React, { useState } from 'react';
import { ShieldCheck, Lock, UserCheck, ArrowRight, Scale, BookOpenCheck, AlertTriangle, Sun, Moon } from 'lucide-react';
import { apiFetch, setToken } from '../lib/api';
import { ThemeMode } from '../lib/theme';
import { User } from '../types';

interface LoginPageProps {
  theme: ThemeMode;
  onToggleTheme: () => void;
  onLogin: (user: User) => void;
}

export const LoginPage: React.FC<LoginPageProps> = ({ theme, onToggleTheme, onLogin }) => {
  const [identifier, setIdentifier] = useState('');
  const [password, setPassword] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setLoading(true);
    try {
      const data = await apiFetch<{ token: string; user: User }>('/api/auth/login', {
        method: 'POST',
        body: JSON.stringify({ identifier: identifier.trim(), password }),
      });
      setToken(data.token);
      onLogin(data.user);
    } catch (err: any) {
      setError(err.message || 'No se pudo iniciar sesión. Verifique su ID/Cédula y contraseña.');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="min-h-screen flex flex-col bg-[#f4f6fa]">
      <div className="tricolor-bar w-full" />
      <div className="flex-1 grid lg:grid-cols-12">
        {/* Panel Institucional Izquierdo */}
        <div className="lg:col-span-5 bg-navy-900 text-white p-8 sm:p-12 flex flex-col justify-between relative overflow-hidden">
          <div className="absolute -right-24 -top-24 w-72 h-72 rounded-full bg-navy-700/30 blur-2xl pointer-events-none" />
          <div className="absolute -left-20 -bottom-24 w-80 h-80 rounded-full bg-amber-400/10 blur-3xl pointer-events-none" />

          <div className="relative z-10">
            <div className="flex items-center gap-3 mb-8">
              <div className="w-12 h-12 rounded-xl overflow-hidden bg-white/10 border border-amber-400/60 flex items-center justify-center shrink-0">
                <img src="/icons/uefp-escudo.svg" alt="Escudo UEFP" className="w-full h-full object-contain p-0.5" />
              </div>
              <div>
                <p className="text-[11px] uppercase tracking-widest text-navy-200 font-semibold">
                  Ministerio de Educación del Ecuador
                </p>
                <p className="text-xs text-amber-300 font-semibold">Zona 4 · Distrito 13D01 · AMIE 13H00288</p>
              </div>
            </div>

            <h1 className="text-3xl sm:text-4xl font-extrabold tracking-tight leading-tight">
              Sistema de Control de Asistencia Estudiantil
            </h1>
            <p className="text-lg text-navy-100 font-medium mt-2">
              Unidad Educativa Fiscal &ldquo;Portoviejo&rdquo;
            </p>
            <p className="text-sm text-navy-200/90 mt-4 leading-relaxed">
              Plataforma oficial de control diario de asistencias, faltas, atrasos y fugas,
              regida por la Ley Orgánica de Educación Intercultural (LOEI), su Reglamento General
              y la normativa del Ministerio de Educación.
            </p>

            <div className="mt-8 space-y-3.5">
              <div className="flex items-start gap-3 bg-white/5 border border-white/10 rounded-xl p-3.5">
                <Scale className="w-5 h-5 text-amber-300 shrink-0 mt-0.5" />
                <div>
                  <p className="text-xs font-bold uppercase tracking-wide text-white">
                    Regla del 10% y Plazo Legal de 48 Horas
                  </p>
                  <p className="text-xs text-navy-200 mt-0.5">
                    Cálculo automático por asignatura en EGB Superior, BGU Ciencias, BI y Bachillerato Técnico; competencia Tutor (≤ 2 días) vs. Inspección General (&gt; 2 días).
                  </p>
                </div>
              </div>
              <div className="flex items-start gap-3 bg-white/5 border border-white/10 rounded-xl p-3.5">
                <AlertTriangle className="w-5 h-5 text-rose-300 shrink-0 mt-0.5" />
                <div>
                  <p className="text-xs font-bold uppercase tracking-wide text-white">
                    Protocolo Art. 172 (Fugas) y Trazabilidad
                  </p>
                  <p className="text-xs text-navy-200 mt-0.5">
                    Registro auditable de Inspector General, Subinspector, Inspectores y Docentes responsables de cada toma de asistencia, justificación o fuga.
                  </p>
                </div>
              </div>
              <div className="flex items-start gap-3 bg-white/5 border border-white/10 rounded-xl p-3.5">
                <BookOpenCheck className="w-5 h-5 text-emerald-300 shrink-0 mt-0.5" />
                <div>
                  <p className="text-xs font-bold uppercase tracking-wide text-white">
                    Sincronización en Tiempo Real en la Nube
                  </p>
                  <p className="text-xs text-navy-200 mt-0.5">
                    Respaldo automático en Supabase Cloud y reportes oficiales MINEDUC en formato A4 y Excel.
                  </p>
                </div>
              </div>
            </div>
          </div>

          <div className="relative z-10 mt-8 pt-4 border-t border-white/10 text-xs text-navy-300">
            Av. Universitaria, Parroquia 12 de Marzo · Portoviejo, Manabí · Jornadas Matutina y Vespertina
          </div>
        </div>

        {/* Panel de Acceso Derecho (Sin modo demo) */}
        <div className="lg:col-span-7 flex items-center justify-center p-6 sm:p-12 relative">
          <button
            type="button"
            onClick={onToggleTheme}
            className="absolute top-5 right-5 inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full bg-white border border-slate-200 text-xs font-bold text-navy-900 shadow-sm hover:bg-slate-50 transition"
            title={theme === 'dark' ? 'Cambiar a modo claro' : 'Activar modo oscuro'}
          >
            {theme === 'dark' ? (
              <>
                <Sun className="w-3.5 h-3.5 text-amber-400" />
                <span>Modo Claro</span>
              </>
            ) : (
              <>
                <Moon className="w-3.5 h-3.5 text-navy-700" />
                <span>Modo Oscuro</span>
              </>
            )}
          </button>
          <div className="w-full max-w-md">
            <div className="bg-white rounded-2xl shadow-lg border border-slate-200 p-7 sm:p-9">
              <div className="flex items-center gap-2.5 mb-2">
                <ShieldCheck className="w-6 h-6 text-navy-600" />
                <h2 className="text-2xl font-extrabold text-navy-900">Ingreso Institucional</h2>
              </div>
              <p className="text-sm text-slate-500 mb-6">
                Ingrese con su <strong>ID / número de cédula</strong> o <strong>correo institucional</strong> asignado.
              </p>

              {error && (
                <div className="mb-4 px-4 py-3 rounded-xl bg-rose-50 border border-rose-200 text-rose-700 text-sm font-medium">
                  {error}
                </div>
              )}

              <form onSubmit={handleSubmit} className="space-y-4">
                <div>
                  <label className="block text-xs font-bold uppercase tracking-wider text-slate-600 mb-1.5">
                    ID / Número de Cédula o Correo Institucional
                  </label>
                  <div className="relative">
                    <UserCheck className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
                    <input
                      type="text"
                      value={identifier}
                      onChange={(e) => setIdentifier(e.target.value)}
                      autoComplete="username"
                      autoFocus
                      required
                      className="w-full pl-10 pr-4 py-3 rounded-xl border border-slate-300 text-sm focus:outline-none focus:ring-2 focus:ring-navy-500 focus:border-navy-500"
                      placeholder="Ingrese su cédula o correo"
                    />
                  </div>
                </div>

                <div>
                  <label className="block text-xs font-bold uppercase tracking-wider text-slate-600 mb-1.5">
                    Contraseña
                  </label>
                  <div className="relative">
                    <Lock className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
                    <input
                      type="password"
                      value={password}
                      onChange={(e) => setPassword(e.target.value)}
                      autoComplete="current-password"
                      required
                      className="w-full pl-10 pr-4 py-3 rounded-xl border border-slate-300 text-sm focus:outline-none focus:ring-2 focus:ring-navy-500 focus:border-navy-500"
                      placeholder="••••••••"
                    />
                  </div>
                </div>

                <button
                  type="submit"
                  disabled={loading}
                  className="w-full py-3.5 px-4 rounded-xl bg-navy-900 hover:bg-navy-800 text-white font-bold text-sm flex items-center justify-center gap-2 transition shadow-sm disabled:opacity-60"
                >
                  <span>{loading ? 'Verificando acceso...' : 'Ingresar a SIGA-UEFP'}</span>
                  <ArrowRight className="w-4 h-4" />
                </button>
              </form>

              <div className="mt-6 pt-5 border-t border-slate-100 text-xs text-slate-500 leading-relaxed">
                Acceso exclusivo para personal autorizado de la Unidad Educativa Fiscal &ldquo;Portoviejo&rdquo;. La creación de cuentas de docentes, inspectores y registro de estudiantes es administrada únicamente por el <strong>Administrador del sistema</strong>.
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
