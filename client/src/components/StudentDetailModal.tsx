import React, { useEffect, useState } from 'react';
import {
  AlertTriangle,
  Copy,
  Check,
  Phone,
  ShieldAlert,
  FileCheck2,
  HeartHandshake,
  FileText,
  Printer,
  Send,
  FileDown,
} from 'lucide-react';
import { apiFetch, downloadStudentDossierPdf } from '../lib/api';
import { Modal } from './Modal';
import { AsistenciaBadge, RiesgoBadge, StatusPill } from './Badge';
import { OfficialHeader } from './OfficialHeader';
import {
  buildWhatsAppMessage,
  formatCursoLabel,
  formatFechaEC,
  MOTIVO_ACTA_LABELS,
  MOTIVO_DECE_LABELS,
  MOTIVO_JUSTIFICACION_LABELS,
} from '../lib/format';
import { InstitucionConfig } from '../types';

interface StudentDetailModalProps {
  estudianteId: number | null;
  config: InstitucionConfig | null;
  onClose: () => void;
  onDataChanged?: () => void;
}

export const StudentDetailModal: React.FC<StudentDetailModalProps> = ({
  estudianteId,
  config,
  onClose,
  onDataChanged,
}) => {
  const [data, setData] = useState<any>(null);
  const [loading, setLoading] = useState(false);
  const [tab, setTab] = useState<'asignaturas' | 'historial' | 'seguimiento' | 'citacion'>('asignaturas');
  const [copied, setCopied] = useState(false);
  const [notifSending, setNotifSending] = useState(false);
  const [notifSentMsg, setNotifSentMsg] = useState('');
  const [pdfLoading, setPdfLoading] = useState(false);
  const [pdfError, setPdfError] = useState('');

  useEffect(() => {
    if (!estudianteId) return;
    setLoading(true);
    setTab('asignaturas');
    setNotifSentMsg('');
    apiFetch(`/api/estudiantes/${estudianteId}`)
      .then((res) => setData(res))
      .catch(() => setData(null))
      .finally(() => setLoading(false));
  }, [estudianteId]);

  if (!estudianteId) return null;

  const est = data?.estudiante;
  const met = data?.metricas;

  const whatsappText = est && met
    ? buildWhatsAppMessage({
        representante: est.representante_nombre,
        estudiante: `${est.apellidos} ${est.nombres}`,
        curso: formatCursoLabel(est),
        asunto:
          met.alertas?.[0]?.titulo || 'Seguimiento de asistencia estudiantil',
        detalle:
          met.alertas?.[0]?.detalle ||
          `Registra ${met.totales.faltas_injustificadas} faltas injustificadas, ${met.totales.atrasos} atrasos y ${met.totales.fugas} fugas en el año lectivo.`,
      })
    : '';

  const handleCopyWhatsApp = async () => {
    try {
      await navigator.clipboard.writeText(whatsappText);
      setCopied(true);
      setTimeout(() => setCopied(false), 2500);
    } catch {
      // Fallback
    }
  };

  const handleLogNotification = async () => {
    if (!est || !met) return;
    setNotifSending(true);
    try {
      await apiFetch('/api/seguimiento/notificaciones', {
        method: 'POST',
        body: JSON.stringify({
          estudiante_id: est.id,
          tipo:
            met.estado_normativo_general === 'REPROBACION_10PCT' ||
            met.estado_normativo_general === 'RIESGO_CRITICO'
              ? 'ALERTA_10_PORCIENTO'
              : 'CITACION_INSPECCION',
          asunto: met.alertas?.[0]?.titulo || 'Citación de seguimiento de asistencia',
          mensaje: whatsappText,
          medio: 'WHATSAPP',
          acuse_recibo: false,
        }),
      });
      setNotifSentMsg('Notificación registrada en el expediente oficial del estudiante.');
      const refreshed = await apiFetch(`/api/estudiantes/${est.id}`);
      setData(refreshed);
      onDataChanged?.();
    } finally {
      setNotifSending(false);
    }
  };

  const handleDownloadPdf = async () => {
    if (!est) return;
    setPdfLoading(true);
    setPdfError('');
    try {
      await downloadStudentDossierPdf(est.id, `Expediente_${est.apellidos}_${est.nombres}.pdf`);
    } catch (err: any) {
      setPdfError(err.message || 'No se pudo descargar el PDF.');
    } finally {
      setPdfLoading(false);
    }
  };

  return (
    <Modal
      open={Boolean(estudianteId)}
      onClose={onClose}
      size="2xl"
      title={est ? `${est.apellidos} ${est.nombres}` : 'Expediente Estudiantil'}
      subtitle={
        est
          ? `C.I. ${est.cedula} · ${formatCursoLabel(est)} · Tutor: ${est.tutor_nombre || 'Por asignar'}`
          : 'Cargando expediente normativo MINEDEC...'
      }
    >
      {loading || !data ? (
        <div className="py-16 text-center text-sm text-slate-500">Cargando expediente normativo...</div>
      ) : (
        <div className="space-y-5">
          {/* Datos Representante + Resumen KPI */}
          <div className="grid md:grid-cols-12 gap-4">
            <div className="md:col-span-5 bg-slate-50 rounded-xl p-4 border border-slate-200 space-y-2">
              <p className="text-[11px] font-bold uppercase tracking-wider text-slate-500">
                Representante Legal y Contacto
              </p>
              <p className="text-sm font-bold text-navy-900">
                {est.representante_nombre}{' '}
                <span className="text-xs font-medium text-slate-500">({est.representante_parentesco})</span>
              </p>
              <div className="flex flex-wrap gap-3 text-xs text-slate-700">
                <span className="inline-flex items-center gap-1 font-semibold">
                  <Phone className="w-3.5 h-3.5 text-navy-600" />
                  {est.representante_telefono}
                </span>
                <span>C.I. {est.representante_cedula}</span>
              </div>
              {est.direccion && <p className="text-xs text-slate-500">{est.direccion}</p>}
              {est.observaciones_medicas && (
                <div className="mt-2 px-3 py-2 rounded-lg bg-sky-50 border border-sky-200 text-xs text-sky-900">
                  <strong>Observación médica:</strong> {est.observaciones_medicas}
                </div>
              )}
              <div className="pt-2 flex flex-wrap gap-2">
                <button
                  type="button"
                  disabled={pdfLoading}
                  onClick={handleDownloadPdf}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-rose-600 hover:bg-rose-700 text-white text-xs font-bold shadow-sm transition disabled:opacity-60"
                >
                  <FileDown className="w-3.5 h-3.5" />
                  {pdfLoading ? 'Generando PDF...' : 'Descargar Expediente PDF'}
                </button>
                <button
                  type="button"
                  onClick={handleCopyWhatsApp}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold transition"
                >
                  {copied ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
                  {copied ? 'Mensaje copiado' : 'Copiar aviso WhatsApp'}
                </button>
                <button
                  type="button"
                  disabled={notifSending}
                  onClick={handleLogNotification}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-navy-900 hover:bg-navy-800 text-white text-xs font-semibold transition disabled:opacity-60"
                >
                  <Send className="w-3.5 h-3.5" />
                  Registrar notificación
                </button>
              </div>
              {pdfError && <p className="text-xs font-semibold text-rose-700 pt-1">{pdfError}</p>}
              {notifSentMsg && (
                <p className="text-xs font-semibold text-emerald-700 pt-1">{notifSentMsg}</p>
              )}
            </div>

            <div className="md:col-span-7 grid grid-cols-2 sm:grid-cols-3 gap-2.5">
              <div className="bg-white rounded-xl p-3 border border-slate-200">
                <p className="text-[11px] font-semibold text-slate-500">Asistencia Efectiva</p>
                <p className="text-2xl font-extrabold text-emerald-700 tabular-nums mt-1">
                  {met.porcentaje_asistencia_efectiva}%
                </p>
                <p className="text-[11px] text-slate-500 mt-0.5">{met.totales.asistencias} presentes</p>
              </div>
              <div className="bg-white rounded-xl p-3 border border-slate-200">
                <p className="text-[11px] font-semibold text-slate-500">Máx. % Injust. (Regla 10%)</p>
                <p
                  className={`text-2xl font-extrabold tabular-nums mt-1 ${
                    met.max_pct_injustificadas_asignatura >= 10
                      ? 'text-rose-700'
                      : met.max_pct_injustificadas_asignatura >= 8
                      ? 'text-orange-600'
                      : 'text-navy-900'
                  }`}
                >
                  {met.max_pct_injustificadas_asignatura}%
                </p>
                <p className="text-[11px] text-slate-500 truncate mt-0.5">
                  {met.asignatura_mayor_riesgo?.nombre || 'Sin novedades'}
                </p>
              </div>
              <div className="bg-white rounded-xl p-3 border border-slate-200">
                <p className="text-[11px] font-semibold text-slate-500">Faltas Injust. + Fugas</p>
                <p className="text-2xl font-extrabold text-rose-700 tabular-nums mt-1">
                  {met.totales.total_injustificadas_computables}
                </p>
                <p className="text-[11px] text-slate-500 mt-0.5">
                  {met.totales.faltas_injustificadas} FI · {met.totales.fugas} FG
                </p>
              </div>
              <div className="bg-white rounded-xl p-3 border border-slate-200">
                <p className="text-[11px] font-semibold text-slate-500">Atrasos Acumulados</p>
                <p className="text-xl font-extrabold text-amber-700 tabular-nums mt-1">
                  {met.totales.atrasos}
                </p>
                <p className="text-[11px] text-slate-500 mt-0.5">
                  {met.totales.minutos_atraso_total} minutos totales
                </p>
              </div>
              <div className="bg-white rounded-xl p-3 border border-slate-200">
                <p className="text-[11px] font-semibold text-slate-500">Faltas Justificadas</p>
                <p className="text-xl font-extrabold text-sky-700 tabular-nums mt-1">
                  {met.totales.faltas_justificadas}
                </p>
                <p className="text-[11px] text-slate-500 mt-0.5">No computan al 10%</p>
              </div>
              <div className="bg-white rounded-xl p-3 border border-slate-200 flex flex-col justify-between">
                <p className="text-[11px] font-semibold text-slate-500">Estado Normativo</p>
                <div className="mt-1">
                  <RiesgoBadge estado={met.estado_normativo_general} />
                </div>
              </div>
            </div>
          </div>

          {/* Alertas Normativas Activas */}
          {met.alertas.length > 0 && (
            <div className="space-y-2">
              <p className="text-xs font-bold uppercase tracking-wider text-slate-600 flex items-center gap-1.5">
                <AlertTriangle className="w-4 h-4 text-rose-600" />
                Alertas Normativas MINEDEC Activas ({met.alertas.length})
              </p>
              <div className="grid sm:grid-cols-2 gap-2.5">
                {met.alertas.map((al: any, idx: number) => (
                  <div
                    key={idx}
                    className={`rounded-xl p-3.5 border text-xs ${
                      al.nivel === 'CRITICA'
                        ? 'bg-rose-50 border-rose-300 text-rose-950'
                        : al.nivel === 'ALTA'
                        ? 'bg-orange-50 border-orange-300 text-orange-950'
                        : 'bg-amber-50 border-amber-200 text-amber-950'
                    }`}
                  >
                    <p className="font-extrabold">{al.titulo}</p>
                    <p className="mt-1 opacity-90">{al.detalle}</p>
                    <p className="mt-1.5 font-semibold text-[11px] opacity-80">{al.articulo_loei}</p>
                    <p className="mt-1 text-[11px] bg-white/70 rounded px-2 py-1">
                      <strong>Acción sugerida:</strong> {al.accion_recomendada}
                    </p>
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* Pestañas */}
          <div className="flex flex-wrap gap-1.5 border-b border-slate-200 pb-2">
            {[
              { id: 'asignaturas', label: 'Control 10% por Asignatura' },
              { id: 'historial', label: `Historial Diario (${data.historial_asistencia.length})` },
              {
                id: 'seguimiento',
                label: `Justificaciones, Fugas, Actas y DECE (${
                  data.justificaciones.length + data.fugas.length + data.actas.length + data.derivaciones_dece.length
                })`,
              },
              { id: 'citacion', label: 'Citación Oficial Imprimible' },
            ].map((t) => (
              <button
                key={t.id}
                onClick={() => setTab(t.id as any)}
                className={`px-3.5 py-2 rounded-lg text-xs font-bold transition ${
                  tab === t.id
                    ? 'bg-navy-900 text-white'
                    : 'text-slate-600 hover:bg-slate-100'
                }`}
              >
                {t.label}
              </button>
            ))}
          </div>

          {/* Tab 1: Control 10% por Asignatura */}
          {tab === 'asignaturas' && (
            <div className="overflow-x-auto border border-slate-200 rounded-xl">
              <table className="w-full text-xs">
                <thead className="bg-slate-50 text-slate-600 uppercase text-[10px] tracking-wider">
                  <tr>
                    <th className="text-left px-3 py-2.5">Asignatura</th>
                    <th className="text-center px-2 py-2.5">H. Anuales</th>
                    <th className="text-center px-2 py-2.5">Límite 10%</th>
                    <th className="text-center px-2 py-2.5">FI</th>
                    <th className="text-center px-2 py-2.5">FG</th>
                    <th className="text-center px-2 py-2.5">FJ</th>
                    <th className="text-center px-2 py-2.5">AT</th>
                    <th className="text-left px-3 py-2.5 w-48">% Injustificadas (FI+FG)</th>
                    <th className="text-left px-3 py-2.5">Estado</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {met.por_asignatura.map((s: any) => (
                    <tr key={s.asignatura_id} className="hover:bg-slate-50/70">
                      <td className="px-3 py-2.5">
                        <p className="font-bold text-navy-900">{s.nombre}</p>
                        <p className="text-[11px] text-slate-500">{s.docente_nombre}</p>
                      </td>
                      <td className="text-center px-2 py-2.5 tabular-nums font-semibold">{s.horas_anuales_planificadas}</td>
                      <td className="text-center px-2 py-2.5 tabular-nums text-slate-600">{s.horas_limite_10pct} h</td>
                      <td className="text-center px-2 py-2.5 tabular-nums font-bold text-rose-700">{s.faltas_injustificadas}</td>
                      <td className="text-center px-2 py-2.5 tabular-nums font-bold text-purple-700">{s.fugas}</td>
                      <td className="text-center px-2 py-2.5 tabular-nums text-sky-700">{s.faltas_justificadas}</td>
                      <td className="text-center px-2 py-2.5 tabular-nums text-amber-700">{s.atrasos}</td>
                      <td className="px-3 py-2.5">
                        <div className="flex items-center justify-between text-[11px] font-bold tabular-nums mb-1">
                          <span>{s.porcentaje_injustificadas}%</span>
                          <span className="text-slate-400">
                            {s.injustificadas_computables}/{s.horas_anuales_planificadas} h
                          </span>
                        </div>
                        <div className="w-full h-2 bg-slate-100 rounded-full overflow-hidden">
                          <div
                            className={`h-full rounded-full ${
                              s.porcentaje_injustificadas >= 10
                                ? 'bg-rose-600'
                                : s.porcentaje_injustificadas >= 8
                                ? 'bg-orange-500'
                                : s.porcentaje_injustificadas >= 5
                                ? 'bg-amber-500'
                                : 'bg-emerald-500'
                            }`}
                            style={{ width: `${Math.min(100, s.porcentaje_injustificadas * 8)}%` }}
                          />
                        </div>
                      </td>
                      <td className="px-3 py-2.5">
                        <RiesgoBadge estado={s.estado_10pct} />
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}

          {/* Tab 2: Historial */}
          {tab === 'historial' && (
            <div className="overflow-x-auto border border-slate-200 rounded-xl max-h-80 overflow-y-auto">
              <table className="w-full text-xs">
                <thead className="bg-slate-50 text-slate-600 uppercase text-[10px] sticky top-0">
                  <tr>
                    <th className="text-left px-3 py-2">Fecha</th>
                    <th className="text-center px-2 py-2">Trim.</th>
                    <th className="text-left px-3 py-2">Asignatura / Hora</th>
                    <th className="text-center px-2 py-2">Estado</th>
                    <th className="text-left px-3 py-2">Responsable</th>
                    <th className="text-left px-3 py-2">Observación</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {data.historial_asistencia.map((r: any) => (
                    <tr key={r.id}>
                      <td className="px-3 py-2 font-semibold tabular-nums">{formatFechaEC(r.fecha)}</td>
                      <td className="text-center px-2 py-2">T{r.trimestre}</td>
                      <td className="px-3 py-2">
                        {r.asignatura_nombre || 'Control de Jornada'} · Hora {r.hora_clase}
                      </td>
                      <td className="text-center px-2 py-2">
                        <AsistenciaBadge estado={r.estado} showFull />
                        {r.minutos_atraso > 0 && (
                          <span className="ml-1 text-[11px] text-amber-700 font-semibold">
                            ({r.minutos_atraso}m)
                          </span>
                        )}
                      </td>
                      <td className="px-3 py-2">
                        <p className="font-semibold text-navy-900 text-[11px]">{r.registrado_por_nombre || '—'}</p>
                        {r.registrado_por_cargo && <p className="text-[10px] text-slate-500">{r.registrado_por_cargo}</p>}
                      </td>
                      <td className="px-3 py-2 text-slate-600">{r.observacion || '—'}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}

          {/* Tab 3: Seguimiento completo */}
          {tab === 'seguimiento' && (
            <div className="grid md:grid-cols-2 gap-4">
              <div className="border border-slate-200 rounded-xl p-4 space-y-2.5">
                <p className="text-xs font-extrabold text-navy-900 flex items-center gap-1.5">
                  <FileCheck2 className="w-4 h-4 text-sky-600" /> Justificaciones ({data.justificaciones.length})
                </p>
                {data.justificaciones.length === 0 ? (
                  <p className="text-xs text-slate-400">Sin solicitudes registradas.</p>
                ) : (
                  data.justificaciones.map((j: any) => (
                    <div key={j.id} className="p-3 rounded-lg bg-slate-50 border border-slate-200 text-xs">
                      <div className="flex items-center justify-between gap-2">
                        <span className="font-mono font-bold text-navy-900">{j.codigo_tramite}</span>
                        <StatusPill
                          label={j.estado}
                          tone={j.estado === 'APROBADA' ? 'emerald' : j.estado === 'RECHAZADA' ? 'rose' : 'amber'}
                        />
                      </div>
                      <p className="mt-1 font-semibold">
                        {formatFechaEC(j.fecha_inicio)} al {formatFechaEC(j.fecha_fin)} ({j.dias_ausencia} d) ·{' '}
                        {MOTIVO_JUSTIFICACION_LABELS[j.motivo_categoria] || j.motivo_categoria}
                      </p>
                      <p className="text-slate-600 mt-0.5">{j.descripcion}</p>
                    </div>
                  ))
                )}
              </div>

              <div className="border border-slate-200 rounded-xl p-4 space-y-2.5">
                <p className="text-xs font-extrabold text-navy-900 flex items-center gap-1.5">
                  <ShieldAlert className="w-4 h-4 text-purple-600" /> Incidentes de Fuga ({data.fugas.length})
                </p>
                {data.fugas.length === 0 ? (
                  <p className="text-xs text-slate-400">Sin incidentes de fuga registrados.</p>
                ) : (
                  data.fugas.map((f: any) => (
                    <div key={f.id} className="p-3 rounded-lg bg-purple-50/50 border border-purple-200 text-xs">
                      <div className="flex items-center justify-between">
                        <span className="font-mono font-bold text-purple-900">{f.codigo}</span>
                        <StatusPill label={f.estado} tone={f.notificado_representante ? 'sky' : 'rose'} />
                      </div>
                      <p className="mt-1 font-semibold">
                        {formatFechaEC(f.fecha)} · {f.hora_incidente} · {f.tipo_fuga === 'ESTABLECIMIENTO' ? 'Fuga del Plantel' : 'Fuga de Hora Clase'}
                      </p>
                      <p className="text-slate-600 mt-0.5">{f.descripcion}</p>
                      <p className="text-[11px] font-bold text-purple-900 mt-1">
                        Reportado por: {f.reportado_por_nombre || 'Sin registro'}
                        {f.reportado_por_cargo ? ` (${f.reportado_por_cargo})` : ''}
                      </p>
                    </div>
                  ))
                )}
              </div>

              <div className="border border-slate-200 rounded-xl p-4 space-y-2.5">
                <p className="text-xs font-extrabold text-navy-900 flex items-center gap-1.5">
                  <FileText className="w-4 h-4 text-amber-600" /> Actas de Compromiso ({data.actas.length})
                </p>
                {data.actas.length === 0 ? (
                  <p className="text-xs text-slate-400">Sin actas de compromiso.</p>
                ) : (
                  data.actas.map((a: any) => (
                    <div key={a.id} className="p-3 rounded-lg bg-amber-50/40 border border-amber-200 text-xs">
                      <div className="flex items-center justify-between">
                        <span className="font-mono font-bold text-navy-900">{a.codigo}</span>
                        <StatusPill label={a.estado} tone={a.estado === 'CUMPLIDA' ? 'emerald' : a.estado === 'INCUMPLIDA' ? 'rose' : 'amber'} />
                      </div>
                      <p className="mt-1 font-semibold">{MOTIVO_ACTA_LABELS[a.motivo] || a.motivo} ({formatFechaEC(a.fecha)})</p>
                      <p className="text-slate-600 mt-0.5">{a.antecedentes}</p>
                    </div>
                  ))
                )}
              </div>

              <div className="border border-slate-200 rounded-xl p-4 space-y-2.5">
                <p className="text-xs font-extrabold text-navy-900 flex items-center gap-1.5">
                  <HeartHandshake className="w-4 h-4 text-rose-600" /> Derivaciones DECE ({data.derivaciones_dece.length})
                </p>
                {data.derivaciones_dece.length === 0 ? (
                  <p className="text-xs text-slate-400">Sin derivaciones al DECE.</p>
                ) : (
                  data.derivaciones_dece.map((d: any) => (
                    <div key={d.id} className="p-3 rounded-lg bg-rose-50/40 border border-rose-200 text-xs">
                      <div className="flex items-center justify-between">
                        <span className="font-mono font-bold text-navy-900">{d.codigo}</span>
                        <StatusPill label={d.estado} tone="purple" />
                      </div>
                      <p className="mt-1 font-semibold">{MOTIVO_DECE_LABELS[d.motivo] || d.motivo}</p>
                      <p className="text-slate-600 mt-0.5">{d.acciones_realizadas || d.descripcion}</p>
                    </div>
                  ))
                )}
              </div>
            </div>
          )}

          {/* Tab 4: Citación Oficial Imprimible */}
          {tab === 'citacion' && config && (
            <div className="space-y-3">
              <div className="flex justify-end gap-2">
                <button
                  onClick={() => window.print()}
                  className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-navy-900 hover:bg-navy-800 text-white text-xs font-bold"
                >
                  <Printer className="w-4 h-4" /> Imprimir / Guardar PDF
                </button>
              </div>
              <div className="border border-slate-300 rounded-xl p-6 bg-white font-serif text-sm leading-relaxed official-paper">
                <OfficialHeader
                  config={config}
                  tituloDocumento="Notificación y Citación Oficial al Representante Legal"
                  subtitulo={`Portoviejo, ${formatFechaEC(new Date().toISOString().slice(0, 10))}`}
                />
                <p className="mb-3">
                  <strong>Sr./Sra.:</strong> {est.representante_nombre} (C.I. {est.representante_cedula})<br />
                  <strong>Representante Legal de:</strong> {est.apellidos} {est.nombres} (C.I. {est.cedula})<br />
                  <strong>Curso y Jornada:</strong> {formatCursoLabel(est)}
                </p>
                <p className="mb-3">
                  De conformidad con lo establecido en la <strong>Ley Orgánica de Educación Intercultural (LOEI)</strong> y
                  su <strong>Reglamento General (Arts. 46, 170, 171 y 172)</strong>, la Unidad Educativa Fiscal
                  &ldquo;Portoviejo&rdquo; pone en su conocimiento el reporte actualizado de asistencia de su representado/a:
                </p>
                <ul className="list-disc pl-6 mb-4 space-y-1">
                  <li>Faltas Injustificadas (FI): <strong>{met.totales.faltas_injustificadas}</strong></li>
                  <li>Fugas / Abandono de clase o plantel (FG — Art. 172): <strong>{met.totales.fugas}</strong></li>
                  <li>Atrasos registrados (AT): <strong>{met.totales.atrasos}</strong> ({met.totales.minutos_atraso_total} min acumulados)</li>
                  <li>Faltas Justificadas (FJ): <strong>{met.totales.faltas_justificadas}</strong></li>
                  <li>Porcentaje máximo de inasistencias injustificadas por asignatura: <strong>{met.max_pct_injustificadas_asignatura}%</strong> (Límite normativo: {config.limite_reprobacion_pct}%)</li>
                </ul>
                <p className="mb-6">
                  Por lo expuesto, se solicita su presencia obligatoria en el Departamento de <strong>Inspección General</strong>{' '}
                  en el plazo máximo de 48 horas laborables, a fin de revisar la situación académica y disciplinaria de su
                  representado/a y suscribir los compromisos correspondientes para garantizar su permanencia escolar.
                </p>
                <div className="grid grid-cols-3 gap-6 pt-10 text-center text-xs font-sans">
                  <div>
                    <div className="border-t border-slate-800 pt-1.5 font-bold">{config.inspector_general_nombre}</div>
                    <div className="text-slate-600">Inspector General</div>
                  </div>
                  <div>
                    <div className="border-t border-slate-800 pt-1.5 font-bold">{est.tutor_nombre || 'Docente Tutor'}</div>
                    <div className="text-slate-600">Docente Tutor / Guía</div>
                  </div>
                  <div>
                    <div className="border-t border-slate-800 pt-1.5 font-bold">{est.representante_nombre}</div>
                    <div className="text-slate-600">Recibido · Representante Legal</div>
                  </div>
                </div>
              </div>
            </div>
          )}
        </div>
      )}
    </Modal>
  );
};
