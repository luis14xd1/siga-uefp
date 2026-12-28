import React, { useEffect, useState } from 'react';
import { Save, Plus, BookOpen, CheckCircle2, Building2, Upload, RotateCcw, Cloud } from 'lucide-react';
import { apiFetch } from '../lib/api';
import { Curso, InstitucionConfig, User } from '../types';
import { formatCursoLabel } from '../lib/format';
import { Modal } from '../components/Modal';
import { EscudoUefp } from '../components/EscudoUefp';

interface ConfiguracionPageProps {
  user: User;
  config: InstitucionConfig | null;
  onConfigUpdated: (c: InstitucionConfig) => void;
  onOpenMobileCloud: () => void;
}

export const ConfiguracionPage: React.FC<ConfiguracionPageProps> = ({
  user,
  config,
  onConfigUpdated,
  onOpenMobileCloud,
}) => {
  const [form, setForm] = useState<InstitucionConfig | null>(config);
  const [cursos, setCursos] = useState<Curso[]>([]);
  const [saving, setSaving] = useState(false);
  const [msg, setMsg] = useState('');

  const [showNewCurso, setShowNewCurso] = useState(false);
  const [cursoForm, setCursoForm] = useState({
    nivel: 'BGU_TECNICO',
    grado: '1.º Bach. Técnico',
    especialidad: 'Informática',
    paralelo: 'B',
    jornada: 'Matutina',
  });
  const [cursoError, setCursoError] = useState('');

  const canEdit = ['ADMINISTRADOR', 'RECTOR', 'VICERRECTOR', 'INSPECTOR_GENERAL', 'SUBINSPECTOR_GENERAL'].includes(user.rol);

  useEffect(() => {
    setForm(config);
  }, [config]);

  const loadCursos = () => {
    apiFetch<{ cursos: Curso[] }>('/api/cursos').then((res) => setCursos(res.cursos));
  };

  useEffect(() => {
    loadCursos();
  }, []);

  const [savingEscudo, setSavingEscudo] = useState(false);

  const compressShieldImage = (file: File): Promise<string> =>
    new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.onerror = () => reject(new Error('No se pudo leer el archivo del escudo.'));
      reader.onload = () => {
        const raw = String(reader.result || '');
        if (file.type === 'image/svg+xml') {
          resolve(raw);
          return;
        }
        const img = new Image();
        img.onerror = () => resolve(raw);
        img.onload = () => {
          const maxDim = 512;
          let { width, height } = img;
          if (width > maxDim || height > maxDim) {
            const scale = Math.min(maxDim / width, maxDim / height);
            width = Math.round(width * scale);
            height = Math.round(height * scale);
          }
          const canvas = document.createElement('canvas');
          canvas.width = width;
          canvas.height = height;
          const ctx = canvas.getContext('2d');
          if (!ctx) {
            resolve(raw);
            return;
          }
          ctx.drawImage(img, 0, 0, width, height);
          const out = canvas.toDataURL('image/png', 0.9);
          resolve(out.length < raw.length ? out : raw);
        };
        img.src = raw;
      };
      reader.readAsDataURL(file);
    });

  const persistEscudoImmediately = async (dataUrl: string, successLabel: string) => {
    setSavingEscudo(true);
    setMsg('');
    try {
      const res = await apiFetch<{ config: InstitucionConfig; cloud_synced?: boolean }>('/api/config', {
        method: 'PUT',
        body: JSON.stringify({ escudo_data_url: dataUrl }),
      });
      setForm(res.config);
      onConfigUpdated(res.config);
      setMsg(
        res.cloud_synced
          ? `${successLabel} y sincronizado en la nube para reportes y todos los dispositivos.`
          : `${successLabel} y aplicado en reportes.`
      );
    } catch (err: any) {
      setMsg(`Error al guardar escudo: ${err.message}`);
    } finally {
      setSavingEscudo(false);
    }
  };

  const handleUploadEscudo = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file || !form) return;
    if (file.size > 5 * 1024 * 1024) {
      setMsg('Error: El archivo del escudo debe pesar menos de 5 MB (PNG, JPG o SVG).');
      return;
    }
    try {
      const optimizedDataUrl = await compressShieldImage(file);
      setForm({ ...form, escudo_data_url: optimizedDataUrl });
      await persistEscudoImmediately(optimizedDataUrl, 'Escudo oficial guardado');
    } catch (err: any) {
      setMsg(`Error: ${err.message}`);
    }
  };

  const handleSaveConfig = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!form) return;
    setSaving(true);
    setMsg('');
    try {
      const res = await apiFetch<{ config: InstitucionConfig; cloud_synced?: boolean }>('/api/config', {
        method: 'PUT',
        body: JSON.stringify(form),
      });
      setForm(res.config);
      onConfigUpdated(res.config);
      setMsg(
        res.cloud_synced
          ? 'Configuración institucional, autoridades, escudo y parámetros MINEDEC guardados y sincronizados en la nube para todos los dispositivos.'
          : 'Configuración institucional, escudo y parámetros MINEDEC guardados correctamente.'
      );
    } catch (err: any) {
      setMsg(`Error: ${err.message}`);
    } finally {
      setSaving(false);
    }
  };

  const handleCreateCurso = async (e: React.FormEvent) => {
    e.preventDefault();
    setCursoError('');
    try {
      await apiFetch('/api/cursos', {
        method: 'POST',
        body: JSON.stringify(cursoForm),
      });
      setShowNewCurso(false);
      loadCursos();
    } catch (err: any) {
      setCursoError(err.message);
    }
  };

  if (!form) return null;

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h2 className="text-2xl font-extrabold text-navy-900 tracking-tight">
            Configuración Institucional y Marco Normativo MINEDEC
          </h2>
          <p className="text-sm text-slate-500">
            Escudo oficial, calendario de 3 trimestres (Matutina y Vespertina), Bachillerato Técnico y sincronización en la nube
          </p>
        </div>
        <div className="flex flex-wrap gap-2 self-start">
          {canEdit && (
            <button
              type="button"
              disabled={saving}
              onClick={handleSaveConfig}
              className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold shadow-sm disabled:opacity-60"
            >
              <Save className="w-4 h-4" /> {saving ? 'Guardando...' : 'Guardar y Sincronizar'}
            </button>
          )}
          <button
            type="button"
            onClick={onOpenMobileCloud}
            className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-navy-900 hover:bg-navy-800 text-white text-xs font-bold shadow-sm"
          >
            <Cloud className="w-4 h-4 text-amber-300" /> App Móvil y Nube Supabase
          </button>
        </div>
      </div>

      {msg && (
        <div
          className={`p-3.5 rounded-xl border text-xs font-bold flex items-center gap-2 ${
            msg.startsWith('Error')
              ? 'bg-rose-50 border-rose-200 text-rose-800'
              : 'bg-emerald-50 border-emerald-200 text-emerald-900'
          }`}
        >
          <CheckCircle2 className="w-4 h-4" /> {msg}
        </div>
      )}

      <div className="grid lg:grid-cols-12 gap-6">
        <form onSubmit={handleSaveConfig} className="lg:col-span-8 space-y-5">
          {/* Escudo Oficial */}
          <div className="bg-white rounded-2xl border border-slate-200 p-5 shadow-sm">
            <h3 className="text-sm font-extrabold text-navy-900 mb-3">
              Escudo Oficial de la Unidad Educativa Fiscal &ldquo;Portoviejo&rdquo;
            </h3>
            <div className="flex flex-wrap items-center gap-4">
              <EscudoUefp config={form} size="lg" />
              <div className="flex-1 min-w-[200px] space-y-2 text-xs">
                <p className="text-slate-600">
                  Este escudo se guarda y sincroniza automáticamente en la nube al subirlo; aparece en la pantalla de ingreso, el menú institucional y todos los reportes impresos MINEDEC (Matrices, Consolidados, Actas, Citaciones y Fichas DECE).
                </p>
                {canEdit && (
                  <div className="flex flex-wrap gap-2">
                    <label className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-navy-50 hover:bg-navy-100 text-navy-900 border border-navy-200 font-bold cursor-pointer">
                      <Upload className="w-3.5 h-3.5" /> {savingEscudo ? 'Guardando escudo...' : 'Subir escudo oficial (PNG/JPG/SVG)'}
                      <input type="file" accept="image/png,image/jpeg,image/svg+xml,image/webp" disabled={savingEscudo} onChange={handleUploadEscudo} className="hidden" />
                    </label>
                    {form.escudo_data_url && (
                      <button
                        type="button"
                        disabled={savingEscudo}
                        onClick={() => persistEscudoImmediately('', 'Escudo base restaurado')}
                        className="inline-flex items-center gap-1 px-3 py-2 rounded-xl border border-slate-300 text-slate-600 font-bold hover:bg-slate-50"
                      >
                        <RotateCcw className="w-3.5 h-3.5" /> Usar escudo base
                      </button>
                    )}
                  </div>
                )}
              </div>
            </div>
          </div>

          {/* Identidad Institucional */}
          <div className="bg-white rounded-2xl border border-slate-200 p-5 shadow-sm space-y-4">
            <h3 className="text-sm font-extrabold text-navy-900 flex items-center gap-2">
              <Building2 className="w-4 h-4 text-navy-600" />
              Identidad Institucional (Encabezado Oficial de Reportes)
            </h3>
            <div className="grid sm:grid-cols-2 gap-3.5 text-xs">
              <div className="sm:col-span-2">
                <label className="block font-bold text-slate-600 mb-1">Nombre Oficial de la Institución</label>
                <input
                  disabled={!canEdit}
                  value={form.nombre}
                  onChange={(e) => setForm({ ...form, nombre: e.target.value })}
                  className="w-full px-3 py-2 rounded-xl border border-slate-300 disabled:bg-slate-50"
                />
              </div>
              <div>
                <label className="block font-bold text-slate-600 mb-1">Código AMIE</label>
                <input
                  disabled={!canEdit}
                  value={form.codigo_amie}
                  onChange={(e) => setForm({ ...form, codigo_amie: e.target.value })}
                  className="w-full px-3 py-2 rounded-xl border border-slate-300 font-mono disabled:bg-slate-50"
                />
              </div>
              <div>
                <label className="block font-bold text-slate-600 mb-1">Año Lectivo</label>
                <input
                  disabled={!canEdit}
                  value={form.anio_lectivo}
                  onChange={(e) => setForm({ ...form, anio_lectivo: e.target.value })}
                  className="w-full px-3 py-2 rounded-xl border border-slate-300 disabled:bg-slate-50"
                />
              </div>
              <div>
                <label className="block font-bold text-slate-600 mb-1">Rector / Rectora</label>
                <input
                  disabled={!canEdit}
                  value={form.rector_nombre}
                  onChange={(e) => setForm({ ...form, rector_nombre: e.target.value })}
                  className="w-full px-3 py-2 rounded-xl border border-slate-300 disabled:bg-slate-50"
                />
              </div>
              <div>
                <label className="block font-bold text-slate-600 mb-1">Inspector General</label>
                <input
                  disabled={!canEdit}
                  value={form.inspector_general_nombre}
                  onChange={(e) => setForm({ ...form, inspector_general_nombre: e.target.value })}
                  className="w-full px-3 py-2 rounded-xl border border-slate-300 disabled:bg-slate-50"
                />
              </div>
              <div>
                <label className="block font-bold text-slate-600 mb-1">Subinspector General</label>
                <input
                  disabled={!canEdit}
                  value={form.subinspector_general_nombre || ''}
                  onChange={(e) => setForm({ ...form, subinspector_general_nombre: e.target.value })}
                  className="w-full px-3 py-2 rounded-xl border border-slate-300 disabled:bg-slate-50"
                />
              </div>
              <div>
                <label className="block font-bold text-slate-600 mb-1">Vicerrector / Vicerrectora (Jornada Matutina)</label>
                <input
                  disabled={!canEdit}
                  value={form.vicerrector_nombre}
                  onChange={(e) => setForm({ ...form, vicerrector_nombre: e.target.value })}
                  className="w-full px-3 py-2 rounded-xl border border-slate-300 disabled:bg-slate-50"
                />
              </div>
              <div>
                <label className="block font-bold text-slate-600 mb-1">Vicerrector / Vicerrectora (Jornada Vespertina)</label>
                <input
                  disabled={!canEdit}
                  value={form.vicerrector_vespertina_nombre || ''}
                  onChange={(e) => setForm({ ...form, vicerrector_vespertina_nombre: e.target.value })}
                  placeholder="Nombre del Vicerrector/a Vespertina"
                  className="w-full px-3 py-2 rounded-xl border border-slate-300 disabled:bg-slate-50"
                />
              </div>
              <div>
                <label className="block font-bold text-slate-600 mb-1">Coordinador/a DECE</label>
                <input
                  disabled={!canEdit}
                  value={form.coordinador_dece_nombre}
                  onChange={(e) => setForm({ ...form, coordinador_dece_nombre: e.target.value })}
                  className="w-full px-3 py-2 rounded-xl border border-slate-300 disabled:bg-slate-50"
                />
              </div>
            </div>
          </div>

          {/* Parámetros Normativos */}
          <div className="bg-white rounded-2xl border border-slate-200 p-5 shadow-sm space-y-4">
            <h3 className="text-sm font-extrabold text-navy-900">
              Parámetros Normativos MINEDEC y Código de Convivencia
            </h3>
            <div className="grid sm:grid-cols-3 gap-3.5 text-xs">
              <div>
                <label className="block font-bold text-slate-600 mb-1">Límite Reprobación (%)</label>
                <input
                  type="number"
                  step="0.5"
                  disabled={!canEdit}
                  value={form.limite_reprobacion_pct}
                  onChange={(e) => setForm({ ...form, limite_reprobacion_pct: Number(e.target.value) })}
                  className="w-full px-3 py-2 rounded-xl border border-slate-300 font-bold tabular-nums disabled:bg-slate-50"
                />
              </div>
              <div>
                <label className="block font-bold text-slate-600 mb-1">Alerta Crítica (%)</label>
                <input
                  type="number"
                  step="0.5"
                  disabled={!canEdit}
                  value={form.alerta_critica_pct}
                  onChange={(e) => setForm({ ...form, alerta_critica_pct: Number(e.target.value) })}
                  className="w-full px-3 py-2 rounded-xl border border-slate-300 font-bold tabular-nums disabled:bg-slate-50"
                />
              </div>
              <div>
                <label className="block font-bold text-slate-600 mb-1">Alerta Preventiva (%)</label>
                <input
                  type="number"
                  step="0.5"
                  disabled={!canEdit}
                  value={form.alerta_preventiva_pct}
                  onChange={(e) => setForm({ ...form, alerta_preventiva_pct: Number(e.target.value) })}
                  className="w-full px-3 py-2 rounded-xl border border-slate-300 font-bold tabular-nums disabled:bg-slate-50"
                />
              </div>
              <div>
                <label className="block font-bold text-slate-600 mb-1">Plazo Justificación (Horas)</label>
                <input
                  type="number"
                  disabled={!canEdit}
                  value={form.plazo_justificacion_horas}
                  onChange={(e) => setForm({ ...form, plazo_justificacion_horas: Number(e.target.value) })}
                  className="w-full px-3 py-2 rounded-xl border border-slate-300 tabular-nums disabled:bg-slate-50"
                />
              </div>
              <div>
                <label className="block font-bold text-slate-600 mb-1">Atrasos Alerta Preventiva</label>
                <input
                  type="number"
                  disabled={!canEdit}
                  value={form.atrasos_alerta}
                  onChange={(e) => setForm({ ...form, atrasos_alerta: Number(e.target.value) })}
                  className="w-full px-3 py-2 rounded-xl border border-slate-300 tabular-nums disabled:bg-slate-50"
                />
              </div>
              <div>
                <label className="block font-bold text-slate-600 mb-1">Atrasos Citación / Acta</label>
                <input
                  type="number"
                  disabled={!canEdit}
                  value={form.atrasos_citacion}
                  onChange={(e) => setForm({ ...form, atrasos_citacion: Number(e.target.value) })}
                  className="w-full px-3 py-2 rounded-xl border border-slate-300 tabular-nums disabled:bg-slate-50"
                />
              </div>
            </div>

            {canEdit && (
              <div className="flex justify-end pt-2">
                <button
                  type="submit"
                  disabled={saving}
                  className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-navy-900 hover:bg-navy-800 text-white text-xs font-bold"
                >
                  <Save className="w-4 h-4" /> {saving ? 'Guardando...' : 'Guardar Configuración'}
                </button>
              </div>
            )}
          </div>

          {/* Cursos Activos */}
          <div className="bg-white rounded-2xl border border-slate-200 p-5 shadow-sm space-y-3">
            <div className="flex items-center justify-between">
              <h3 className="text-sm font-extrabold text-navy-900">
                Cursos y Paralelos Activos — Matutina y Vespertina ({cursos.length})
              </h3>
              {canEdit && (
                <button
                  type="button"
                  onClick={() => setShowNewCurso(true)}
                  className="inline-flex items-center gap-1 px-3 py-1.5 rounded-xl bg-navy-50 hover:bg-navy-100 text-navy-900 border border-navy-200 text-xs font-bold"
                >
                  <Plus className="w-3.5 h-3.5" /> Agregar Paralelo
                </button>
              )}
            </div>
            <div className="grid sm:grid-cols-2 gap-2.5">
              {cursos.map((c) => (
                <div key={c.id} className="p-3 rounded-xl border border-slate-200 bg-slate-50 text-xs">
                  <p className="font-extrabold text-navy-900">{formatCursoLabel(c)}</p>
                  <p className="text-slate-500 mt-0.5">
                    {c.total_estudiantes} estudiantes · {c.asignaturas.length} asignaturas · Tutor:{' '}
                    {c.tutor_nombre || 'Sin asignar'}
                  </p>
                </div>
              ))}
            </div>
          </div>
        </form>

        {/* Base Legal */}
        <div className="lg:col-span-4 space-y-4">
          <div className="bg-navy-900 text-white rounded-2xl p-5 shadow-sm space-y-3">
            <h3 className="text-sm font-extrabold flex items-center gap-2 text-amber-300">
              <BookOpen className="w-4 h-4" />
              Base Legal Implementada (MINEDEC Ecuador)
            </h3>
            <div className="space-y-3 text-xs text-navy-100 leading-relaxed">
              <div className="bg-white/5 rounded-xl p-3 border border-white/10">
                <p className="font-bold text-white">Control Obligatorio (Art. 170 Regl. LOEI)</p>
                <p className="mt-0.5">Registro diario obligatorio en jornadas Matutina y Vespertina bajo supervisión de Inspección General y Rectorado.</p>
              </div>
              <div className="bg-white/5 rounded-xl p-3 border border-white/10">
                <p className="font-bold text-white">Justificaciones y 48 Horas (Art. 46 y Art. 171)</p>
                <p className="mt-0.5">1–2 días ante Docente Tutor hasta 48h tras retorno. Más de 2 días continuos requieren respaldo documental ante Inspector General o Rector.</p>
              </div>
              <div className="bg-white/5 rounded-xl p-3 border border-white/10">
                <p className="font-bold text-white">Inasistencia Recurrente — DECE (Art. 171)</p>
                <p className="mt-0.5">Las ausencias recurrentes justificadas activan acompañamiento DECE, visitas domiciliarias y tutorías.</p>
              </div>
              <div className="bg-white/5 rounded-xl p-3 border border-white/10">
                <p className="font-bold text-white">Prohibición de Abandono / Fugas (Art. 172)</p>
                <p className="mt-0.5">Abandonar clase o el plantel sin permiso computa como falta injustificada no justificable y exige notificación inmediata.</p>
              </div>
              <div className="bg-white/5 rounded-xl p-3 border border-white/10">
                <p className="font-bold text-white">Regla del 10% (EGB Superior y Bachillerato)</p>
                <p className="mt-0.5">Aplica a EGB Superior, BGU Ciencias, Bachillerato Internacional y Bachillerato Técnico.</p>
              </div>
            </div>
          </div>
        </div>
      </div>

      {/* Modal Nuevo Curso (SIN Nocturna, CON Bachillerato Técnico) */}
      <Modal open={showNewCurso} onClose={() => setShowNewCurso(false)} title="Crear Nuevo Curso / Paralelo" size="md">
        <form onSubmit={handleCreateCurso} className="space-y-3.5 text-xs">
          {cursoError && (
            <div className="p-3 rounded-xl bg-rose-50 border border-rose-200 text-rose-700 font-semibold">
              {cursoError}
            </div>
          )}
          <div className="grid grid-cols-2 gap-3">
            <div className="col-span-2">
              <label className="block font-bold text-slate-600 mb-1">Subnivel / Oferta Educativa</label>
              <select
                value={cursoForm.nivel}
                onChange={(e) => setCursoForm({ ...cursoForm, nivel: e.target.value })}
                className="w-full px-3 py-2 rounded-xl border border-slate-300 font-semibold"
              >
                <option value="EGB_SUPERIOR">EGB Superior (8.º – 10.º EGB)</option>
                <option value="BGU">Bachillerato en Ciencias / BI (1.º – 3.º BGU)</option>
                <option value="BGU_TECNICO">Bachillerato Técnico (Informática, Contabilidad, etc.)</option>
                <option value="EGB_MEDIA">EGB Media (5.º – 7.º EGB)</option>
              </select>
            </div>
            <div>
              <label className="block font-bold text-slate-600 mb-1">Grado / Curso</label>
              <input
                required
                value={cursoForm.grado}
                onChange={(e) => setCursoForm({ ...cursoForm, grado: e.target.value })}
                placeholder="Ej. 1.º Bach. Técnico / 2.º BGU"
                className="w-full px-3 py-2 rounded-xl border border-slate-300"
              />
            </div>
            <div>
              <label className="block font-bold text-slate-600 mb-1">Paralelo</label>
              <input
                required
                value={cursoForm.paralelo}
                onChange={(e) => setCursoForm({ ...cursoForm, paralelo: e.target.value })}
                placeholder="A, B, C..."
                className="w-full px-3 py-2 rounded-xl border border-slate-300 uppercase"
              />
            </div>
            <div>
              <label className="block font-bold text-slate-600 mb-1">Especialidad / Figura Profesional</label>
              <input
                required
                value={cursoForm.especialidad}
                onChange={(e) => setCursoForm({ ...cursoForm, especialidad: e.target.value })}
                placeholder="Informática / Contabilidad / Ciencias"
                className="w-full px-3 py-2 rounded-xl border border-slate-300"
              />
            </div>
            <div>
              <label className="block font-bold text-slate-600 mb-1">Jornada (UEFP)</label>
              <select
                value={cursoForm.jornada}
                onChange={(e) => setCursoForm({ ...cursoForm, jornada: e.target.value })}
                className="w-full px-3 py-2 rounded-xl border border-slate-300 font-semibold"
              >
                <option value="Matutina">Matutina</option>
                <option value="Vespertina">Vespertina</option>
              </select>
            </div>
          </div>
          <div className="flex justify-end gap-2 pt-2">
            <button type="button" onClick={() => setShowNewCurso(false)} className="px-4 py-2 rounded-xl border border-slate-300 font-bold">
              Cancelar
            </button>
            <button type="submit" className="px-5 py-2 rounded-xl bg-navy-900 text-white font-bold">
              Crear Curso y Malla MINEDEC
            </button>
          </div>
        </form>
      </Modal>
    </div>
  );
};
