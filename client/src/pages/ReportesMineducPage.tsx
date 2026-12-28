import React, { useEffect, useState } from 'react';
import { Printer, Download, Table2, FileSpreadsheet, ShieldAlert, RefreshCw } from 'lucide-react';
import { apiFetch, getCsvDownloadUrl } from '../lib/api';
import { Curso, InstitucionConfig } from '../types';
import { formatCursoLabel, formatFechaEC } from '../lib/format';
import { OfficialHeader } from '../components/OfficialHeader';
import { RiesgoBadge, StatusPill } from '../components/Badge';

interface ReportesMineducPageProps {
  config: InstitucionConfig | null;
}

export const ReportesMineducPage: React.FC<ReportesMineducPageProps> = ({ config }) => {
  const [reportType, setReportType] = useState<'matriz' | 'consolidado' | 'fugas'>('matriz');
  const [cursos, setCursos] = useState<Curso[]>([]);

  // Filtros Matriz Mensual
  const [matrizCursoId, setMatrizCursoId] = useState<number>(0);
  const [matrizMes, setMatrizMes] = useState<string>('2026-12');
  const [matrizData, setMatrizData] = useState<any>(null);

  // Filtros Consolidado Trimestral / Anual
  const [consCursoId, setConsCursoId] = useState<string>('');
  const [consTrimestre, setConsTrimestre] = useState<string>('ANUAL');
  const [soloRiesgo, setSoloRiesgo] = useState<boolean>(false);
  const [consData, setConsData] = useState<any>(null);

  // Filtros Fugas y Atrasos
  const [fugasInicio, setFugasInicio] = useState<string>('2026-11-01');
  const [fugasFin, setFugasFin] = useState<string>('2026-12-31');
  const [fugasJornada, setFugasJornada] = useState<string>('TODAS');
  const [fugasData, setFugasData] = useState<any>(null);

  const [loading, setLoading] = useState(false);
  const [refreshTick, setRefreshTick] = useState(0);

  useEffect(() => {
    apiFetch<{ cursos: Curso[] }>('/api/cursos').then((res) => {
      setCursos(res.cursos);
      if (res.cursos.length > 0) {
        const preferred =
          res.cursos.find((c) => c.grado === '2.º BGU' && c.especialidad === 'Ciencias') || res.cursos[0];
        setMatrizCursoId(preferred.id);
      }
    });
  }, []);

  useEffect(() => {
    if (reportType === 'matriz' && matrizCursoId) {
      setLoading(true);
      apiFetch(`/api/reportes/matriz-mensual?curso_id=${matrizCursoId}&mes=${matrizMes}`)
        .then(setMatrizData)
        .finally(() => setLoading(false));
    } else if (reportType === 'consolidado') {
      setLoading(true);
      const usp = new URLSearchParams({ trimestre: consTrimestre });
      if (consCursoId) usp.set('curso_id', consCursoId);
      if (soloRiesgo) usp.set('solo_riesgo', '1');
      apiFetch(`/api/reportes/consolidado-trimestral?${usp.toString()}`)
        .then(setConsData)
        .finally(() => setLoading(false));
    } else if (reportType === 'fugas') {
      setLoading(true);
      const usp = new URLSearchParams({
        fecha_inicio: fugasInicio,
        fecha_fin: fugasFin,
        jornada: fugasJornada,
      });
      apiFetch(`/api/reportes/fugas-atrasos?${usp.toString()}`)
        .then(setFugasData)
        .finally(() => setLoading(false));
    }
  }, [reportType, matrizCursoId, matrizMes, consCursoId, consTrimestre, soloRiesgo, fugasInicio, fugasFin, fugasJornada, refreshTick, config?.updated_at]);

  const effectiveConfig: InstitucionConfig | null =
    (reportType === 'matriz' ? matrizData?.config : reportType === 'consolidado' ? consData?.config : fugasData?.config) ||
    config;
  const activeConfig: InstitucionConfig | null = config && effectiveConfig ? { ...effectiveConfig, ...config } : config || effectiveConfig;

  const cellColor = (code: string) => {
    switch (code) {
      case 'A':
        return 'text-emerald-700 bg-emerald-50/60';
      case 'AT':
        return 'text-amber-800 bg-amber-100/80 font-extrabold';
      case 'FI':
        return 'text-rose-700 bg-rose-100/90 font-extrabold';
      case 'FJ':
        return 'text-sky-700 bg-sky-100/80 font-bold';
      case 'FG':
        return 'text-purple-900 bg-purple-200/80 font-extrabold';
      case 'PE':
        return 'text-teal-800 bg-teal-100/80 font-bold';
      default:
        return 'text-slate-300';
    }
  };

  const csvUrl =
    reportType === 'fugas'
      ? getCsvDownloadUrl({ tipo: 'fugas' })
      : getCsvDownloadUrl({
          tipo: 'consolidado',
          curso_id: reportType === 'matriz' ? matrizCursoId : consCursoId,
          trimestre: reportType === 'consolidado' ? consTrimestre : undefined,
        });

  return (
    <div className="space-y-5">
      {/* Encabezado y controles (ocultos al imprimir) */}
      <div className="no-print space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div>
            <h2 className="text-2xl font-extrabold text-navy-900 tracking-tight">
              Reportes Oficiales MINEDEC (Imprimibles A4 y Excel)
            </h2>
            <p className="text-sm text-slate-500">
              Documentos con encabezado oficial del MINEDEC · Distrito 13D01 · AMIE 13H00288
            </p>
          </div>
          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              onClick={() => setRefreshTick((t) => t + 1)}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-white border border-slate-300 hover:bg-slate-50 text-slate-700 text-xs font-bold shadow-sm transition"
              title="Recargar datos, escudo y autoridades actualizadas"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} /> Actualizar
            </button>
            <a
              href={csvUrl}
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold shadow-sm transition"
            >
              <Download className="w-4 h-4" /> Exportar Excel (.csv)
            </a>
            <button
              onClick={() => window.print()}
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-navy-900 hover:bg-navy-800 text-white text-xs font-bold shadow-sm transition"
            >
              <Printer className="w-4 h-4" /> Imprimir / Guardar PDF
            </button>
          </div>
        </div>

        {/* Selector de Tipo de Reporte */}
        <div className="grid sm:grid-cols-3 gap-3">
          <button
            onClick={() => setReportType('matriz')}
            className={`text-left p-4 rounded-2xl border transition ${
              reportType === 'matriz'
                ? 'bg-navy-900 text-white border-navy-900 shadow-md'
                : 'bg-white border-slate-200 text-slate-700 hover:border-navy-300'
            }`}
          >
            <div className="flex items-center gap-2 font-extrabold text-xs uppercase tracking-wider">
              <Table2 className="w-4 h-4" /> Matriz Mensual por Curso
            </div>
            <p className={`text-xs mt-1 ${reportType === 'matriz' ? 'text-navy-200' : 'text-slate-500'}`}>
              Registro diario oficial por curso y mes con códigos A, AT, FI, FJ, FG, PE y totales.
            </p>
          </button>

          <button
            onClick={() => setReportType('consolidado')}
            className={`text-left p-4 rounded-2xl border transition ${
              reportType === 'consolidado'
                ? 'bg-navy-900 text-white border-navy-900 shadow-md'
                : 'bg-white border-slate-200 text-slate-700 hover:border-navy-300'
            }`}
          >
            <div className="flex items-center gap-2 font-extrabold text-xs uppercase tracking-wider">
              <FileSpreadsheet className="w-4 h-4" /> Consolidado Trimestral / Regla 10%
            </div>
            <p className={`text-xs mt-1 ${reportType === 'consolidado' ? 'text-navy-200' : 'text-slate-500'}`}>
              Informe normativo MINEDEC (3 Trimestres / Anual) con semáforo de riesgo de reprobación.
            </p>
          </button>

          <button
            onClick={() => setReportType('fugas')}
            className={`text-left p-4 rounded-2xl border transition ${
              reportType === 'fugas'
                ? 'bg-navy-900 text-white border-navy-900 shadow-md'
                : 'bg-white border-slate-200 text-slate-700 hover:border-navy-300'
            }`}
          >
            <div className="flex items-center gap-2 font-extrabold text-xs uppercase tracking-wider">
              <ShieldAlert className="w-4 h-4" /> Informe de Fugas y Atrasos
            </div>
            <p className={`text-xs mt-1 ${reportType === 'fugas' ? 'text-navy-200' : 'text-slate-500'}`}>
              Reporte de Inspección General (Art. 46 y Art. 172 LOEI) sobre abandono de jornada y puntualidad.
            </p>
          </button>
        </div>

        {/* Barra de parámetros según tipo */}
        <div className="bg-white rounded-2xl border border-slate-200 p-4 flex flex-wrap items-end gap-3.5">
          {reportType === 'matriz' && (
            <>
              <div>
                <label className="block text-[11px] font-bold uppercase text-slate-500 mb-1">Curso y Paralelo</label>
                <select
                  value={matrizCursoId}
                  onChange={(e) => setMatrizCursoId(Number(e.target.value))}
                  className="px-3 py-2 rounded-xl border border-slate-300 text-xs font-semibold"
                >
                  {cursos.map((c) => (
                    <option key={c.id} value={c.id}>
                      {formatCursoLabel(c)}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block text-[11px] font-bold uppercase text-slate-500 mb-1">Mes Lectivo</label>
                <input
                  type="month"
                  value={matrizMes}
                  onChange={(e) => setMatrizMes(e.target.value)}
                  className="px-3 py-2 rounded-xl border border-slate-300 text-xs font-semibold"
                />
              </div>
            </>
          )}

          {reportType === 'consolidado' && (
            <>
              <div>
                <label className="block text-[11px] font-bold uppercase text-slate-500 mb-1">Periodo Académico</label>
                <select
                  value={consTrimestre}
                  onChange={(e) => setConsTrimestre(e.target.value)}
                  className="px-3 py-2 rounded-xl border border-slate-300 text-xs font-semibold"
                >
                  <option value="ANUAL">Año Lectivo Completo (Regla 10% Anual)</option>
                  <option value="1">Primer Trimestre</option>
                  <option value="2">Segundo Trimestre</option>
                  <option value="3">Tercer Trimestre</option>
                </select>
              </div>
              <div>
                <label className="block text-[11px] font-bold uppercase text-slate-500 mb-1">Alcance / Curso</label>
                <select
                  value={consCursoId}
                  onChange={(e) => setConsCursoId(e.target.value)}
                  className="px-3 py-2 rounded-xl border border-slate-300 text-xs font-semibold"
                >
                  <option value="">Toda la Institución (Todos los cursos)</option>
                  {cursos.map((c) => (
                    <option key={c.id} value={c.id}>
                      {formatCursoLabel(c)}
                    </option>
                  ))}
                </select>
              </div>
              <label className="inline-flex items-center gap-2 text-xs font-bold text-slate-700 pb-2 cursor-pointer">
                <input
                  type="checkbox"
                  checked={soloRiesgo}
                  onChange={(e) => setSoloRiesgo(e.target.checked)}
                />
                Solo estudiantes con alertas / riesgo 10%
              </label>
            </>
          )}

          {reportType === 'fugas' && (
            <>
              <div>
                <label className="block text-[11px] font-bold uppercase text-slate-500 mb-1">Desde</label>
                <input
                  type="date"
                  value={fugasInicio}
                  onChange={(e) => setFugasInicio(e.target.value)}
                  className="px-3 py-2 rounded-xl border border-slate-300 text-xs font-semibold"
                />
              </div>
              <div>
                <label className="block text-[11px] font-bold uppercase text-slate-500 mb-1">Hasta</label>
                <input
                  type="date"
                  value={fugasFin}
                  onChange={(e) => setFugasFin(e.target.value)}
                  className="px-3 py-2 rounded-xl border border-slate-300 text-xs font-semibold"
                />
              </div>
              <div>
                <label className="block text-[11px] font-bold uppercase text-slate-500 mb-1">Jornada</label>
                <select
                  value={fugasJornada}
                  onChange={(e) => setFugasJornada(e.target.value)}
                  className="px-3 py-2 rounded-xl border border-slate-300 text-xs font-semibold"
                >
                  <option value="TODAS">Matutina y Vespertina</option>
                  <option value="Matutina">Matutina</option>
                  <option value="Vespertina">Vespertina</option>
                </select>
              </div>
            </>
          )}
        </div>
      </div>

      {/* Documento Oficial Imprimible */}
      <div className="bg-white rounded-2xl border border-slate-200 shadow-sm p-6 sm:p-8 print-container official-paper">
        {loading ? (
          <div className="py-16 text-center text-sm text-slate-500">Generando documento oficial MINEDEC...</div>
        ) : reportType === 'matriz' && matrizData && activeConfig ? (
          <div>
            <OfficialHeader
              config={activeConfig}
              tituloDocumento="Registro y Matriz Mensual de Asistencia Estudiantil"
              subtitulo={`Mes: ${matrizData.mes} · ${formatCursoLabel(matrizData.curso)}`}
            />
            <div className="grid sm:grid-cols-3 gap-2 text-xs mb-4 bg-slate-50 border border-slate-200 rounded-xl p-3">
              <div><strong>Curso:</strong> {formatCursoLabel(matrizData.curso)}</div>
              <div><strong>Docente Tutor:</strong> {matrizData.curso.tutor_nombre || 'Sin asignar'}</div>
              <div><strong>Días registrados:</strong> {matrizData.fechas.length} jornadas</div>
            </div>

            {matrizData.fechas.length === 0 ? (
              <p className="py-10 text-center text-sm text-slate-500">
                No existen registros de asistencia en el mes {matrizData.mes} para este curso.
              </p>
            ) : (
              <div className="overflow-x-auto border border-slate-300 rounded-lg">
                <table className="w-full text-[11px] border-collapse">
                  <thead className="bg-navy-900 text-white">
                    <tr>
                      <th className="px-2 py-2 border border-navy-700 text-center">N.°</th>
                      <th className="px-2.5 py-2 border border-navy-700 text-left min-w-[175px]">Apellidos y Nombres</th>
                      {matrizData.fechas.map((f: string) => (
                        <th key={f} className="px-1 py-2 border border-navy-700 text-center tabular-nums">
                          {f.slice(8)}
                        </th>
                      ))}
                      <th className="px-1.5 py-2 border border-navy-700 text-center bg-emerald-800">A</th>
                      <th className="px-1.5 py-2 border border-navy-700 text-center bg-amber-700">AT</th>
                      <th className="px-1.5 py-2 border border-navy-700 text-center bg-rose-800">FI</th>
                      <th className="px-1.5 py-2 border border-navy-700 text-center bg-sky-800">FJ</th>
                      <th className="px-1.5 py-2 border border-navy-700 text-center bg-purple-800">FG</th>
                      <th className="px-2 py-2 border border-navy-700 text-center">% Asist.</th>
                    </tr>
                  </thead>
                  <tbody>
                    {matrizData.filas.map((fila: any) => (
                      <tr key={fila.id} className="border-b border-slate-200">
                        <td className="px-2 py-1.5 border border-slate-200 text-center tabular-nums font-semibold">
                          {fila.numero}
                        </td>
                        <td className="px-2.5 py-1.5 border border-slate-200 font-semibold text-navy-900 whitespace-nowrap">
                          {fila.apellidos} {fila.nombres}
                        </td>
                        {matrizData.fechas.map((f: string) => {
                          const code = fila.dias[f] || '-';
                          return (
                            <td
                              key={f}
                              className={`px-1 py-1.5 border border-slate-200 text-center tabular-nums ${cellColor(code)}`}
                            >
                              {code}
                            </td>
                          );
                        })}
                        <td className="px-1.5 py-1.5 border border-slate-200 text-center tabular-nums font-bold text-emerald-700">
                          {fila.resumen.A}
                        </td>
                        <td className="px-1.5 py-1.5 border border-slate-200 text-center tabular-nums font-bold text-amber-800">
                          {fila.resumen.AT}
                        </td>
                        <td className="px-1.5 py-1.5 border border-slate-200 text-center tabular-nums font-bold text-rose-700">
                          {fila.resumen.FI}
                        </td>
                        <td className="px-1.5 py-1.5 border border-slate-200 text-center tabular-nums font-bold text-sky-700">
                          {fila.resumen.FJ}
                        </td>
                        <td className="px-1.5 py-1.5 border border-slate-200 text-center tabular-nums font-bold text-purple-800">
                          {fila.resumen.FG}
                        </td>
                        <td className="px-2 py-1.5 border border-slate-200 text-center tabular-nums font-extrabold text-navy-900">
                          {fila.resumen.pct_asistencia}%
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}

            <p className="text-[11px] text-slate-600 mt-3">
              <strong>Nomenclatura Oficial:</strong> A = Asistencia · AT = Atraso · FI = Falta Injustificada · FJ = Falta Justificada (Art. 171) · FG = Fuga / Abandono sin permiso (computa como falta injustificada, Art. 172) · PE = Permiso Autorizado.
            </p>

            {/* Firmas Oficiales */}
            <div className="grid grid-cols-3 gap-8 pt-14 text-center text-xs">
              <div>
                <div className="border-t border-slate-800 pt-1.5 font-bold">
                  {matrizData.curso.tutor_nombre || 'Docente Tutor'}
                </div>
                <div className="text-slate-600">Docente Tutor / Guía de Curso</div>
              </div>
              <div>
                <div className="border-t border-slate-800 pt-1.5 font-bold">
                  {activeConfig.inspector_general_nombre}
                </div>
                <div className="text-slate-600">Inspector General (Art. 46 LOEI)</div>
              </div>
              <div>
                <div className="border-t border-slate-800 pt-1.5 font-bold">{activeConfig.rector_nombre}</div>
                <div className="text-slate-600">Rector/a — Máxima Autoridad</div>
              </div>
            </div>
          </div>
        ) : reportType === 'consolidado' && consData && activeConfig ? (
          <div>
            <OfficialHeader
              config={activeConfig}
              tituloDocumento="Informe Consolidado de Asistencia y Control del Límite del 10% (LOEI)"
              subtitulo={`${consData.periodo} · ${
                consData.curso ? formatCursoLabel(consData.curso) : 'Consolidado General Institucional'
              }`}
            />

            <p className="text-xs text-slate-600 mb-4 leading-relaxed">
              Base Legal: Reglamento General a la LOEI (Decreto Ejecutivo N.° 675 y reformas) — Control obligatorio de asistencia (Art. 170), inasistencias justificadas recurrentes (Art. 171), prohibición de abandono/fugas computables como falta injustificada (Art. 172) y límite máximo del <strong>{activeConfig.limite_reprobacion_pct}%</strong> de inasistencias injustificadas del total de horas anuales por asignatura en EGB Superior y Bachillerato.
            </p>

            {consData.truncado_vista && (
              <div className="mb-3 px-3.5 py-2 rounded-xl bg-amber-50 border border-amber-200 text-xs font-semibold text-amber-900 no-print">
                Mostrando los primeros 250 de <strong>{consData.total_estudiantes_reporte}</strong> estudiantes en pantalla. Seleccione un curso específico o use <strong>Exportar Excel (.csv)</strong> para descargar el consolidado institucional completo.
              </div>
            )}

            <div className="overflow-x-auto border border-slate-300 rounded-lg">
              <table className="w-full text-[11px] border-collapse">
                <thead className="bg-navy-900 text-white">
                  <tr>
                    <th className="px-2 py-2 border border-navy-700 text-center">N.°</th>
                    <th className="px-2 py-2 border border-navy-700 text-left">Cédula</th>
                    <th className="px-2.5 py-2 border border-navy-700 text-left">Estudiante</th>
                    <th className="px-2 py-2 border border-navy-700 text-left">Curso</th>
                    <th className="px-1.5 py-2 border border-navy-700 text-center">A</th>
                    <th className="px-1.5 py-2 border border-navy-700 text-center">AT</th>
                    <th className="px-1.5 py-2 border border-navy-700 text-center">FI</th>
                    <th className="px-1.5 py-2 border border-navy-700 text-center">FJ</th>
                    <th className="px-1.5 py-2 border border-navy-700 text-center">FG</th>
                    <th className="px-2 py-2 border border-navy-700 text-center">Máx. % Injust.</th>
                    <th className="px-2.5 py-2 border border-navy-700 text-left">Observación Normativa MINEDEC</th>
                  </tr>
                </thead>
                <tbody>
                  {consData.filas.map((f: any) => (
                    <tr
                      key={f.id}
                      className={`border-b border-slate-200 ${
                        f.estado_normativo === 'REPROBACION_10PCT'
                          ? 'bg-rose-50/70'
                          : f.estado_normativo === 'RIESGO_CRITICO'
                          ? 'bg-orange-50/50'
                          : ''
                      }`}
                    >
                      <td className="px-2 py-1.5 border border-slate-200 text-center tabular-nums">{f.numero}</td>
                      <td className="px-2 py-1.5 border border-slate-200 font-mono">{f.cedula}</td>
                      <td className="px-2.5 py-1.5 border border-slate-200 font-bold text-navy-900">
                        {f.apellidos} {f.nombres}
                      </td>
                      <td className="px-2 py-1.5 border border-slate-200 whitespace-nowrap">
                        {f.grado} &ldquo;{f.paralelo}&rdquo; ({f.jornada[0]})
                      </td>
                      <td className="px-1.5 py-1.5 border border-slate-200 text-center tabular-nums">{f.totales.asistencias}</td>
                      <td className="px-1.5 py-1.5 border border-slate-200 text-center tabular-nums text-amber-800 font-semibold">{f.totales.atrasos}</td>
                      <td className="px-1.5 py-1.5 border border-slate-200 text-center tabular-nums text-rose-700 font-bold">{f.totales.faltas_injustificadas}</td>
                      <td className="px-1.5 py-1.5 border border-slate-200 text-center tabular-nums text-sky-700">{f.totales.faltas_justificadas}</td>
                      <td className="px-1.5 py-1.5 border border-slate-200 text-center tabular-nums text-purple-800 font-bold">{f.totales.fugas}</td>
                      <td className="px-2 py-1.5 border border-slate-200 text-center tabular-nums font-extrabold">
                        {f.max_pct_injustificadas_asignatura}%
                      </td>
                      <td className="px-2.5 py-1.5 border border-slate-200">
                        <RiesgoBadge estado={f.estado_normativo} />
                        {f.asignatura_mayor_riesgo && f.max_pct_injustificadas_asignatura >= 5 && (
                          <span className="block text-[10px] text-slate-600 mt-0.5">
                            {f.asignatura_mayor_riesgo.nombre} ({f.asignatura_mayor_riesgo.injustificadas}/{f.asignatura_mayor_riesgo.horas_anuales}h)
                          </span>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            <div className="grid grid-cols-3 gap-8 pt-14 text-center text-xs">
              <div>
                <div className="border-t border-slate-800 pt-1.5 font-bold">{activeConfig.inspector_general_nombre}</div>
                <div className="text-slate-600">Inspector General</div>
              </div>
              <div>
                <div className="border-t border-slate-800 pt-1.5 font-bold">{activeConfig.coordinador_dece_nombre}</div>
                <div className="text-slate-600">Coordinación DECE</div>
              </div>
              <div>
                <div className="border-t border-slate-800 pt-1.5 font-bold">{activeConfig.rector_nombre}</div>
                <div className="text-slate-600">Rector/a — Visto Bueno</div>
              </div>
            </div>
          </div>
        ) : reportType === 'fugas' && fugasData && activeConfig ? (
          <div className="space-y-6">
            <OfficialHeader
              config={activeConfig}
              tituloDocumento="Informe Técnico de Fugas y Reincidencia de Atrasos — Inspección General"
              subtitulo={`Periodo: ${formatFechaEC(fugasInicio)} al ${formatFechaEC(fugasFin)} · Jornada: ${fugasJornada}`}
            />

            <div>
              <h4 className="text-xs font-extrabold uppercase tracking-wider text-navy-900 mb-2">
                1. Incidentes de Fuga / Abandono sin Autorización (Art. 172 Reglamento General LOEI) — Total: {fugasData.fugas.length}
              </h4>
              <div className="overflow-x-auto border border-slate-300 rounded-lg">
                <table className="w-full text-[11px] border-collapse">
                  <thead className="bg-navy-900 text-white">
                    <tr>
                      <th className="px-2 py-2 border border-navy-700">Código</th>
                      <th className="px-2 py-2 border border-navy-700">Fecha / Hora</th>
                      <th className="px-2 py-2 border border-navy-700 text-left">Estudiante y Curso</th>
                      <th className="px-2 py-2 border border-navy-700 text-left">Tipo / Lugar</th>
                      <th className="px-2 py-2 border border-navy-700 text-left">Responsable</th>
                      <th className="px-2 py-2 border border-navy-700">Notif. Rep.</th>
                      <th className="px-2 py-2 border border-navy-700">Estado</th>
                    </tr>
                  </thead>
                  <tbody>
                    {fugasData.fugas.map((f: any) => (
                      <tr key={f.id} className="border-b border-slate-200">
                        <td className="px-2 py-1.5 border border-slate-200 font-mono font-bold text-center">{f.codigo}</td>
                        <td className="px-2 py-1.5 border border-slate-200 text-center tabular-nums">
                          {formatFechaEC(f.fecha)} {f.hora_incidente}
                        </td>
                        <td className="px-2 py-1.5 border border-slate-200">
                          <strong>{f.apellidos} {f.nombres}</strong> · {f.grado} &ldquo;{f.paralelo}&rdquo; ({f.jornada})
                        </td>
                        <td className="px-2 py-1.5 border border-slate-200">
                          {f.tipo_fuga === 'ESTABLECIMIENTO' ? 'Abandono Plantel' : 'Hora Clase'} — {f.lugar_reportado}
                        </td>
                        <td className="px-2 py-1.5 border border-slate-200">
                          <span className="font-bold text-navy-900">{f.reportado_por_nombre || '—'}</span>
                          {f.reportado_por_cargo && <span className="block text-[10px] text-slate-500">{f.reportado_por_cargo}</span>}
                        </td>
                        <td className="px-2 py-1.5 border border-slate-200 text-center">
                          <StatusPill
                            label={f.notificado_representante ? 'SÍ' : 'PENDIENTE'}
                            tone={f.notificado_representante ? 'emerald' : 'rose'}
                          />
                        </td>
                        <td className="px-2 py-1.5 border border-slate-200 text-center font-semibold">{f.estado}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>

            <div>
              <h4 className="text-xs font-extrabold uppercase tracking-wider text-navy-900 mb-2">
                2. Ranking de Reincidencia en Atrasos (Umbral Alerta: {activeConfig.atrasos_alerta} · Citación: {activeConfig.atrasos_citacion})
              </h4>
              <div className="overflow-x-auto border border-slate-300 rounded-lg">
                <table className="w-full text-[11px] border-collapse">
                  <thead className="bg-slate-800 text-white">
                    <tr>
                      <th className="px-2.5 py-2 border border-slate-700 text-left">Estudiante</th>
                      <th className="px-2 py-2 border border-slate-700 text-left">Curso / Jornada</th>
                      <th className="px-2 py-2 border border-slate-700 text-center">N.° Atrasos</th>
                      <th className="px-2 py-2 border border-slate-700 text-center">Min. Acumulados</th>
                      <th className="px-2 py-2 border border-slate-700 text-center">Último Atraso</th>
                      <th className="px-2.5 py-2 border border-slate-700 text-left">Medida Institucional</th>
                    </tr>
                  </thead>
                  <tbody>
                    {fugasData.atrasos_por_estudiante.map((a: any) => (
                      <tr key={a.estudiante_id} className="border-b border-slate-200">
                        <td className="px-2.5 py-1.5 border border-slate-200 font-bold text-navy-900">
                          {a.apellidos} {a.nombres}
                        </td>
                        <td className="px-2 py-1.5 border border-slate-200">
                          {a.grado} &ldquo;{a.paralelo}&rdquo; ({a.jornada})
                        </td>
                        <td className="px-2 py-1.5 border border-slate-200 text-center font-extrabold text-amber-800 tabular-nums">
                          {a.total_atrasos}
                        </td>
                        <td className="px-2 py-1.5 border border-slate-200 text-center tabular-nums">{a.total_minutos} min</td>
                        <td className="px-2 py-1.5 border border-slate-200 text-center tabular-nums">{formatFechaEC(a.ultimo_atraso)}</td>
                        <td className="px-2.5 py-1.5 border border-slate-200">
                          {a.total_atrasos >= activeConfig.atrasos_citacion ? (
                            <StatusPill label="Citación y Acta de Compromiso" tone="rose" />
                          ) : a.total_atrasos >= activeConfig.atrasos_alerta ? (
                            <StatusPill label="Alerta Preventiva Tutor" tone="amber" />
                          ) : (
                            <StatusPill label="Seguimiento Regular" tone="slate" />
                          )}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>

            <div className="grid grid-cols-2 gap-10 pt-14 text-center text-xs">
              <div>
                <div className="border-t border-slate-800 pt-1.5 font-bold">{activeConfig.inspector_general_nombre}</div>
                <div className="text-slate-600">Inspector General · U.E. Fiscal Portoviejo</div>
              </div>
              <div>
                <div className="border-t border-slate-800 pt-1.5 font-bold">{activeConfig.rector_nombre}</div>
                <div className="text-slate-600">Rector/a · U.E. Fiscal Portoviejo</div>
              </div>
            </div>
          </div>
        ) : null}
      </div>
    </div>
  );
};
