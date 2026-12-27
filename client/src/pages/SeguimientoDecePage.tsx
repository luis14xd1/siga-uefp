import React, { useEffect, useState } from 'react';
import {
  FileText,
  HeartHandshake,
  Bell,
  Plus,
  Printer,
  Home,
  CheckCircle2,
} from 'lucide-react';
import { apiFetch } from '../lib/api';
import {
  ActaCompromiso,
  DerivacionDece,
  InstitucionConfig,
  NotificacionRepresentante,
} from '../types';
import {
  formatFechaEC,
  MOTIVO_ACTA_LABELS,
  MOTIVO_DECE_LABELS,
} from '../lib/format';
import { StatusPill } from '../components/Badge';
import { Modal } from '../components/Modal';
import { OfficialHeader } from '../components/OfficialHeader';

interface SeguimientoDecePageProps {
  config: InstitucionConfig | null;
  onChanged?: () => void;
}

export const SeguimientoDecePage: React.FC<SeguimientoDecePageProps> = ({ config, onChanged }) => {
  const [tab, setTab] = useState<'actas' | 'dece' | 'notificaciones'>('actas');
  const [actas, setActas] = useState<ActaCompromiso[]>([]);
  const [dece, setDece] = useState<DerivacionDece[]>([]);
  const [notifs, setNotifs] = useState<NotificacionRepresentante[]>([]);
  const [estudiantes, setEstudiantes] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);

  const [showNewActa, setShowNewActa] = useState(false);
  const [actaForm, setActaForm] = useState({
    estudiante_id: '',
    motivo: 'ATRASOS_REITERADOS',
    antecedentes: '',
    compromisos_estudiante: 'Asistir puntualmente a todas las jornadas y horas de clase, permaneciendo en el aula y cumpliendo el Código de Convivencia.',
    compromisos_representante: 'Supervisar diariamente la asistencia y puntualidad, acudir a los llamados de Inspección General y justificar ausencias en 48 horas.',
    seguimiento_institucional: 'Control semanal por Docente Tutor e Inspección General durante 30 días laborables.',
    firmado_representante: true,
    firmado_estudiante: true,
  });

  const [showNewDece, setShowNewDece] = useState(false);
  const [deceForm, setDeceForm] = useState({
    estudiante_id: '',
    motivo: 'RIESGO_REPROBACION_10PCT',
    urgencia: 'ALTA',
    descripcion: '',
    requiere_visita_domiciliaria: false,
  });

  const [editDece, setEditDece] = useState<DerivacionDece | null>(null);
  const [editDeceState, setEditDeceState] = useState({
    estado: 'EN_ATENCION',
    acciones_realizadas: '',
    requiere_visita_domiciliaria: false,
  });

  const [printActa, setPrintActa] = useState<ActaCompromiso | null>(null);
  const [printDece, setPrintDece] = useState<DerivacionDece | null>(null);
  const [saving, setSaving] = useState(false);

  const loadAll = async () => {
    setLoading(true);
    try {
      const [aRes, dRes, nRes] = await Promise.all([
        apiFetch<{ actas: ActaCompromiso[] }>('/api/seguimiento/actas'),
        apiFetch<{ derivaciones: DerivacionDece[] }>('/api/seguimiento/dece'),
        apiFetch<{ notificaciones: NotificacionRepresentante[] }>('/api/seguimiento/notificaciones'),
      ]);
      setActas(aRes.actas);
      setDece(dRes.derivaciones);
      setNotifs(nRes.notificaciones);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadAll();
    apiFetch<{ estudiantes: any[] }>('/api/estudiantes?compact=1').then((res) => {
      setEstudiantes(res.estudiantes);
      if (res.estudiantes[0]) {
        setActaForm((f) => ({ ...f, estudiante_id: String(res.estudiantes[0].id) }));
        setDeceForm((f) => ({ ...f, estudiante_id: String(res.estudiantes[0].id) }));
      }
    });
  }, []);

  const createActa = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    try {
      await apiFetch('/api/seguimiento/actas', {
        method: 'POST',
        body: JSON.stringify({ ...actaForm, estudiante_id: Number(actaForm.estudiante_id) }),
      });
      setShowNewActa(false);
      setActaForm((f) => ({ ...f, antecedentes: '' }));
      await loadAll();
      onChanged?.();
    } finally {
      setSaving(false);
    }
  };

  const updateActaStatus = async (id: number, estado: string) => {
    await apiFetch(`/api/seguimiento/actas/${id}`, {
      method: 'PATCH',
      body: JSON.stringify({ estado }),
    });
    await loadAll();
    onChanged?.();
  };

  const createDece = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    try {
      await apiFetch('/api/seguimiento/dece', {
        method: 'POST',
        body: JSON.stringify({ ...deceForm, estudiante_id: Number(deceForm.estudiante_id) }),
      });
      setShowNewDece(false);
      setDeceForm((f) => ({ ...f, descripcion: '' }));
      await loadAll();
      onChanged?.();
    } finally {
      setSaving(false);
    }
  };

  const saveEditDece = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editDece) return;
    setSaving(true);
    try {
      await apiFetch(`/api/seguimiento/dece/${editDece.id}`, {
        method: 'PATCH',
        body: JSON.stringify(editDeceState),
      });
      setEditDece(null);
      await loadAll();
      onChanged?.();
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h2 className="text-2xl font-extrabold text-navy-900 tracking-tight">
            Actas de Compromiso, Derivación DECE y Notificaciones
          </h2>
          <p className="text-sm text-slate-500">
            Rutas formativas de Inspección General y apoyo psicosocial DECE (Art. 171 Reglamento LOEI · Prevención de abandono escolar)
          </p>
        </div>

        <div className="flex flex-wrap gap-2">
          <button
            onClick={() => setShowNewActa(true)}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-navy-900 hover:bg-navy-800 text-white text-xs font-bold"
          >
            <Plus className="w-4 h-4" /> Nueva Acta
          </button>
          <button
            onClick={() => setShowNewDece(true)}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-purple-700 hover:bg-purple-800 text-white text-xs font-bold"
          >
            <HeartHandshake className="w-4 h-4" /> Derivar al DECE
          </button>
        </div>
      </div>

      {/* Tabs */}
      <div className="flex flex-wrap gap-2 border-b border-slate-200 pb-2">
        <button
          onClick={() => setTab('actas')}
          className={`inline-flex items-center gap-2 px-4 py-2 rounded-xl text-xs font-bold transition ${
            tab === 'actas' ? 'bg-navy-900 text-white' : 'bg-white border border-slate-200 text-slate-600 hover:bg-slate-50'
          }`}
        >
          <FileText className="w-4 h-4" /> Actas de Compromiso ({actas.length})
        </button>
        <button
          onClick={() => setTab('dece')}
          className={`inline-flex items-center gap-2 px-4 py-2 rounded-xl text-xs font-bold transition ${
            tab === 'dece' ? 'bg-navy-900 text-white' : 'bg-white border border-slate-200 text-slate-600 hover:bg-slate-50'
          }`}
        >
          <HeartHandshake className="w-4 h-4" /> Derivaciones DECE ({dece.length})
        </button>
        <button
          onClick={() => setTab('notificaciones')}
          className={`inline-flex items-center gap-2 px-4 py-2 rounded-xl text-xs font-bold transition ${
            tab === 'notificaciones' ? 'bg-navy-900 text-white' : 'bg-white border border-slate-200 text-slate-600 hover:bg-slate-50'
          }`}
        >
          <Bell className="w-4 h-4" /> Historial de Notificaciones ({notifs.length})
        </button>
      </div>

      {loading ? (
        <div className="bg-white rounded-2xl border border-slate-200 p-10 text-center text-sm text-slate-500">
          Cargando expedientes...
        </div>
      ) : tab === 'actas' ? (
        <div className="space-y-3">
          {actas.map((a) => (
            <div key={a.id} className="bg-white rounded-2xl border border-slate-200 p-5 shadow-sm">
              <div className="flex flex-col lg:flex-row lg:items-start justify-between gap-4">
                <div className="space-y-1.5">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="font-mono text-xs font-extrabold px-2 py-0.5 rounded bg-navy-50 text-navy-900 border border-navy-200">
                      {a.codigo}
                    </span>
                    <StatusPill
                      label={a.estado}
                      tone={a.estado === 'CUMPLIDA' ? 'emerald' : a.estado === 'INCUMPLIDA' ? 'rose' : 'amber'}
                    />
                    <StatusPill label={MOTIVO_ACTA_LABELS[a.motivo] || a.motivo} tone="sky" />
                  </div>
                  <h3 className="text-base font-extrabold text-navy-900">
                    {a.apellidos} {a.nombres}{' '}
                    <span className="text-xs font-semibold text-slate-500">
                      · {a.grado} &ldquo;{a.paralelo}&rdquo; ({a.jornada}) · {formatFechaEC(a.fecha)}
                    </span>
                  </h3>
                  <p className="text-xs text-slate-700">
                    <strong>Antecedentes:</strong> {a.antecedentes}
                  </p>
                  <p className="text-xs text-slate-600">
                    <strong>Compromisos del representante ({a.representante_nombre}):</strong> {a.compromisos_representante}
                  </p>
                </div>

                <div className="flex flex-wrap items-center gap-2 shrink-0">
                  <select
                    value={a.estado}
                    onChange={(e) => updateActaStatus(a.id, e.target.value)}
                    className="px-2.5 py-2 rounded-xl border border-slate-300 text-xs font-bold"
                  >
                    <option value="VIGENTE">Vigente</option>
                    <option value="CUMPLIDA">Cumplida</option>
                    <option value="INCUMPLIDA">Incumplida</option>
                  </select>
                  <button
                    onClick={() => setPrintActa(a)}
                    className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-navy-50 hover:bg-navy-100 text-navy-900 border border-navy-200 text-xs font-bold"
                  >
                    <Printer className="w-3.5 h-3.5" /> Imprimir Acta A4
                  </button>
                </div>
              </div>
            </div>
          ))}
        </div>
      ) : tab === 'dece' ? (
        <div className="space-y-3">
          {dece.map((d) => (
            <div key={d.id} className="bg-white rounded-2xl border border-slate-200 p-5 shadow-sm">
              <div className="flex flex-col lg:flex-row lg:items-start justify-between gap-4">
                <div className="space-y-1.5">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="font-mono text-xs font-extrabold px-2 py-0.5 rounded bg-purple-50 text-purple-900 border border-purple-200">
                      {d.codigo}
                    </span>
                    <StatusPill
                      label={`Urgencia: ${d.urgencia}`}
                      tone={d.urgencia === 'URGENTE' ? 'rose' : d.urgencia === 'ALTA' ? 'orange' : 'amber'}
                    />
                    <StatusPill label={d.estado.replace('_', ' ')} tone="purple" />
                    {d.requiere_visita_domiciliaria === 1 && (
                      <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full bg-rose-50 text-rose-800 border border-rose-200 text-xs font-bold">
                        <Home className="w-3 h-3" /> Visita Domiciliaria
                      </span>
                    )}
                  </div>
                  <h3 className="text-base font-extrabold text-navy-900">
                    {d.apellidos} {d.nombres}{' '}
                    <span className="text-xs font-semibold text-slate-500">
                      · {d.grado} &ldquo;{d.paralelo}&rdquo; ({d.jornada}) · Derivado: {formatFechaEC(d.fecha_derivacion)}
                    </span>
                  </h3>
                  <p className="text-xs font-bold text-purple-900">
                    {MOTIVO_DECE_LABELS[d.motivo] || d.motivo}
                  </p>
                  <p className="text-xs text-slate-700">{d.descripcion}</p>
                  {d.acciones_realizadas && (
                    <p className="text-xs bg-purple-50/50 border border-purple-200 rounded-lg px-3 py-2 text-slate-800 mt-1">
                      <strong>Seguimiento DECE ({d.asignado_a_nombre || 'Analista DECE'}):</strong> {d.acciones_realizadas}
                    </p>
                  )}
                </div>

                <div className="flex flex-wrap items-center gap-2 shrink-0">
                  <button
                    onClick={() => {
                      setEditDece(d);
                      setEditDeceState({
                        estado: d.estado,
                        acciones_realizadas: d.acciones_realizadas || '',
                        requiere_visita_domiciliaria: d.requiere_visita_domiciliaria === 1,
                      });
                    }}
                    className="px-3.5 py-2 rounded-xl bg-purple-700 hover:bg-purple-800 text-white text-xs font-bold"
                  >
                    Actualizar Seguimiento
                  </button>
                  <button
                    onClick={() => setPrintDece(d)}
                    className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl border border-slate-300 hover:bg-slate-50 text-slate-700 text-xs font-bold"
                  >
                    <Printer className="w-3.5 h-3.5" /> Ficha DECE
                  </button>
                </div>
              </div>
            </div>
          ))}
        </div>
      ) : (
        <div className="bg-white rounded-2xl border border-slate-200 shadow-sm overflow-hidden">
          <table className="w-full text-xs">
            <thead className="bg-slate-50 border-b border-slate-200 text-slate-600 uppercase text-[10px]">
              <tr>
                <th className="text-left px-4 py-3">Código / Fecha</th>
                <th className="text-left px-3 py-3">Estudiante y Curso</th>
                <th className="text-left px-3 py-3">Representante / Medio</th>
                <th className="text-left px-3 py-3">Asunto y Detalle</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {notifs.map((n) => (
                <tr key={n.id}>
                  <td className="px-4 py-3 whitespace-nowrap">
                    <p className="font-mono font-bold text-navy-900">{n.codigo}</p>
                    <p className="text-[11px] text-slate-500">{n.fecha_envio}</p>
                  </td>
                  <td className="px-3 py-3">
                    <p className="font-bold text-navy-900">
                      {n.apellidos} {n.nombres}
                    </p>
                    <p className="text-[11px] text-slate-500">
                      {n.grado} &ldquo;{n.paralelo}&rdquo; ({n.jornada})
                    </p>
                  </td>
                  <td className="px-3 py-3">
                    <p className="font-semibold text-slate-800">{n.representante_nombre}</p>
                    <StatusPill label={n.medio} tone="sky" />
                  </td>
                  <td className="px-3 py-3">
                    <p className="font-bold text-slate-800">{n.asunto}</p>
                    <p className="text-slate-600 line-clamp-2 mt-0.5">{n.mensaje}</p>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {/* Modal Nueva Acta */}
      <Modal
        open={showNewActa}
        onClose={() => setShowNewActa(false)}
        title="Emitir Acta de Compromiso Institucional"
        subtitle="Inspección General · Unidad Educativa Fiscal Portoviejo"
      >
        <form onSubmit={createActa} className="space-y-3.5">
          <div className="grid sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-bold text-slate-600 mb-1">Estudiante *</label>
              <select
                required
                value={actaForm.estudiante_id}
                onChange={(e) => setActaForm({ ...actaForm, estudiante_id: e.target.value })}
                className="w-full px-3 py-2 rounded-xl border border-slate-300 text-xs font-semibold"
              >
                {estudiantes.map((e) => (
                  <option key={e.id} value={e.id}>
                    {e.apellidos} {e.nombres} — {e.grado} &ldquo;{e.paralelo}&rdquo;
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-xs font-bold text-slate-600 mb-1">Motivo Normativo *</label>
              <select
                value={actaForm.motivo}
                onChange={(e) => setActaForm({ ...actaForm, motivo: e.target.value })}
                className="w-full px-3 py-2 rounded-xl border border-slate-300 text-xs font-semibold"
              >
                {Object.entries(MOTIVO_ACTA_LABELS).map(([k, v]) => (
                  <option key={k} value={k}>{v}</option>
                ))}
              </select>
            </div>
          </div>
          <div>
            <label className="block text-xs font-bold text-slate-600 mb-1">Antecedentes Documentados *</label>
            <textarea
              required
              rows={2}
              value={actaForm.antecedentes}
              onChange={(e) => setActaForm({ ...actaForm, antecedentes: e.target.value })}
              placeholder="Ej. Acumulación de 6 atrasos / fuga registrada el..."
              className="w-full px-3 py-2 rounded-xl border border-slate-300 text-xs"
            />
          </div>
          <div>
            <label className="block text-xs font-bold text-slate-600 mb-1">Compromisos del Estudiante *</label>
            <textarea
              required
              rows={2}
              value={actaForm.compromisos_estudiante}
              onChange={(e) => setActaForm({ ...actaForm, compromisos_estudiante: e.target.value })}
              className="w-full px-3 py-2 rounded-xl border border-slate-300 text-xs"
            />
          </div>
          <div>
            <label className="block text-xs font-bold text-slate-600 mb-1">Compromisos del Representante Legal *</label>
            <textarea
              required
              rows={2}
              value={actaForm.compromisos_representante}
              onChange={(e) => setActaForm({ ...actaForm, compromisos_representante: e.target.value })}
              className="w-full px-3 py-2 rounded-xl border border-slate-300 text-xs"
            />
          </div>
          <div className="flex justify-end gap-2 pt-2">
            <button type="button" onClick={() => setShowNewActa(false)} className="px-4 py-2 rounded-xl border border-slate-300 text-xs font-bold">
              Cancelar
            </button>
            <button type="submit" disabled={saving} className="px-5 py-2 rounded-xl bg-navy-900 text-white text-xs font-bold">
              {saving ? 'Guardando...' : 'Generar Acta de Compromiso'}
            </button>
          </div>
        </form>
      </Modal>

      {/* Modal Nueva Derivación DECE */}
      <Modal
        open={showNewDece}
        onClose={() => setShowNewDece(false)}
        title="Derivar Estudiante al DECE"
        subtitle="Enfoque de derechos, apoyo psicopedagógico y prevención del abandono escolar (Art. 171 LOEI)"
      >
        <form onSubmit={createDece} className="space-y-3.5">
          <div className="grid sm:grid-cols-2 gap-3">
            <div className="sm:col-span-2">
              <label className="block text-xs font-bold text-slate-600 mb-1">Estudiante *</label>
              <select
                required
                value={deceForm.estudiante_id}
                onChange={(e) => setDeceForm({ ...deceForm, estudiante_id: e.target.value })}
                className="w-full px-3 py-2 rounded-xl border border-slate-300 text-xs font-semibold"
              >
                {estudiantes.map((e) => (
                  <option key={e.id} value={e.id}>
                    {e.apellidos} {e.nombres} — {e.grado} &ldquo;{e.paralelo}&rdquo;
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-xs font-bold text-slate-600 mb-1">Motivo de Derivación *</label>
              <select
                value={deceForm.motivo}
                onChange={(e) => setDeceForm({ ...deceForm, motivo: e.target.value })}
                className="w-full px-3 py-2 rounded-xl border border-slate-300 text-xs font-semibold"
              >
                {Object.entries(MOTIVO_DECE_LABELS).map(([k, v]) => (
                  <option key={k} value={k}>{v}</option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-xs font-bold text-slate-600 mb-1">Nivel de Urgencia</label>
              <select
                value={deceForm.urgencia}
                onChange={(e) => setDeceForm({ ...deceForm, urgencia: e.target.value })}
                className="w-full px-3 py-2 rounded-xl border border-slate-300 text-xs font-semibold"
              >
                <option value="MEDIA">Media (Seguimiento preventivo)</option>
                <option value="ALTA">Alta (Atención prioritaria)</option>
                <option value="URGENTE">Urgente (Riesgo inminente de deserción / 10%)</option>
              </select>
            </div>
          </div>
          <div>
            <label className="block text-xs font-bold text-slate-600 mb-1">Situación Observada *</label>
            <textarea
              required
              rows={3}
              value={deceForm.descripcion}
              onChange={(e) => setDeceForm({ ...deceForm, descripcion: e.target.value })}
              placeholder="Describa los indicadores de ausentismo, fugas o vulnerabilidad observados..."
              className="w-full px-3 py-2 rounded-xl border border-slate-300 text-xs"
            />
          </div>
          <label className="inline-flex items-center gap-2 text-xs font-bold text-slate-700 cursor-pointer">
            <input
              type="checkbox"
              checked={deceForm.requiere_visita_domiciliaria}
              onChange={(e) => setDeceForm({ ...deceForm, requiere_visita_domiciliaria: e.target.checked })}
            />
            Sugerir visita domiciliaria (protocolo prevención abandono escolar)
          </label>
          <div className="flex justify-end gap-2 pt-2">
            <button type="button" onClick={() => setShowNewDece(false)} className="px-4 py-2 rounded-xl border border-slate-300 text-xs font-bold">
              Cancelar
            </button>
            <button type="submit" disabled={saving} className="px-5 py-2 rounded-xl bg-purple-700 text-white text-xs font-bold">
              {saving ? 'Derivando...' : 'Registrar Derivación DECE'}
            </button>
          </div>
        </form>
      </Modal>

      {/* Modal Actualizar DECE */}
      <Modal
        open={Boolean(editDece)}
        onClose={() => setEditDece(null)}
        title={`Seguimiento DECE — ${editDece?.codigo || ''}`}
        size="md"
      >
        {editDece && (
          <form onSubmit={saveEditDece} className="space-y-4">
            <div>
              <label className="block text-xs font-bold text-slate-600 mb-1">Estado del Caso</label>
              <select
                value={editDeceState.estado}
                onChange={(e) => setEditDeceState({ ...editDeceState, estado: e.target.value })}
                className="w-full px-3 py-2 rounded-xl border border-slate-300 text-xs font-semibold"
              >
                <option value="PENDIENTE">Pendiente</option>
                <option value="EN_ATENCION">En Atención Psicosocial</option>
                <option value="VISITA_DOMICILIARIA">Visita Domiciliaria Programada / Realizada</option>
                <option value="SEGUIMIENTO">Seguimiento Continuo / Tutorías</option>
                <option value="CERRADO">Caso Cerrado</option>
              </select>
            </div>
            <div>
              <label className="block text-xs font-bold text-slate-600 mb-1">Acciones y Plan de Acompañamiento</label>
              <textarea
                rows={4}
                value={editDeceState.acciones_realizadas}
                onChange={(e) => setEditDeceState({ ...editDeceState, acciones_realizadas: e.target.value })}
                className="w-full px-3 py-2 rounded-xl border border-slate-300 text-xs"
              />
            </div>
            <label className="inline-flex items-center gap-2 text-xs font-bold text-slate-700 cursor-pointer">
              <input
                type="checkbox"
                checked={editDeceState.requiere_visita_domiciliaria}
                onChange={(e) =>
                  setEditDeceState({ ...editDeceState, requiere_visita_domiciliaria: e.target.checked })
                }
              />
              Requiere visita domiciliaria
            </label>
            <div className="flex justify-end gap-2">
              <button type="button" onClick={() => setEditDece(null)} className="px-4 py-2 rounded-xl border border-slate-300 text-xs font-bold">
                Cancelar
              </button>
              <button type="submit" disabled={saving} className="px-5 py-2 rounded-xl bg-purple-700 text-white text-xs font-bold inline-flex items-center gap-1.5">
                <CheckCircle2 className="w-4 h-4" /> Guardar Seguimiento
              </button>
            </div>
          </form>
        )}
      </Modal>

      {/* Modal Impresión Acta Oficial */}
      <Modal open={Boolean(printActa)} onClose={() => setPrintActa(null)} title={`Acta de Compromiso ${printActa?.codigo || ''}`} size="xl">
        {printActa && config && (
          <div className="space-y-4">
            <div className="flex justify-end">
              <button onClick={() => window.print()} className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-navy-900 text-white text-xs font-bold">
                <Printer className="w-4 h-4" /> Imprimir / Guardar PDF
              </button>
            </div>
            <div className="border border-slate-300 rounded-xl p-6 bg-white font-serif text-sm leading-relaxed official-paper">
              <OfficialHeader
                config={config}
                tituloDocumento="Acta de Compromiso de Asistencia y Convivencia Escolar"
                codigoDocumento={printActa.codigo}
                subtitulo={`Fecha: ${formatFechaEC(printActa.fecha)}`}
              />
              <p className="mb-3">
                En la ciudad de Portoviejo, a los {formatFechaEC(printActa.fecha)}, en el Departamento de <strong>Inspección General</strong> de la {config.nombre}, comparecen el/la estudiante <strong>{printActa.apellidos} {printActa.nombres}</strong> (C.I. {printActa.cedula}), del curso <strong>{printActa.grado} &ldquo;{printActa.paralelo}&rdquo;</strong> jornada <strong>{printActa.jornada}</strong>, junto a su representante legal <strong>{printActa.representante_nombre}</strong> (C.I. {printActa.representante_cedula}), con el fin de suscribir la presente Acta de Compromiso al amparo de la LOEI, su Reglamento General (Arts. 46, 170–172) y el Código de Convivencia Institucional.
              </p>
              <p className="mb-2"><strong>1. ANTECEDENTES ({MOTIVO_ACTA_LABELS[printActa.motivo] || printActa.motivo}):</strong><br />{printActa.antecedentes}</p>
              <p className="mb-2"><strong>2. COMPROMISOS DEL ESTUDIANTE:</strong><br />{printActa.compromisos_estudiante}</p>
              <p className="mb-2"><strong>3. COMPROMISOS DEL REPRESENTANTE LEGAL:</strong><br />{printActa.compromisos_representante}</p>
              <p className="mb-6"><strong>4. SEGUIMIENTO INSTITUCIONAL:</strong><br />{printActa.seguimiento_institucional}</p>
              <div className="grid grid-cols-3 gap-6 pt-12 text-center text-xs font-sans">
                <div>
                  <div className="border-t border-slate-800 pt-1.5 font-bold">{printActa.apellidos} {printActa.nombres}</div>
                  <div className="text-slate-600">Estudiante · C.I. {printActa.cedula}</div>
                </div>
                <div>
                  <div className="border-t border-slate-800 pt-1.5 font-bold">{printActa.representante_nombre}</div>
                  <div className="text-slate-600">Representante Legal · C.I. {printActa.representante_cedula}</div>
                </div>
                <div>
                  <div className="border-t border-slate-800 pt-1.5 font-bold">{config.inspector_general_nombre}</div>
                  <div className="text-slate-600">Inspector General · UEFP</div>
                </div>
              </div>
            </div>
          </div>
        )}
      </Modal>

      {/* Modal Impresión Ficha DECE */}
      <Modal open={Boolean(printDece)} onClose={() => setPrintDece(null)} title={`Ficha de Derivación DECE ${printDece?.codigo || ''}`} size="xl">
        {printDece && config && (
          <div className="space-y-4">
            <div className="flex justify-end">
              <button onClick={() => window.print()} className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-navy-900 text-white text-xs font-bold">
                <Printer className="w-4 h-4" /> Imprimir / Guardar PDF
              </button>
            </div>
            <div className="border border-slate-300 rounded-xl p-6 bg-white font-serif text-sm leading-relaxed official-paper">
              <OfficialHeader
                config={config}
                tituloDocumento="Ficha de Derivación al Departamento de Consejería Estudiantil (DECE)"
                codigoDocumento={printDece.codigo}
                subtitulo={`Prioridad: ${printDece.urgencia}`}
              />
              <table className="w-full text-xs font-sans border border-slate-300 mb-4">
                <tbody className="divide-y divide-slate-200">
                  <tr>
                    <td className="bg-slate-50 font-bold p-2 w-48">Estudiante</td>
                    <td className="p-2">{printDece.apellidos} {printDece.nombres} (C.I. {printDece.cedula})</td>
                  </tr>
                  <tr>
                    <td className="bg-slate-50 font-bold p-2">Curso y Jornada</td>
                    <td className="p-2">{printDece.grado} &ldquo;{printDece.paralelo}&rdquo; · {printDece.jornada}</td>
                  </tr>
                  <tr>
                    <td className="bg-slate-50 font-bold p-2">Representante Legal</td>
                    <td className="p-2">{printDece.representante_nombre} · Tel. {printDece.representante_telefono}</td>
                  </tr>
                  <tr>
                    <td className="bg-slate-50 font-bold p-2">Motivo de Derivación</td>
                    <td className="p-2 font-bold">{MOTIVO_DECE_LABELS[printDece.motivo] || printDece.motivo}</td>
                  </tr>
                  <tr>
                    <td className="bg-slate-50 font-bold p-2">Detalle de la Situación</td>
                    <td className="p-2">{printDece.descripcion}</td>
                  </tr>
                  <tr>
                    <td className="bg-slate-50 font-bold p-2">Acciones / Intervención DECE</td>
                    <td className="p-2">{printDece.acciones_realizadas || 'En proceso de valoración inicial.'}</td>
                  </tr>
                </tbody>
              </table>
              <div className="grid grid-cols-2 gap-8 pt-12 text-center text-xs font-sans">
                <div>
                  <div className="border-t border-slate-800 pt-1.5 font-bold">{printDece.derivado_por_nombre || config.inspector_general_nombre}</div>
                  <div className="text-slate-600">Quien Deriva (Inspección / Tutoría)</div>
                </div>
                <div>
                  <div className="border-t border-slate-800 pt-1.5 font-bold">{config.coordinador_dece_nombre}</div>
                  <div className="text-slate-600">Departamento de Consejería Estudiantil (DECE)</div>
                </div>
              </div>
            </div>
          </div>
        )}
      </Modal>
    </div>
  );
};
