const express = require('express');
const cors = require('cors');
const fs = require('node:fs');
const path = require('node:path');
const { getDb } = require('./db');
const { seedDatabase } = require('./seed');
const { getSupabaseClient, restoreFromCloudOnStartup } = require('./cloudSync');

const authRoutes = require('./routes/auth');
const configRoutes = require('./routes/config');
const cursosRoutes = require('./routes/cursos');
const estudiantesRoutes = require('./routes/estudiantes');
const asistenciasRoutes = require('./routes/asistencias');
const justificacionesRoutes = require('./routes/justificaciones');
const fugasRoutes = require('./routes/fugas');
const seguimientoRoutes = require('./routes/seguimiento');
const reportesRoutes = require('./routes/reportes');
const dashboardRoutes = require('./routes/dashboard');
const importarRoutes = require('./routes/importar');
const realtimeRoutes = require('./routes/realtime');

// Inicializar DB y datos institucionales UEFP si la BD está vacía
const db = getDb();
seedDatabase(false);
// Iniciar listener de Supabase Realtime y restaurar datos de la nube si es un despliegue nuevo (ej. Render Free)
getSupabaseClient(db);
restoreFromCloudOnStartup(db).catch(() => {});

const app = express();
const PORT = Number(process.env.PORT || 4100);
const HOST = process.env.HOST || '0.0.0.0';

app.use(cors());
app.use(express.json({ limit: '25mb' }));
app.set('etag', false);

// Evitar caché HTTP obsoleto en teléfonos/tablets PWA para cualquier respuesta de la API
app.use('/api', (req, res, next) => {
  if (!req.path.startsWith('/realtime/stream')) {
    res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate, proxy-revalidate');
    res.setHeader('Pragma', 'no-cache');
    res.setHeader('Expires', '0');
  }
  next();
});

app.get('/api/health', (req, res) => {
  res.json({
    ok: true,
    institucion: 'Unidad Educativa Fiscal "Portoviejo"',
    amie: '13H00288',
    jornadas: ['Matutina', 'Vespertina'],
    normativa: 'MINEDEC Ecuador — LOEI y Reglamento General',
    realtime: true,
    pwa: true,
    uptime_s: Math.round(process.uptime()),
  });
});

app.use('/api/auth', authRoutes);
app.use('/api/config', configRoutes);
app.use('/api/cursos', cursosRoutes);
app.use('/api/estudiantes', estudiantesRoutes);
app.use('/api/asistencias', asistenciasRoutes);
app.use('/api/justificaciones', justificacionesRoutes);
app.use('/api/fugas', fugasRoutes);
app.use('/api/seguimiento', seguimientoRoutes);
app.use('/api/reportes', reportesRoutes);
app.use('/api/dashboard', dashboardRoutes);
app.use('/api/importar', importarRoutes);
app.use('/api/realtime', realtimeRoutes);

// Servir frontend PWA compilado si existe client/dist
const distDir = path.join(__dirname, '..', 'client', 'dist');
if (fs.existsSync(distDir)) {
  app.use(
    express.static(distDir, {
      setHeaders: (res, filePath) => {
        if (filePath.endsWith('sw.js') || filePath.endsWith('manifest.webmanifest') || filePath.endsWith('index.html')) {
          res.setHeader('Cache-Control', 'no-cache');
        }
      },
    })
  );
  app.get('*', (req, res, next) => {
    if (req.path.startsWith('/api/')) return next();
    res.sendFile(path.join(distDir, 'index.html'));
  });
}

app.use((err, req, res, _next) => {
  console.error('[SIGA-UEFP Error]', err);
  res.status(500).json({ error: 'Error interno del servidor.' });
});

app.listen(PORT, HOST, () => {
  console.log(`SIGA-UEFP servidor activo en http://${HOST}:${PORT} (local: http://127.0.0.1:${PORT})`);
});
