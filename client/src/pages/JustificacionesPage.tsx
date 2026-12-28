import React, { useEffect, useState } from 'react';
import {
  FileCheck2,
  Plus,
  CheckCircle2,
  XCircle,
  Clock,
  Scale,
  AlertTriangle,
  Printer,
} from 'lucide-react';
import { apiFetch } from '../lib/api';
import { InstitucionConfig, Justificacion, User } from '../types';
import { formatFechaEC, MOTIVO_JUSTIFICACION_LABELS } from '../lib/format';
import { StatusPill } from '../components/Badge';
import { Modal } from '../components/Modal';
import { OfficialHeader } from '../components/OfficialHeader';

interface JustificacionesPageProps {
  user: User;
  config: InstitucionConfig | null;
  onChanged?: () => void;
}

export const JustificacionesPage: React.FC<JustificacionesPageProps> = ({ user, config, onChanged }) => {
  const [items, setItems] = useState<Justificacion[]>([]);
  const [estudiantes, setEstudiantes] = useState<any[]>([]);
  const [filtroEstado, setFiltroEstado] = useState('TODOS');
  const [filtroInstancia, setFiltroInstancia] = useState('TODOS');
  const [loading, setLoading] = useState(true);

  const [showNew, setShowNew] = useState(false);
  const [form, setForm] = useState({
    estudiante_id: '',
    fecha_inicio: '2026-12-21',
    fecha_fin: '2026-12-22',
    fecha_retorno: '2026-12-23',
    fecha_solicitud: '2026-12-23',
    motivo_categoria: 'MEDICO',
    tipo_respaldo: 'Certificado Médico MSP / IESS',
    referencia_documento: '',
    representante_solicitante: '',
    descripcion: '',
  });
  const [evaluacion, setEvaluacion] = useState<any>(null);
  const [errorMsg, setErrorMsg] = useState('');
  const [saving, setSaving] = useState(false);

  const [resolveTarget, setResolveTarget] = useState<Justificacion | null>(null);
  const [resolveObs, setResolveObs] = useState('');
  const [resolveResult, setResolveResult] = useState('');
  const [printItem, setPrintItem] = useState<Justificacion | null>(null);

  const loadData = async () => {
    setLoading(true);
    try {
      const usp = new URLSearchParams();
      if (filtroEstado !== 'TODOS') usp.set('estado', filtroEstado);
      if (filtroInstancia !== 'TODOS') usp.set('instancia_competente', filtroInstancia);
      const res = await apiFetch<{ justificaciones: Justificacion[] }>(`/api/justificaciones?${usp.toString()}`);
      setItems(res.justificaciones);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    apiFetch<{ estudiantes: any[] }>('/api/estudiantes?compact=1').then((res) => {
      setEstudiantes(res.estudiantes);
      if (res.estudiantes[0]) {
        setForm((f) => ({
          ...f,
          estudiante_id: String(res.estudiantes[0].id),
          representante_solicitante: res.estudiantes[0].representante_nombre,
        }));
      }
    });
  }, []);

  useEffect(() => {
    loadData();
  }, [filtroEstado, filtroInstancia]);

  // Evaluación en tiempo real de la normativa de 48h e instancia competente
  useEffect(() => {
    if (!showNew || !form.fecha_inicio || !form.fecha_retorno) return;
    apiFetch<{ evaluacion: any }>('/api/justificaciones/evaluar', {
      method: 'POST',
      body: JSON.stringify({
        fecha_inicio: form.fecha_inicio,
        fecha_fin: form.fecha_fin || form.fecha_inicio,
        fecha_retorno: form.fecha_retorno,
        fecha_solicitud: form.fecha_solicitud,
      }),
    })
      .then((res) => setEvaluacion(res.evaluacion))
      .catch(() => setEvaluacion(null));
  }, [showNew, form.fecha_inicio, form.fecha_fin, form.fecha_retorno, form.fecha_solicitud]);

  const handleSelectEst = (estId: string) => {
    const found = estudiantes.find((e) => String(e.id) === estId);
    setForm((f) => ({
      ...f,
      estudiante_id: estId,
      representante_solicitante: found?.representante_nombre || '',
    }));
  };

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg('');
    setSaving(true);
    try {
      await apiFetch('/api/justificaciones', {
        method: 'POST',
        body: JSON.stringify({ ...form, estudiante_id: Number(form.estudiante_id) }),
      });
      setShowNew(false);
      setForm((f) => ({ ...f, descripcion: '', referencia_documento: '' }));
      await loadData();
      onChanged?.();
    } catch (err: any) {
      setErrorMsg(err.message);
    } finally {
      setSaving(false);
    }
  };

  const handleResolve = async (estado: 'APROBADA' | 'RECHAZADA') => {
    if (!resolveTarget) return;
    setErrorMsg('');
    setSaving(true);
    try {
      const res = await apiFetch<any>(`/api/justificaciones/${resolveTarget.id}/resolver`, {
        method: 'PATCH',
        body: JSON.stringify({ estado, observacion_revision: resolveObs }),
      });
      setResolveResult(
        estado === 'APROBADA'
          ? `Justificación aprobada. Se actualizaron ${res.registros_asistencia_convertidos_a_FJ} registro(s) de Falta Injustificada (FI) a Falta Justificada (FJ).`
          : 'Justificación rechazada y registrada en el expediente.'
      );
      setResolveTarget(null);
      setResolveObs('');
      await loadData();
      onChanged?.();
    } catch (err: any) {
      setErrorMsg(err.message);
    } finally {
      setSaving(false);
    }
  };

  const canResolve = (j: Justificacion) => {
    if (j.estado !== 'PENDIENTE') return false;
    if (['ADMINISTRADOR', 'RECTOR', 'VICERRECTOR', 'INSPECTOR_GENERAL', 'SUBINSPECTOR_GENERAL'].includes(user.rol)) return true;
    if (user.rol === 'DOCENTE_TUTOR' && j.instancia_competente === 'DOCENTE_TUTOR' && j.dentro_plazo_48h === 1) {
      return true;
    }
    return false;
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h2 className="text-2xl font-extrabold text-navy-900 tracking-tight">
            Gestión de Justificaciones de Inasistencias
          </h2>
          <p className="text-sm text-slate-500">
            Reglamento General a la LOEI (Art. 46 y Art. 171) · Plazo máximo de 48h tras retorno · Tutor (≤ 2 días) vs. Inspector General (&gt; 2 días)
          </p>
        </div>
        <button
          onClick={() => setShowNew(true)}
          className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-navy-900 hover:bg-navy-800 text-white text-xs font-bold shadow-sm transition self-start"
        >
          <Plus className="w-4 h-4" />
          Ingresar Solicitud de Justificación
        </button>
      </div>

      {/* Regla Normativa Resumida */}
      <div className="grid md:grid-cols-3 gap-3">
        <div className="bg-sky-50 border border-sky-200 rounded-xl p-3.5 text-xs">
          <p className="font-extrabold text-sky-900 flex items-center gap-1.5">
            <Clock className="w-4 h-4" /> Plazo Legal: 48 Horas (2 días laborables)
          </p>
          <p className="text-sky-800 mt-1">
            El representante legal debe justificar hasta 2 días posteriores al retorno del estudiante a clases.
          </p>
        </div>
        <div className="bg-emerald-50 border border-emerald-200 rounded-xl p-3.5 text-xs">
          <p className="font-extrabold text-emerald-900 flex items-center gap-1.5">
            <FileCheck2 className="w-4 h-4" /> 1 a 2 Días: Docente Tutor
          </p>
          <p className="text-emerald-800 mt-1">
            Inasistencias breves (1–2 días) son resueltas por el Docente Tutor / Guía de curso dentro del plazo.
          </p>
        </div>
        <div className="bg-amber-50 border border-amber-200 rounded-xl p-3.5 text-xs">
          <p className="font-extrabold text-amber-900 flex items-center gap-1.5">
            <Scale className="w-4 h-4" /> Más de 2 Días: Inspector General / Rector
          </p>
          <p className="text-amber-900 mt-1">
            Requiere respaldo documental (MSP/IESS, calamidad) y aprobación de Inspección General. Las fugas (Art. 172) no se justifican.
          </p>
        </div>
      </div>

      {resolveResult && (
        <div className="p-3.5 rounded-xl bg-emerald-50 border border-emerald-200 text-xs font-bold text-emerald-900 flex items-center justify-between">
          <span>{resolveResult}</span>
          <button onClick={() => setResolveResult('')} className="text-emerald-700 underline">
            Cerrar
          </button>
        </div>
      )}

      {/* Filtros */}
      <div className="bg-white rounded-2xl border border-slate-200 p-3.5 flex flex-wrap gap-3">
        <select
          value={filtroEstado}
          onChange={(e) => setFiltroEstado(e.target.value)}
          className="px-3 py-2 rounded-xl border border-slate-300 text-xs font-semibold"
        >
          <option value="TODOS">Todos los estados</option>
          <option value="PENDIENTE">Pendientes de revisión</option>
          <option value="APROBADA">Aprobadas</option>
          <option value="RECHAZADA">Rechazadas</option>
        </select>
        <select
          value={filtroInstancia}
          onChange={(e) => setFiltroInstancia(e.target.value)}
          className="px-3 py-2 rounded-xl border border-slate-300 text-xs font-semibold"
        >
          <option value="TODOS">Todas las instancias</option>
          <option value="DOCENTE_TUTOR">Competencia: Docente Tutor (1–2 días)</option>
          <option value="INSPECTOR_GENERAL">Competencia: Inspector General (&gt; 2 días)</option>
        </select>
      </div>

      {/* Lista de Trámites */}
      <div className="space-y-3">
        {loading ? (
          <div className="bg-white rounded-2xl border border-slate-200 p-10 text-center text-sm text-slate-500">
            Cargando trámites de justificación...
          </div>
        ) : items.length === 0 ? (
          <div className="bg-white rounded-2xl border border-slate-200 p-10 text-center text-sm text-slate-500">
            No existen solicitudes registradas con estos filtros.
          </div>
        ) : (
          items.map((j) => (
            <div
              key={j.id}
              className="bg-white rounded-2xl border border-slate-200 p-5 shadow-sm hover:border-slate-300 transition"
            >
              <div className="flex flex-col lg:flex-row lg:items-start justify-between gap-4">
                <div className="space-y-2">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="font-mono text-xs font-extrabold px-2 py-0.5 rounded bg-navy-50 text-navy-900 border border-navy-200">
                      {j.codigo_tramite}
                    </span>
                    <StatusPill
                      label={j.estado}
                      tone={j.estado === 'APROBADA' ? 'emerald' : j.estado === 'RECHAZADA' ? 'rose' : 'amber'}
                    />
                    <StatusPill
                      label={
                        j.instancia_competente === 'INSPECTOR_GENERAL'
                          ? 'Inspector General (> 2 días)'
                          : 'Docente Tutor (1–2 días)'
                      }
                      tone={j.instancia_competente === 'INSPECTOR_GENERAL' ? 'purple' : 'sky'}
                    />
                    {j.dentro_plazo_48h ? (
                      <StatusPill label="En plazo (≤ 48h)" tone="emerald" />
                    ) : (
                      <StatusPill label="EXTEMPORÁNEA (> 48h)" tone="rose" />
                    )}
                  </div>

                  <div>
                    <h3 className="text-base font-extrabold text-navy-900">
                      {j.apellidos} {j.nombres}{' '}
                      <span className="text-xs font-semibold text-slate-500">
                        · {j.grado} &ldquo;{j.paralelo}&rdquo; ({j.jornada}) · C.I. {j.cedula}
                      </span>
                    </h3>
                    <p className="text-xs text-slate-700 mt-1">
                      <strong>Ausencia:</strong> {formatFechaEC(j.fecha_inicio)} al {formatFechaEC(j.fecha_fin)} (
                      <strong>{j.dias_ausencia} día(s)</strong>) · <strong>Retorno:</strong>{' '}
                      {formatFechaEC(j.fecha_retorno)} · <strong>Solicitud:</strong> {formatFechaEC(j.fecha_solicitud)}
                    </p>
                    <p className="text-xs text-slate-700 mt-1">
                      <strong>Motivo:</strong> {MOTIVO_JUSTIFICACION_LABELS[j.motivo_categoria] || j.motivo_categoria} —{' '}
                      {j.descripcion}
                    </p>
                    <p className="text-xs text-slate-500 mt-1">
                      <strong>Respaldo:</strong> {j.tipo_respaldo}{' '}
                      {j.referencia_documento ? `(${j.referencia_documento})` : ''} · <strong>Solicitante:</strong>{' '}
                      {j.representante_solicitante}
                    </p>
                    <p className="text-[11px] text-navy-800 font-semibold mt-1">
                      Ingresado en sistema por:{' '}
                      <span className="font-bold">{j.registrado_por_nombre || 'Personal Institucional'}</span>
                      {j.registrado_por_cargo ? ` (${j.registrado_por_cargo})` : ''}
                    </p>
                    {(j.revisado_por_nombre || j.observacion_revision) && (
                      <p className="text-xs bg-emerald-50/70 border border-emerald-200 rounded-lg px-3 py-2 mt-2 text-slate-800">
                        <strong>
                          Responsable de resolución: {j.revisado_por_nombre}
                          {j.revisado_por_cargo ? ` (${j.revisado_por_cargo})` : ''}
                          {j.fecha_revision ? ` · ${j.fecha_revision}` : ''}:
                        </strong>{' '}
                        {j.observacion_revision || j.estado}
                      </p>
                    )}
                  </div>
                </div>

                <div className="flex flex-wrap items-center gap-2 shrink-0">
                  {j.estado === 'PENDIENTE' && canResolve(j) && (
                    <button
                      onClick={() => {
                        setResolveTarget(j);
                        setResolveObs('');
                        setErrorMsg('');
                      }}
                      className="px-4 py-2 rounded-xl bg-navy-900 hover:bg-navy-800 text-white text-xs font-bold transition"
                    >
                      Resolver Trámite
                    </button>
                  )}
                  {j.estado === 'PENDIENTE' && !canResolve(j) && (
                    <span className="text-[11px] font-semibold text-amber-800 bg-amber-50 border border-amber-200 px-3 py-1.5 rounded-xl">
                      Requiere resolución de Inspección General / Rectorado
                    </span>
                  )}
                  <button
                    onClick={() => setPrintItem(j)}
                    className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl border border-slate-300 hover:bg-slate-50 text-slate-700 text-xs font-bold"
                  >
                    <Printer className="w-3.5 h-3.5" /> Constancia
                  </button>
                </div>
              </div>
            </div>
          ))
        )}
      </div>

      {/* Modal Nueva Justificación */}
      <Modal
        open={showNew}
        onClose={() => setShowNew(false)}
        title="Registrar Solicitud de Justificación de Inasistencia"
        subtitle="Evaluación automática del plazo de 48 horas e instancia competente (Art. 171 Reglamento LOEI)"
      >
        <form onSubmit={handleCreate} className="space-y-4">
          {errorMsg && (
            <div className="p-3 rounded-xl bg-rose-50 border border-rose-200 text-xs text-rose-700 font-semibold">
              {errorMsg}
            </div>
          )}

          <div className="grid sm:grid-cols-2 gap-3.5">
            <div className="sm:col-span-2">
              <label className="block text-xs font-bold text-slate-600 mb-1">Estudiante *</label>
              <select
                required
                value={form.estudiante_id}
                onChange={(e) => handleSelectEst(e.target.value)}
                className="w-full px-3 py-2 rounded-xl border border-slate-300 text-xs font-semibold"
              >
                {estudiantes.map((e) => (
                  <option key={e.id} value={e.id}>
                    {e.apellidos} {e.nombres} — {e.grado} &ldquo;{e.paralelo}&rdquo; ({e.jornada})
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-xs font-bold text-slate-600 mb-1">Fecha Inicio de Ausencia *</label>
              <input
                type="date"
                required
                value={form.fecha_inicio}
                onChange={(e) => setForm({ ...form, fecha_inicio: e.target.value })}
                className="w-full px-3 py-2 rounded-xl border border-slate-300 text-xs"
              />
            </div>
            <div>
              <label className="block text-xs font-bold text-slate-600 mb-1">Fecha Fin de Ausencia *</label>
              <input
                type="date"
                required
                value={form.fecha_fin}
                onChange={(e) => setForm({ ...form, fecha_fin: e.target.value })}
                className="w-full px-3 py-2 rounded-xl border border-slate-300 text-xs"
              />
            </div>
            <div>
              <label className="block text-xs font-bold text-slate-600 mb-1">Fecha de Retorno a Clases *</label>
              <input
                type="date"
                required
                value={form.fecha_retorno}
                onChange={(e) => setForm({ ...form, fecha_retorno: e.target.value })}
                className="w-full px-3 py-2 rounded-xl border border-slate-300 text-xs"
              />
            </div>
            <div>
              <label className="block text-xs font-bold text-slate-600 mb-1">Fecha de Presentación *</label>
              <input
                type="date"
                required
                value={form.fecha_solicitud}
                onChange={(e) => setForm({ ...form, fecha_solicitud: e.target.value })}
                className="w-full px-3 py-2 rounded-xl border border-slate-300 text-xs"
              />
            </div>
          </div>

          {/* Evaluación Normativa en Vivo */}
          {evaluacion && (
            <div
              className={`rounded-xl p-3.5 border text-xs space-y-1 ${
                evaluacion.dentro_plazo_48h
                  ? 'bg-sky-50 border-sky-200 text-sky-950'
                  : 'bg-rose-50 border-rose-300 text-rose-950'
              }`}
            >
              <div className="flex flex-wrap items-center gap-2 font-extrabold">
                {evaluacion.dentro_plazo_48h ? (
                  <CheckCircle2 className="w-4 h-4 text-emerald-600" />
                ) : (
                  <AlertTriangle className="w-4 h-4 text-rose-600" />
                )}
                <span>
                  Días laborables de ausencia: {evaluacion.dias_ausencia} · Instancia:{' '}
                  {evaluacion.instancia_competente === 'INSPECTOR_GENERAL'
                    ? 'INSPECTOR GENERAL / RECTORADO'
                    : 'DOCENTE TUTOR'}
                </span>
                <span className="ml-auto">
                  {evaluacion.dentro_plazo_48h
                    ? `En plazo (${evaluacion.dias_habiles_desde_retorno} d tras retorno)`
                    : `EXTEMPORÁNEA (${evaluacion.dias_habiles_desde_retorno} d tras retorno > 48h)`}
                </span>
              </div>
              <p className="opacity-90">{evaluacion.fundamento_legal}</p>
            </div>
          )}

          <div className="grid sm:grid-cols-2 gap-3.5">
            <div>
              <label className="block text-xs font-bold text-slate-600 mb-1">Categoría del Motivo *</label>
              <select
                value={form.motivo_categoria}
                onChange={(e) => setForm({ ...form, motivo_categoria: e.target.value })}
                className="w-full px-3 py-2 rounded-xl border border-slate-300 text-xs"
              >
                {Object.entries(MOTIVO_JUSTIFICACION_LABELS).map(([k, v]) => (
                  <option key={k} value={k}>{v}</option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-xs font-bold text-slate-600 mb-1">Tipo de Respaldo Documental *</label>
              <input
                required
                value={form.tipo_respaldo}
                onChange={(e) => setForm({ ...form, tipo_respaldo: e.target.value })}
                className="w-full px-3 py-2 rounded-xl border border-slate-300 text-xs"
              />
            </div>
            <div>
              <label className="block text-xs font-bold text-slate-600 mb-1">N.° de Certificado / Oficio</label>
              <input
                value={form.referencia_documento}
                onChange={(e) => setForm({ ...form, referencia_documento: e.target.value })}
                placeholder="Ej. MSP-PVO-2026-..."
                className="w-full px-3 py-2 rounded-xl border border-slate-300 text-xs"
              />
            </div>
            <div>
              <label className="block text-xs font-bold text-slate-600 mb-1">Representante Solicitante *</label>
              <input
                required
                value={form.representante_solicitante}
                onChange={(e) => setForm({ ...form, representante_solicitante: e.target.value })}
                className="w-full px-3 py-2 rounded-xl border border-slate-300 text-xs"
              />
            </div>
          </div>

          <div>
            <label className="block text-xs font-bold text-slate-600 mb-1">Detalle / Justificación *</label>
            <textarea
              required
              rows={3}
              value={form.descripcion}
              onChange={(e) => setForm({ ...form, descripcion: e.target.value })}
              placeholder="Describa el motivo y los documentos anexos presentados por el representante..."
              className="w-full px-3 py-2 rounded-xl border border-slate-300 text-xs"
            />
          </div>

          <div className="flex justify-end gap-2 pt-2">
            <button
              type="button"
              onClick={() => setShowNew(false)}
              className="px-4 py-2 rounded-xl border border-slate-300 text-xs font-bold text-slate-600"
            >
              Cancelar
            </button>
            <button
              type="submit"
              disabled={saving}
              className="px-5 py-2 rounded-xl bg-navy-900 hover:bg-navy-800 text-white text-xs font-bold"
            >
              {saving ? 'Registrando...' : 'Registrar Trámite'}
            </button>
          </div>
        </form>
      </Modal>

      {/* Modal Resolver */}
      <Modal
        open={Boolean(resolveTarget)}
        onClose={() => setResolveTarget(null)}
        title={`Resolver Justificación ${resolveTarget?.codigo_tramite || ''}`}
        subtitle="Al aprobar, las faltas injustificadas (FI) del rango pasan automáticamente a FJ (las fugas Art. 172 no se modifican)"
        size="md"
      >
        {resolveTarget && (
          <div className="space-y-4">
            {errorMsg && (
              <div className="p-3 rounded-xl bg-rose-50 border border-rose-200 text-xs text-rose-700 font-semibold">
                {errorMsg}
              </div>
            )}
            <div className="bg-slate-50 border border-slate-200 rounded-xl p-3.5 text-xs space-y-1">
              <p className="font-bold text-navy-900">
                {resolveTarget.apellidos} {resolveTarget.nombres}
              </p>
              <p>
                Periodo: <strong>{formatFechaEC(resolveTarget.fecha_inicio)}</strong> al{' '}
                <strong>{formatFechaEC(resolveTarget.fecha_fin)}</strong> ({resolveTarget.dias_ausencia} días)
              </p>
              <p>Respaldo: {resolveTarget.tipo_respaldo} ({resolveTarget.referencia_documento || 'Sin código'})</p>
              {resolveTarget.dentro_plazo_48h === 0 && (
                <p className="text-rose-700 font-bold pt-1">
                  Atención: Solicitud extemporánea (&gt; 48 horas). Consigne motivación si aprueba excepcionalmente.
                </p>
              )}
            </div>
            <div>
              <label className="block text-xs font-bold text-slate-600 mb-1">
                Observación / Resolución Motivada
              </label>
              <textarea
                rows={3}
                value={resolveObs}
                onChange={(e) => setResolveObs(e.target.value)}
                placeholder="Ej. Se verifica certificado médico original del MSP y se aprueba conforme Art. 171 LOEI..."
                className="w-full px-3 py-2 rounded-xl border border-slate-300 text-xs"
              />
            </div>
            <div className="flex justify-end gap-2">
              <button
                type="button"
                disabled={saving}
                onClick={() => handleResolve('RECHAZADA')}
                className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-rose-600 hover:bg-rose-700 text-white text-xs font-bold"
              >
                <XCircle className="w-4 h-4" /> Rechazar
              </button>
              <button
                type="button"
                disabled={saving}
                onClick={() => handleResolve('APROBADA')}
                className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold"
              >
                <CheckCircle2 className="w-4 h-4" /> Aprobar y Convertir FI → FJ
              </button>
            </div>
          </div>
        )}
      </Modal>

      {/* Modal Constancia Imprimible */}
      <Modal
        open={Boolean(printItem)}
        onClose={() => setPrintItem(null)}
        title={`Constancia Oficial ${printItem?.codigo_tramite || ''}`}
        size="xl"
      >
        {printItem && config && (
          <div className="space-y-4">
            <div className="flex justify-end">
              <button
                onClick={() => window.print()}
                className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-navy-900 text-white text-xs font-bold"
              >
                <Printer className="w-4 h-4" /> Imprimir / PDF
              </button>
            </div>
            <div className="border border-slate-300 rounded-xl p-6 bg-white font-serif text-sm leading-relaxed official-paper">
              <OfficialHeader
                config={config}
                tituloDocumento="Resolución de Justificación de Inasistencia Estudiantil"
                codigoDocumento={printItem.codigo_tramite}
                subtitulo={`Estado: ${printItem.estado}`}
              />
              <p className="mb-3">
                En la ciudad de Portoviejo, provincia de Manabí, de conformidad con los <strong>Artículos 46 y 171 del Reglamento General a la LOEI</strong>, se deja constancia del trámite de justificación de inasistencia:
              </p>
              <table className="w-full text-xs font-sans border border-slate-300 mb-4">
                <tbody className="divide-y divide-slate-200">
                  <tr>
                    <td className="bg-slate-50 font-bold p-2 w-48">Estudiante</td>
                    <td className="p-2">{printItem.apellidos} {printItem.nombres} (C.I. {printItem.cedula})</td>
                  </tr>
                  <tr>
                    <td className="bg-slate-50 font-bold p-2">Curso y Jornada</td>
                    <td className="p-2">{printItem.grado} &ldquo;{printItem.paralelo}&rdquo; · {printItem.jornada}</td>
                  </tr>
                  <tr>
                    <td className="bg-slate-50 font-bold p-2">Fechas de Inasistencia</td>
                    <td className="p-2">{formatFechaEC(printItem.fecha_inicio)} al {formatFechaEC(printItem.fecha_fin)} ({printItem.dias_ausencia} días laborables)</td>
                  </tr>
                  <tr>
                    <td className="bg-slate-50 font-bold p-2">Instancia Competente</td>
                    <td className="p-2">{printItem.instancia_competente === 'INSPECTOR_GENERAL' ? 'Inspector General / Rectorado (> 2 días)' : 'Docente Tutor (1–2 días)'}</td>
                  </tr>
                  <tr>
                    <td className="bg-slate-50 font-bold p-2">Respaldo Presentado</td>
                    <td className="p-2">{printItem.tipo_respaldo} {printItem.referencia_documento ? `— Ref. ${printItem.referencia_documento}` : ''}</td>
                  </tr>
                  <tr>
                    <td className="bg-slate-50 font-bold p-2">Responsable de Registro / Resolución</td>
                    <td className="p-2">
                      Ingresado por: {printItem.registrado_por_nombre || 'Personal Institucional'} · Resuelto por:{' '}
                      <strong>
                        {printItem.revisado_por_nombre || 'Pendiente de firma'}
                        {printItem.revisado_por_cargo ? ` (${printItem.revisado_por_cargo})` : ''}
                      </strong>
                    </td>
                  </tr>
                  <tr>
                    <td className="bg-slate-50 font-bold p-2">Resolución</td>
                    <td className="p-2 font-bold">{printItem.estado} — {printItem.observacion_revision || 'En trámite'}</td>
                  </tr>
                </tbody>
              </table>
              <div className="grid grid-cols-2 gap-8 pt-12 text-center text-xs font-sans">
                <div>
                  <div className="border-t border-slate-800 pt-1.5 font-bold">
                    {printItem.revisado_por_nombre || config.inspector_general_nombre}
                  </div>
                  <div className="text-slate-600">Autoridad / Docente Responsable</div>
                </div>
                <div>
                  <div className="border-t border-slate-800 pt-1.5 font-bold">
                    {printItem.representante_solicitante}
                  </div>
                  <div className="text-slate-600">Representante Legal Solicitante</div>
                </div>
              </div>
            </div>
          </div>
        )}
      </Modal>
    </div>
  );
};
