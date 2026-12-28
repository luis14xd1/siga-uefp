const express = require('express');
const { getDb } = require('../db');
const { requireAuth, requireRoles } = require('../auth');
const { broadcast } = require('../realtime');
const { mirrorTableRows } = require('../cloudSync');

const router = express.Router();

// Identidad pública (sin datos sensibles) para mostrar el escudo oficial incluso en la pantalla de ingreso
router.get('/public', (req, res) => {
  const db = getDb();
  const c = db
    .prepare(
      'SELECT nombre, codigo_amie, zona, distrito, direccion, anio_lectivo, regimen, escudo_data_url, updated_at FROM institucion_config WHERE id = 1'
    )
    .get();
  res.json({ config: c || null });
});

router.get('/', requireAuth, (req, res) => {
  const db = getDb();
  const config = db.prepare('SELECT * FROM institucion_config WHERE id = 1').get();
  res.json({ config });
});

const CONFIG_TO_ROLE = {
  inspector_general_nombre: 'INSPECTOR_GENERAL',
  subinspector_general_nombre: 'SUBINSPECTOR_GENERAL',
  rector_nombre: 'RECTOR',
  coordinador_dece_nombre: 'DECE',
};

router.put(
  '/',
  requireAuth,
  requireRoles('ADMINISTRADOR', 'RECTOR', 'VICERRECTOR', 'INSPECTOR_GENERAL', 'SUBINSPECTOR_GENERAL'),
  async (req, res) => {
    const db = getDb();
    const c = req.body || {};
    const current = db.prepare('SELECT * FROM institucion_config WHERE id = 1').get();
    if (!current) return res.status(404).json({ error: 'Configuración no encontrada.' });

    const fields = [
      'nombre', 'codigo_amie', 'zona', 'distrito', 'provincia', 'canton', 'parroquia',
      'direccion', 'sostenimiento', 'regimen', 'anio_lectivo',
      'rector_nombre', 'vicerrector_nombre', 'vicerrector_vespertina_nombre', 'inspector_general_nombre', 'subinspector_general_nombre', 'coordinador_dece_nombre',
      'trimestre1_inicio', 'trimestre1_fin', 'trimestre2_inicio', 'trimestre2_fin', 'trimestre3_inicio', 'trimestre3_fin',
      'limite_reprobacion_pct', 'alerta_preventiva_pct', 'alerta_critica_pct',
      'plazo_justificacion_horas', 'dias_max_tutor', 'atrasos_alerta', 'atrasos_citacion',
      'faltas_justificadas_alerta_dece', 'dias_laborables_anio',
      'escudo_data_url', 'supabase_url', 'supabase_anon_key', 'supabase_enabled',
    ];

    const updates = [];
    const values = [];
    for (const f of fields) {
      if (c[f] !== undefined) {
        updates.push(`${f} = ?`);
        values.push(f === 'supabase_enabled' ? (c[f] ? 1 : 0) : c[f]);
      }
    }
    if (updates.length === 0) {
      return res.json({ config: current, cloud_synced: false });
    }

    const nowIso = new Date().toISOString();
    updates.push('updated_at = ?');
    values.push(nowIso);

    db.prepare(`UPDATE institucion_config SET ${updates.join(', ')} WHERE id = 1`).run(...values);

    // Sincronizar también hacia el directorio de personal si existe exactamente 1 usuario activo con ese rol
    const updatedStaffRows = [];
    for (const [field, rol] of Object.entries(CONFIG_TO_ROLE)) {
      if (c[field] !== undefined && String(c[field]).trim()) {
        const newName = String(c[field]).trim();
        const matches = db
          .prepare('SELECT id FROM usuarios WHERE rol = ? AND activo = 1')
          .all(rol);
        if (matches.length === 1) {
          db.prepare('UPDATE usuarios SET nombre = ? WHERE id = ?').run(newName, matches[0].id);
          const uRow = db
            .prepare('SELECT id, nombre, email, rol, cedula, cargo, jornada_asignada, telefono, activo, created_at FROM usuarios WHERE id = ?')
            .get(matches[0].id);
          if (uRow) updatedStaffRows.push(uRow);
        }
      }
    }
    // Sincronizar Vicerrectores Matutina y Vespertina si existe 1 usuario activo por jornada
    for (const [field, jornadaCond] of [
      ['vicerrector_nombre', "jornada_asignada IN ('Matutina', 'Ambas')"],
      ['vicerrector_vespertina_nombre', "jornada_asignada = 'Vespertina'"],
    ]) {
      if (c[field] !== undefined && String(c[field]).trim()) {
        const matches = db
          .prepare(`SELECT id FROM usuarios WHERE rol = 'VICERRECTOR' AND activo = 1 AND ${jornadaCond}`)
          .all();
        if (matches.length === 1) {
          db.prepare('UPDATE usuarios SET nombre = ? WHERE id = ?').run(String(c[field]).trim(), matches[0].id);
          const uRow = db
            .prepare('SELECT id, nombre, email, rol, cedula, cargo, jornada_asignada, telefono, activo, created_at FROM usuarios WHERE id = ?')
            .get(matches[0].id);
          if (uRow) updatedStaffRows.push(uRow);
        }
      }
    }

    const updated = db.prepare('SELECT * FROM institucion_config WHERE id = 1').get();

    // Espejo obligatorio a Supabase Cloud para persistir escudo y autoridades en reinicios y otros dispositivos
    let cloudSync = { synced: false };
    try {
      cloudSync = await mirrorTableRows('institucion_config', [updated]);
      if (updatedStaffRows.length > 0) {
        await mirrorTableRows('personal_institucional', updatedStaffRows);
      }
    } catch {
      // Non-fatal offline
    }

    broadcast('config:updated', {
      mensaje: 'Configuración institucional, autoridades y escudo actualizados en todos los dispositivos.',
    });

    res.json({
      config: updated,
      cloud_synced: Boolean(cloudSync?.synced),
      cloud_error: cloudSync?.error || null,
    });
  }
);

module.exports = router;
