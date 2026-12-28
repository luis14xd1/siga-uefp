import React, { useEffect, useMemo, useState } from 'react';
import {
  CheckCheck,
  Save,
  AlertTriangle,
  Calendar,
  Clock,
  ShieldAlert,
  CheckCircle2,
  Eye,
  UserCheck,
  History,
} from 'lucide-react';
import { apiFetch } from '../lib/api';
import { queueOfflineAttendance } from '../lib/realtime';
import { Curso, EstadoAsistencia, User } from '../types';
import { ASISTENCIA_META, formatCursoLabel, ROL_LABELS } from '../lib/format';

interface TomaAsistenciaPageProps {
  user: User;
  onOpenStudent: (id: number) => void;
  onSaved?: () => void;
}

interface RowState {
  estudiante_id: number;
  estado: EstadoAsistencia;
  minutos_atraso: number;
  observacion: string;
  tipo_fuga: 'HORA_CLASE' | 'ESTABLECIMIENTO';
  lugar_reportado: string;
  notificado_representante: boolean;
}

const ESTADOS_ORDER: EstadoAsistencia[] = ['A', 'AT', 'FI', 'FJ', 'FG', 'PE'];

export const TomaAsistenciaPage: React.FC<TomaAsistenciaPageProps> = ({ user, onOpenStudent, onSaved }) => {
  const [vista, setVista] = useState<'registro' | 'historial'>('registro');
  const [sesionesRecientes, setSesionesRecientes] = useState<any[]>([]);
  const [ultimoResponsable, setUltimoResponsable] = useState<any>(null);
  const [cursos, setCursos] = useState<Curso[]>([]);
  const [cursoId, setCursoId] = useState<number>(0);
  const [asignaturaId, setAsignaturaId] = useState<string>('');
  const [fecha, setFecha] = useState<string>('2026-12-23');
  const [horaClase, setHoraClase] = useState<string>('1');
  const [trimestre, setTrimestre] = useState<number>(3);
  const [yaRegistrada, setYaRegistrada] = useState<boolean>(false);

  const [nomina, setNomina] = useState<any[]>([]);
  const [rows, setRows] = useState<Record<number, RowState>>({});
  const [loading, setLoading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [saveMessage, setSaveMessage] = useState<string>('');
  const [alertasPostGuardado, setAlertasPostGuardado] = useState<any[]>([]);

  useEffect(() => {
    apiFetch<{ cursos: Curso[] }>('/api/cursos').then((res) => {
      setCursos(res.cursos);
      if (res.cursos.length > 0) {
        // Default to 2.º BGU A (index with most demo records) or first
        const preferred = res.cursos.find((c) => c.grado === '2.º BGU' && c.especialidad === 'Ciencias') || res.cursos[0];
        setCursoId(preferred.id);
        if (preferred.asignaturas?.length > 0) {
          setAsignaturaId(String(preferred.asignaturas[0].id));
        }
      }
    });
  }, []);

  const currentCurso = useMemo(() => cursos.find((c) => c.id === cursoId), [cursos, cursoId]);

  useEffect(() => {
    if (!currentCurso) return;
    if (
      asignaturaId &&
      !currentCurso.asignaturas.some((a) => String(a.id) === asignaturaId)
    ) {
      setAsignaturaId(currentCurso.asignaturas[0] ? String(currentCurso.asignaturas[0].id) : '');
    }
  }, [currentCurso]);

  const loadSession = async () => {
    if (!cursoId) return;
    setLoading(true);
    setSaveMessage('');
    try {
      const usp = new URLSearchParams({
        curso_id: String(cursoId),
        fecha,
        hora_clase: horaClase,
      });
      if (asignaturaId) usp.set('asignatura_id', asignaturaId);

      const res = await apiFetch<any>(`/api/asistencias/sesion?${usp.toString()}`);
      setTrimestre(res.trimestre);
      setYaRegistrada(res.ya_registrada);
      setUltimoResponsable(res.ultimo_responsable || null);
      setNomina(res.nomina);

      const nextRows: Record<number, RowState> = {};
      for (const est of res.nomina) {
        const reg = est.registro;
        nextRows[est.id] = {
          estudiante_id: est.id,
          estado: (reg?.estado as EstadoAsistencia) || 'A',
          minutos_atraso: reg?.minutos_atraso || 10,
          observacion: reg?.observacion || '',
          tipo_fuga: 'HORA_CLASE',
          lugar_reportado: `Aula · Hora ${horaClase}`,
          notificado_representante: Boolean(reg?.notificado_representante),
        };
      }
      setRows(nextRows);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadSession();
  }, [cursoId, asignaturaId, fecha, horaClase]);

  useEffect(() => {
    if (vista === 'historial') {
      apiFetch<{ sesiones: any[] }>('/api/asistencias/sesiones-recientes')
        .then((r) => setSesionesRecientes(r.sesiones))
        .catch(() => {});
    }
  }, [vista]);

  const updateRow = (estId: number, patch: Partial<RowState>) => {
    setRows((prev) => ({
      ...prev,
      [estId]: { ...prev[estId], ...patch },
    }));
  };

  const markAllPresent = () => {
    setRows((prev) => {
      const copy = { ...prev };
      for (const id of Object.keys(copy)) {
        copy[Number(id)] = { ...copy[Number(id)], estado: 'A', minutos_atraso: 0 };
      }
      return copy;
    });
  };

  const stats = useMemo(() => {
    const counts = { A: 0, AT: 0, FI: 0, FJ: 0, FG: 0, PE: 0 };
    const vals = Object.values(rows);
    for (const v of vals) counts[v.estado] += 1;
    const total = vals.length;
    const pct = total > 0 ? (((counts.A + counts.AT + counts.PE) / total) * 100).toFixed(1) : '100.0';
    return { counts, total, pct };
  }, [rows]);

  const handleSave = async () => {
    setSaving(true);
    setSaveMessage('');
    setAlertasPostGuardado([]);
    const payload = {
      curso_id: cursoId,
      asignatura_id: asignaturaId ? Number(asignaturaId) : null,
      fecha,
      hora_clase: horaClase,
      registros: Object.values(rows),
    };

    if (!navigator.onLine) {
      queueOfflineAttendance(payload, currentCurso ? formatCursoLabel(currentCurso) : '');
      setSaveMessage(
        'Sin señal de internet: asistencia guardada en el teléfono (cola offline). Se sincronizará automáticamente al recuperar conexión.'
      );
      setSaving(false);
      return;
    }

    try {
      const res = await apiFetch<any>('/api/asistencias/lote', {
        method: 'POST',
        body: JSON.stringify(payload),
      });
      setYaRegistrada(true);
      setSaveMessage(
        `Asistencia sincronizada en tiempo real (${res.guardados} estudiantes · Trimestre ${res.trimestre}) — Responsable: ${user.nombre} (${user.cargo}).`
      );
      setAlertasPostGuardado(res.alertas_generadas || []);
      await loadSession();
      onSaved?.();
    } catch (err: any) {
      if (err instanceof TypeError || !navigator.onLine) {
        queueOfflineAttendance(payload, currentCurso ? formatCursoLabel(currentCurso) : '');
        setSaveMessage(
          'Conexión inestable: asistencia respaldada en cola offline del teléfono. Se enviará automáticamente al reconectar.'
        );
      } else {
        setSaveMessage(`Error: ${err.message}`);
      }
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h2 className="text-2xl font-extrabold text-navy-900 tracking-tight">
            Toma de Asistencia Diaria y por Hora Clase
          </h2>
          <p className="text-sm text-slate-500">
            Registro obligatorio conforme Art. 170 Reglamento General a la LOEI · Cómputo automático de atrasos y fugas (Art. 172)
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2 self-start">
          <span className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-emerald-50 border border-emerald-200 text-xs font-bold text-emerald-900">
            <UserCheck className="w-3.5 h-3.5 text-emerald-600" />
            Responsable activo: {user.nombre} ({ROL_LABELS[user.rol]})
          </span>
          <span className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-navy-50 border border-navy-200 text-xs font-bold text-navy-800">
            <Calendar className="w-3.5 h-3.5" />
            Trimestre {trimestre}
          </span>
        </div>
      </div>

      {/* Cambio de vista: Toma Rápida vs Historial de Tomas y Responsables */}
      <div className="flex flex-wrap gap-2">
        <button
          type="button"
          onClick={() => setVista('registro')}
          className={`px-3.5 py-2 rounded-xl text-xs font-bold transition ${
            vista === 'registro'
              ? 'bg-navy-900 text-white'
              : 'bg-white border border-slate-200 text-slate-600 hover:bg-slate-50'
          }`}
        >
          Registrar Asistencia
        </button>
        <button
          type="button"
          onClick={() => setVista('historial')}
          className={`inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-xs font-bold transition ${
            vista === 'historial'
              ? 'bg-navy-900 text-white'
              : 'bg-white border border-slate-200 text-slate-600 hover:bg-slate-50'
          }`}
        >
          <History className="w-3.5 h-3.5" /> Historial de Tomas y Responsables
        </button>
      </div>

      {vista === 'historial' ? (
        <div className="bg-white rounded-2xl border border-slate-200 shadow-sm overflow-hidden">
          <div className="px-5 py-3.5 border-b border-slate-100">
            <h3 className="text-sm font-extrabold text-navy-900">
              Sesiones de Asistencia Registradas y Responsable Asignado
            </h3>
            <p className="text-xs text-slate-500">
              Registro auditable de qué Inspector General, Subinspector, Inspector o Docente tomó cada lista
            </p>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-xs">
              <thead className="bg-slate-50 border-b border-slate-200 text-slate-600 uppercase text-[10px]">
                <tr>
                  <th className="text-left px-4 py-3">Fecha / Hora</th>
                  <th className="text-left px-3 py-3">Curso / Asignatura</th>
                  <th className="text-left px-3 py-3">Responsable de la Toma</th>
                  <th className="text-center px-2 py-3">A</th>
                  <th className="text-center px-2 py-3">AT</th>
                  <th className="text-center px-2 py-3">FI</th>
                  <th className="text-center px-2 py-3">FJ</th>
                  <th className="text-center px-2 py-3">FG</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {sesionesRecientes.map((s, idx) => (
                  <tr key={idx} className="hover:bg-slate-50">
                    <td className="px-4 py-2.5 font-mono font-semibold whitespace-nowrap">
                      {s.fecha} · H{s.hora_clase}
                    </td>
                    <td className="px-3 py-2.5">
                      <p className="font-bold text-navy-900">
                        {s.grado} &ldquo;{s.paralelo}&rdquo; ({s.jornada})
                      </p>
                      <p className="text-[11px] text-slate-500">{s.asignatura_nombre}</p>
                    </td>
                    <td className="px-3 py-2.5">
                      <p className="font-bold text-emerald-900">{s.responsable_nombre}</p>
                      <p className="text-[11px] text-slate-500">{s.responsable_cargo}</p>
                    </td>
                    <td className="text-center px-2 py-2.5 font-bold text-emerald-700 tabular-nums">{s.presentes}</td>
                    <td className="text-center px-2 py-2.5 font-bold text-amber-700 tabular-nums">{s.atrasos}</td>
                    <td className="text-center px-2 py-2.5 font-bold text-rose-700 tabular-nums">{s.faltas_injust}</td>
                    <td className="text-center px-2 py-2.5 font-bold text-sky-700 tabular-nums">{s.faltas_just}</td>
                    <td className="text-center px-2 py-2.5 font-bold text-purple-700 tabular-nums">{s.fugas}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      ) : (
        <>

      {/* Selector de Sesión */}
      <div className="bg-white rounded-2xl border border-slate-200 p-4 sm:p-5 shadow-sm grid sm:grid-cols-2 lg:grid-cols-4 gap-3.5">
        <div>
          <label className="block text-[11px] font-bold uppercase tracking-wider text-slate-500 mb-1">
            Curso / Paralelo / Jornada
          </label>
          <select
            value={cursoId}
            onChange={(e) => setCursoId(Number(e.target.value))}
            className="w-full px-3 py-2.5 rounded-xl border border-slate-300 text-xs font-semibold focus:ring-2 focus:ring-navy-500"
          >
            {cursos.map((c) => (
              <option key={c.id} value={c.id}>
                {formatCursoLabel(c)}
              </option>
            ))}
          </select>
        </div>

        <div>
          <label className="block text-[11px] font-bold uppercase tracking-wider text-slate-500 mb-1">
            Asignatura (Regla del 10%)
          </label>
          <select
            value={asignaturaId}
            onChange={(e) => setAsignaturaId(e.target.value)}
            className="w-full px-3 py-2.5 rounded-xl border border-slate-300 text-xs font-semibold focus:ring-2 focus:ring-navy-500"
          >
            <option value="">Control General de Jornada</option>
            {currentCurso?.asignaturas.map((a) => (
              <option key={a.id} value={a.id}>
                {a.nombre} ({a.horas_semanales}h/sem · {a.horas_anuales_planificadas}h año)
              </option>
            ))}
          </select>
        </div>

        <div>
          <label className="block text-[11px] font-bold uppercase tracking-wider text-slate-500 mb-1">
            Fecha Lectiva
          </label>
          <input
            type="date"
            value={fecha}
            onChange={(e) => setFecha(e.target.value)}
            className="w-full px-3 py-2 rounded-xl border border-slate-300 text-xs font-semibold focus:ring-2 focus:ring-navy-500"
          />
        </div>

        <div>
          <label className="block text-[11px] font-bold uppercase tracking-wider text-slate-500 mb-1">
            Hora / Período de Clase
          </label>
          <select
            value={horaClase}
            onChange={(e) => setHoraClase(e.target.value)}
            className="w-full px-3 py-2.5 rounded-xl border border-slate-300 text-xs font-semibold focus:ring-2 focus:ring-navy-500"
          >
            <option value="1">1.ª Hora (Ingreso de Jornada)</option>
            <option value="2">2.ª Hora</option>
            <option value="3">3.ª Hora</option>
            <option value="4">4.ª Hora</option>
            <option value="5">5.ª Hora</option>
            <option value="6">6.ª Hora</option>
            <option value="7">7.ª Hora</option>
            <option value="JORNADA">Control Global de Jornada</option>
          </select>
        </div>
      </div>

      {/* Barra de Resumen y Acciones Rápidas */}
      <div className="bg-white rounded-2xl border border-slate-200 p-4 shadow-sm flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2 text-xs">
          <span className="font-bold text-slate-600 mr-1">Resumen de sesión:</span>
          <span className="px-2.5 py-1 rounded-lg bg-emerald-50 text-emerald-800 font-bold border border-emerald-200 tabular-nums">
            A: {stats.counts.A}
          </span>
          <span className="px-2.5 py-1 rounded-lg bg-amber-50 text-amber-800 font-bold border border-amber-200 tabular-nums">
            AT: {stats.counts.AT}
          </span>
          <span className="px-2.5 py-1 rounded-lg bg-rose-50 text-rose-800 font-bold border border-rose-200 tabular-nums">
            FI: {stats.counts.FI}
          </span>
          <span className="px-2.5 py-1 rounded-lg bg-sky-50 text-sky-800 font-bold border border-sky-200 tabular-nums">
            FJ: {stats.counts.FJ}
          </span>
          <span className="px-2.5 py-1 rounded-lg bg-purple-50 text-purple-800 font-bold border border-purple-200 tabular-nums">
            FG: {stats.counts.FG}
          </span>
          <span className="px-2.5 py-1 rounded-lg bg-navy-50 text-navy-900 font-extrabold border border-navy-200 tabular-nums">
            Asistencia: {stats.pct}%
          </span>
          {yaRegistrada && (
            <span className="inline-flex items-center gap-1 text-[11px] font-bold text-emerald-700 ml-1">
              <CheckCircle2 className="w-3.5 h-3.5" />
              {ultimoResponsable
                ? `Tomada por: ${ultimoResponsable.nombre} (${ultimoResponsable.cargo || ultimoResponsable.rol})`
                : 'Sesión ya registrada (editable)'}
            </span>
          )}
        </div>

        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={markAllPresent}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-800 text-xs font-bold transition"
          >
            <CheckCheck className="w-4 h-4 text-emerald-600" />
            Marcar Todos Presentes
          </button>
          <button
            type="button"
            disabled={saving || nomina.length === 0}
            onClick={handleSave}
            className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-navy-900 hover:bg-navy-800 text-white text-xs font-bold shadow-sm transition disabled:opacity-50"
          >
            <Save className="w-4 h-4" />
            {saving ? 'Guardando...' : 'Guardar Registro Oficial'}
          </button>
        </div>
      </div>

      {/* Confirmación y alertas generadas */}
      {saveMessage && (
        <div
          className={`rounded-2xl p-4 border text-xs font-semibold flex flex-col gap-2 ${
            saveMessage.startsWith('Error')
              ? 'bg-rose-50 border-rose-200 text-rose-800'
              : 'bg-emerald-50 border-emerald-200 text-emerald-900'
          }`}
        >
          <div className="flex items-center gap-2">
            <CheckCircle2 className="w-4 h-4 shrink-0" />
            <span>{saveMessage}</span>
          </div>
          {alertasPostGuardado.length > 0 && (
            <div className="mt-1 pt-2 border-t border-emerald-200/80 space-y-1.5">
              <p className="font-bold text-rose-800 flex items-center gap-1.5">
                <AlertTriangle className="w-3.5 h-3.5" />
                Alertas normativas MINEDEC activadas en esta sesión:
              </p>
              {alertasPostGuardado.map((al, i) => (
                <div key={i} className="bg-white/80 rounded-lg px-3 py-2 border border-rose-200 text-slate-800 flex items-center justify-between gap-2">
                  <span>
                    <strong>{al.estudiante_nombre}:</strong> {al.alerta_principal.titulo} —{' '}
                    <span className="text-slate-600">{al.alerta_principal.accion_recomendada}</span>
                  </span>
                  <button
                    onClick={() => onOpenStudent(al.estudiante_id)}
                    className="text-navy-700 font-bold hover:underline shrink-0"
                  >
                    Ver expediente
                  </button>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {/* Lista de Estudiantes */}
      <div className="bg-white rounded-2xl border border-slate-200 shadow-sm overflow-hidden">
        {loading ? (
          <div className="p-12 text-center text-sm text-slate-500">Cargando nómina del curso...</div>
        ) : nomina.length === 0 ? (
          <div className="p-12 text-center text-sm text-slate-500">
            No existen estudiantes activos matriculados en este curso.
          </div>
        ) : (
          <div className="divide-y divide-slate-100">
            {nomina.map((est, idx) => {
              const r = rows[est.id];
              if (!r) return null;
              const riesgo = est.resumen_riesgo;
              const isHighRisk =
                riesgo.estado_normativo === 'REPROBACION_10PCT' ||
                riesgo.estado_normativo === 'RIESGO_CRITICO';

              return (
                <div
                  key={est.id}
                  className={`p-4 transition ${
                    r.estado === 'FG'
                      ? 'bg-purple-50/40'
                      : r.estado === 'FI'
                      ? 'bg-rose-50/30'
                      : r.estado === 'AT'
                      ? 'bg-amber-50/30'
                      : 'hover:bg-slate-50/60'
                  }`}
                >
                  <div className="flex flex-col xl:flex-row xl:items-center justify-between gap-3">
                    {/* Identidad del estudiante */}
                    <div className="flex items-start gap-3 min-w-0">
                      <span className="w-7 h-7 rounded-lg bg-slate-100 text-slate-600 text-xs font-extrabold flex items-center justify-center shrink-0 tabular-nums">
                        {idx + 1}
                      </span>
                      <div className="min-w-0">
                        <div className="flex flex-wrap items-center gap-2">
                          <button
                            type="button"
                            onClick={() => onOpenStudent(est.id)}
                            className="text-sm font-bold text-navy-900 hover:text-navy-600 hover:underline text-left"
                          >
                            {est.apellidos} {est.nombres}
                          </button>
                          <span className="text-[11px] font-mono text-slate-400">{est.cedula}</span>
                          {isHighRisk && (
                            <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-rose-100 text-rose-800 border border-rose-300 text-[10px] font-extrabold tabular-nums">
                              <AlertTriangle className="w-3 h-3" />
                              {riesgo.max_pct}% injust.
                            </span>
                          )}
                          {riesgo.atrasos >= 3 && (
                            <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-amber-100 text-amber-800 text-[10px] font-bold">
                              <Clock className="w-3 h-3" /> {riesgo.atrasos} atrasos
                            </span>
                          )}
                        </div>
                        <p className="text-[11px] text-slate-500 mt-0.5">
                          Rep.: {est.representante_nombre} ({est.representante_telefono})
                          {est.observaciones_medicas && (
                            <span className="ml-2 text-sky-700 font-semibold">
                              · Médica: {est.observaciones_medicas}
                            </span>
                          )}
                        </p>
                      </div>
                    </div>

                    {/* Botones de estado rápido + Observación */}
                    <div className="flex flex-wrap items-center gap-2">
                      <div className="inline-flex flex-wrap gap-1 bg-slate-100/80 p-1 rounded-xl border border-slate-200">
                        {ESTADOS_ORDER.map((code) => {
                          const meta = ASISTENCIA_META[code];
                          const selected = r.estado === code;
                          return (
                            <button
                              key={code}
                              type="button"
                              onClick={() => updateRow(est.id, { estado: code })}
                              title={meta.label}
                              className={`px-2.5 py-1.5 rounded-lg text-xs font-extrabold transition border ${
                                selected
                                  ? meta.activeBg + ' shadow-sm'
                                  : 'bg-white text-slate-600 border-transparent hover:border-slate-300'
                              }`}
                            >
                              {code}
                            </button>
                          );
                        })}
                      </div>

                      <input
                        type="text"
                        value={r.observacion}
                        onChange={(e) => updateRow(est.id, { observacion: e.target.value })}
                        placeholder="Observación breve..."
                        className="w-44 sm:w-52 px-3 py-1.5 rounded-xl border border-slate-200 bg-white text-xs focus:outline-none focus:ring-2 focus:ring-navy-500"
                      />

                      <button
                        type="button"
                        onClick={() => onOpenStudent(est.id)}
                        title="Ver expediente"
                        className="p-2 rounded-lg text-slate-400 hover:text-navy-700 hover:bg-navy-50 transition"
                      >
                        <Eye className="w-4 h-4" />
                      </button>
                    </div>
                  </div>

                  {/* Panel inline para ATRASO */}
                  {r.estado === 'AT' && (
                    <div className="mt-2.5 ml-10 flex flex-wrap items-center gap-3 bg-amber-50 border border-amber-200 rounded-xl px-3.5 py-2 text-xs">
                      <Clock className="w-4 h-4 text-amber-700 shrink-0" />
                      <label className="font-bold text-amber-900">Minutos de atraso:</label>
                      <input
                        type="number"
                        min={1}
                        max={120}
                        value={r.minutos_atraso}
                        onChange={(e) => updateRow(est.id, { minutos_atraso: Number(e.target.value) })}
                        className="w-20 px-2.5 py-1 rounded-lg border border-amber-300 bg-white font-bold text-center tabular-nums"
                      />
                      <span className="text-amber-800">
                        Acumula {riesgo.atrasos} atraso(s) previos en el periodo.
                      </span>
                    </div>
                  )}

                  {/* Panel inline para FUGA (Art. 172 LOEI) */}
                  {r.estado === 'FG' && (
                    <div className="mt-2.5 ml-10 bg-purple-50 border border-purple-300 rounded-xl px-3.5 py-2.5 text-xs space-y-2">
                      <div className="flex items-center gap-2 font-extrabold text-purple-900">
                        <ShieldAlert className="w-4 h-4 text-purple-700 shrink-0" />
                        Protocolo Art. 172 Reglamento General LOEI — Se generará reporte oficial de fuga y se computará como falta injustificada
                      </div>
                      <div className="flex flex-wrap items-center gap-3">
                        <select
                          value={r.tipo_fuga}
                          onChange={(e) =>
                            updateRow(est.id, {
                              tipo_fuga: e.target.value as 'HORA_CLASE' | 'ESTABLECIMIENTO',
                            })
                          }
                          className="px-2.5 py-1 rounded-lg border border-purple-300 bg-white text-xs font-semibold"
                        >
                          <option value="HORA_CLASE">Fuga de Hora Clase (dentro del plantel)</option>
                          <option value="ESTABLECIMIENTO">Abandono del Establecimiento sin permiso</option>
                        </select>
                        <input
                          type="text"
                          value={r.lugar_reportado}
                          onChange={(e) => updateRow(est.id, { lugar_reportado: e.target.value })}
                          placeholder="Lugar detectado / detalle..."
                          className="flex-1 min-w-[180px] px-2.5 py-1 rounded-lg border border-purple-300 bg-white text-xs"
                        />
                        <label className="inline-flex items-center gap-1.5 font-semibold text-purple-900 cursor-pointer">
                          <input
                            type="checkbox"
                            checked={r.notificado_representante}
                            onChange={(e) =>
                              updateRow(est.id, { notificado_representante: e.target.checked })
                            }
                            className="rounded text-purple-700"
                          />
                          Representante ya notificado
                        </label>
                      </div>
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        )}
      </div>

      {/* Leyenda oficial MINEDEC */}
      <div className="flex flex-wrap items-center gap-3 text-[11px] text-slate-500 px-1">
        <span className="font-bold text-slate-700">Códigos oficiales:</span>
        {ESTADOS_ORDER.map((c) => (
          <span key={c}>
            <strong className="text-slate-800">{c}</strong> = {ASISTENCIA_META[c].label}
          </span>
        ))}
      </div>
        </>
      )}
    </div>
  );
};
