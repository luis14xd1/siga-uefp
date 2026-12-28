import React, { useEffect, useState } from 'react';
import {
  Smartphone,
  Cloud,
  CheckCircle2,
  Download,
  RefreshCw,
  Wifi,
  Copy,
  Check,
  QrCode,
  Database,
  AlertTriangle,
} from 'lucide-react';
import { apiFetch, getToken } from '../lib/api';
import { Modal } from './Modal';
import { InstitucionConfig, User } from '../types';
import { flushOfflineQueue, getOfflineQueue } from '../lib/realtime';
import { isAutoFullscreenEnabled, setAutoFullscreenEnabled } from '../lib/fullscreen';

interface MobileCloudModalProps {
  open: boolean;
  onClose: () => void;
  user: User;
  config: InstitucionConfig | null;
  onConfigUpdated: (c: InstitucionConfig) => void;
  deferredInstallPrompt: any;
  onTriggerInstall: () => void;
  dispositivosConectados: number;
}

export const MobileCloudModal: React.FC<MobileCloudModalProps> = ({
  open,
  onClose,
  user,
  config,
  onConfigUpdated,
  deferredInstallPrompt,
  onTriggerInstall,
  dispositivosConectados,
}) => {
  const [tab, setTab] = useState<'movil' | 'nube'>('movil');
  const [info, setInfo] = useState<any>(null);
  const [copied, setCopied] = useState(false);

  const [sbUrl, setSbUrl] = useState(config?.supabase_url || '');
  const [sbKey, setSbKey] = useState(config?.supabase_anon_key || '');
  const [sbEnabled, setSbEnabled] = useState(Boolean(config?.supabase_enabled));
  const [testing, setTesting] = useState(false);
  const [pushing, setPushing] = useState(false);
  const [cloudMsg, setCloudMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const [queueCount, setQueueCount] = useState(0);
  const [autoFs, setAutoFs] = useState(isAutoFullscreenEnabled());

  const canManageCloud = ['ADMINISTRADOR', 'RECTOR', 'VICERRECTOR', 'INSPECTOR_GENERAL', 'SUBINSPECTOR_GENERAL'].includes(user.rol);

  useEffect(() => {
    if (!open) return;
    setQueueCount(getOfflineQueue().length);
    setSbUrl(config?.supabase_url || '');
    setSbKey(config?.supabase_anon_key || '');
    setSbEnabled(Boolean(config?.supabase_enabled));
    apiFetch('/api/realtime/info').then(setInfo).catch(() => {});
  }, [open, config]);

  const copyUrl = async (url: string) => {
    await navigator.clipboard.writeText(url);
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  };

  const handleTestCloud = async () => {
    setTesting(true);
    setCloudMsg(null);
    try {
      const res = await apiFetch<any>('/api/realtime/cloud/test', {
        method: 'POST',
        body: JSON.stringify({ supabase_url: sbUrl, supabase_anon_key: sbKey }),
      });
      setCloudMsg({ ok: res.ok, text: res.ok ? res.message : res.error });
    } catch (err: any) {
      setCloudMsg({ ok: false, text: err.message });
    } finally {
      setTesting(false);
    }
  };

  const handleSaveCloud = async () => {
    setTesting(true);
    setCloudMsg(null);
    try {
      const res = await apiFetch<{ config: InstitucionConfig }>('/api/config', {
        method: 'PUT',
        body: JSON.stringify({
          supabase_url: sbUrl.trim(),
          supabase_anon_key: sbKey.trim(),
          supabase_enabled: sbEnabled,
        }),
      });
      onConfigUpdated(res.config);
      setCloudMsg({ ok: true, text: 'Credenciales de sincronización en la nube guardadas correctamente.' });
      apiFetch('/api/realtime/info').then(setInfo).catch(() => {});
    } catch (err: any) {
      setCloudMsg({ ok: false, text: err.message });
    } finally {
      setTesting(false);
    }
  };

  const handlePushAll = async () => {
    setPushing(true);
    setCloudMsg(null);
    try {
      const res = await apiFetch<any>('/api/realtime/cloud/push', { method: 'POST' });
      setCloudMsg({
        ok: true,
        text: `Sincronización total completada con la nube Supabase (${res.summary?.estudiantes || 0} estudiantes, ${res.summary?.asistencias || 0} asistencias).`,
      });
      apiFetch('/api/realtime/info').then(setInfo).catch(() => {});
    } catch (err: any) {
      setCloudMsg({ ok: false, text: err.message });
    } finally {
      setPushing(false);
    }
  };

  const handleFlushOffline = async () => {
    const res = await flushOfflineQueue();
    setQueueCount(res.remaining);
  };

  const schemaDownloadUrl = `/api/realtime/cloud/schema.sql?token=${encodeURIComponent(getToken() || '')}`;

  return (
    <Modal
      open={open}
      onClose={onClose}
      size="xl"
      title="Instalación en Teléfonos (PWA) y Sincronización en la Nube"
      subtitle="App móvil instalable en Android y iOS con sincronización en tiempo real y cola offline para los ~2.000 estudiantes"
    >
      <div className="space-y-5">
        <div className="flex gap-2 border-b border-slate-200 pb-2">
          <button
            onClick={() => setTab('movil')}
            className={`inline-flex items-center gap-2 px-4 py-2 rounded-xl text-xs font-bold transition ${
              tab === 'movil' ? 'bg-navy-900 text-white' : 'bg-slate-100 text-slate-700 hover:bg-slate-200'
            }`}
          >
            <Smartphone className="w-4 h-4" /> Instalar en Teléfonos (Android / iOS)
          </button>
          <button
            onClick={() => setTab('nube')}
            className={`inline-flex items-center gap-2 px-4 py-2 rounded-xl text-xs font-bold transition ${
              tab === 'nube' ? 'bg-navy-900 text-white' : 'bg-slate-100 text-slate-700 hover:bg-slate-200'
            }`}
          >
            <Cloud className="w-4 h-4" /> Nube Tiempo Real (Supabase)
          </button>
        </div>

        {tab === 'movil' ? (
          <div className="grid md:grid-cols-12 gap-5">
            <div className="md:col-span-5 bg-slate-50 border border-slate-200 rounded-2xl p-5 flex flex-col items-center text-center">
              <div className="inline-flex items-center gap-1.5 text-xs font-extrabold text-navy-900 mb-3">
                <QrCode className="w-4 h-4 text-navy-600" /> Escanea con tu teléfono
              </div>
              {info?.qr_data_url ? (
                <img
                  src={info.qr_data_url}
                  alt="QR Acceso Móvil SIGA-UEFP"
                  className="w-48 h-48 rounded-xl border-4 border-white shadow-md bg-white qr-preserve-light"
                />
              ) : (
                <div className="w-48 h-48 rounded-xl bg-slate-200 animate-pulse" />
              )}
              {info?.mobile_url && (
                <div className="mt-3 w-full">
                  <p className="text-[11px] font-mono bg-white border border-slate-200 rounded-lg px-2.5 py-1.5 text-navy-900 break-all">
                    {info.mobile_url}
                  </p>
                  <button
                    onClick={() => copyUrl(info.mobile_url)}
                    className="mt-2 inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-navy-900 text-white text-xs font-bold"
                  >
                    {copied ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
                    {copied ? 'Enlace copiado' : 'Copiar enlace para docentes'}
                  </button>
                </div>
              )}
            </div>

            <div className="md:col-span-7 space-y-4 text-xs">
              <div className="bg-emerald-50 border border-emerald-200 rounded-xl p-3.5 flex items-center justify-between gap-3">
                <div className="flex items-center gap-2.5">
                  <Wifi className="w-5 h-5 text-emerald-600 shrink-0" />
                  <div>
                    <p className="font-extrabold text-emerald-900">
                      Sincronización en Tiempo Real Activa ({dispositivosConectados} dispositivo/s conectado/s)
                    </p>
                    <p className="text-emerald-800 mt-0.5">
                      Cualquier asistencia, fuga o justificación registrada en un teléfono aparece al instante en Inspección General, DECE y Rectorado.
                    </p>
                  </div>
                </div>
              </div>

              {deferredInstallPrompt && (
                <button
                  onClick={onTriggerInstall}
                  className="w-full py-3 px-4 rounded-xl bg-navy-900 hover:bg-navy-800 text-white font-extrabold text-xs flex items-center justify-center gap-2 shadow-sm"
                >
                  <Download className="w-4 h-4" /> Instalar SIGA-UEFP en este dispositivo ahora
                </button>
              )}

              <div className="space-y-2.5">
                {info && !info.is_https && (
                  <div className="bg-rose-50 border border-rose-300 rounded-xl p-3.5 text-rose-950 space-y-1">
                    <p className="font-extrabold flex items-center gap-1.5 text-rose-800">
                      <AlertTriangle className="w-4 h-4 shrink-0" />
                      ¿Por qué en tu teléfono/tablet solo aparece &ldquo;Acceso directo&rdquo; y no &ldquo;Instalar aplicación&rdquo;?
                    </p>
                    <p className="leading-relaxed">
                      Chrome en Android y Tablets <strong>exige obligatoriamente HTTPS seguro</strong> para activar la instalación como <strong>App real (WebAPK)</strong>. En enlaces locales <code>http://192.168...</code> el navegador bloquea el Service Worker y solo permite crear un acceso directo.
                    </p>
                    <p className="leading-relaxed">
                      <strong>Solución inmediata:</strong> ejecuta doble clic en <code>Abrir_Tunel_HTTPS_Para_Celulares.bat</code> en tu PC (o publica la app en Render/Cloudflare) y abre el enlace <code>https://...</code> en Chrome de tu celular o tablet: verás inmediatamente el botón <strong>&ldquo;Instalar aplicación&rdquo;</strong>.
                    </p>
                  </div>
                )}

                <div className="bg-white border border-slate-200 rounded-xl p-3.5">
                  <p className="font-extrabold text-navy-900">En Android y Tablets (Chrome / Edge vía HTTPS)</p>
                  <ol className="list-decimal pl-4 mt-1 space-y-1 text-slate-600">
                    <li>Abre el enlace seguro <strong>https://...</strong> en Google Chrome.</li>
                    <li>Toca <strong>⋮ → &ldquo;Instalar aplicación&rdquo;</strong> (aparecerá el instalador nativo WebAPK con ícono UEFP).</li>
                    <li>Se instalará en tu cajón de aplicaciones y abrirá en pantalla completa sin barras del navegador.</li>
                  </ol>
                </div>

                <div className="bg-white border border-slate-200 rounded-xl p-3.5">
                  <p className="font-extrabold text-navy-900">En iPhone / iPad (Safari)</p>
                  <ol className="list-decimal pl-4 mt-1 space-y-1 text-slate-600">
                    <li>Abre el enlace en <strong>Safari</strong>.</li>
                    <li>Toca el botón <strong>Compartir (cuadro con flecha hacia arriba)</strong>.</li>
                    <li>Elige <strong>&ldquo;Agregar a pantalla de inicio&rdquo;</strong> y confirma <strong>Agregar</strong>.</li>
                  </ol>
                </div>

                <div className="bg-amber-50 border border-amber-200 rounded-xl p-3.5 flex items-center justify-between gap-2">
                  <div>
                    <p className="font-extrabold text-amber-900">Modo Offline Automático en Aulas sin Señal</p>
                    <p className="text-amber-800 mt-0.5">
                      Cola pendiente en este dispositivo: <strong>{queueCount} sesión(es)</strong>. Si se pierde internet, las asistencias se guardan en el teléfono y suben automáticamente al reconectar.
                    </p>
                  </div>
                  {queueCount > 0 && (
                    <button
                      onClick={handleFlushOffline}
                      className="px-3 py-1.5 rounded-lg bg-amber-600 text-white font-bold shrink-0"
                    >
                      Sincronizar ya
                    </button>
                  )}
                </div>

                <div className="bg-slate-50 border border-slate-200 rounded-xl p-3.5">
                  <label className="inline-flex items-center gap-2 font-bold text-navy-900 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={autoFs}
                      onChange={(e) => {
                        setAutoFs(e.target.checked);
                        setAutoFullscreenEnabled(e.target.checked);
                      }}
                    />
                    Activar pantalla completa automáticamente al abrir o iniciar sesión
                  </label>
                  <p className="text-slate-500 mt-1">
                    En teléfonos instalados (PWA) abre directo en pantalla completa; en Windows también puedes usar <code>Iniciar_SIGA_UEFP_Pantalla_Completa.bat</code>.
                  </p>
                </div>
              </div>
            </div>
          </div>
        ) : (
          <div className="space-y-4 text-xs">
            <div className="bg-navy-50 border border-navy-200 rounded-xl p-4 space-y-2">
              <div className="flex items-center justify-between gap-2">
                <p className="font-extrabold text-navy-900 flex items-center gap-1.5">
                  <Database className="w-4 h-4 text-navy-700" />
                  Sincronización Cloud Bidireccional (Supabase PostgreSQL + Realtime)
                </p>
                <span
                  className={`px-2.5 py-0.5 rounded-full font-bold ${
                    info?.cloud?.enabled
                      ? 'bg-emerald-100 text-emerald-800'
                      : 'bg-slate-200 text-slate-700'
                  }`}
                >
                  {info?.cloud?.enabled ? 'Nube Conectada' : 'Modo Local + SSE'}
                </span>
              </div>
              <p className="text-slate-700 leading-relaxed">
                Para que los docentes puedan usar la app desde datos móviles (4G/5G) fuera del Wi-Fi del plantel y con respaldo automático en la nube, conecta un proyecto gratuito de <strong>Supabase</strong> (PostgreSQL + Realtime) y despliega el servidor con el archivo <code>render.yaml</code> / <code>Dockerfile</code> incluido.
              </p>
              <div className="pt-1 flex flex-wrap gap-2">
                <a
                  href={schemaDownloadUrl}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-navy-900 text-white font-bold"
                >
                  <Download className="w-3.5 h-3.5" /> Descargar Script SQL para Supabase
                </a>
                {info?.cloud?.last_cloud_sync && (
                  <span className="inline-flex items-center gap-1 text-emerald-800 font-semibold">
                    <CheckCircle2 className="w-3.5 h-3.5" /> Último respaldo nube: {info.cloud.last_cloud_sync}
                  </span>
                )}
              </div>
            </div>

            {cloudMsg && (
              <div
                className={`p-3 rounded-xl border font-semibold flex items-center gap-2 ${
                  cloudMsg.ok
                    ? 'bg-emerald-50 border-emerald-200 text-emerald-900'
                    : 'bg-rose-50 border-rose-200 text-rose-800'
                }`}
              >
                {cloudMsg.ok ? <CheckCircle2 className="w-4 h-4 shrink-0" /> : <AlertTriangle className="w-4 h-4 shrink-0" />}
                <span>{cloudMsg.text}</span>
              </div>
            )}

            <div className="grid sm:grid-cols-2 gap-3.5">
              <div className="sm:col-span-2">
                <label className="block font-bold text-slate-600 mb-1">Supabase Project URL</label>
                <input
                  disabled={!canManageCloud}
                  value={sbUrl}
                  onChange={(e) => setSbUrl(e.target.value)}
                  placeholder="https://tu-proyecto-uefp.supabase.co"
                  className="w-full px-3 py-2 rounded-xl border border-slate-300 font-mono text-xs disabled:bg-slate-50"
                />
              </div>
              <div className="sm:col-span-2">
                <label className="block font-bold text-slate-600 mb-1">
                  Supabase API Key (Service Role o Anon Key con políticas)
                </label>
                <input
                  type="password"
                  disabled={!canManageCloud}
                  value={sbKey}
                  onChange={(e) => setSbKey(e.target.value)}
                  placeholder="eyJhbGciOiJIUzI1NiIsInR5cCI6..."
                  className="w-full px-3 py-2 rounded-xl border border-slate-300 font-mono text-xs disabled:bg-slate-50"
                />
              </div>
              <div className="sm:col-span-2">
                <label className="inline-flex items-center gap-2 font-bold text-slate-700 cursor-pointer">
                  <input
                    type="checkbox"
                    disabled={!canManageCloud}
                    checked={sbEnabled}
                    onChange={(e) => setSbEnabled(e.target.checked)}
                  />
                  Habilitar espejo automático en tiempo real hacia Supabase Cloud
                </label>
              </div>
            </div>

            {canManageCloud && (
              <div className="flex flex-wrap justify-end gap-2 pt-2">
                <button
                  type="button"
                  disabled={testing}
                  onClick={handleTestCloud}
                  className="px-4 py-2 rounded-xl border border-slate-300 hover:bg-slate-50 font-bold text-slate-700"
                >
                  {testing ? 'Probando...' : 'Probar Conexión'}
                </button>
                <button
                  type="button"
                  disabled={testing}
                  onClick={handleSaveCloud}
                  className="px-4 py-2 rounded-xl bg-navy-900 hover:bg-navy-800 text-white font-bold"
                >
                  Guardar Configuración Nube
                </button>
                <button
                  type="button"
                  disabled={pushing || !sbEnabled}
                  onClick={handlePushAll}
                  className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white font-bold disabled:opacity-50"
                >
                  <RefreshCw className={`w-3.5 h-3.5 ${pushing ? 'animate-spin' : ''}`} />
                  {pushing ? 'Subiendo...' : 'Sincronizar Todo a la Nube'}
                </button>
              </div>
            )}
          </div>
        )}
      </div>
    </Modal>
  );
};
