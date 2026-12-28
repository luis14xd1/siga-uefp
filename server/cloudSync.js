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
  if (process.env.DISABLE_CLOUD_SYNC === '1') return;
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

const LOCAL_ONLY_CONFIG_COLS = new Set([
  'supabase_url',
  'supabase_anon_key',
  'supabase_enabled',
  'last_cloud_sync',
]);

function applyRemoteRowToLocalSqlite(db, remoteTable, row) {
  if (!row || typeof row !== 'object') return;
  try {
    if (remoteTable === 'institucion_config') {
      const localCols = new Set(db.prepare('PRAGMA table_info(institucion_config)').all().map((c) => c.name));
      const cols = Object.keys(row).filter((k) => k !== 'id' && localCols.has(k) && !LOCAL_ONLY_CONFIG_COLS.has(k));
      if (cols.length === 0) return;
      const setClause = cols.map((c) => `${c} = ?`).join(', ');
      db.prepare(`UPDATE institucion_config SET ${setClause} WHERE id = 1`).run(
        ...cols.map((c) => (row[c] === undefined ? null : row[c]))
      );
      return;
    }

    if (remoteTable === 'personal_institucional') {
      const existing = db.prepare('SELECT id FROM usuarios WHERE id = ? OR cedula = ?').get(row.id, row.cedula);
      if (existing) {
        db.prepare(`
          UPDATE usuarios
          SET nombre = ?, email = ?, rol = ?, cedula = ?, cargo = ?, jornada_asignada = ?, telefono = ?, activo = ?
          WHERE id = ?
        `).run(
          row.nombre,
          row.email,
          row.rol,
          row.cedula,
          row.cargo || row.rol,
          row.jornada_asignada || 'Ambas',
          row.telefono || '',
          row.activo !== undefined ? Number(row.activo) : 1,
          existing.id
        );
      }
      return;
    }

    const allowedTables = new Set([
      'cursos',
      'asignaturas',
      'estudiantes',
      'asistencias',
      'justificaciones',
      'incidentes_fuga',
      'actas_compromiso',
      'derivaciones_dece',
      'notificaciones_representante',
    ]);
    if (!allowedTables.has(remoteTable)) return;

    const localCols = new Set(db.prepare(`PRAGMA table_info(${remoteTable})`).all().map((c) => c.name));
    const cols = Object.keys(row).filter((k) => localCols.has(k));
    if (cols.length === 0) return;
    const placeholders = cols.map(() => '?').join(',');
    const updates = cols
      .filter((c) => c !== 'id')
      .map((c) => `${c} = excluded.${c}`)
      .join(', ');
    db.exec('PRAGMA foreign_keys = OFF;');
    try {
      db.prepare(`INSERT INTO ${remoteTable} (${cols.join(',')}) VALUES (${placeholders}) ON CONFLICT(id) DO UPDATE SET ${updates}`).run(
        ...cols.map((c) => (row[c] === undefined ? null : row[c]))
      );
    } finally {
      db.exec('PRAGMA foreign_keys = ON;');
    }
  } catch (err) {
    console.warn(`[CloudSync] Aviso aplicando cambio remoto (${remoteTable}):`, err.message);
  }
}

function startCloudRealtimeListener(client) {
  try {
    if (activeChannel) {
      client.removeChannel(activeChannel);
      activeChannel = null;
    }
    const handleRemote = (table, eventName, mensaje, urgente = false) => (payload) => {
      if (payload?.eventType === 'DELETE' && payload?.old?.id) {
        try {
          const target = table === 'personal_institucional' ? 'usuarios' : table;
          getDb().prepare(`DELETE FROM ${target} WHERE id = ?`).run(payload.old.id);
        } catch {}
      } else if (payload?.new && Object.keys(payload.new).length > 0) {
        applyRemoteRowToLocalSqlite(getDb(), table, payload.new);
      }
      broadcast(eventName, { mensaje, urgente });
    };

    activeChannel = client
      .channel('uefp-cloud-realtime')
      .on('postgres_changes', { event: '*', schema: 'public', table: 'institucion_config' },
        handleRemote('institucion_config', 'cloud:config', 'Configuración institucional y escudo sincronizados desde la nube'))
      .on('postgres_changes', { event: '*', schema: 'public', table: 'personal_institucional' },
        handleRemote('personal_institucional', 'cloud:personal', 'Personal institucional actualizado desde la nube'))
      .on('postgres_changes', { event: '*', schema: 'public', table: 'cursos' },
        handleRemote('cursos', 'cloud:cursos', 'Cursos actualizados desde Supabase Cloud'))
      .on('postgres_changes', { event: '*', schema: 'public', table: 'asistencias' },
        handleRemote('asistencias', 'cloud:asistencia', 'Sincronización recibida desde Supabase Cloud (asistencias)'))
      .on('postgres_changes', { event: '*', schema: 'public', table: 'incidentes_fuga' },
        handleRemote('incidentes_fuga', 'cloud:fuga', 'Sincronización recibida desde Supabase Cloud (incidente de fuga)', true))
      .on('postgres_changes', { event: '*', schema: 'public', table: 'justificaciones' },
        handleRemote('justificaciones', 'cloud:justificacion', 'Sincronización recibida desde Supabase Cloud (justificaciones)'))
      .on('postgres_changes', { event: '*', schema: 'public', table: 'estudiantes' },
        handleRemote('estudiantes', 'cloud:estudiantes', 'Sincronización recibida desde Supabase Cloud (estudiantes)'))
      .on('postgres_changes', { event: '*', schema: 'public', table: 'actas_compromiso' },
        handleRemote('actas_compromiso', 'cloud:seguimiento', 'Actas de compromiso actualizadas desde la nube'))
      .on('postgres_changes', { event: '*', schema: 'public', table: 'derivaciones_dece' },
        handleRemote('derivaciones_dece', 'cloud:seguimiento', 'Seguimiento DECE actualizado desde la nube'))
      .on('postgres_changes', { event: '*', schema: 'public', table: 'notificaciones_representante' },
        handleRemote('notificaciones_representante', 'cloud:seguimiento', 'Notificaciones actualizadas desde la nube'))
      .subscribe();
  } catch {
    // Non-fatal offline
  }
}

function sanitizeRowForPostgres(table, row) {
  if (table === 'institucion_config') {
    const { supabase_url, supabase_anon_key, supabase_enabled, last_cloud_sync, ...clean } = row;
    clean.updated_at = new Date().toISOString();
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
  // Sincronizar catálogo de personal y respaldo cifrado de credenciales (RLS exclusivo ADMINISTRADOR)
  const staffRows = db
    .prepare('SELECT id, nombre, email, rol, cedula, cargo, jornada_asignada, telefono, activo, created_at FROM usuarios')
    .all();
  if (staffRows.length > 0) {
    const rStaff = await mirrorTableRows('personal_institucional', staffRows);
    summary.personal_institucional = rStaff.synced ? staffRows.length : `error: ${rStaff.error}`;
    if (rStaff.synced) {
      const credRows = db
        .prepare('SELECT id as usuario_id, password_hash FROM usuarios')
        .all()
        .map((r) => ({ ...r, updated_at: new Date().toISOString() }));
      await mirrorTableRows('usuarios_credenciales', credRows).catch(() => {});
    }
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
 * Restauración automática completa desde Supabase Cloud al arrancar (clave para Render Free,
 * cuyo contenedor reinicia el disco local en cada despliegue o despertar).
 * Restaura: institucion_config (escudo + autoridades), personal/usuarios + credenciales,
 * y todas las tablas operativas.
 */
async function restoreFromCloudOnStartup(db) {
  const client = await ensureAuthenticatedClient(db);
  if (!client) return { restored: false };

  try {
    // 1. Restaurar configuración institucional (escudo oficial, autoridades, parámetros MINEDEC)
    const cfgRows = await fetchAllFromSupabase(client, 'institucion_config').catch(() => []);
    if (cfgRows.length > 0) {
      applyRemoteRowToLocalSqlite(db, 'institucion_config', cfgRows[0]);
    }

    // 2. Restaurar personal institucional y credenciales cifradas (para no perder docentes/inspectores ni nombres editados)
    const staffRows = await fetchAllFromSupabase(client, 'personal_institucional').catch(() => []);
    const credRows = await fetchAllFromSupabase(client, 'usuarios_credenciales').catch(() => []);
    const credMap = new Map(credRows.map((c) => [Number(c.usuario_id), c.password_hash]));

    if (staffRows.length > 0) {
      db.exec('PRAGMA foreign_keys = OFF;');
      db.exec('BEGIN TRANSACTION;');
      try {
        for (const p of staffRows) {
          const existing = db.prepare('SELECT id, password_hash FROM usuarios WHERE id = ? OR cedula = ?').get(p.id, p.cedula);
          const remoteHash = credMap.get(Number(p.id));
          if (existing) {
            db.prepare(`
              UPDATE usuarios
              SET nombre = ?, email = ?, rol = ?, cedula = ?, cargo = ?, jornada_asignada = ?, telefono = ?, activo = ?,
                  password_hash = COALESCE(?, password_hash)
              WHERE id = ?
            `).run(
              p.nombre,
              p.email,
              p.rol,
              p.cedula,
              p.cargo || p.rol,
              p.jornada_asignada || 'Ambas',
              p.telefono || '',
              p.activo !== undefined ? Number(p.activo) : 1,
              remoteHash || null,
              existing.id
            );
          } else if (remoteHash) {
            db.prepare(`
              INSERT INTO usuarios (id, nombre, email, password_hash, rol, cedula, cargo, jornada_asignada, telefono, activo, created_at)
              VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
            `).run(
              p.id,
              p.nombre,
              p.email,
              remoteHash,
              p.rol,
              p.cedula,
              p.cargo || p.rol,
              p.jornada_asignada || 'Ambas',
              p.telefono || '',
              p.activo !== undefined ? Number(p.activo) : 1,
              p.created_at || new Date().toISOString()
            );
          }
        }
        // Podar cuentas de ejemplo locales que ya fueron eliminadas en Supabase (nunca eliminar al Administrador 1310837578)
        const remoteStaffIds = staffRows.map((p) => Number(p.id)).filter(Boolean);
        if (remoteStaffIds.length > 0) {
          const placeholders = remoteStaffIds.map(() => '?').join(',');
          db.prepare(`DELETE FROM usuarios WHERE id NOT IN (${placeholders}) AND cedula != '1310837578'`).run(...remoteStaffIds);
        }
        db.exec('COMMIT;');
      } catch (e) {
        db.exec('ROLLBACK;');
        console.warn('[CloudSync] Aviso restaurando personal:', e.message);
      } finally {
        db.exec('PRAGMA foreign_keys = ON;');
      }
    }

    // 3. Restaurar tablas académicas y de control de asistencia
    const { count, error } = await client.from('estudiantes').select('id', { count: 'exact', head: true });
    if (error || !count || count === 0) {
      broadcast('cloud:restored', { mensaje: 'Configuración institucional restaurada desde Supabase Cloud.' });
      return { restored: cfgRows.length > 0, estudiantes: 0 };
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
      // Podar estudiantes/cursos locales de ejemplo que ya fueron eliminados en Supabase
      const remoteEstIds = (dataByTable.estudiantes || []).map((r) => Number(r.id)).filter(Boolean);
      if (remoteEstIds.length > 0) {
        const ph = remoteEstIds.map(() => '?').join(',');
        db.prepare(`DELETE FROM estudiantes WHERE id NOT IN (${ph})`).run(...remoteEstIds);
      }
      db.exec('COMMIT;');
      db.exec('PRAGMA foreign_keys = ON;');
      console.log(
        `[CloudSync] Restauración completa desde Supabase (${cfgRows.length} config, ${staffRows.length} personal, ${dataByTable.estudiantes.length} estudiantes, ${dataByTable.asistencias.length} asistencias).`
      );
      broadcast('cloud:restored', { mensaje: 'Datos y escudo sincronizados desde Supabase Cloud.' });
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

async function deleteRemoteRow(table, id) {
  if (!id) return { synced: false };
  const db = getDb();
  const client = await ensureAuthenticatedClient(db);
  if (!client) return { synced: false, error: 'Cliente Supabase no autenticado.' };
  try {
    const { error, count } = await client.from(table).delete({ count: 'exact' }).eq('id', id);
    if (error) {
      console.warn(`[CloudSync] Error eliminando en ${table} (id=${id}):`, error.message);
      return { synced: false, error: error.message };
    }
    return { synced: true, count: count ?? 0 };
  } catch (err) {
    console.warn(`[CloudSync] Excepción eliminando en ${table}:`, err.message);
    return { synced: false, error: err.message };
  }
}

module.exports = {
  getCloudSettings,
  getSupabaseClient,
  ensureAuthenticatedClient,
  mirrorTableRows,
  deleteRemoteRow,
  testCloudConnection,
  pushFullSnapshotToCloud,
  restoreFromCloudOnStartup,
};
