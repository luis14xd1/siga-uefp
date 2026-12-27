/**
 * Motor de Sincronización en Tiempo Real (Server-Sent Events / SSE)
 * Permite que todos los teléfonos y computadoras conectados reciban cambios al instante
 * (< 1 segundo) cuando cualquier docente, tutor, inspector o analista DECE registra un evento.
 */

const clients = new Set();

function addClient(res, meta = {}) {
  const client = {
    id: `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
    res,
    user: meta.user || 'Sistema',
    connectedAt: new Date().toISOString(),
  };
  clients.add(client);

  // Enviar estado inicial
  sendToClient(client, 'connected', {
    clientId: client.id,
    dispositivos_conectados: clients.size,
    timestamp: new Date().toISOString(),
  });

  // Notificar a los demás el conteo actualizado
  broadcast('presence', { dispositivos_conectados: clients.size });

  return () => {
    clients.delete(client);
    broadcast('presence', { dispositivos_conectados: clients.size });
  };
}

function sendToClient(client, event, data) {
  try {
    client.res.write(`event: ${event}\n`);
    client.res.write(`data: ${JSON.stringify(data)}\n\n`);
  } catch {
    clients.delete(client);
  }
}

function broadcast(event, payload = {}) {
  const envelope = {
    event,
    ...payload,
    dispositivos_conectados: clients.size,
    timestamp: new Date().toISOString(),
  };
  for (const client of clients) {
    sendToClient(client, 'sync', envelope);
  }
}

function getConnectedCount() {
  return clients.size;
}

// Heartbeat cada 25 segundos para mantener vivas las conexiones en teléfonos móviles (4G/Wi-Fi)
setInterval(() => {
  for (const client of clients) {
    try {
      client.res.write(': heartbeat\n\n');
    } catch {
      clients.delete(client);
    }
  }
}, 25000).unref();

module.exports = {
  addClient,
  broadcast,
  getConnectedCount,
};
