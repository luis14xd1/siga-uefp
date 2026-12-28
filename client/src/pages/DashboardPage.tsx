import React, { useEffect, useState } from 'react';
import {
  Users,
  CheckCircle2,
  AlertTriangle,
  ShieldAlert,
  Clock,
  FileCheck2,
  HeartHandshake,
  ArrowUpRight,
  ClipboardCheck,
} from 'lucide-react';
import {
  ResponsiveContainer,
  AreaChart,
  Area,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  BarChart,
  Bar,
  Legend,
} from 'recharts';
import { apiFetch } from '../lib/api';
import { NavSection } from '../components/Layout';
import { StatusPill } from '../components/Badge';

interface DashboardPageProps {
  isDark?: boolean;
  onNavigate: (sec: NavSection) => void;
  onOpenStudent: (id: number) => void;
}

export const DashboardPage: React.FC<DashboardPageProps> = ({ isDark = false, onNavigate, onOpenStudent }) => {
  const [trimestre, setTrimestre] = useState<string>('');
  const [jornada, setJornada] = useState<string>('TODAS');
  const [data, setData] = useState<any>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    setLoading(true);
    const params = new URLSearchParams();
    if (trimestre) params.set('trimestre', trimestre);
    if (jornada && jornada !== 'TODAS') params.set('jornada', jornada);
    apiFetch(`/api/dashboard?${params.toString()}`)
      .then((res) => setData(res))
      .finally(() => setLoading(false));
  }, [trimestre, jornada]);

  const r = data?.resumen;

  return (
    <div className="space-y-6">
      {/* Encabezado y filtros */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div>
          <h2 className="text-2xl font-extrabold text-navy-900 tracking-tight">
            Tablero de Control Institucional
          </h2>
          <p className="text-sm text-slate-500 mt-0.5">
            Monitoreo normativo MINEDEC · Unidad Educativa Fiscal &ldquo;Portoviejo&rdquo; (AMIE 13H00288)
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <select
            value={trimestre}
            onChange={(e) => setTrimestre(e.target.value)}
            className="px-3 py-2 rounded-xl bg-white border border-slate-200 text-xs font-semibold text-slate-700 focus:outline-none focus:ring-2 focus:ring-navy-500"
          >
            <option value="">Año Lectivo Completo</option>
            <option value="1">Primer Trimestre</option>
            <option value="2">Segundo Trimestre</option>
            <option value="3">Tercer Trimestre (Actual)</option>
          </select>

          <select
            value={jornada}
            onChange={(e) => setJornada(e.target.value)}
            className="px-3 py-2 rounded-xl bg-white border border-slate-200 text-xs font-semibold text-slate-700 focus:outline-none focus:ring-2 focus:ring-navy-500"
          >
            <option value="TODAS">Matutina y Vespertina</option>
            <option value="Matutina">Jornada Matutina</option>
            <option value="Vespertina">Jornada Vespertina</option>
          </select>

          <button
            onClick={() => onNavigate('asistencia')}
            className="inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-navy-900 hover:bg-navy-800 text-white text-xs font-bold shadow-sm transition"
          >
            <ClipboardCheck className="w-4 h-4" />
            Tomar Asistencia
          </button>
        </div>
      </div>

      {loading || !r ? (
        <div className="bg-white rounded-2xl border border-slate-200 p-12 text-center text-sm text-slate-500">
          Calculando indicadores normativos MINEDEC...
        </div>
      ) : (
        <>
          {/* KPIs principales */}
          <div className="grid grid-cols-2 lg:grid-cols-6 gap-3.5">
            <div className="bg-white rounded-2xl border border-slate-200 p-4 shadow-sm">
              <div className="flex items-center justify-between">
                <span className="text-[11px] font-bold uppercase tracking-wider text-slate-500">
                  Asistencia Efectiva
                </span>
                <CheckCircle2 className="w-4 h-4 text-emerald-600" />
              </div>
              <p className="text-2xl font-extrabold text-emerald-700 tabular-nums mt-2">
                {r.tasa_asistencia_global}%
              </p>
              <p className="text-[11px] text-slate-500 mt-1">{r.total_estudiantes} estudiantes activos</p>
            </div>

            <button
              onClick={() => onNavigate('estudiantes')}
              className="text-left bg-white rounded-2xl border border-rose-200 hover:border-rose-400 p-4 shadow-sm transition"
            >
              <div className="flex items-center justify-between">
                <span className="text-[11px] font-bold uppercase tracking-wider text-rose-700">
                  Riesgo Regla 10%
                </span>
                <AlertTriangle className="w-4 h-4 text-rose-600" />
              </div>
              <p className="text-2xl font-extrabold text-rose-700 tabular-nums mt-2">
                {r.estudiantes_riesgo_10pct + r.estudiantes_riesgo_critico}
              </p>
              <p className="text-[11px] text-slate-600 mt-1">
                <strong>{r.estudiantes_riesgo_10pct}</strong> &ge;10% · <strong>{r.estudiantes_riesgo_critico}</strong> (8–9.9%)
              </p>
            </button>

            <button
              onClick={() => onNavigate('fugas')}
              className="text-left bg-white rounded-2xl border border-purple-200 hover:border-purple-400 p-4 shadow-sm transition"
            >
              <div className="flex items-center justify-between">
                <span className="text-[11px] font-bold uppercase tracking-wider text-purple-800">
                  Fugas (Art. 172)
                </span>
                <ShieldAlert className="w-4 h-4 text-purple-600" />
              </div>
              <p className="text-2xl font-extrabold text-purple-800 tabular-nums mt-2">
                {r.total_fugas}
              </p>
              <p className="text-[11px] text-rose-600 font-semibold mt-1">
                {r.fugas_sin_notificar > 0
                  ? `${r.fugas_sin_notificar} sin notificar a rep.`
                  : 'Todas notificadas'}
              </p>
            </button>

            <div className="bg-white rounded-2xl border border-slate-200 p-4 shadow-sm">
              <div className="flex items-center justify-between">
                <span className="text-[11px] font-bold uppercase tracking-wider text-amber-800">
                  Atrasos
                </span>
                <Clock className="w-4 h-4 text-amber-600" />
              </div>
              <p className="text-2xl font-extrabold text-amber-700 tabular-nums mt-2">
                {r.total_atrasos}
              </p>
              <p className="text-[11px] text-slate-500 mt-1">
                {r.total_faltas_injustificadas} faltas injust. (FI)
              </p>
            </div>

            <button
              onClick={() => onNavigate('justificaciones')}
              className="text-left bg-white rounded-2xl border border-sky-200 hover:border-sky-400 p-4 shadow-sm transition"
            >
              <div className="flex items-center justify-between">
                <span className="text-[11px] font-bold uppercase tracking-wider text-sky-800">
                  Justif. Pendientes
                </span>
                <FileCheck2 className="w-4 h-4 text-sky-600" />
              </div>
              <p className="text-2xl font-extrabold text-sky-700 tabular-nums mt-2">
                {r.justificaciones_pendientes}
              </p>
              <p className="text-[11px] text-slate-500 mt-1">
                {r.total_faltas_justificadas} faltas aprobadas (FJ)
              </p>
            </button>

            <button
              onClick={() => onNavigate('seguimiento')}
              className="text-left bg-white rounded-2xl border border-slate-200 hover:border-navy-400 p-4 shadow-sm transition"
            >
              <div className="flex items-center justify-between">
                <span className="text-[11px] font-bold uppercase tracking-wider text-navy-800">
                  DECE y Actas
                </span>
                <HeartHandshake className="w-4 h-4 text-navy-600" />
              </div>
              <p className="text-2xl font-extrabold text-navy-900 tabular-nums mt-2">
                {r.casos_dece_activos}
              </p>
              <p className="text-[11px] text-slate-500 mt-1">
                {r.actas_vigentes} actas en seguimiento
              </p>
            </button>
          </div>

          {/* Gráficas */}
          <div className="grid lg:grid-cols-12 gap-5">
            <div className="lg:col-span-7 bg-white rounded-2xl border border-slate-200 p-5 shadow-sm">
              <div className="flex items-center justify-between mb-4">
                <div>
                  <h3 className="text-sm font-extrabold text-navy-900">
                    Tendencia de Asistencia Efectiva (%)
                  </h3>
                  <p className="text-xs text-slate-500">Últimas jornadas lectivas registradas</p>
                </div>
                <StatusPill label="Control Diario Art. 170" tone="sky" />
              </div>
              <div className="h-64">
                <ResponsiveContainer width="100%" height="100%">
                  <AreaChart data={data.tendencia_diaria}>
                    <defs>
                      <linearGradient id="asistGrad" x1="0" y1="0" x2="0" y2="1">
                        <stop offset="5%" stopColor={isDark ? '#38bdf8' : '#1d5fa7'} stopOpacity={0.32} />
                        <stop offset="95%" stopColor={isDark ? '#38bdf8' : '#1d5fa7'} stopOpacity={0.02} />
                      </linearGradient>
                    </defs>
                    <CartesianGrid strokeDasharray="3 3" stroke={isDark ? '#243552' : '#e2e8f0'} />
                    <XAxis dataKey="fecha_corta" tick={{ fontSize: 11, fill: isDark ? '#94a3b8' : '#475569' }} stroke={isDark ? '#334a6e' : '#cbd5e1'} />
                    <YAxis domain={[70, 100]} tick={{ fontSize: 11, fill: isDark ? '#94a3b8' : '#475569' }} stroke={isDark ? '#334a6e' : '#cbd5e1'} unit="%" />
                    <Tooltip
                      contentStyle={
                        isDark
                          ? { backgroundColor: '#0f1b30', borderColor: '#334a6e', borderRadius: 12, color: '#f1f5f9' }
                          : { borderRadius: 12 }
                      }
                      labelStyle={isDark ? { color: '#93c5fd', fontWeight: 700 } : undefined}
                      itemStyle={isDark ? { color: '#f1f5f9' } : undefined}
                      formatter={(val: any) => [`${val}%`, 'Asistencia Efectiva']}
                      labelFormatter={(l) => `Fecha: ${l}`}
                    />
                    <Area
                      type="monotone"
                      dataKey="pct_asistencia"
                      stroke={isDark ? '#38bdf8' : '#1d5fa7'}
                      strokeWidth={2.5}
                      fill="url(#asistGrad)"
                    />
                  </AreaChart>
                </ResponsiveContainer>
              </div>
            </div>

            <div className="lg:col-span-5 bg-white rounded-2xl border border-slate-200 p-5 shadow-sm">
              <div className="flex items-center justify-between mb-4">
                <div>
                  <h3 className="text-sm font-extrabold text-navy-900">
                    Novedades por Curso / Paralelo
                  </h3>
                  <p className="text-xs text-slate-500">Faltas injustificadas, atrasos y fugas</p>
                </div>
              </div>
              <div className="h-72">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart data={data.por_curso} layout="vertical" margin={{ left: 6, right: 8 }}>
                    <CartesianGrid strokeDasharray="3 3" stroke={isDark ? '#243552' : '#e2e8f0'} />
                    <XAxis type="number" tick={{ fontSize: 11, fill: isDark ? '#94a3b8' : '#475569' }} stroke={isDark ? '#334a6e' : '#cbd5e1'} />
                    <YAxis dataKey="nombre" type="category" width={116} interval={0} tick={{ fontSize: 10, fill: isDark ? '#cbd5e1' : '#334155' }} stroke={isDark ? '#334a6e' : '#cbd5e1'} />
                    <Tooltip
                      contentStyle={
                        isDark
                          ? { backgroundColor: '#0f1b30', borderColor: '#334a6e', borderRadius: 12, color: '#f1f5f9' }
                          : { borderRadius: 12 }
                      }
                      labelStyle={isDark ? { color: '#93c5fd', fontWeight: 700 } : undefined}
                      itemStyle={isDark ? { color: '#f1f5f9' } : undefined}
                      labelFormatter={(_label, payload) =>
                        payload?.[0]?.payload?.nombre_completo || _label
                      }
                    />
                    <Legend wrapperStyle={{ fontSize: 11, color: isDark ? '#cbd5e1' : '#334155' }} />
                    <Bar dataKey="faltas_injustificadas" name="Faltas Injust." fill={isDark ? '#f43f5e' : '#dc2626'} radius={[0, 4, 4, 0]} />
                    <Bar dataKey="atrasos" name="Atrasos" fill={isDark ? '#f59e0b' : '#d97706'} radius={[0, 4, 4, 0]} />
                    <Bar dataKey="fugas" name="Fugas" fill={isDark ? '#a855f7' : '#7e22ce'} radius={[0, 4, 4, 0]} />
                  </BarChart>
                </ResponsiveContainer>
              </div>
            </div>
          </div>

          {/* Centro de Alertas Normativas MINEDEC */}
          <div className="bg-white rounded-2xl border border-slate-200 shadow-sm overflow-hidden">
            <div className="px-5 py-4 border-b border-slate-100 flex flex-wrap items-center justify-between gap-2">
              <div>
                <h3 className="text-sm font-extrabold text-navy-900 flex items-center gap-2">
                  <AlertTriangle className="w-4 h-4 text-rose-600" />
                  Centro de Alertas Tempranas MINEDEC (Acción Prioritaria)
                </h3>
                <p className="text-xs text-slate-500">
                  Casos que requieren intervención inmediata de Inspección General, Docente Tutor o DECE
                </p>
              </div>
              <button
                onClick={() => onNavigate('reportes')}
                className="text-xs font-bold text-navy-700 hover:text-navy-900 inline-flex items-center gap-1"
              >
                Generar informes oficiales <ArrowUpRight className="w-3.5 h-3.5" />
              </button>
            </div>

            {data.alertas_urgentes.length === 0 ? (
              <div className="p-8 text-center text-sm text-emerald-700 font-medium">
                No existen alertas normativas críticas o altas en el periodo seleccionado.
              </div>
            ) : (
              <div className="divide-y divide-slate-100">
                {data.alertas_urgentes.map((al: any, idx: number) => (
                  <div
                    key={`${al.estudiante_id}-${al.codigo}-${idx}`}
                    className="px-5 py-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-3 hover:bg-slate-50 transition"
                  >
                    <div className="flex items-start gap-3">
                      <span
                        className={`mt-0.5 px-2 py-0.5 rounded-md text-[10px] font-extrabold uppercase shrink-0 ${
                          al.nivel === 'CRITICA'
                            ? 'bg-rose-600 text-white'
                            : 'bg-orange-500 text-white'
                        }`}
                      >
                        {al.nivel}
                      </span>
                      <div>
                        <p className="text-sm font-bold text-navy-900">
                          {al.estudiante_nombre}{' '}
                          <span className="text-xs font-medium text-slate-500">· {al.curso}</span>
                        </p>
                        <p className="text-xs font-semibold text-slate-800 mt-0.5">{al.titulo}</p>
                        <p className="text-xs text-slate-500 mt-0.5">{al.detalle}</p>
                        <p className="text-[11px] text-navy-700 font-medium mt-0.5">{al.articulo_loei}</p>
                      </div>
                    </div>

                    <div className="flex items-center gap-2 shrink-0">
                      <button
                        onClick={() => onOpenStudent(al.estudiante_id)}
                        className="px-3 py-1.5 rounded-lg bg-navy-50 hover:bg-navy-100 text-navy-900 text-xs font-bold border border-navy-200 transition"
                      >
                        Ver Expediente
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        </>
      )}
    </div>
  );
};
