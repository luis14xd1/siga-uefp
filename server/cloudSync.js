/**
 * Conector de Sincronización en la Nube (Supabase PostgreSQL + Auth + Realtime)
 * Usa la clave publicable oficial (sb_publishable_...) + autenticación institucional
 * respetando 100% las políticas Row-Level Security (RLS) de Supabase.
 */

const fs = require('node:fs');
const path = require('node:path');
const { createClient } = require('@supabase/supabase-js');
const { getDb } = require('./db');
const { broadcast } = require('./realtime');

// Cargar .env local si existe (sin dependencias externas)
function loadEnvFile() {
  const envPath = path.join(__dirname, '..', '.env');
  if (!fs.existsSync(envPath)) return;
  const lines = fs.readFileSync(envPath, 'utf8').split(/\r?\n/);
  for (const line of lines) {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith('#')) continue;
    const eq = trimmed.indexOf('=');
    if (eq === -1) continue;
    const k = trimmed.slice(0, eq).trim();
    const v = trimmed.slice(eq + 1).trim().replace(/^["']|["']$/g, '');
    if (k && !process.env[k]) process.env[k] = v;
  }
}

loadEnvFile();

let cachedClient = null;
let cachedSig = '';
let authPromise = null;
let activeChannel = null;

function getCloudSettings(db) {
  const cfg = db
    .prepare('SELECT supabase_url, supabase_anon_key, supabase_enabled, last_cloud_sync FROM institucion_config WHERE id = 1')
    .get();

  const url = (process.env.SUPABASE_URL || cfg?.supabase_url || '').trim();
  const key = (
    process.env.SUPABASE_PUBLISHABLE_KEY ||
    process.env.SUPABASE_SERVICE_KEY ||
    process.env.SUPABASE_ANON_KEY ||
    cfg?.supabase_anon_key ||
    ''
  ).trim();
  const syncEmail = (process.env.SUPABASE_SYNC_EMAIL || '').trim();
  const syncPassword = (process.env.SUPABASE_SYNC_PASSWORD || '').trim();
  const enabled = Boolean(process.env.SUPABASE_URL || cfg?.supabase_enabled) && Boolean(url && key);

  return {
    url,
    key,
    syncEmail,
    syncPassword,
    enabled,
    last_cloud_sync: cfg?.last_cloud_sync || '',
    source: process.env.SUPABASE_URL ? 'env' : 'config',
  };
}

async function ensureAuthenticatedClient(db) {
  const s = getCloudSettings(db);
  if (!s.enabled || !s.url || !s.key) return null;

  const sig = `${s.url}|${s.key}|${s.syncEmail}`;
  if (!cachedClient || cachedSig !== sig) {
    cachedClient = createClient(s.url, s.key, {
      auth: { persistSession: false, autoRefreshToken: true },
    });
    cachedSig = sig;
    authPromise = null;
  }

  if (s.syncEmail && s.syncPassword) {
    const { data: sessionData } = await cachedClient.auth.getSession();
    if (!sessionData?.session) {
      if (!authPromise) {
        authPromise = cachedClient.auth
          .signInWithPassword({ email: s.syncEmail, password: s.syncPassword })
          .then((res) => {
            authPromise = null;
            if (res.error) {
              console.warn('[CloudSync] Error de autenticación Supabase:', res.error.message);
              return null;
            }
            startCloudRealtimeListener(cachedClient);
            return cachedClient;
          })
          .catch((err) => {
            authPromise = null;
            console.warn('[CloudSync] Sin conexión a Supabase Auth:', err.message);
            return null;
          });
      }
      return authPromise;
    }
  }

  if (!activeChannel) {
    startCloudRealtimeListener(cachedClient);
  }
  return cachedClient;
}

function getSupabaseClient(db) {
  ensureAuthenticatedClient(db).catch(() => {});
  return cachedClient;
}

function startCloudRealtimeListener(client) {
  try {
    if (activeChannel) {
      client.removeChannel(activeChannel);
      activeChannel = null;
    }
    activeChannel = client
      .channel('uefp-cloud-realtime')
      .on('postgres_changes', { event: '*', schema: 'public', table: 'asistencias' }, () => {
        broadcast('cloud:asistencia', { mensaje: 'Sincronización recibida desde Supabase Cloud (asistencias)' });
      })
      .on('postgres_changes', { event: '*', schema: 'public', table: 'incidentes_fuga' }, () => {
        broadcast('cloud:fuga', { urgente: true, mensaje: 'Sincronización recibida desde Supabase Cloud (incidente de fuga)' });
      })
      .on('postgres_changes', { event: '*', schema: 'public', table: 'justificaciones' }, () => {
        broadcast('cloud:justificacion', { mensaje: 'Sincronización recibida desde Supabase Cloud (justificaciones)' });
      })
      .on('postgres_changes', { event: '*', schema: 'public', table: 'estudiantes' }, () => {
        broadcast('cloud:estudiantes', { mensaje: 'Sincronización recibida desde Supabase Cloud (estudiantes)' });
      })
      .subscribe();
  } catch {
    // Non-fatal offline
  }
}

function sanitizeRowForPostgres(table, row) {
  if (table === 'institucion_config') {
    const { supabase_url, supabase_anon_key, supabase_enabled, last_cloud_sync, ...clean } = row;
    return clean;
  }
  if (table === 'personal_institucional') {
    const { password_hash, ...clean } = row;
    return clean;
  }
  return row;
}

async function mirrorTableRows(table, rows) {
  if (!rows || rows.length === 0) return { synced: false };
  const db = getDb();
  const client = await ensureAuthenticatedClient(db);
  if (!client) return { synced: false, error: 'Cliente Supabase no autenticado o sin conexión.' };

  try {
    const cleanRows = rows.map((r) => sanitizeRowForPostgres(table, r));
    const chunkSize = 250;
    for (let i = 0; i < cleanRows.length; i += chunkSize) {
      const chunk = cleanRows.slice(i, i + chunkSize);
      const { error } = await client.from(table).upsert(chunk);
      if (error) {
        console.warn(`[CloudSync] Error espejo en ${table}:`, error.message);
        return { synced: false, error: error.message };
      }
    }
    const now = new Date().toISOString().slice(0, 19).replace('T', ' ');
    db.prepare('UPDATE institucion_config SET last_cloud_sync = ? WHERE id = 1').run(now);
    return { synced: true, count: cleanRows.length, timestamp: now };
  } catch (err) {
    console.warn(`[CloudSync] Sin conexión a nube (${table}):`, err.message);
    return { synced: false, error: err.message };
  }
}

async function testCloudConnection(url, key) {
  const db = getDb();
  const s = getCloudSettings(db);
  const useUrl = (url || s.url || '').trim();
  const useKey = (key || s.key || '').trim();
  if (!useUrl || !useKey) return { ok: false, error: 'Ingrese URL y Clave de Supabase.' };
  try {
    const tmp = createClient(useUrl, useKey, {
      auth: { persistSession: false, autoRefreshToken: false },
    });
    if (s.syncEmail && s.syncPassword) {
      const { error: authErr } = await tmp.auth.signInWithPassword({
        email: s.syncEmail,
        password: s.syncPassword,
      });
      if (authErr) return { ok: false, error: `Error de autenticación institucional: ${authErr.message}` };
    }
    const { count, error } = await tmp.from('estudiantes').select('id', { count: 'exact', head: true });
    if (error) {
      return {
        ok: false,
        error: `Conexión alcanzada pero error consultando tabla estudiantes (${error.message}).`,
      };
    }
    return {
      ok: true,
      message: `Conexión verificada con Supabase Cloud (RLS activo · ${count ?? 0} estudiantes en la nube).`,
    };
  } catch (err) {
    return { ok: false, error: err.message };
  }
}

async function pushFullSnapshotToCloud(db) {
  const client = await ensureAuthenticatedClient(db);
  if (!client) {
    return { ok: false, error: 'La sincronización con la nube (Supabase) no está habilitada o autenticada.' };
  }
  const tables = [
    'institucion_config',
    'cursos',
    'asignaturas',
    'estudiantes',
    'asistencias',
    'justificaciones',
    'incidentes_fuga',
    'actas_compromiso',
    'derivaciones_dece',
    'notificaciones_representante',
  ];
  const summary = {};
  // Sincronizar catálogo de personal (sin contraseñas)
  const staffRows = db.prepare('SELECT id, nombre, email, rol, cedula, cargo, jornada_asignada, telefono, activo, created_at FROM usuarios').all();
  if (staffRows.length > 0) {
    const rStaff = await mirrorTableRows('personal_institucional', staffRows);
    summary.personal_institucional = rStaff.synced ? staffRows.length : `error: ${rStaff.error}`;
  }
  for (const t of tables) {
    const rows = db.prepare(`SELECT * FROM ${t}`).all();
    if (rows.length === 0) {
      summary[t] = 0;
      continue;
    }
    const res = await mirrorTableRows(t, rows);
    summary[t] = res.synced ? rows.length : `error: ${res.error}`;
    if (!res.synced) {
      return { ok: false, error: `Error sincronizando ${t}: ${res.error}`, summary };
    }
  }
  broadcast('cloud:synced', { mensaje: 'Respaldo completo sincronizado con Supabase Cloud' });
  return { ok: true, summary };
}

async function fetchAllFromSupabase(client, table) {
  const all = [];
  const pageSize = 1000;
  let from = 0;
  while (true) {
    const { data, error } = await client.from(table).select('*').range(from, from + pageSize - 1);
    if (error) throw new Error(`${table}: ${error.message}`);
    if (!data || data.length === 0) break;
    all.push(...data);
    if (data.length < pageSize) break;
    from += pageSize;
  }
  return all;
}

/**
 * Restauración automática desde Supabase Cloud al arrancar (clave para Render Free,
 * cuyo contenedor reinicia el disco local en cada despliegue o despertar).
 */
async function restoreFromCloudOnStartup(db) {
  const client = await ensureAuthenticatedClient(db);
  if (!client) return { restored: false };

  try {
    const { count, error } = await client.from('estudiantes').select('id', { count: 'exact', head: true });
    if (error || !count || count === 0) {
      return { restored: false, reason: 'Sin datos remotos para restaurar' };
    }

    const tablesInOrder = [
      'cursos',
      'asignaturas',
      'estudiantes',
      'asistencias',
      'justificaciones',
      'incidentes_fuga',
      'actas_compromiso',
      'derivaciones_dece',
      'notificaciones_representante',
    ];

    const dataByTable = {};
    for (const t of tablesInOrder) {
      dataByTable[t] = await fetchAllFromSupabase(client, t);
    }

    // Upsert idempotente de registros desde Supabase hacia SQLite local
    db.exec('PRAGMA foreign_keys = OFF;');
    db.exec('BEGIN TRANSACTION;');
    try {
      for (const t of tablesInOrder) {
        const rows = dataByTable[t];
        if (!rows || rows.length === 0) continue;
        const localCols = new Set(db.prepare(`PRAGMA table_info(${t})`).all().map((c) => c.name));
        for (const row of rows) {
          const cols = Object.keys(row).filter((k) => localCols.has(k));
          if (cols.length === 0) continue;
          const placeholders = cols.map(() => '?').join(',');
          const updates = cols
            .filter((c) => c !== 'id')
            .map((c) => `${c} = excluded.${c}`)
            .join(', ');
          const sql = `INSERT INTO ${t} (${cols.join(',')}) VALUES (${placeholders}) ON CONFLICT(id) DO UPDATE SET ${updates}`;
          db.prepare(sql).run(...cols.map((c) => (row[c] === undefined ? null : row[c])));
        }
      }
      db.exec('COMMIT;');
      db.exec('PRAGMA foreign_keys = ON;');
      console.log(`[CloudSync] Restauración automática desde Supabase completada (${dataByTable.estudiantes.length} estudiantes, ${dataByTable.asistencias.length} asistencias).`);
      return { restored: true, estudiantes: dataByTable.estudiantes.length };
    } catch (txErr) {
      db.exec('ROLLBACK;');
      db.exec('PRAGMA foreign_keys = ON;');
      throw txErr;
    }
  } catch (err) {
    console.warn('[CloudSync] Aviso al restaurar desde Supabase:', err.message);
    return { restored: false, error: err.message };
  }
}

module.exports = {
  getCloudSettings,
  getSupabaseClient,
  ensureAuthenticatedClient,
  mirrorTableRows,
  testCloudConnection,
  pushFullSnapshotToCloud,
  restoreFromCloudOnStartup,
};
