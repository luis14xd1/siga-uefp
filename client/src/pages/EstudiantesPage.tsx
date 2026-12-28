import React, { useEffect, useState } from 'react';
import {
  Search,
  UserPlus,
  Eye,
  AlertTriangle,
  FileSpreadsheet,
  ChevronLeft,
  ChevronRight,
  Trash2,
  ArrowLeftRight,
  Edit3,
  CheckCircle2,
  FileDown,
} from 'lucide-react';
import { apiFetch, downloadStudentDossierPdf } from '../lib/api';
import { Curso, EstudianteResumen, User } from '../types';
import { formatCursoLabel } from '../lib/format';
import { RiesgoBadge } from '../components/Badge';
import { Modal } from '../components/Modal';
import { ImportExcelModal } from '../components/ImportExcelModal';

interface EstudiantesPageProps {
  user: User;
  onOpenStudent: (id: number) => void;
  onDataChanged?: () => void;
}

export const EstudiantesPage: React.FC<EstudiantesPageProps> = ({ user, onOpenStudent, onDataChanged }) => {
  const isAdmin = user.rol === 'ADMINISTRADOR';
  const [cursos, setCursos] = useState<Curso[]>([]);
  const [estudiantes, setEstudiantes] = useState<EstudianteResumen[]>([]);
  const [pagination, setPagination] = useState({ total: 0, page: 1, limit: 50, totalPages: 1 });
  const [loading, setLoading] = useState(true);

  const [q, setQ] = useState('');
  const [cursoId, setCursoId] = useState('');
  const [jornada, setJornada] = useState('');
  const [riesgo, setRiesgo] = useState('TODOS');
  const [page, setPage] = useState(1);

  const [showCreate, setShowCreate] = useState(false);
  const [editingStudent, setEditingStudent] = useState<EstudianteResumen | null>(null);
  const [showImport, setShowImport] = useState(false);
  const [deleteTarget, setDeleteTarget] = useState<EstudianteResumen | null>(null);
  const [deleting, setDeleting] = useState(false);
  const [deleteError, setDeleteError] = useState('');
  const [transferTarget, setTransferTarget] = useState<EstudianteResumen | null>(null);
  const [transferCursoId, setTransferCursoId] = useState('');
  const [transferSaving, setTransferSaving] = useState(false);
  const [transferError, setTransferError] = useState('');
  const [bannerMsg, setBannerMsg] = useState('');
  const [pdfDownloadingId, setPdfDownloadingId] = useState<number | null>(null);

  const [form, setForm] = useState({
    cedula: '',
    apellidos: '',
    nombres: '',
    fecha_nacimiento: '2010-01-15',
    genero: 'M',
    curso_id: '',
    direccion: '',
    representante_nombre: '',
    representante_cedula: '',
    representante_parentesco: 'Madre',
    representante_telefono: '',
    representante_email: '',
    observaciones_medicas: '',
  });
  const [formError, setFormError] = useState('');
  const [saving, setSaving] = useState(false);

  const loadCursos = () => {
    apiFetch<{ cursos: Curso[] }>('/api/cursos').then((res) => {
      setCursos(res.cursos);
      if (res.cursos[0]) setForm((f) => ({ ...f, curso_id: f.curso_id || String(res.cursos[0].id) }));
    });
  };

  const loadData = async (targetPage = page) => {
    setLoading(true);
    try {
      const usp = new URLSearchParams({ page: String(targetPage), limit: '50' });
      if (q.trim()) usp.set('q', q.trim());
      if (cursoId) usp.set('curso_id', cursoId);
      if (jornada) usp.set('jornada', jornada);
      if (riesgo !== 'TODOS') usp.set('estado_riesgo', riesgo);
      const res = await apiFetch<{
        estudiantes: EstudianteResumen[];
        pagination?: { total: number; page: number; limit: number; totalPages: number };
      }>(`/api/estudiantes?${usp.toString()}`);
      setEstudiantes(res.estudiantes);
      if (res.pagination) setPagination(res.pagination);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadCursos();
  }, []);

  useEffect(() => {
    setPage(1);
  }, [q, cursoId, jornada, riesgo]);

  useEffect(() => {
    const t = setTimeout(() => loadData(page), 180);
    const handleDownloadRowPdf = async (est: EstudianteResumen) => {
    setPdfDownloadingId(est.id);
    try {
      await downloadStudentDossierPdf(est.id, `Expediente_${est.apellidos}_${est.nombres}.pdf`);
    } catch (err: any) {
      setBannerMsg(`Error al generar PDF: ${err.message}`);
    } finally {
      setPdfDownloadingId(null);
    }
  };

  const handleConfirmDeleteStudent = async () => {
    if (!deleteTarget) return;
    setDeleting(true);
    setDeleteError('');
    try {
      await apiFetch(`/api/estudiantes/${deleteTarget.id}`, { method: 'DELETE' });
      setEstudiantes((prev) => prev.filter((item) => item.id !== deleteTarget.id));
      setDeleteTarget(null);
      await loadData(page);
      onDataChanged?.();
    } catch (err: any) {
      setDeleteError(err.message || 'No se pudo eliminar el estudiante.');
    } finally {
      setDeleting(false);
    }
  };

  return () => clearTimeout(t);
  }, [q, cursoId, jornada, riesgo, page]);

  const openCreateModal = () => {
    setEditingStudent(null);
    setFormError('');
    setForm({
      cedula: '',
      apellidos: '',
      nombres: '',
      fecha_nacimiento: '2010-01-15',
      genero: 'M',
      curso_id: cursos[0] ? String(cursos[0].id) : '',
      direccion: '',
      representante_nombre: '',
      representante_cedula: '',
      representante_parentesco: 'Madre',
      representante_telefono: '',
      representante_email: '',
      observaciones_medicas: '',
    });
    setShowCreate(true);
  };

  const openEditModal = (est: EstudianteResumen) => {
    setEditingStudent(est);
    setFormError('');
    setForm({
      cedula: est.cedula || '',
      apellidos: est.apellidos || '',
      nombres: est.nombres || '',
      fecha_nacimiento: est.fecha_nacimiento || '2010-01-15',
      genero: est.genero || 'M',
      curso_id: String(est.curso_id),
      direccion: est.direccion || '',
      representante_nombre: est.representante_nombre || '',
      representante_cedula: est.representante_cedula || '',
      representante_parentesco: est.representante_parentesco || 'Madre',
      representante_telefono: est.representante_telefono || '',
      representante_email: est.representante_email || '',
      observaciones_medicas: est.observaciones_medicas || '',
    });
    setShowCreate(true);
  };

  const openTransferModal = (est: EstudianteResumen) => {
    setTransferTarget(est);
    setTransferError('');
    const alternative = cursos.find((c) => c.id !== est.curso_id);
    setTransferCursoId(alternative ? String(alternative.id) : String(est.curso_id));
  };

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    setFormError('');
    setSaving(true);
    try {
      if (editingStudent) {
        const res = await apiFetch<any>(`/api/estudiantes/${editingStudent.id}`, {
          method: 'PUT',
          body: JSON.stringify({ ...form, curso_id: Number(form.curso_id) }),
        });
        setBannerMsg(
          res.traslado
            ? `Estudiante actualizado y trasladado de curso conservando todo su historial (${res.traslado.asistencias} asistencias, ${res.traslado.justificaciones} justif., ${res.traslado.fugas} fugas).`
            : `Datos de ${form.apellidos} ${form.nombres} actualizados correctamente.`
        );
      } else {
        await apiFetch('/api/estudiantes', {
          method: 'POST',
          body: JSON.stringify({ ...form, curso_id: Number(form.curso_id) }),
        });
        setBannerMsg(`Estudiante ${form.apellidos} ${form.nombres} registrado correctamente.`);
      }
      setShowCreate(false);
      setEditingStudent(null);
      loadCursos();
      loadData(editingStudent ? page : 1);
      onDataChanged?.();
    } catch (err: any) {
      setFormError(err.message);
    } finally {
      setSaving(false);
    }
  };

  const handleConfirmTransfer = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!transferTarget || !transferCursoId) return;
    setTransferSaving(true);
    setTransferError('');
    try {
      const res = await apiFetch<any>(`/api/estudiantes/${transferTarget.id}/cambiar-curso`, {
        method: 'POST',
        body: JSON.stringify({ nuevo_curso_id: Number(transferCursoId) }),
      });
      const h = res.historial_trasladado || {};
      const dest = res.curso_destino;
      setBannerMsg(
        `Traslado completado: ${transferTarget.apellidos} ${transferTarget.nombres} ahora pertenece a ${dest.grado} "${dest.paralelo}" (${dest.jornada}). Historial transferido intacto: ${h.asistencias || 0} asistencias, ${h.justificaciones || 0} justif., ${h.fugas || 0} fugas, ${h.actas || 0} actas y ${h.dece || 0} casos DECE.`
      );
      setTransferTarget(null);
      loadCursos();
      await loadData(page);
      onDataChanged?.();
    } catch (err: any) {
      setTransferError(err.message || 'No se pudo completar el cambio de curso.');
    } finally {
      setTransferSaving(false);
    }
  };

  const handleDownloadRowPdf = async (est: EstudianteResumen) => {
    setPdfDownloadingId(est.id);
    try {
      await downloadStudentDossierPdf(est.id, `Expediente_${est.apellidos}_${est.nombres}.pdf`);
    } catch (err: any) {
      setBannerMsg(`Error al generar PDF: ${err.message}`);
    } finally {
      setPdfDownloadingId(null);
    }
  };

  const handleConfirmDeleteStudent = async () => {
    if (!deleteTarget) return;
    setDeleting(true);
    setDeleteError('');
    try {
      await apiFetch(`/api/estudiantes/${deleteTarget.id}`, { method: 'DELETE' });
      setEstudiantes((prev) => prev.filter((item) => item.id !== deleteTarget.id));
      setDeleteTarget(null);
      await loadData(page);
      onDataChanged?.();
    } catch (err: any) {
      setDeleteError(err.message || 'No se pudo eliminar el estudiante.');
    } finally {
      setDeleting(false);
    }
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h2 className="text-2xl font-extrabold text-navy-900 tracking-tight">
            Nómina de Estudiantes y Monitor de Regla del 10%
          </h2>
          <p className="text-sm text-slate-500">
            Paginación optimizada para 2.000+ estudiantes · Jornadas Matutina y Vespertina (EGB, BGU Ciencias, BI y Técnico)
          </p>
        </div>
        {isAdmin ? (
          <div className="flex flex-wrap gap-2 self-start">
            <button
              onClick={() => setShowImport(true)}
              className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold shadow-sm transition"
            >
              <FileSpreadsheet className="w-4 h-4" />
              Importar Excel (2.000+)
            </button>
            <button
              onClick={openCreateModal}
              className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-navy-900 hover:bg-navy-800 text-white text-xs font-bold shadow-sm transition"
            >
              <UserPlus className="w-4 h-4" />
              Registrar Estudiante
            </button>
          </div>
        ) : (
          <span className="text-[11px] font-semibold text-slate-500 bg-slate-100 border border-slate-200 px-3 py-1.5 rounded-xl self-start">
            Alta y carga de estudiantes exclusiva del Administrador
          </span>
        )}
      </div>

      {bannerMsg && (
        <div className="p-3.5 rounded-xl bg-emerald-50 border border-emerald-200 text-xs font-bold text-emerald-900 flex items-center justify-between gap-2">
          <span className="flex items-center gap-2">
            <CheckCircle2 className="w-4 h-4 shrink-0" /> {bannerMsg}
          </span>
          <button type="button" onClick={() => setBannerMsg('')} className="underline text-emerald-700 shrink-0">
            Cerrar
          </button>
        </div>
      )}

      {/* Filtros */}
      <div className="bg-white rounded-2xl border border-slate-200 p-4 shadow-sm grid sm:grid-cols-2 lg:grid-cols-4 gap-3">
        <div className="relative">
          <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={q}
            onChange={(e) => setQ(e.target.value)}
            placeholder="Buscar apellidos, cédula o representante..."
            className="w-full pl-9 pr-3 py-2 rounded-xl border border-slate-300 text-xs focus:ring-2 focus:ring-navy-500"
          />
        </div>
        <select
          value={cursoId}
          onChange={(e) => setCursoId(e.target.value)}
          className="px-3 py-2 rounded-xl border border-slate-300 text-xs font-semibold"
        >
          <option value="">Todos los cursos ({cursos.length})</option>
          {cursos.map((c) => (
            <option key={c.id} value={c.id}>
              {formatCursoLabel(c)} ({c.total_estudiantes})
            </option>
          ))}
        </select>
        <select
          value={jornada}
          onChange={(e) => setJornada(e.target.value)}
          className="px-3 py-2 rounded-xl border border-slate-300 text-xs font-semibold"
        >
          <option value="">Matutina y Vespertina</option>
          <option value="Matutina">Jornada Matutina</option>
          <option value="Vespertina">Jornada Vespertina</option>
        </select>
        <select
          value={riesgo}
          onChange={(e) => setRiesgo(e.target.value)}
          className="px-3 py-2 rounded-xl border border-slate-300 text-xs font-semibold"
        >
          <option value="TODOS">Todos los estados normativos</option>
          <option value="CON_ALERTAS">Solo con alertas activas</option>
          <option value="REPROBACION_10PCT">Excede 10% (Riesgo Reprobación)</option>
          <option value="RIESGO_CRITICO">Riesgo Crítico (8% – 9.9%)</option>
          <option value="ALERTA_PREVENTIVA">Alerta Preventiva (5% – 7.9%)</option>
          <option value="NORMAL">Normal (&lt; 5%)</option>
        </select>
      </div>

      {/* Tabla + Paginación */}
      <div className="bg-white rounded-2xl border border-slate-200 shadow-sm overflow-hidden">
        <div className="px-4 py-2.5 bg-slate-50/70 border-b border-slate-100 flex flex-wrap items-center justify-between gap-2 text-xs text-slate-600">
          <span>
            Mostrando <strong className="text-navy-900">{estudiantes.length}</strong> de{' '}
            <strong className="text-navy-900 tabular-nums">{pagination.total.toLocaleString('es-EC')}</strong>{' '}
            estudiantes activos
          </span>
          <div className="flex items-center gap-2">
            <span className="tabular-nums font-semibold">
              Página {pagination.page} de {pagination.totalPages}
            </span>
            <button
              disabled={pagination.page <= 1}
              onClick={() => setPage((p) => Math.max(1, p - 1))}
              className="p-1.5 rounded-lg border border-slate-200 bg-white hover:bg-slate-100 disabled:opacity-40"
              aria-label="Página anterior"
            >
              <ChevronLeft className="w-4 h-4" />
            </button>
            <button
              disabled={pagination.page >= pagination.totalPages}
              onClick={() => setPage((p) => Math.min(pagination.totalPages, p + 1))}
              className="p-1.5 rounded-lg border border-slate-200 bg-white hover:bg-slate-100 disabled:opacity-40"
              aria-label="Página siguiente"
            >
              <ChevronRight className="w-4 h-4" />
            </button>
          </div>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-xs">
            <thead className="bg-slate-50 border-b border-slate-200 text-slate-600 uppercase text-[10px] tracking-wider">
              <tr>
                <th className="text-left px-4 py-3">Estudiante / Cédula</th>
                <th className="text-left px-3 py-3">Curso / Jornada</th>
                <th className="text-center px-2 py-3">A</th>
                <th className="text-center px-2 py-3">AT</th>
                <th className="text-center px-2 py-3">FI</th>
                <th className="text-center px-2 py-3">FJ</th>
                <th className="text-center px-2 py-3">FG</th>
                <th className="text-left px-3 py-3">Máx. % Regla 10%</th>
                <th className="text-left px-3 py-3">Alertas</th>
                <th className="text-right px-4 py-3">Expediente</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {loading ? (
                <tr>
                  <td colSpan={10} className="py-12 text-center text-slate-500">
                    Cargando nómina institucional...
                  </td>
                </tr>
              ) : estudiantes.length === 0 ? (
                <tr>
                  <td colSpan={10} className="py-12 text-center text-slate-500">
                    No se encontraron estudiantes con los filtros aplicados.
                  </td>
                </tr>
              ) : (
                estudiantes.map((e) => (
                  <tr key={e.id} className="hover:bg-slate-50/70 transition">
                    <td className="px-4 py-3">
                      <p className="font-bold text-navy-900">
                        {e.apellidos} {e.nombres}
                      </p>
                      <p className="text-[11px] text-slate-500 font-mono">
                        C.I. {e.cedula} · Rep: {e.representante_nombre}
                      </p>
                    </td>
                    <td className="px-3 py-3">
                      <p className="font-semibold text-slate-800">
                        {e.grado} {e.especialidad !== 'Educación General Básica' ? `· ${e.especialidad}` : ''} &ldquo;{e.paralelo}&rdquo;
                      </p>
                      <p className="text-[11px] text-slate-500">{e.jornada}</p>
                    </td>
                    <td className="text-center px-2 py-3 font-bold text-emerald-700 tabular-nums">
                      {e.metricas.totales.asistencias}
                    </td>
                    <td className="text-center px-2 py-3 font-bold text-amber-700 tabular-nums">
                      {e.metricas.totales.atrasos}
                    </td>
                    <td className="text-center px-2 py-3 font-bold text-rose-700 tabular-nums">
                      {e.metricas.totales.faltas_injustificadas}
                    </td>
                    <td className="text-center px-2 py-3 font-bold text-sky-700 tabular-nums">
                      {e.metricas.totales.faltas_justificadas}
                    </td>
                    <td className="text-center px-2 py-3 font-bold text-purple-700 tabular-nums">
                      {e.metricas.totales.fugas}
                    </td>
                    <td className="px-3 py-3">
                      <RiesgoBadge
                        estado={e.metricas.estado_normativo_general}
                        pct={e.metricas.max_pct_injustificadas_asignatura}
                      />
                      {e.metricas.asignatura_mayor_riesgo && (
                        <p className="text-[10px] text-slate-500 mt-0.5 truncate max-w-[180px]">
                          {e.metricas.asignatura_mayor_riesgo.nombre}
                        </p>
                      )}
                    </td>
                    <td className="px-3 py-3">
                      {e.metricas.total_alertas > 0 ? (
                        <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-rose-50 text-rose-700 border border-rose-200 text-[11px] font-bold">
                          <AlertTriangle className="w-3 h-3" /> {e.metricas.total_alertas}
                        </span>
                      ) : (
                        <span className="text-slate-400">Sin alertas</span>
                      )}
                    </td>
                    <td className="px-4 py-3 text-right">
                      <div className="inline-flex items-center gap-1.5">
                        <button
                          onClick={() => onOpenStudent(e.id)}
                          className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-navy-50 hover:bg-navy-100 text-navy-900 font-bold border border-navy-200 transition"
                        >
                          <Eye className="w-3.5 h-3.5" /> Expediente
                        </button>
                        <button
                          type="button"
                          disabled={pdfDownloadingId === e.id}
                          onClick={() => handleDownloadRowPdf(e)}
                          title="Descargar Expediente Formal en PDF (A4 con logos y firmas)"
                          className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-rose-50 hover:bg-rose-100 text-rose-700 font-bold border border-rose-200 transition disabled:opacity-50"
                        >
                          <FileDown className="w-3.5 h-3.5" />
                          <span>{pdfDownloadingId === e.id ? '...' : 'PDF'}</span>
                        </button>
                        {isAdmin && (
                          <>
                            <button
                              type="button"
                              onClick={() => openTransferModal(e)}
                              title="Cambiar de curso / paralelo / jornada (lleva todo el historial)"
                              className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-sky-50 hover:bg-sky-100 text-sky-700 font-bold border border-sky-200 transition"
                            >
                              <ArrowLeftRight className="w-3.5 h-3.5" />
                              <span className="hidden xl:inline">Cambiar Curso</span>
                            </button>
                            <button
                              type="button"
                              onClick={() => openEditModal(e)}
                              title="Editar datos del estudiante"
                              className="inline-flex items-center gap-1 px-2 py-1.5 rounded-lg bg-slate-100 hover:bg-slate-200 text-slate-700 font-bold border border-slate-200 transition"
                            >
                              <Edit3 className="w-3.5 h-3.5" />
                            </button>
                            <button
                              type="button"
                              onClick={() => {
                                setDeleteError('');
                                setDeleteTarget(e);
                              }}
                              title="Eliminar estudiante"
                              className="inline-flex items-center gap-1 px-2 py-1.5 rounded-lg bg-rose-50 hover:bg-rose-100 text-rose-700 font-bold border border-rose-200 transition"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          </>
                        )}
                      </div>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* Modal Carga Masiva Excel */}
      <ImportExcelModal
        open={showImport}
        onClose={() => setShowImport(false)}
        onImported={() => {
          loadCursos();
          loadData(1);
          onDataChanged?.();
        }}
      />

      {/* Modal Nuevo / Editar Estudiante */}
      <Modal
        open={showCreate}
        onClose={() => {
          setShowCreate(false);
          setEditingStudent(null);
        }}
        title={editingStudent ? `Editar Estudiante — ${editingStudent.apellidos} ${editingStudent.nombres}` : 'Registrar Nuevo Estudiante'}
        subtitle={
          editingStudent
            ? 'Si cambia el curso/paralelo aquí, todo el historial de asistencias, faltas, atrasos y fugas se traslada automáticamente'
            : 'Matrícula regular · Unidad Educativa Fiscal Portoviejo (Art. 173 Reglamento LOEI)'
        }
      >
        <form onSubmit={handleCreate} className="space-y-4">
          {formError && (
            <div className="p-3 rounded-xl bg-rose-50 border border-rose-200 text-xs text-rose-700 font-semibold">
              {formError}
            </div>
          )}
          <div className="grid sm:grid-cols-2 gap-3.5">
            <div>
              <label className="block text-xs font-bold text-slate-600 mb-1">Cédula / Código Único *</label>
              <input
                required
                value={form.cedula}
                onChange={(e) => setForm({ ...form, cedula: e.target.value })}
                placeholder="135xxxxxxx"
                className="w-full px-3 py-2 rounded-xl border border-slate-300 text-xs"
              />
            </div>
            <div>
              <label className="block text-xs font-bold text-slate-600 mb-1">Curso y Jornada *</label>
              <select
                required
                value={form.curso_id}
                onChange={(e) => setForm({ ...form, curso_id: e.target.value })}
                className="w-full px-3 py-2 rounded-xl border border-slate-300 text-xs"
              >
                {cursos.map((c) => (
                  <option key={c.id} value={c.id}>
                    {formatCursoLabel(c)}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-xs font-bold text-slate-600 mb-1">Apellidos *</label>
              <input
                required
                value={form.apellidos}
                onChange={(e) => setForm({ ...form, apellidos: e.target.value })}
                className="w-full px-3 py-2 rounded-xl border border-slate-300 text-xs"
              />
            </div>
            <div>
              <label className="block text-xs font-bold text-slate-600 mb-1">Nombres *</label>
              <input
                required
                value={form.nombres}
                onChange={(e) => setForm({ ...form, nombres: e.target.value })}
                className="w-full px-3 py-2 rounded-xl border border-slate-300 text-xs"
              />
            </div>
            <div>
              <label className="block text-xs font-bold text-slate-600 mb-1">Nombre del Representante Legal *</label>
              <input
                required
                value={form.representante_nombre}
                onChange={(e) => setForm({ ...form, representante_nombre: e.target.value })}
                className="w-full px-3 py-2 rounded-xl border border-slate-300 text-xs"
              />
            </div>
            <div>
              <label className="block text-xs font-bold text-slate-600 mb-1">Cédula Representante *</label>
              <input
                required
                value={form.representante_cedula}
                onChange={(e) => setForm({ ...form, representante_cedula: e.target.value })}
                className="w-full px-3 py-2 rounded-xl border border-slate-300 text-xs"
              />
            </div>
            <div>
              <label className="block text-xs font-bold text-slate-600 mb-1">Teléfono / WhatsApp Representante *</label>
              <input
                required
                value={form.representante_telefono}
                onChange={(e) => setForm({ ...form, representante_telefono: e.target.value })}
                placeholder="09xxxxxxxx"
                className="w-full px-3 py-2 rounded-xl border border-slate-300 text-xs"
              />
            </div>
            <div>
              <label className="block text-xs font-bold text-slate-600 mb-1">Parentesco</label>
              <select
                value={form.representante_parentesco}
                onChange={(e) => setForm({ ...form, representante_parentesco: e.target.value })}
                className="w-full px-3 py-2 rounded-xl border border-slate-300 text-xs"
              >
                <option value="Madre">Madre</option>
                <option value="Padre">Padre</option>
                <option value="Abuelo/a">Abuelo/a</option>
                <option value="Tío/a">Tío/a</option>
                <option value="Representante Legal">Representante Legal</option>
              </select>
            </div>
          </div>
          <div>
            <label className="block text-xs font-bold text-slate-600 mb-1">Dirección Domiciliaria (Portoviejo)</label>
            <input
              value={form.direccion}
              onChange={(e) => setForm({ ...form, direccion: e.target.value })}
              className="w-full px-3 py-2 rounded-xl border border-slate-300 text-xs"
            />
          </div>
          <div>
            <label className="block text-xs font-bold text-slate-600 mb-1">Observaciones Médicas (Opcional)</label>
            <input
              value={form.observaciones_medicas}
              onChange={(e) => setForm({ ...form, observaciones_medicas: e.target.value })}
              className="w-full px-3 py-2 rounded-xl border border-slate-300 text-xs"
            />
          </div>
          <div className="flex justify-end gap-2 pt-2">
            <button
              type="button"
              onClick={() => setShowCreate(false)}
              className="px-4 py-2 rounded-xl border border-slate-300 text-xs font-bold text-slate-600"
            >
              Cancelar
            </button>
            <button
              type="submit"
              disabled={saving}
              className="px-5 py-2 rounded-xl bg-navy-900 hover:bg-navy-800 text-white text-xs font-bold"
            >
              {saving ? 'Guardando...' : editingStudent ? 'Guardar Cambios' : 'Registrar Estudiante'}
            </button>
          </div>
        </form>
      </Modal>

      {/* Modal Cambiar de Curso / Paralelo / Jornada (con historial completo) */}
      <Modal
        open={Boolean(transferTarget)}
        onClose={() => !transferSaving && setTransferTarget(null)}
        title="Cambiar Estudiante de Curso / Paralelo / Jornada"
        subtitle="Conserva intacto el historial de asistencias, atrasos, faltas, fugas, justificaciones, actas y DECE"
        size="md"
      >
        {transferTarget && (
          <form onSubmit={handleConfirmTransfer} className="space-y-4 text-xs">
            {transferError && (
              <div className="p-3 rounded-xl bg-rose-50 border border-rose-200 text-rose-700 font-semibold">
                {transferError}
              </div>
            )}
            <div className="p-3.5 rounded-xl bg-slate-50 border border-slate-200 space-y-1">
              <p className="font-extrabold text-navy-900 text-sm">
                {transferTarget.apellidos} {transferTarget.nombres}
              </p>
              <p className="text-slate-600">
                Curso actual: <strong>{transferTarget.grado} &ldquo;{transferTarget.paralelo}&rdquo; ({transferTarget.jornada})</strong>
              </p>
              <p className="text-[11px] text-slate-500">
                Historial que se traslada: <strong>{transferTarget.metricas.totales.asistencias}</strong> asist. ·{' '}
                <strong>{transferTarget.metricas.totales.atrasos}</strong> atrasos ·{' '}
                <strong>{transferTarget.metricas.totales.faltas_injustificadas}</strong> FI ·{' '}
                <strong>{transferTarget.metricas.totales.faltas_justificadas}</strong> FJ ·{' '}
                <strong>{transferTarget.metricas.totales.fugas}</strong> fugas
              </p>
            </div>

            <div>
              <label className="block font-bold text-slate-600 mb-1">Nuevo Curso / Paralelo / Jornada *</label>
              <select
                required
                value={transferCursoId}
                onChange={(e) => setTransferCursoId(e.target.value)}
                className="w-full px-3 py-2.5 rounded-xl border border-slate-300 text-xs font-semibold"
              >
                {cursos.map((c) => (
                  <option key={c.id} value={c.id} disabled={c.id === transferTarget.curso_id}>
                    {formatCursoLabel(c)} {c.id === transferTarget.curso_id ? '(Actual)' : `(${c.total_estudiantes} est.)`}
                  </option>
                ))}
              </select>
            </div>

            <div className="p-3 rounded-xl bg-emerald-50 border border-emerald-200 text-emerald-900 text-[11px] leading-relaxed">
              <strong>Continuidad normativa MINEDEC:</strong> las asignaturas equivalentes del curso nuevo se vinculan automáticamente para que el estudiante conserve exactamente su porcentaje acumulado en la <strong>Regla del 10 %</strong> y aparezca en los reportes y listas del nuevo paralelo sin perder registros previos.
            </div>

            <div className="flex justify-end gap-2 pt-1">
              <button
                type="button"
                disabled={transferSaving}
                onClick={() => setTransferTarget(null)}
                className="px-4 py-2 rounded-xl border border-slate-300 font-bold text-slate-600"
              >
                Cancelar
              </button>
              <button
                type="submit"
                disabled={transferSaving || Number(transferCursoId) === transferTarget.curso_id}
                className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-navy-900 hover:bg-navy-800 text-white font-bold disabled:opacity-50"
              >
                <ArrowLeftRight className="w-3.5 h-3.5" />
                {transferSaving ? 'Trasladando...' : 'Confirmar Cambio de Curso'}
              </button>
            </div>
          </form>
        )}
      </Modal>

      {/* Modal Confirmar Eliminación de Estudiante */}
      <Modal
        open={Boolean(deleteTarget)}
        onClose={() => !deleting && setDeleteTarget(null)}
        title="Confirmar Eliminación de Estudiante"
        subtitle="Acción exclusiva del Administrador · Se sincroniza en Supabase Cloud y todos los dispositivos"
        size="md"
      >
        {deleteTarget && (
          <div className="space-y-4 text-xs">
            {deleteError && (
              <div className="p-3 rounded-xl bg-rose-50 border border-rose-200 text-rose-700 font-semibold">
                {deleteError}
              </div>
            )}
            <div className="p-3.5 rounded-xl bg-rose-50 border border-rose-200 space-y-1">
              <p className="font-extrabold text-rose-900">
                ¿Está seguro de eliminar a {deleteTarget.apellidos} {deleteTarget.nombres}?
              </p>
              <p className="text-rose-800">
                C.I. {deleteTarget.cedula} · {deleteTarget.grado} &ldquo;{deleteTarget.paralelo}&rdquo; ({deleteTarget.jornada})
              </p>
              <p className="text-rose-700 text-[11px]">
                Se eliminará su ficha y su historial asociado de asistencias, justificaciones y fugas en la nube.
              </p>
            </div>
            <div className="flex justify-end gap-2">
              <button
                type="button"
                disabled={deleting}
                onClick={() => setDeleteTarget(null)}
                className="px-4 py-2 rounded-xl border border-slate-300 font-bold text-slate-600"
              >
                Cancelar
              </button>
              <button
                type="button"
                disabled={deleting}
                onClick={handleConfirmDeleteStudent}
                className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-rose-600 hover:bg-rose-700 text-white font-bold disabled:opacity-60"
              >
                <Trash2 className="w-3.5 h-3.5" />
                {deleting ? 'Eliminando...' : 'Sí, Eliminar Estudiante'}
              </button>
            </div>
          </div>
        )}
      </Modal>
    </div>
  );
};
