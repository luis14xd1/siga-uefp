import React, { useEffect, useState } from 'react';
import { ShieldAlert, Plus, BellRing, Phone, Check, Copy, AlertTriangle } from 'lucide-react';
import { apiFetch } from '../lib/api';
import { Curso, IncidenteFuga } from '../types';
import { buildWhatsAppMessage, formatCursoLabel, formatFechaEC } from '../lib/format';
import { StatusPill } from '../components/Badge';
import { Modal } from '../components/Modal';

interface FugasPageProps {
  onOpenStudent: (id: number) => void;
  onChanged?: () => void;
}

export const FugasPage: React.FC<FugasPageProps> = ({ onOpenStudent, onChanged }) => {
  const [fugas, setFugas] = useState<IncidenteFuga[]>([]);
  const [estudiantes, setEstudiantes] = useState<any[]>([]);
  const [cursos, setCursos] = useState<Curso[]>([]);
  const [filtroEstado, setFiltroEstado] = useState('TODOS');
  const [loading, setLoading] = useState(true);

  const [showNew, setShowNew] = useState(false);
  const [form, setForm] = useState({
    estudiante_id: '',
    asignatura_id: '',
    fecha: '2026-12-23',
    hora_incidente: '10:15',
    hora_clase: '3',
    tipo_fuga: 'HORA_CLASE',
    lugar_reportado: '',
    descripcion: '',
    notificado_representante: false,
    medio_notificacion: 'TELEFONO',
    persona_contactada: '',
    accion_inmediata: '',
  });

  const [notifyTarget, setNotifyTarget] = useState<IncidenteFuga | null>(null);
  const [notifyForm, setNotifyForm] = useState({
    medio_notificacion: 'TELEFONO',
    persona_contactada: '',
    accion_inmediata: '',
  });
  const [copiedId, setCopiedId] = useState<number | null>(null);
  const [saving, setSaving] = useState(false);

  const loadData = async () => {
    setLoading(true);
    try {
      const usp = new URLSearchParams();
      if (filtroEstado !== 'TODOS') usp.set('estado', filtroEstado);
      const res = await apiFetch<{ fugas: IncidenteFuga[] }>(`/api/fugas?${usp.toString()}`);
      setFugas(res.fugas);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    Promise.all([
      apiFetch<{ estudiantes: any[] }>('/api/estudiantes?compact=1'),
      apiFetch<{ cursos: Curso[] }>('/api/cursos'),
    ]).then(([eRes, cRes]) => {
      setEstudiantes(eRes.estudiantes);
      setCursos(cRes.cursos);
      if (eRes.estudiantes[0]) {
        setForm((f) => ({
          ...f,
          estudiante_id: String(eRes.estudiantes[0].id),
          persona_contactada: eRes.estudiantes[0].representante_nombre,
        }));
      }
    });
  }, []);

  useEffect(() => {
    loadData();
  }, [filtroEstado]);

  const selectedEst = estudiantes.find((e) => String(e.id) === form.estudiante_id);
  const selectedCurso = cursos.find((c) => c.id === selectedEst?.curso_id);

  const sinNotificar = fugas.filter((f) => f.notificado_representante === 0);

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    try {
      await apiFetch('/api/fugas', {
        method: 'POST',
        body: JSON.stringify({
          ...form,
          estudiante_id: Number(form.estudiante_id),
          asignatura_id: form.asignatura_id ? Number(form.asignatura_id) : null,
        }),
      });
      setShowNew(false);
      setForm((f) => ({ ...f, lugar_reportado: '', descripcion: '', accion_inmediata: '' }));
      await loadData();
      onChanged?.();
    } finally {
      setSaving(false);
    }
  };

  const handleNotifySubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!notifyTarget) return;
    setSaving(true);
    try {
      await apiFetch(`/api/fugas/${notifyTarget.id}/notificar`, {
        method: 'PATCH',
        body: JSON.stringify(notifyForm),
      });
      setNotifyTarget(null);
      await loadData();
      onChanged?.();
    } finally {
      setSaving(false);
    }
  };

  const handleEstadoChange = async (id: number, estado: string) => {
    await apiFetch(`/api/fugas/${id}/estado`, {
      method: 'PATCH',
      body: JSON.stringify({ estado }),
    });
    await loadData();
    onChanged?.();
  };

  const copyWhatsApp = async (f: IncidenteFuga) => {
    const msg = buildWhatsAppMessage({
      representante: f.representante_nombre || 'Representante Legal',
      estudiante: `${f.apellidos} ${f.nombres}`,
      curso: `${f.grado} "${f.paralelo}" (${f.jornada})`,
      asunto: `ALERTA URGENTE — Fuga / Abandono sin autorización (${f.codigo})`,
      detalle: `El día ${formatFechaEC(f.fecha)} a las ${f.hora_incidente}, su representado/a incurrió en ${
        f.tipo_fuga === 'ESTABLECIMIENTO' ? 'abandono del establecimiento educativo' : 'fuga de hora de clase'
      } (${f.lugar_reportado}). Conforme al Art. 172 del Reglamento General a la LOEI, se computa como falta injustificada y se requiere su presencia en Inspección General.`,
    });
    await navigator.clipboard.writeText(msg);
    setCopiedId(f.id);
    setTimeout(() => setCopiedId(null), 2500);
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h2 className="text-2xl font-extrabold text-navy-900 tracking-tight">
            Control de Fugas y Abandono de Jornada (Art. 172 LOEI)
          </h2>
          <p className="text-sm text-slate-500">
            Registro de fugas de hora de clase o del establecimiento · Cómputo automático como falta injustificada y notificación obligatoria
          </p>
        </div>
        <button
          onClick={() => setShowNew(true)}
          className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-purple-700 hover:bg-purple-800 text-white text-xs font-bold shadow-sm transition self-start"
        >
          <Plus className="w-4 h-4" />
          Reportar Incidente de Fuga
        </button>
      </div>

      {/* Banner urgente si hay fugas sin notificar */}
      {sinNotificar.length > 0 && (
        <div className="bg-rose-50 border-2 border-rose-300 rounded-2xl p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="flex items-start gap-3">
            <AlertTriangle className="w-6 h-6 text-rose-600 shrink-0 mt-0.5" />
            <div>
              <p className="text-sm font-extrabold text-rose-900">
                ¡Acción Inmediata Requerida! {sinNotificar.length} fuga(s) sin notificación confirmada al representante legal
              </p>
              <p className="text-xs text-rose-800 mt-0.5">
                El Art. 172 del Reglamento General a la LOEI obliga a la institución a comunicar inmediatamente a los representantes legales todo abandono sin autorización.
              </p>
            </div>
          </div>
          <button
            onClick={() => {
              const first = sinNotificar[0];
              setNotifyTarget(first);
              setNotifyForm({
                medio_notificacion: 'TELEFONO',
                persona_contactada: first.representante_nombre || '',
                accion_inmediata: 'Notificación telefónica urgente a representante y citación a Inspección General.',
              });
            }}
            className="px-4 py-2 rounded-xl bg-rose-600 hover:bg-rose-700 text-white text-xs font-bold shrink-0"
          >
            Notificar Ahora ({sinNotificar[0].codigo})
          </button>
        </div>
      )}

      {/* Filtro */}
      <div className="bg-white rounded-2xl border border-slate-200 p-3.5 flex flex-wrap items-center justify-between gap-3">
        <select
          value={filtroEstado}
          onChange={(e) => setFiltroEstado(e.target.value)}
          className="px-3 py-2 rounded-xl border border-slate-300 text-xs font-semibold"
        >
          <option value="TODOS">Todos los incidentes</option>
          <option value="ABIERTO">Abiertos (Sin notificar)</option>
          <option value="NOTIFICADO">Notificados al representante</option>
          <option value="ACTA_FIRMADA">Con Acta de Compromiso</option>
          <option value="DERIVADO_DECE">Derivados al DECE</option>
          <option value="CERRADO">Cerrados</option>
        </select>
        <span className="text-xs text-slate-500 font-medium">
          Total incidentes mostrados: <strong className="text-navy-900">{fugas.length}</strong>
        </span>
      </div>

      {/* Tarjetas de Fugas */}
      <div className="space-y-3">
        {loading ? (
          <div className="bg-white rounded-2xl border border-slate-200 p-10 text-center text-sm text-slate-500">
            Cargando incidentes de fuga...
          </div>
        ) : fugas.length === 0 ? (
          <div className="bg-white rounded-2xl border border-slate-200 p-10 text-center text-sm text-slate-500">
            No existen incidentes de fuga registrados con este filtro.
          </div>
        ) : (
          fugas.map((f) => (
            <div
              key={f.id}
              className={`bg-white rounded-2xl border p-5 shadow-sm transition ${
                f.notificado_representante === 0
                  ? 'border-rose-300 ring-1 ring-rose-200'
                  : 'border-slate-200'
              }`}
            >
              <div className="flex flex-col lg:flex-row lg:items-start justify-between gap-4">
                <div className="space-y-2">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="font-mono text-xs font-extrabold px-2 py-0.5 rounded bg-purple-50 text-purple-900 border border-purple-200">
                      {f.codigo}
                    </span>
                    <StatusPill
                      label={
                        f.tipo_fuga === 'ESTABLECIMIENTO'
                          ? 'ABANDONO DEL PLANTEL'
                          : 'FUGA DE HORA CLASE'
                      }
                      tone={f.tipo_fuga === 'ESTABLECIMIENTO' ? 'rose' : 'purple'}
                    />
                    {f.notificado_representante ? (
                      <StatusPill label={`Notificado (${f.medio_notificacion})`} tone="emerald" />
                    ) : (
                      <StatusPill label="SIN NOTIFICAR A REPRESENTANTE" tone="rose" />
                    )}
                    <StatusPill label={f.estado.replace('_', ' ')} tone="sky" />
                  </div>

                  <div>
                    <button
                      onClick={() => onOpenStudent(f.estudiante_id)}
                      className="text-base font-extrabold text-navy-900 hover:underline text-left"
                    >
                      {f.apellidos} {f.nombres}
                    </button>
                    <span className="text-xs font-semibold text-slate-500 ml-2">
                      · {f.grado} &ldquo;{f.paralelo}&rdquo; ({f.jornada}) · {f.asignatura_nombre || 'Jornada General'}
                    </span>
                    <p className="text-xs text-slate-700 mt-1">
                      <strong>Fecha y Hora:</strong> {formatFechaEC(f.fecha)} a las <strong>{f.hora_incidente}</strong> ·{' '}
                      <strong>Lugar:</strong> {f.lugar_reportado}
                    </p>
                    <p className="text-xs text-slate-700 mt-1">{f.descripcion}</p>
                    <p className="text-xs text-slate-500 mt-1">
                      <strong>Representante:</strong> {f.representante_nombre} (
                      <span className="inline-flex items-center gap-0.5 font-semibold text-navy-800">
                        <Phone className="w-3 h-3" /> {f.representante_telefono}
                      </span>
                      )
                    </p>
                    <div className="flex flex-wrap gap-2 mt-1.5 text-[11px]">
                      <span className="px-2.5 py-1 rounded-lg bg-navy-50 border border-navy-200 text-navy-900 font-bold">
                        Reportado por: {f.reportado_por_nombre || 'Sin registro'}
                        {f.reportado_por_cargo ? ` · ${f.reportado_por_cargo}` : ''}
                      </span>
                      {f.notificado_por_nombre && (
                        <span className="px-2.5 py-1 rounded-lg bg-emerald-50 border border-emerald-200 text-emerald-900 font-bold">
                          Notificado por: {f.notificado_por_nombre}
                          {f.notificado_por_cargo ? ` · ${f.notificado_por_cargo}` : ''}
                        </span>
                      )}
                    </div>
                    {f.accion_inmediata && (
                      <p className="text-xs bg-slate-50 border border-slate-200 rounded-lg px-3 py-1.5 mt-2 text-slate-700">
                        <strong>Acción / Seguimiento:</strong> {f.accion_inmediata}
                      </p>
                    )}
                  </div>
                </div>

                <div className="flex flex-wrap items-center gap-2 shrink-0">
                  {f.notificado_representante === 0 && (
                    <button
                      onClick={() => {
                        setNotifyTarget(f);
                        setNotifyForm({
                          medio_notificacion: 'TELEFONO',
                          persona_contactada: f.representante_nombre || '',
                          accion_inmediata: 'Se contactó de inmediato al representante legal para informar el incidente y citar a Inspección.',
                        });
                      }}
                      className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-rose-600 hover:bg-rose-700 text-white text-xs font-bold"
                    >
                      <BellRing className="w-3.5 h-3.5" /> Registrar Notificación
                    </button>
                  )}

                  <button
                    onClick={() => copyWhatsApp(f)}
                    className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-emerald-50 hover:bg-emerald-100 text-emerald-800 border border-emerald-200 text-xs font-bold"
                  >
                    {copiedId === f.id ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
                    {copiedId === f.id ? 'Copiado' : 'WhatsApp'}
                  </button>

                  <select
                    value={f.estado}
                    onChange={(e) => handleEstadoChange(f.id, e.target.value)}
                    className="px-2.5 py-2 rounded-xl border border-slate-300 text-xs font-bold text-slate-700 bg-white"
                  >
                    <option value="ABIERTO">Abierto</option>
                    <option value="NOTIFICADO">Notificado</option>
                    <option value="ACTA_FIRMADA">Acta Firmada</option>
                    <option value="DERIVADO_DECE">Derivado DECE</option>
                    <option value="CERRADO">Cerrado</option>
                  </select>
                </div>
              </div>
            </div>
          ))
        )}
      </div>

      {/* Modal Nuevo Incidente de Fuga */}
      <Modal
        open={showNew}
        onClose={() => setShowNew(false)}
        title="Reportar Incidente de Fuga / Abandono de Jornada"
        subtitle="Conforme Art. 172 Reglamento General LOEI, se computa automáticamente como falta injustificada (FG)"
      >
        <form onSubmit={handleCreate} className="space-y-4">
          <div className="grid sm:grid-cols-2 gap-3.5">
            <div className="sm:col-span-2">
              <label className="block text-xs font-bold text-slate-600 mb-1">Estudiante *</label>
              <select
                required
                value={form.estudiante_id}
                onChange={(e) => {
                  const found = estudiantes.find((x) => String(x.id) === e.target.value);
                  setForm({
                    ...form,
                    estudiante_id: e.target.value,
                    asignatura_id: '',
                    persona_contactada: found?.representante_nombre || '',
                  });
                }}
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
              <label className="block text-xs font-bold text-slate-600 mb-1">Tipo de Fuga *</label>
              <select
                value={form.tipo_fuga}
                onChange={(e) => setForm({ ...form, tipo_fuga: e.target.value })}
                className="w-full px-3 py-2 rounded-xl border border-slate-300 text-xs font-semibold"
              >
                <option value="HORA_CLASE">Fuga de Hora Clase (dentro del plantel)</option>
                <option value="ESTABLECIMIENTO">Abandono del Establecimiento sin autorización</option>
              </select>
            </div>

            <div>
              <label className="block text-xs font-bold text-slate-600 mb-1">Asignatura Afectada</label>
              <select
                value={form.asignatura_id}
                onChange={(e) => setForm({ ...form, asignatura_id: e.target.value })}
                className="w-full px-3 py-2 rounded-xl border border-slate-300 text-xs"
              >
                <option value="">General de Jornada</option>
                {selectedCurso?.asignaturas.map((a) => (
                  <option key={a.id} value={a.id}>
                    {a.nombre}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="block text-xs font-bold text-slate-600 mb-1">Fecha *</label>
              <input
                type="date"
                required
                value={form.fecha}
                onChange={(e) => setForm({ ...form, fecha: e.target.value })}
                className="w-full px-3 py-2 rounded-xl border border-slate-300 text-xs"
              />
            </div>

            <div className="grid grid-cols-2 gap-2">
              <div>
                <label className="block text-xs font-bold text-slate-600 mb-1">Hora exacta *</label>
                <input
                  type="time"
                  required
                  value={form.hora_incidente}
                  onChange={(e) => setForm({ ...form, hora_incidente: e.target.value })}
                  className="w-full px-3 py-2 rounded-xl border border-slate-300 text-xs"
                />
              </div>
              <div>
                <label className="block text-xs font-bold text-slate-600 mb-1">Hora clase</label>
                <input
                  value={form.hora_clase}
                  onChange={(e) => setForm({ ...form, hora_clase: e.target.value })}
                  className="w-full px-3 py-2 rounded-xl border border-slate-300 text-xs"
                />
              </div>
            </div>

            <div className="sm:col-span-2">
              <label className="block text-xs font-bold text-slate-600 mb-1">Lugar donde fue detectado *</label>
              <input
                required
                value={form.lugar_reportado}
                onChange={(e) => setForm({ ...form, lugar_reportado: e.target.value })}
                placeholder="Ej. Puerta posterior Av. Universitaria / Canchas / Pasillo Bloque B"
                className="w-full px-3 py-2 rounded-xl border border-slate-300 text-xs"
              />
            </div>

            <div className="sm:col-span-2">
              <label className="block text-xs font-bold text-slate-600 mb-1">Descripción de los hechos *</label>
              <textarea
                required
                rows={3}
                value={form.descripcion}
                onChange={(e) => setForm({ ...form, descripcion: e.target.value })}
                className="w-full px-3 py-2 rounded-xl border border-slate-300 text-xs"
              />
            </div>

            <div className="sm:col-span-2 bg-purple-50 border border-purple-200 rounded-xl p-3 space-y-2">
              <label className="inline-flex items-center gap-2 text-xs font-bold text-purple-900 cursor-pointer">
                <input
                  type="checkbox"
                  checked={form.notificado_representante}
                  onChange={(e) => setForm({ ...form, notificado_representante: e.target.checked })}
                />
                Ya se notificó inmediatamente al representante legal
              </label>
              {form.notificado_representante && (
                <div className="grid sm:grid-cols-2 gap-2">
                  <select
                    value={form.medio_notificacion}
                    onChange={(e) => setForm({ ...form, medio_notificacion: e.target.value })}
                    className="px-3 py-1.5 rounded-lg border border-purple-300 bg-white text-xs"
                  >
                    <option value="TELEFONO">Llamada Telefónica</option>
                    <option value="WHATSAPP">WhatsApp Institucional</option>
                    <option value="ESCRITO_PRESENCIAL">Presencial en Inspección</option>
                  </select>
                  <input
                    value={form.persona_contactada}
                    onChange={(e) => setForm({ ...form, persona_contactada: e.target.value })}
                    placeholder="Persona contactada"
                    className="px-3 py-1.5 rounded-lg border border-purple-300 bg-white text-xs"
                  />
                </div>
              )}
            </div>
          </div>

          <div className="flex justify-end gap-2">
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
              className="px-5 py-2 rounded-xl bg-purple-700 hover:bg-purple-800 text-white text-xs font-bold"
            >
              {saving ? 'Registrando...' : 'Guardar Reporte de Fuga'}
            </button>
          </div>
        </form>
      </Modal>

      {/* Modal Confirmar Notificación */}
      <Modal
        open={Boolean(notifyTarget)}
        onClose={() => setNotifyTarget(null)}
        title={`Confirmar Notificación al Representante (${notifyTarget?.codigo || ''})`}
        subtitle="Art. 172 Reglamento General LOEI — Constancia de aviso inmediato"
        size="md"
      >
        {notifyTarget && (
          <form onSubmit={handleNotifySubmit} className="space-y-4">
            <div className="bg-slate-50 border border-slate-200 rounded-xl p-3 text-xs">
              <p className="font-bold text-navy-900">
                Estudiante: {notifyTarget.apellidos} {notifyTarget.nombres}
              </p>
              <p className="mt-0.5">
                Representante: <strong>{notifyTarget.representante_nombre}</strong> · Teléfono:{' '}
                <strong>{notifyTarget.representante_telefono}</strong>
              </p>
            </div>
            <div>
              <label className="block text-xs font-bold text-slate-600 mb-1">Medio de Notificación</label>
              <select
                value={notifyForm.medio_notificacion}
                onChange={(e) => setNotifyForm({ ...notifyForm, medio_notificacion: e.target.value })}
                className="w-full px-3 py-2 rounded-xl border border-slate-300 text-xs font-semibold"
              >
                <option value="TELEFONO">Llamada Telefónica</option>
                <option value="WHATSAPP">Mensaje WhatsApp</option>
                <option value="ESCRITO_PRESENCIAL">Atención Presencial en Inspección</option>
                <option value="CORREO">Correo Electrónico</option>
              </select>
            </div>
            <div>
              <label className="block text-xs font-bold text-slate-600 mb-1">Persona Contactada *</label>
              <input
                required
                value={notifyForm.persona_contactada}
                onChange={(e) => setNotifyForm({ ...notifyForm, persona_contactada: e.target.value })}
                className="w-full px-3 py-2 rounded-xl border border-slate-300 text-xs"
              />
            </div>
            <div>
              <label className="block text-xs font-bold text-slate-600 mb-1">Acción Inmediata / Acuerdos</label>
              <textarea
                rows={3}
                value={notifyForm.accion_inmediata}
                onChange={(e) => setNotifyForm({ ...notifyForm, accion_inmediata: e.target.value })}
                className="w-full px-3 py-2 rounded-xl border border-slate-300 text-xs"
              />
            </div>
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setNotifyTarget(null)}
                className="px-4 py-2 rounded-xl border border-slate-300 text-xs font-bold text-slate-600"
              >
                Cancelar
              </button>
              <button
                type="submit"
                disabled={saving}
                className="px-5 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold"
              >
                {saving ? 'Guardando...' : 'Confirmar Notificación'}
              </button>
            </div>
          </form>
        )}
      </Modal>
    </div>
  );
};
