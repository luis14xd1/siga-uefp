import React, { useCallback, useEffect, useRef, useState } from 'react';
import { apiFetch, getToken, setToken } from './lib/api';
import {
  connectRealtimeStream,
  flushOfflineQueue,
  getOfflineQueue,
} from './lib/realtime';
import {
  enterFullscreen,
  isAutoFullscreenEnabled,
  isFullscreenActive,
  isStandalonePwa,
  toggleFullscreen,
} from './lib/fullscreen';
import { applyTheme, getInitialTheme, saveAndApplyTheme, ThemeMode } from './lib/theme';
import { InstitucionConfig, User } from './types';
import { LoginPage } from './components/LoginPage';
import { Layout, NavSection } from './components/Layout';
import { StudentDetailModal } from './components/StudentDetailModal';
import { MobileCloudModal } from './components/MobileCloudModal';
import { DashboardPage } from './pages/DashboardPage';
import { TomaAsistenciaPage } from './pages/TomaAsistenciaPage';
import { EstudiantesPage } from './pages/EstudiantesPage';
import { JustificacionesPage } from './pages/JustificacionesPage';
import { FugasPage } from './pages/FugasPage';
import { SeguimientoDecePage } from './pages/SeguimientoDecePage';
import { ReportesMineducPage } from './pages/ReportesMineducPage';
import { PersonalPage } from './pages/PersonalPage';
import { ConfiguracionPage } from './pages/ConfiguracionPage';

export function App() {
  const [user, setUser] = useState<User | null>(null);
  const [booting, setBooting] = useState(true);
  const [config, setConfig] = useState<InstitucionConfig | null>(null);
  const [publicBranding, setPublicBranding] = useState<Partial<InstitucionConfig> | null>(null);
  const [active, setActive] = useState<NavSection>('dashboard');
  const lastFocusSyncRef = useRef(0);
  const [selectedStudentId, setSelectedStudentId] = useState<number | null>(null);
  const [showMobileCloud, setShowMobileCloud] = useState(false);

  const [online, setOnline] = useState(typeof navigator !== 'undefined' ? navigator.onLine : true);
  const [realtimeConnected, setRealtimeConnected] = useState(false);
  const [dispositivosConectados, setDispositivosConectados] = useState(1);
  const [pendingOfflineCount, setPendingOfflineCount] = useState(0);
  const [syncVersion, setSyncVersion] = useState(0);
  const [syncToast, setSyncToast] = useState<{ mensaje: string; urgente?: boolean } | null>(null);
  const [deferredInstallPrompt, setDeferredInstallPrompt] = useState<any>(null);
  const [isFullscreen, setIsFullscreen] = useState(false);
  const [theme, setTheme] = useState<ThemeMode>(() => getInitialTheme());

  useEffect(() => {
    applyTheme(theme);
  }, [theme]);

  const handleToggleTheme = () => {
    setTheme((prev) => saveAndApplyTheme(prev === 'dark' ? 'light' : 'dark'));
  };

  const [badges, setBadges] = useState({
    justificacionesPendientes: 0,
    fugasSinNotificar: 0,
    casosDeceActivos: 0,
  });

  const showToast = useCallback((mensaje: string, urgente = false) => {
    setSyncToast({ mensaje, urgente });
    setTimeout(() => {
      setSyncToast((prev) => (prev?.mensaje === mensaje ? null : prev));
    }, 4500);
  }, []);

  const refreshMeta = useCallback(async () => {
    try {
      const [cfgRes, dashRes] = await Promise.all([
        apiFetch<{ config: InstitucionConfig }>('/api/config'),
        apiFetch<any>('/api/dashboard'),
      ]);
      setConfig(cfgRes.config);
      setPublicBranding(cfgRes.config);
      setBadges({
        justificacionesPendientes: dashRes.resumen.justificaciones_pendientes || 0,
        fugasSinNotificar: dashRes.resumen.fugas_sin_notificar || 0,
        casosDeceActivos: dashRes.resumen.casos_dece_activos || 0,
      });
    } catch {
      // handled globally
    }
  }, []);

  // Cargar identidad pública (escudo oficial) incluso antes de iniciar sesión
  useEffect(() => {
    fetch('/api/config/public', { cache: 'no-store' })
      .then((r) => (r.ok ? r.json() : null))
      .then((d) => {
        if (d?.config) setPublicBranding(d.config);
      })
      .catch(() => {});
  }, []);

  // Capturar evento nativo de instalación PWA (Android Chrome / Desktop Edge/Chrome)
  useEffect(() => {
    const onBeforeInstall = (e: Event) => {
      e.preventDefault();
      setDeferredInstallPrompt(e);
    };
    window.addEventListener('beforeinstallprompt', onBeforeInstall);
    return () => window.removeEventListener('beforeinstallprompt', onBeforeInstall);
  }, []);

  // Pantalla completa automática al primer clic/toque (respetando políticas del navegador)
  useEffect(() => {
    const syncFsState = () => setIsFullscreen(isFullscreenActive());
    document.addEventListener('fullscreenchange', syncFsState);
    document.addEventListener('webkitfullscreenchange', syncFsState as any);
    syncFsState();

    // Intentar activar en el primer gesto si el usuario no está ya en PWA fullscreen/standalone
    const onFirstInteraction = () => {
      if (isAutoFullscreenEnabled() && !isFullscreenActive() && !isStandalonePwa()) {
        enterFullscreen();
      }
      window.removeEventListener('pointerdown', onFirstInteraction);
    };
    window.addEventListener('pointerdown', onFirstInteraction, { once: true });

    return () => {
      document.removeEventListener('fullscreenchange', syncFsState);
      document.removeEventListener('webkitfullscreenchange', syncFsState as any);
      window.removeEventListener('pointerdown', onFirstInteraction);
    };
  }, []);

  // Monitoreo de conexión + sincronización automática de cola offline
  useEffect(() => {
    const updateQueueCount = () => setPendingOfflineCount(getOfflineQueue().length);
    updateQueueCount();

    const handleOnline = async () => {
      setOnline(true);
      const res = await flushOfflineQueue();
      updateQueueCount();
      if (res.synced > 0) {
        showToast(`Conexión recuperada: ${res.synced} registro(s) offline sincronizado(s) en la nube.`);
        refreshMeta();
        setSyncVersion((v) => v + 1);
      }
    };
    const handleOffline = () => {
      setOnline(false);
      showToast('Sin conexión: modo offline activo, las asistencias se guardarán en el teléfono.', false);
    };

    window.addEventListener('online', handleOnline);
    window.addEventListener('offline', handleOffline);
    window.addEventListener('uefp:queue-changed', updateQueueCount);
    return () => {
      window.removeEventListener('online', handleOnline);
      window.removeEventListener('offline', handleOffline);
      window.removeEventListener('uefp:queue-changed', updateQueueCount);
    };
  }, [refreshMeta, showToast]);

  useEffect(() => {
    const onUnauthorized = () => setUser(null);
    window.addEventListener('uefp:unauthorized', onUnauthorized);

    if (getToken()) {
      apiFetch<{ user: User }>('/api/auth/me')
        .then((res) => setUser(res.user))
        .catch(() => {
          setToken(null);
          setUser(null);
        })
        .finally(() => setBooting(false));
    } else {
      setBooting(false);
    }

    return () => window.removeEventListener('uefp:unauthorized', onUnauthorized);
  }, []);

  // Stream en tiempo real SSE cuando el usuario está autenticado
  useEffect(() => {
    if (!user) return;
    refreshMeta();

    const disconnect = connectRealtimeStream({
      onConnected: (d) => {
        setRealtimeConnected(true);
        setDispositivosConectados(d.dispositivos_conectados || 1);
      },
      onSyncEvent: (d) => {
        if (d.dispositivos_conectados) setDispositivosConectados(d.dispositivos_conectados);
        if (d.event === 'presence') return;
        if (d.mensaje) showToast(d.mensaje, Boolean(d.urgente));
        refreshMeta();
        setSyncVersion((v) => v + 1);
      },
      onError: () => {
        setRealtimeConnected(false);
      },
    });

    return () => {
      disconnect();
      setRealtimeConnected(false);
    };
  }, [user, refreshMeta, showToast]);

  // Al volver a abrir la app en otro teléfono/tablet (tras bloqueo o cambio de pestaña), resincronizar todo
  useEffect(() => {
    if (!user) return;
    const syncOnResume = () => {
      if (document.visibilityState === 'hidden') return;
      const now = Date.now();
      if (now - lastFocusSyncRef.current < 2500) return;
      lastFocusSyncRef.current = now;
      refreshMeta();
      setSyncVersion((v) => v + 1);
    };
    document.addEventListener('visibilitychange', syncOnResume);
    window.addEventListener('focus', syncOnResume);
    return () => {
      document.removeEventListener('visibilitychange', syncOnResume);
      window.removeEventListener('focus', syncOnResume);
    };
  }, [user, refreshMeta]);

  const handleNavigate = useCallback(
    (section: NavSection) => {
      setActive(section);
      refreshMeta();
    },
    [refreshMeta]
  );

  const handleConfigUpdated = useCallback((c: InstitucionConfig) => {
    setConfig(c);
    setPublicBranding(c);
    setSyncVersion((v) => v + 1);
  }, []);

  const handleTriggerInstall = async () => {
    if (!deferredInstallPrompt) return;
    deferredInstallPrompt.prompt();
    await deferredInstallPrompt.userChoice;
    setDeferredInstallPrompt(null);
  };

  const handleLogout = () => {
    setToken(null);
    setUser(null);
    setActive('dashboard');
  };

  if (booting) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-[#f4f6fa] dark:bg-[#0b1220]">
        <div className="text-center">
          <img
            src={publicBranding?.escudo_data_url || '/icons/uefp-escudo.svg'}
            alt="UEFP"
            className="w-16 h-16 mx-auto mb-3 animate-pulse object-contain rounded-xl"
          />
          <p className="text-xs font-bold text-navy-900">Cargando SIGA-UEFP...</p>
        </div>
      </div>
    );
  }

  const handleToggleFullscreen = async () => {
    const activeNow = await toggleFullscreen();
    setIsFullscreen(activeNow);
  };

  if (!user) {
    return (
      <LoginPage
        theme={theme}
        onToggleTheme={handleToggleTheme}
        branding={publicBranding}
        onLogin={(u) => {
          if (isAutoFullscreenEnabled() && !isFullscreenActive() && !isStandalonePwa()) {
            enterFullscreen();
          }
          setUser(u);
        }}
      />
    );
  }

  return (
    <Layout
      user={user}
      config={config}
      active={active}
      onNavigate={handleNavigate}
      onLogout={handleLogout}
      onOpenMobileCloud={() => setShowMobileCloud(true)}
      isFullscreen={isFullscreen}
      onToggleFullscreen={handleToggleFullscreen}
      theme={theme}
      onToggleTheme={handleToggleTheme}
      online={online}
      realtimeConnected={realtimeConnected}
      dispositivosConectados={dispositivosConectados}
      pendingOfflineCount={pendingOfflineCount}
      syncToast={syncToast}
      badges={badges}
    >
      {active === 'dashboard' && (
        <DashboardPage
          key={`dash-${syncVersion}`}
          isDark={theme === 'dark'}
          onNavigate={handleNavigate}
          onOpenStudent={(id) => setSelectedStudentId(id)}
        />
      )}
      {active === 'asistencia' && (
        <TomaAsistenciaPage
          user={user}
          onOpenStudent={(id) => setSelectedStudentId(id)}
          onSaved={refreshMeta}
        />
      )}
      {active === 'estudiantes' && (
        <EstudiantesPage
          key={`est-${syncVersion}`}
          user={user}
          onOpenStudent={(id) => setSelectedStudentId(id)}
          onDataChanged={refreshMeta}
        />
      )}
      {active === 'justificaciones' && (
        <JustificacionesPage
          key={`jus-${syncVersion}`}
          user={user}
          config={config}
          onChanged={refreshMeta}
        />
      )}
      {active === 'fugas' && (
        <FugasPage
          key={`fug-${syncVersion}`}
          onOpenStudent={(id) => setSelectedStudentId(id)}
          onChanged={refreshMeta}
        />
      )}
      {active === 'seguimiento' && (
        <SeguimientoDecePage
          key={`seg-${syncVersion}`}
          config={config}
          onChanged={refreshMeta}
        />
      )}
      {active === 'reportes' && <ReportesMineducPage key={`rep-${syncVersion}`} config={config} />}
      {active === 'personal' && <PersonalPage key={`per-${syncVersion}`} user={user} />}
      {active === 'configuracion' && (
        <ConfiguracionPage
          user={user}
          config={config}
          onConfigUpdated={handleConfigUpdated}
          onOpenMobileCloud={() => setShowMobileCloud(true)}
        />
      )}

      <StudentDetailModal
        estudianteId={selectedStudentId}
        config={config}
        onClose={() => setSelectedStudentId(null)}
        onDataChanged={refreshMeta}
      />

      <MobileCloudModal
        open={showMobileCloud}
        onClose={() => setShowMobileCloud(false)}
        user={user}
        config={config}
        onConfigUpdated={handleConfigUpdated}
        deferredInstallPrompt={deferredInstallPrompt}
        onTriggerInstall={handleTriggerInstall}
        dispositivosConectados={dispositivosConectados}
      />
    </Layout>
  );
}

export default App;
