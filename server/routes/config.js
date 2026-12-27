const express = require('express');
const { getDb } = require('../db');
const { requireAuth, requireRoles } = require('../auth');
const { broadcast } = require('../realtime');

const router = express.Router();

router.get('/', requireAuth, (req, res) => {
  const db = getDb();
  const config = db.prepare('SELECT * FROM institucion_config WHERE id = 1').get();
  res.json({ config });
});

router.put('/', requireAuth, requireRoles('ADMINISTRADOR', 'RECTOR', 'INSPECTOR_GENERAL', 'SUBINSPECTOR_GENERAL'), (req, res) => {
  const db = getDb();
  const c = req.body || {};
  const current = db.prepare('SELECT * FROM institucion_config WHERE id = 1').get();
  if (!current) return res.status(404).json({ error: 'Configuración no encontrada.' });

  const fields = [
    'nombre', 'codigo_amie', 'zona', 'distrito', 'provincia', 'canton', 'parroquia',
    'direccion', 'sostenimiento', 'regimen', 'anio_lectivo',
    'rector_nombre', 'vicerrector_nombre', 'inspector_general_nombre', 'subinspector_general_nombre', 'coordinador_dece_nombre',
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
    return res.json({ config: current });
  }
  updates.push(`updated_at = datetime('now', 'localtime')`);
  db.prepare(`UPDATE institucion_config SET ${updates.join(', ')} WHERE id = 1`).run(...values);
  const updated = db.prepare('SELECT * FROM institucion_config WHERE id = 1').get();
  broadcast('config:updated', { mensaje: 'Configuración institucional y escudo actualizados.' });
  res.json({ config: updated });
});

module.exports = router;
