const express = require('express');
const os = require('node:os');
const fs = require('node:fs');
const path = require('node:path');
const QRCode = require('qrcode');
const { getDb } = require('../db');
const { requireAuth, requireRoles } = require('../auth');
const { addClient, getConnectedCount } = require('../realtime');
const { getCloudSettings, testCloudConnection, pushFullSnapshotToCloud } = require('../cloudSync');

const router = express.Router();

function getLanUrls(port) {
  const ifaces = os.networkInterfaces();
  const urls = [];
  for (const name of Object.keys(ifaces)) {
    for (const iface of ifaces[name] || []) {
      if (iface.family === 'IPv4' && !iface.internal) {
        urls.push(`http://${iface.address}:${port}`);
      }
    }
  }
  return urls;
}

// Stream SSE en tiempo real para sincronización instantánea entre teléfonos y computadoras
router.get('/stream', requireAuth, (req, res) => {
  res.setHeader('Content-Type', 'text/event-stream');
  res.setHeader('Cache-Control', 'no-cache, no-transform');
  res.setHeader('Connection', 'keep-alive');
  res.setHeader('X-Accel-Buffering', 'no');
  res.flushHeaders?.();

  const cleanup = addClient(res, { user: req.user.nombre });
  req.on('close', cleanup);
});

// Información de conexión móvil (QR + URLs LAN + estado nube)
router.get('/info', requireAuth, async (req, res) => {
  const db = getDb();
  const port = Number(process.env.PORT || 4100);
  const hostHeader = req.headers.host || `127.0.0.1:${port}`;
  const proto = req.headers['x-forwarded-proto'] || req.protocol || 'http';
  const lanUrls = getLanUrls(port);
  const publicUrlEnv = (process.env.PUBLIC_URL || '').trim();
  const primaryMobileUrl =
    publicUrlEnv ||
    (!hostHeader.startsWith('127.0.0.1') && !hostHeader.startsWith('localhost')
      ? `${proto}://${hostHeader}`
      : lanUrls[0] || `http://127.0.0.1:${port}`);

  const isHttps = primaryMobileUrl.startsWith('https://');

  let qrDataUrl = '';
  try {
    qrDataUrl = await QRCode.toDataURL(primaryMobileUrl, {
      width: 240,
      margin: 2,
      color: { dark: '#0F294A', light: '#FFFFFF' },
    });
  } catch {}

  const cloud = getCloudSettings(db);
  res.json({
    dispositivos_conectados: getConnectedCount(),
    mobile_url: primaryMobileUrl,
    is_https: isHttps,
    lan_urls: lanUrls,
    qr_data_url: qrDataUrl,
    cloud: {
      enabled: cloud.enabled,
      url: cloud.url,
      has_key: Boolean(cloud.key),
      last_cloud_sync: cloud.last_cloud_sync,
      source: cloud.source,
    },
  });
});

router.post('/cloud/test', requireAuth, requireRoles('ADMINISTRADOR', 'RECTOR', 'VICERRECTOR', 'INSPECTOR_GENERAL', 'SUBINSPECTOR_GENERAL'), async (req, res) => {
  const { supabase_url, supabase_anon_key } = req.body || {};
  const result = await testCloudConnection(supabase_url, supabase_anon_key);
  res.json(result);
});

router.post('/cloud/push', requireAuth, requireRoles('ADMINISTRADOR', 'RECTOR', 'VICERRECTOR', 'INSPECTOR_GENERAL', 'SUBINSPECTOR_GENERAL'), async (req, res) => {
  const db = getDb();
  const result = await pushFullSnapshotToCloud(db);
  res.status(result.ok ? 200 : 400).json(result);
});

router.get('/cloud/schema.sql', requireAuth, (req, res) => {
  const schemaPath = path.join(__dirname, '..', '..', 'supabase', 'schema.sql');
  if (!fs.existsSync(schemaPath)) {
    return res.status(404).json({ error: 'Archivo supabase/schema.sql no encontrado.' });
  }
  res.setHeader('Content-Type', 'text/sql; charset=utf-8');
  res.setHeader('Content-Disposition', 'attachment; filename="siga-uefp-supabase-schema.sql"');
  res.send(fs.readFileSync(schemaPath, 'utf8'));
});

module.exports = router;
