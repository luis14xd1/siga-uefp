import React, { useState } from 'react';
import {
  LayoutDashboard,
  ClipboardCheck,
  Users,
  FileCheck2,
  ShieldAlert,
  HeartHandshake,
  FileSpreadsheet,
  Settings,
  LogOut,
  Menu,
  X,
  Smartphone,
  Wifi,
  WifiOff,
  Cloud,
  UserCog,
  Maximize2,
  Minimize2,
  Sun,
  Moon,
} from 'lucide-react';
import { InstitucionConfig, User } from '../types';
import { ROL_LABELS } from '../lib/format';
import { ThemeMode } from '../lib/theme';
import { EscudoUefp } from './EscudoUefp';

export type NavSection =
  | 'dashboard'
  | 'asistencia'
  | 'estudiantes'
  | 'justificaciones'
  | 'fugas'
  | 'seguimiento'
  | 'reportes'
  | 'personal'
  | 'configuracion';

interface LayoutProps {
  user: User;
  config: InstitucionConfig | null;
  active: NavSection;
  onNavigate: (section: NavSection) => void;
  onLogout: () => void;
  onOpenMobileCloud: () => void;
  isFullscreen: boolean;
  onToggleFullscreen: () => void;
  theme: ThemeMode;
  onToggleTheme: () => void;
  online: boolean;
  realtimeConnected: boolean;
  dispositivosConectados: number;
  pendingOfflineCount: number;
  syncToast: { mensaje: string; urgente?: boolean } | null;
  badges?: {
    justificacionesPendientes: number;
    fugasSinNotificar: number;
    casosDeceActivos: number;
  };
  children: React.ReactNode;
}

export const Layout: React.FC<LayoutProps> = ({
  user,
  config,
  active,
  onNavigate,
  onLogout,
  onOpenMobileCloud,
  isFullscreen,
  onToggleFullscreen,
  theme,
  onToggleTheme,
  online,
  realtimeConnected,
  dispositivosConectados,
  pendingOfflineCount,
  syncToast,
  badges,
  children,
}) => {
  const [mobileOpen, setMobileOpen] = useState(false);

  const navGroups: {
    label: string;
    items: { id: NavSection; label: string; icon: React.ReactNode; badge?: number; badgeTone?: string }[];
  }[] = [
    {
      label: 'Control Diario',
      items: [
        { id: 'dashboard', label: 'Tablero Institucional', icon: <LayoutDashboard className="w-4 h-4" /> },
        { id: 'asistencia', label: 'Toma de Asistencia', icon: <ClipboardCheck className="w-4 h-4" /> },
        { id: 'estudiantes', label: 'Estudiantes y Regla 10%', icon: <Users className="w-4 h-4" /> },
      ],
    },
    {
      label: 'Protocolos MINEDEC',
      items: [
        {
          id: 'justificaciones',
          label: 'Justificaciones (48h)',
          icon: <FileCheck2 className="w-4 h-4" />,
          badge: badges?.justificacionesPendientes,
          badgeTone: 'bg-amber-400 text-navy-950',
        },
        {
          id: 'fugas',
          label: 'Control de Fugas (Art. 172)',
          icon: <ShieldAlert className="w-4 h-4" />,
          badge: badges?.fugasSinNotificar,
          badgeTone: 'bg-rose-500 text-white',
        },
        {
          id: 'seguimiento',
          label: 'Actas, DECE y Citaciones',
          icon: <HeartHandshake className="w-4 h-4" />,
          badge: badges?.casosDeceActivos,
          badgeTone: 'bg-purple-400 text-navy-950',
        },
      ],
    },
    {
      label: 'Gestión Oficial',
      items: [
        { id: 'reportes', label: 'Reportes MINEDEC', icon: <FileSpreadsheet className="w-4 h-4" /> },
        { id: 'personal', label: 'Personal y Accesos', icon: <UserCog className="w-4 h-4" /> },
        { id: 'configuracion', label: 'Configuración y Normativa', icon: <Settings className="w-4 h-4" /> },
      ],
    },
  ];

  const handleNav = (id: NavSection) => {
    onNavigate(id);
    setMobileOpen(false);
  };

  const sidebarContent = (
    <div className="flex flex-col h-full bg-navy-900 dark:bg-[#091324] text-white dark:border-r dark:border-[#1e2d47]">
      <div className="tricolor-bar shrink-0" />
      <div className="px-4 py-4 border-b border-white/10">
        <div className="flex items-center gap-3">
          <EscudoUefp config={config} size="sm" />
          <div className="min-w-0">
            <h1 className="text-sm font-extrabold tracking-tight leading-tight truncate">
              U. E. Fiscal Portoviejo
            </h1>
            <p className="text-[11px] text-amber-300/90 font-medium truncate">
              AMIE {config?.codigo_amie || '13H00288'} · Distrito 13D01
            </p>
          </div>
        </div>
      </div>

      <nav className="flex-1 overflow-y-auto px-3 py-4 space-y-5">
        {navGroups.map((group) => (
          <div key={group.label}>
            <p className="px-3 text-[10px] font-bold uppercase tracking-widest text-navy-300 mb-1.5">
              {group.label}
            </p>
            <div className="space-y-1">
              {group.items.map((item) => {
                const isActive = active === item.id;
                return (
                  <button
                    key={item.id}
                    onClick={() => handleNav(item.id)}
                    className={`w-full flex items-center justify-between gap-2 px-3 py-2.5 rounded-xl text-xs font-semibold transition ${
                      isActive
                        ? 'bg-navy-600 text-white shadow-sm ring-1 ring-white/15'
                        : 'text-navy-100 hover:bg-white/10 hover:text-white'
                    }`}
                  >
                    <span className="flex items-center gap-2.5 truncate">
                      {item.icon}
                      <span className="truncate">{item.label}</span>
                    </span>
                    {item.badge && item.badge > 0 ? (
                      <span
                        className={`px-1.5 py-0.5 rounded-full text-[10px] font-extrabold tabular-nums ${
                          item.badgeTone || 'bg-amber-400 text-navy-950'
                        }`}
                      >
                        {item.badge}
                      </span>
                    ) : null}
                  </button>
                );
              })}
            </div>
          </div>
        ))}

        {/* Acceso directo a App Móvil y Nube */}
        <div className="pt-2">
          <button
            onClick={() => {
              setMobileOpen(false);
              onOpenMobileCloud();
            }}
            className="w-full flex items-center gap-2.5 px-3 py-2.5 rounded-xl text-xs font-bold bg-amber-400/15 hover:bg-amber-400/25 text-amber-200 border border-amber-400/30 transition"
          >
            <Smartphone className="w-4 h-4 shrink-0" />
            <span className="truncate">Instalar en Teléfono / Nube</span>
          </button>
        </div>
      </nav>

      <div className="p-3 border-t border-white/10 bg-navy-950/50 space-y-1.5">
        <div className="px-2.5 py-2 rounded-xl bg-white/5 mb-1">
          <p className="text-xs font-bold text-white truncate">{user.nombre}</p>
          <p className="text-[11px] text-amber-300 font-semibold">{ROL_LABELS[user.rol]}</p>
        </div>
        <button
          onClick={onToggleTheme}
          className="w-full flex items-center justify-center gap-2 py-2 px-3 rounded-xl text-xs font-semibold text-navy-100 hover:text-white bg-white/5 hover:bg-white/10 transition"
        >
          {theme === 'dark' ? (
            <>
              <Sun className="w-3.5 h-3.5 text-amber-300" />
              <span>Cambiar a Modo Claro</span>
            </>
          ) : (
            <>
              <Moon className="w-3.5 h-3.5 text-sky-300" />
              <span>Cambiar a Modo Oscuro</span>
            </>
          )}
        </button>
        <button
          onClick={onLogout}
          className="w-full flex items-center justify-center gap-2 py-2 px-3 rounded-xl text-xs font-semibold text-navy-200 hover:text-white hover:bg-white/10 transition"
        >
          <LogOut className="w-3.5 h-3.5" />
          <span>Cerrar sesión</span>
        </button>
      </div>
    </div>
  );

  return (
    <div className="min-h-screen flex bg-[#f4f6fa] pb-16 lg:pb-0">
      <aside className="hidden lg:block w-64 shrink-0 sticky top-0 h-screen no-print">
        {sidebarContent}
      </aside>

      {mobileOpen && (
        <div className="fixed inset-0 z-50 lg:hidden flex no-print">
          <div className="w-68 max-w-[82vw] h-full shadow-2xl">{sidebarContent}</div>
          <div className="flex-1 bg-slate-900/50" onClick={() => setMobileOpen(false)} />
        </div>
      )}

      <div className="flex-1 min-w-0 flex flex-col">
        <header className="sticky top-0 z-30 bg-white/95 backdrop-blur border-b border-slate-200 no-print">
          <div className="tricolor-bar lg:hidden" />
          <div className="px-4 sm:px-6 lg:px-8 h-14 flex items-center justify-between gap-3">
            <div className="flex items-center gap-3 min-w-0">
              <button
                onClick={() => setMobileOpen(!mobileOpen)}
                className="lg:hidden p-2 rounded-lg text-slate-600 hover:bg-slate-100"
                aria-label="Menú"
              >
                {mobileOpen ? <X className="w-5 h-5" /> : <Menu className="w-5 h-5" />}
              </button>
              <div className="min-w-0">
                <p className="text-xs font-extrabold text-navy-900 truncate">
                  SIGA-UEFP · Control de Asistencia Normado (MINEDEC)
                </p>
                <p className="text-[11px] text-slate-500 hidden sm:block truncate">
                  Año Lectivo {config?.anio_lectivo || '2026 - 2027'} · Matutina y Vespertina · LOEI
                </p>
              </div>
            </div>

            <div className="flex items-center gap-2 shrink-0">
              {/* Estado de Sincronización en Tiempo Real + Offline */}
              <button
                onClick={onOpenMobileCloud}
                className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-[11px] font-bold border transition ${
                  !online
                    ? 'bg-amber-50 text-amber-800 border-amber-300'
                    : realtimeConnected
                    ? 'bg-emerald-50 text-emerald-800 border-emerald-200 hover:bg-emerald-100'
                    : 'bg-slate-100 text-slate-700 border-slate-200'
                }`}
                title="Estado de sincronización en tiempo real y app móvil"
              >
                {!online ? (
                  <>
                    <WifiOff className="w-3.5 h-3.5" />
                    <span className="hidden sm:inline">Sin señal (Offline)</span>
                  </>
                ) : (
                  <>
                    <Wifi className="w-3.5 h-3.5 text-emerald-600" />
                    <span className="hidden sm:inline">
                      En vivo{dispositivosConectados > 0 ? ` · ${dispositivosConectados}` : ''}
                    </span>
                    {config?.supabase_enabled ? <Cloud className="w-3.5 h-3.5 text-sky-600" /> : null}
                  </>
                )}
                {pendingOfflineCount > 0 && (
                  <span className="px-1.5 py-0.2 rounded-full bg-amber-500 text-white text-[10px]">
                    {pendingOfflineCount}
                  </span>
                )}
              </button>

              <button
                onClick={onOpenMobileCloud}
                className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-navy-900 hover:bg-navy-800 text-white text-[11px] font-bold transition"
              >
                <Smartphone className="w-3.5 h-3.5 text-amber-300" />
                <span className="hidden md:inline">App Móvil / Nube</span>
              </button>

              <button
                onClick={onToggleTheme}
                title={theme === 'dark' ? 'Cambiar a modo claro' : 'Activar modo oscuro'}
                className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-full bg-slate-100 hover:bg-slate-200 text-navy-900 border border-slate-200 text-[11px] font-bold transition"
                aria-label={theme === 'dark' ? 'Cambiar a modo claro' : 'Activar modo oscuro'}
              >
                {theme === 'dark' ? (
                  <>
                    <Sun className="w-3.5 h-3.5 text-amber-400" />
                    <span className="hidden lg:inline">Claro</span>
                  </>
                ) : (
                  <>
                    <Moon className="w-3.5 h-3.5 text-navy-700" />
                    <span className="hidden lg:inline">Oscuro</span>
                  </>
                )}
              </button>

              <button
                onClick={onToggleFullscreen}
                title={isFullscreen ? 'Salir de pantalla completa (Esc)' : 'Activar pantalla completa'}
                className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-full bg-slate-100 hover:bg-slate-200 text-navy-900 border border-slate-200 text-[11px] font-bold transition"
                aria-label={isFullscreen ? 'Salir de pantalla completa' : 'Pantalla completa'}
              >
                {isFullscreen ? <Minimize2 className="w-3.5 h-3.5" /> : <Maximize2 className="w-3.5 h-3.5" />}
                <span className="hidden xl:inline">{isFullscreen ? 'Salir' : 'Pantalla Completa'}</span>
              </button>
            </div>
          </div>
        </header>

        {/* Toast de sincronización en tiempo real */}
        {syncToast && (
          <div className="fixed bottom-20 lg:bottom-5 right-4 z-50 max-w-sm no-print">
            <div
              className={`rounded-2xl px-4 py-3 shadow-xl border text-xs font-bold flex items-center gap-2.5 ${
                syncToast.urgente
                  ? 'bg-rose-700 text-white border-rose-500'
                  : 'bg-navy-900 text-white border-navy-700'
              }`}
            >
              <span className="w-2 h-2 rounded-full bg-emerald-400 animate-ping shrink-0" />
              <span>{syncToast.mensaje}</span>
            </div>
          </div>
        )}

        <main className="flex-1 p-4 sm:p-6 lg:p-7 w-full">
          {children}
        </main>

        {/* Barra Inferior Rápida para Teléfonos (App Móvil PWA) */}
        <nav className="lg:hidden fixed bottom-0 inset-x-0 z-40 bg-white border-t border-slate-200 grid grid-cols-5 h-15 px-1 py-1 shadow-lg no-print">
          {[
            { id: 'dashboard', label: 'Inicio', icon: <LayoutDashboard className="w-4 h-4" /> },
            { id: 'asistencia', label: 'Asistencia', icon: <ClipboardCheck className="w-4 h-4" /> },
            { id: 'estudiantes', label: 'Alumnos', icon: <Users className="w-4 h-4" /> },
            { id: 'fugas', label: 'Fugas', icon: <ShieldAlert className="w-4 h-4" /> },
            { id: 'reportes', label: 'Reportes', icon: <FileSpreadsheet className="w-4 h-4" /> },
          ].map((item) => {
            const isActive = active === item.id;
            return (
              <button
                key={item.id}
                onClick={() => handleNav(item.id as NavSection)}
                className={`flex flex-col items-center justify-center gap-0.5 py-1 rounded-xl text-[10px] font-bold transition ${
                  isActive ? 'text-navy-900 bg-navy-50' : 'text-slate-500'
                }`}
              >
                {item.icon}
                <span>{item.label}</span>
              </button>
            );
          })}
        </nav>
      </div>
    </div>
  );
};
