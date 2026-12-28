import { apiFetch, getToken } from './api';

const OFFLINE_QUEUE_KEY = 'uefp_offline_attendance_queue_v1';

export interface OfflineAttendancePayload {
  id: string;
  queuedAt: string;
  cursoLabel?: string;
  body: {
    curso_id: number;
    asignatura_id: number | null;
    fecha: string;
    hora_clase: string;
    registros: any[];
  };
}

export function getOfflineQueue(): OfflineAttendancePayload[] {
  try {
    const raw = localStorage.getItem(OFFLINE_QUEUE_KEY);
    return raw ? JSON.parse(raw) : [];
  } catch {
    return [];
  }
}

export function queueOfflineAttendance(body: OfflineAttendancePayload['body'], cursoLabel?: string) {
  const queue = getOfflineQueue();
  queue.push({
    id: `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
    queuedAt: new Date().toISOString(),
    cursoLabel,
    body,
  });
  localStorage.setItem(OFFLINE_QUEUE_KEY, JSON.stringify(queue));
  window.dispatchEvent(new CustomEvent('uefp:queue-changed'));
  return queue.length;
}

export async function flushOfflineQueue(): Promise<{ synced: number; remaining: number }> {
  const queue = getOfflineQueue();
  if (queue.length === 0 || !navigator.onLine) {
    return { synced: 0, remaining: queue.length };
  }
  const remaining: OfflineAttendancePayload[] = [];
  let synced = 0;
  for (const item of queue) {
    try {
      await apiFetch('/api/asistencias/lote', {
        method: 'POST',
        body: JSON.stringify(item.body),
      });
      synced += 1;
    } catch {
      remaining.push(item);
    }
  }
  localStorage.setItem(OFFLINE_QUEUE_KEY, JSON.stringify(remaining));
  window.dispatchEvent(new CustomEvent('uefp:queue-changed'));
  return { synced, remaining: remaining.length };
}

export function connectRealtimeStream(handlers: {
  onConnected?: (data: { dispositivos_conectados: number }) => void;
  onSyncEvent?: (data: { event: string; mensaje?: string; urgente?: boolean; dispositivos_conectados?: number }) => void;
  onError?: () => void;
}) {
  const token = getToken();
  if (!token) return () => {};

  const es = new EventSource(`/api/realtime/stream?token=${encodeURIComponent(token)}`);

  es.addEventListener('connected', (e: MessageEvent) => {
    try {
      handlers.onConnected?.(JSON.parse(e.data));
    } catch {}
  });

  es.addEventListener('sync', (e: MessageEvent) => {
    try {
      handlers.onSyncEvent?.(JSON.parse(e.data));
    } catch {}
  });

  es.onerror = () => {
    handlers.onError?.();
  };

  return () => {
    es.close();
  };
}

export function registerPwaServiceWorker() {
  if ('serviceWorker' in navigator) {
    let refreshing = false;
    navigator.serviceWorker.addEventListener('controllerchange', () => {
      if (refreshing) return;
      refreshing = true;
      window.location.reload();
    });
    window.addEventListener('load', () => {
      navigator.serviceWorker
        .register('/sw.js')
        .then((reg) => {
          reg.update().catch(() => {});
        })
        .catch(() => {});
    });
  }
}
