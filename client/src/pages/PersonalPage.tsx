import React, { useEffect, useState } from 'react';
import {
  UserPlus,
  Search,
  Edit3,
  History,
  Users,
  ShieldCheck,
  CheckCircle2,
  ClipboardCheck,
  ShieldAlert,
  FileCheck2,
  Trash2,
} from 'lucide-react';
import { apiFetch } from '../lib/api';
import { RolUsuario, User } from '../types';
import { ROL_LABELS } from '../lib/format';
import { Modal } from '../components/Modal';
import { StatusPill } from '../components/Badge';

interface PersonalPageProps {
  user: User;
}

const ROLES_LIST: RolUsuario[] = [
  'ADMINISTRADOR',
  'RECTOR',
  'VICERRECTOR',
  'INSPECTOR_GENERAL',
  'SUBINSPECTOR_GENERAL',
  'INSPECTOR',
  'DECE',
  'DOCENTE_TUTOR',
  'DOCENTE',
];

const ROLE_RANK: Record<string, number> = {
  ADMINISTRADOR: 0,
  RECTOR: 1,
  VICERRECTOR: 2,
  INSPECTOR_GENERAL: 3,
  SUBINSPECTOR_GENERAL: 4,
  INSPECTOR: 5,
  DECE: 6,
  DOCENTE_TUTOR: 7,
  DOCENTE: 8,
};

const JORNADA_RANK: Record<string, number> = {
  Ambas: 0,
  Matutina: 1,
  Vespertina: 2,
};

const HIERARCHY_GROUPS: { id: string; titulo: string; roles: RolUsuario[] }[] = [
  {
    id: 'directivos',
    titulo: '1. Administración y Autoridades Directivas',
    roles: ['ADMINISTRADOR', 'RECTOR', 'VICERRECTOR'],
  },
  {
    id: 'inspeccion',
    titulo: '2. Inspección General e Inspectores de Curso',
    roles: ['INSPECTOR_GENERAL', 'SUBINSPECTOR_GENERAL', 'INSPECTOR'],
  },
  {
    id: 'dece',
    titulo: '3. Departamento de Consejería Estudiantil (DECE)',
    roles: ['DECE'],
  },
  {
    id: 'docentes',
    titulo: '4. Planta Docente (Tutores y Asignaturas)',
    roles: ['DOCENTE_TUTOR', 'DOCENTE'],
  },
];

function sortByHierarchy(list: any[]) {
  return [...list].sort((a, b) => {
    const rDiff = (ROLE_RANK[a.rol] ?? 99) - (ROLE_RANK[b.rol] ?? 99);
    if (rDiff !== 0) return rDiff;
    const jDiff = (JORNADA_RANK[a.jornada_asignada || 'Ambas'] ?? 3) - (JORNADA_RANK[b.jornada_asignada || 'Ambas'] ?? 3);
    if (jDiff !== 0) return jDiff;
    return String(a.nombre || '').localeCompare(String(b.nombre || ''), 'es');
  });
}

export const PersonalPage: React.FC<PersonalPageProps> = ({ user }) => {
  const [tab, setTab] = useState<'directorio' | 'bitacora'>('directorio');
  const [usuarios, setUsuarios] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [q, setQ] = useState('');
  const [filtroRol, setFiltroRol] = useState('TODOS');
  const [filtroJornada, setFiltroJornada] = useState('TODAS');

  // Bitácora de Responsables
  const [eventos, setEventos] = useState<any[]>([]);
  const [loadingAudit, setLoadingAudit] = useState(false);
  const [auditUserId, setAuditUserId] = useState('');
  const [auditTipo, setAuditTipo] = useState('TODOS');

  // Modal Crear / Editar
  const [showModal, setShowModal] = useState(false);
  const [editing, setEditing] = useState<any | null>(null);
  const [form, setForm] = useState({
    nombre: '',
    cedula: '',
    email: '',
    rol: 'INSPECTOR' as RolUsuario,
    cargo: 'Inspector de Curso — Sección Matutina',
    jornada_asignada: 'Matutina',
    telefono: '',
    password: '',
    activo: true,
  });
  const [formError, setFormError] = useState('');
  const [saving, setSaving] = useState(false);
  const [toast, setToast] = useState('');
  const [deleteTarget, setDeleteTarget] = useState<any | null>(null);
  const [deleting, setDeleting] = useState(false);
  const [deleteError, setDeleteError] = useState('');

  const canManage = user.rol === 'ADMINISTRADOR';

  const loadUsuarios = async () => {
    setLoading(true);
    try {
      const usp = new URLSearchParams({ incluir_inactivos: '1' });
      if (q.trim()) usp.set('q', q.trim());
      if (filtroRol !== 'TODOS') usp.set('rol', filtroRol);
      if (filtroJornada !== 'TODAS') usp.set('jornada', filtroJornada);
      const res = await apiFetch<{ usuarios: any[] }>(`/api/auth/usuarios?${usp.toString()}`);
      setUsuarios(sortByHierarchy(res.usuarios));
    } finally {
      setLoading(false);
    }
  };

  const loadAuditoria = async () => {
    setLoadingAudit(true);
    try {
      const usp = new URLSearchParams({ tipo: auditTipo });
      if (auditUserId) usp.set('usuario_id', auditUserId);
      const res = await apiFetch<{ eventos: any[] }>(`/api/auth/auditoria?${usp.toString()}`);
      setEventos(res.eventos);
    } finally {
      setLoadingAudit(false);
    }
  };

  useEffect(() => {
    const t = setTimeout(loadUsuarios, 160);
    return () => clearTimeout(t);
  }, [q, filtroRol, filtroJornada]);

  useEffect(() => {
    if (tab === 'bitacora') loadAuditoria();
  }, [tab, auditUserId, auditTipo]);

  const openCreate = () => {
    setEditing(null);
    setFormError('');
    setForm({
      nombre: '',
      cedula: '',
      email: '',
      rol: 'INSPECTOR',
      cargo: 'Inspector de Curso — Sección Matutina',
      jornada_asignada: 'Matutina',
      telefono: '',
      password: '',
      activo: true,
    });
    setShowModal(true);
  };

  const openEdit = (u: any) => {
    setEditing(u);
    setFormError('');
    setForm({
      nombre: u.nombre,
      cedula: u.cedula,
      email: u.email,
      rol: u.rol,
      cargo: u.cargo,
      jornada_asignada: u.jornada_asignada || 'Ambas',
      telefono: u.telefono || '',
      password: '',
      activo: u.activo === 1,
    });
    setShowModal(true);
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setFormError('');
    setSaving(true);
    try {
      if (editing) {
        await apiFetch(`/api/auth/usuarios/${editing.id}`, {
          method: 'PUT',
          body: JSON.stringify(form),
        });
        setToast(`Acceso de ${form.nombre} actualizado correctamente.`);
      } else {
        await apiFetch('/api/auth/usuarios', {
          method: 'POST',
          body: JSON.stringify(form),
        });
        setToast(`Nuevo acceso creado para ${form.nombre}. Ya puede ingresar con su correo o cédula.`);
      }
      setShowModal(false);
      await loadUsuarios();
    } catch (err: any) {
      setFormError(err.message);
    } finally {
      setSaving(false);
    }
  };

  const handleConfirmDelete = async () => {
    if (!deleteTarget) return;
    setDeleting(true);
    setDeleteError('');
    try {
      await apiFetch(`/api/auth/usuarios/${deleteTarget.id}`, { method: 'DELETE' });
      const deletedName = deleteTarget.nombre;
      setUsuarios((prev) => prev.filter((item) => item.id !== deleteTarget.id));
      setDeleteTarget(null);
      setToast(`Cuenta de ${deletedName} eliminada y sincronizada en la nube.`);
      await loadUsuarios();
    } catch (err: any) {
      setDeleteError(err.message || 'No se pudo eliminar la cuenta.');
    } finally {
      setDeleting(false);
    }
  };

  const roleTone = (rol: RolUsuario) => {
    if (rol === 'ADMINISTRADOR') return 'orange';
    if (rol === 'RECTOR' || rol === 'VICERRECTOR') return 'amber';
    if (rol === 'INSPECTOR_GENERAL' || rol === 'SUBINSPECTOR_GENERAL') return 'sky';
    if (rol === 'INSPECTOR') return 'purple';
    if (rol === 'DECE') return 'rose';
    return 'emerald';
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h2 className="text-2xl font-extrabold text-navy-900 tracking-tight">
            Personal Institucional, Accesos y Bitácora de Responsables
          </h2>
          <p className="text-sm text-slate-500">
            Gestión de cuentas para Rectorado, Vicerrectores (Matutina y Vespertina), Inspector General, Subinspector General, Inspectores, Docentes Tutores, Docentes y Personal DECE
          </p>
        </div>
        {canManage ? (
          <button
            onClick={openCreate}
            className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-navy-900 hover:bg-navy-800 text-white text-xs font-bold shadow-sm self-start"
          >
            <UserPlus className="w-4 h-4" />
            Registrar Autoridad / Docente / DECE
          </button>
        ) : (
          <span className="text-[11px] font-semibold text-slate-500 bg-slate-100 border border-slate-200 px-3 py-1.5 rounded-xl self-start">
            Creación y edición de personal exclusiva del Administrador
          </span>
        )}
      </div>

      {toast && (
        <div className="p-3.5 rounded-xl bg-emerald-50 border border-emerald-200 text-xs font-bold text-emerald-900 flex items-center justify-between">
          <span className="flex items-center gap-2">
            <CheckCircle2 className="w-4 h-4" /> {toast}
          </span>
          <button onClick={() => setToast('')} className="underline text-emerald-700">
            Cerrar
          </button>
        </div>
      )}

      {/* Pestañas */}
      <div className="flex flex-wrap gap-2 border-b border-slate-200 pb-2">
        <button
          onClick={() => setTab('directorio')}
          className={`inline-flex items-center gap-2 px-4 py-2 rounded-xl text-xs font-bold transition ${
            tab === 'directorio'
              ? 'bg-navy-900 text-white'
              : 'bg-white border border-slate-200 text-slate-600 hover:bg-slate-50'
          }`}
        >
          <Users className="w-4 h-4" /> Directorio de Personal y Accesos ({usuarios.length})
        </button>
        <button
          onClick={() => setTab('bitacora')}
          className={`inline-flex items-center gap-2 px-4 py-2 rounded-xl text-xs font-bold transition ${
            tab === 'bitacora'
              ? 'bg-navy-900 text-white'
              : 'bg-white border border-slate-200 text-slate-600 hover:bg-slate-50'
          }`}
        >
          <History className="w-4 h-4" /> Bitácora de Responsables (Quién registró cada novedad)
        </button>
      </div>

      {tab === 'directorio' ? (
        <>
          <div className="bg-white rounded-2xl border border-slate-200 p-4 shadow-sm grid sm:grid-cols-3 gap-3">
            <div className="relative">
              <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                value={q}
                onChange={(e) => setQ(e.target.value)}
                placeholder="Buscar nombre, cédula, correo o cargo..."
                className="w-full pl-9 pr-3 py-2 rounded-xl border border-slate-300 text-xs"
              />
            </div>
            <select
              value={filtroRol}
              onChange={(e) => setFiltroRol(e.target.value)}
              className="px-3 py-2 rounded-xl border border-slate-300 text-xs font-semibold"
            >
              <option value="TODOS">Todos los roles</option>
              {ROLES_LIST.map((r) => (
                <option key={r} value={r}>
                  {ROL_LABELS[r]}
                </option>
              ))}
            </select>
            <select
              value={filtroJornada}
              onChange={(e) => setFiltroJornada(e.target.value)}
              className="px-3 py-2 rounded-xl border border-slate-300 text-xs font-semibold"
            >
              <option value="TODAS">Matutina y Vespertina</option>
              <option value="Matutina">Jornada Matutina</option>
              <option value="Vespertina">Jornada Vespertina</option>
            </select>
          </div>

          {loading ? (
            <div className="bg-white rounded-2xl border border-slate-200 p-10 text-center text-sm text-slate-500">
              Cargando directorio institucional...
            </div>
          ) : usuarios.length === 0 ? (
            <div className="bg-white rounded-2xl border border-slate-200 p-10 text-center text-sm text-slate-500">
              No se encontró personal con los filtros seleccionados.
            </div>
          ) : (
            <div className="space-y-5">
              {HIERARCHY_GROUPS.map((group) => {
                const members = sortByHierarchy(usuarios.filter((u) => group.roles.includes(u.rol)));
                if (members.length === 0) return null;
                return (
                  <div key={group.id} className="space-y-2.5">
                    <div className="flex items-center justify-between px-1">
                      <h3 className="text-xs font-extrabold uppercase tracking-wider text-navy-900">
                        {group.titulo}
                      </h3>
                      <span className="text-[11px] font-bold px-2.5 py-0.5 rounded-full bg-navy-50 text-navy-900 border border-navy-200 tabular-nums">
                        {members.length}
                      </span>
                    </div>
                    <div className="grid md:grid-cols-2 gap-3.5">
                      {members.map((u) => (
                        <div
                          key={u.id}
                          className={`bg-white rounded-2xl border p-5 shadow-sm transition ${
                            u.activo ? 'border-slate-200' : 'border-rose-200 opacity-70'
                          }`}
                        >
                          <div className="flex items-start justify-between gap-3">
                            <div className="min-w-0">
                              <div className="flex flex-wrap items-center gap-1.5 mb-1.5">
                                <StatusPill label={ROL_LABELS[u.rol as RolUsuario] || u.rol} tone={roleTone(u.rol)} />
                                <StatusPill label={`Jornada: ${u.jornada_asignada || 'Ambas'}`} tone="slate" />
                                {!u.activo && <StatusPill label="INACTIVO" tone="rose" />}
                              </div>
                              <h3 className="text-sm font-extrabold text-navy-900 truncate">{u.nombre}</h3>
                              <p className="text-xs font-semibold text-slate-700">{u.cargo}</p>
                              <p className="text-[11px] text-slate-500 font-mono mt-1">
                                C.I. {u.cedula} · {u.email} {u.telefono ? `· ${u.telefono}` : ''}
                              </p>
                            </div>

                            <div className="flex flex-col gap-1.5 shrink-0">
                              {canManage && (
                                <button
                                  onClick={() => openEdit(u)}
                                  className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-slate-100 hover:bg-slate-200 text-slate-700 text-[11px] font-bold"
                                >
                                  <Edit3 className="w-3.5 h-3.5" /> Editar
                                </button>
                              )}
                              <button
                                onClick={() => {
                                  setAuditUserId(String(u.id));
                                  setTab('bitacora');
                                }}
                                className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-navy-50 hover:bg-navy-100 text-navy-900 border border-navy-200 text-[11px] font-bold"
                              >
                                <History className="w-3.5 h-3.5" /> Actividad
                              </button>
                              {canManage && u.rol !== 'ADMINISTRADOR' && u.id !== user.id && (
                                <button
                                  type="button"
                                  onClick={() => {
                                    setDeleteError('');
                                    setDeleteTarget(u);
                                  }}
                                  className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-rose-50 hover:bg-rose-100 text-rose-700 border border-rose-200 text-[11px] font-bold"
                                >
                                  <Trash2 className="w-3.5 h-3.5" /> Eliminar
                                </button>
                              )}
                            </div>
                          </div>

                          {/* Contadores de responsabilidad */}
                          <div className="mt-3.5 pt-3 border-t border-slate-100 grid grid-cols-3 gap-2 text-center text-[11px]">
                            <div className="bg-emerald-50/70 rounded-lg py-1.5 px-2">
                              <p className="font-extrabold text-emerald-800 tabular-nums">{u.sesiones_asistencia_tomadas || 0}</p>
                              <p className="text-emerald-700 text-[10px]">Asistencias</p>
                            </div>
                            <div className="bg-sky-50/70 rounded-lg py-1.5 px-2">
                              <p className="font-extrabold text-sky-800 tabular-nums">
                                {(u.justificaciones_resueltas || 0) + (u.justificaciones_ingresadas || 0)}
                              </p>
                              <p className="text-sky-700 text-[10px]">Justificaciones</p>
                            </div>
                            <div className="bg-purple-50/70 rounded-lg py-1.5 px-2">
                              <p className="font-extrabold text-purple-800 tabular-nums">{u.fugas_reportadas || 0}</p>
                              <p className="text-purple-700 text-[10px]">Fugas report.</p>
                            </div>
                          </div>
                        </div>
                      ))}
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </>
      ) : (
        <div className="space-y-4">
          <div className="bg-white rounded-2xl border border-slate-200 p-4 shadow-sm flex flex-wrap items-center gap-3">
            <select
              value={auditUserId}
              onChange={(e) => setAuditUserId(e.target.value)}
              className="px-3 py-2 rounded-xl border border-slate-300 text-xs font-semibold min-w-[240px]"
            >
              <option value="">Todos los responsables ({usuarios.length})</option>
              {usuarios.map((u) => (
                <option key={u.id} value={u.id}>
                  {u.nombre} ({ROL_LABELS[u.rol as RolUsuario] || u.rol})
                </option>
              ))}
            </select>
            <select
              value={auditTipo}
              onChange={(e) => setAuditTipo(e.target.value)}
              className="px-3 py-2 rounded-xl border border-slate-300 text-xs font-semibold"
            >
              <option value="TODOS">Todas las acciones</option>
              <option value="ASISTENCIA">Tomas de Asistencia</option>
              <option value="JUSTIFICACION">Justificaciones (Ingreso / Resolución)</option>
              <option value="FUGA">Reportes y Notificaciones de Fuga</option>
              <option value="SEGUIMIENTO">Actas de Compromiso</option>
            </select>
          </div>

          <div className="bg-white rounded-2xl border border-slate-200 shadow-sm overflow-hidden">
            {loadingAudit ? (
              <div className="p-10 text-center text-sm text-slate-500">Cargando bitácora de responsables...</div>
            ) : eventos.length === 0 ? (
              <div className="p-10 text-center text-sm text-slate-500">
                No existen registros para los filtros seleccionados.
              </div>
            ) : (
              <div className="divide-y divide-slate-100">
                {eventos.map((ev, i) => (
                  <div key={i} className="px-5 py-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-2 hover:bg-slate-50">
                    <div className="flex items-start gap-3">
                      <div
                        className={`p-2 rounded-xl shrink-0 mt-0.5 ${
                          ev.tipo === 'FUGA'
                            ? 'bg-purple-100 text-purple-700'
                            : ev.tipo === 'JUSTIFICACION'
                            ? 'bg-sky-100 text-sky-700'
                            : ev.tipo === 'ASISTENCIA'
                            ? 'bg-emerald-100 text-emerald-700'
                            : 'bg-amber-100 text-amber-800'
                        }`}
                      >
                        {ev.tipo === 'FUGA' ? (
                          <ShieldAlert className="w-4 h-4" />
                        ) : ev.tipo === 'JUSTIFICACION' ? (
                          <FileCheck2 className="w-4 h-4" />
                        ) : (
                          <ClipboardCheck className="w-4 h-4" />
                        )}
                      </div>
                      <div>
                        <p className="text-xs font-extrabold text-navy-900">{ev.titulo}</p>
                        <p className="text-xs text-slate-600 mt-0.5">{ev.detalle}</p>
                        <p className="text-[11px] font-bold text-navy-700 mt-1 flex items-center gap-1">
                          <ShieldCheck className="w-3.5 h-3.5 text-emerald-600" />
                          Responsable: {ev.responsable_nombre}{' '}
                          {ev.responsable_cargo ? `· ${ev.responsable_cargo}` : ''}
                        </p>
                      </div>
                    </div>
                    <span className="text-[11px] font-mono font-semibold text-slate-500 shrink-0">
                      {ev.fecha_hora}
                    </span>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      )}

      {/* Modal Crear / Editar Personal */}
      <Modal
        open={showModal}
        onClose={() => setShowModal(false)}
        title={editing ? `Editar Acceso — ${editing.nombre}` : 'Registrar Autoridad, Vicerrector, Inspector, Docente o DECE'}
        subtitle="El personal podrá ingresar desde su teléfono o PC usando su correo institucional o número de cédula"
      >
        <form onSubmit={handleSave} className="space-y-3.5 text-xs">
          {formError && (
            <div className="p-3 rounded-xl bg-rose-50 border border-rose-200 text-rose-700 font-semibold">
              {formError}
            </div>
          )}
          <div className="flex flex-wrap items-center gap-2 p-2.5 rounded-xl bg-slate-50 border border-slate-200">
            <span className="text-[11px] font-bold text-slate-500">Vista previa de etiquetas:</span>
            <StatusPill label={ROL_LABELS[form.rol]} tone={roleTone(form.rol)} />
            <StatusPill label={`Jornada: ${form.jornada_asignada}`} tone="slate" />
          </div>
          <div className="grid sm:grid-cols-2 gap-3">
            <div className="sm:col-span-2">
              <label className="block font-bold text-slate-600 mb-1">Nombres y Apellidos (con título) *</label>
              <input
                required
                value={form.nombre}
                onChange={(e) => setForm({ ...form, nombre: e.target.value })}
                placeholder="Ej. Lcdo. Juan Carlos Mera Loor"
                className="w-full px-3 py-2 rounded-xl border border-slate-300"
              />
            </div>
            <div>
              <label className="block font-bold text-slate-600 mb-1">Número de Cédula (sirve para ingreso) *</label>
              <input
                required
                value={form.cedula}
                onChange={(e) => setForm({ ...form, cedula: e.target.value })}
                placeholder="13xxxxxxxx"
                className="w-full px-3 py-2 rounded-xl border border-slate-300 font-mono"
              />
            </div>
            <div>
              <label className="block font-bold text-slate-600 mb-1">Correo Institucional *</label>
              <input
                type="email"
                required
                value={form.email}
                onChange={(e) => setForm({ ...form, email: e.target.value })}
                placeholder="nombre.apellido@uefp.edu.ec"
                className="w-full px-3 py-2 rounded-xl border border-slate-300"
              />
            </div>
            <div>
              <label className="block font-bold text-slate-600 mb-1">Rol en el Sistema (define la etiqueta) *</label>
              <select
                value={form.rol}
                onChange={(e) => {
                  const newRol = e.target.value as RolUsuario;
                  const defaultCargo =
                    newRol === 'VICERRECTOR'
                      ? `Vicerrector/a — Jornada ${form.jornada_asignada === 'Ambas' ? 'Matutina' : form.jornada_asignada}`
                      : newRol === 'DECE'
                      ? `Analista DECE — Jornada ${form.jornada_asignada}`
                      : ROL_LABELS[newRol];
                  const prevWasGeneric =
                    !form.cargo.trim() ||
                    Object.values(ROL_LABELS).includes(form.cargo.trim()) ||
                    form.cargo.startsWith('Inspector de Curso');
                  setForm({
                    ...form,
                    rol: newRol,
                    cargo: !editing || prevWasGeneric ? defaultCargo : form.cargo,
                  });
                }}
                className="w-full px-3 py-2 rounded-xl border border-slate-300 font-semibold"
              >
                {ROLES_LIST.map((r) => (
                  <option key={r} value={r}>
                    {ROL_LABELS[r]}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block font-bold text-slate-600 mb-1">Jornada Asignada *</label>
              <select
                value={form.jornada_asignada}
                onChange={(e) => {
                  const nextJ = e.target.value;
                  setForm({
                    ...form,
                    jornada_asignada: nextJ,
                    cargo:
                      !editing && form.rol === 'VICERRECTOR'
                        ? `Vicerrector/a — Jornada ${nextJ}`
                        : form.cargo,
                  });
                }}
                className="w-full px-3 py-2 rounded-xl border border-slate-300 font-semibold"
              >
                <option value="Matutina">Jornada Matutina</option>
                <option value="Vespertina">Jornada Vespertina</option>
                <option value="Ambas">Ambas Jornadas (Matutina y Vespertina)</option>
              </select>
            </div>
            {form.rol === 'VICERRECTOR' && (
              <div className="sm:col-span-2 p-2.5 rounded-xl bg-amber-50 border border-amber-200 text-[11px] text-amber-900">
                <strong>2 Vicerrectores:</strong> puede crear una cuenta con Jornada <strong>Matutina</strong> y otra con Jornada <strong>Vespertina</strong>; cada una se sincronizará en su campo correspondiente de Configuración.
              </div>
            )}
            {form.rol === 'DECE' && (
              <div className="sm:col-span-2 p-2.5 rounded-xl bg-rose-50 border border-rose-200 text-[11px] text-rose-900">
                <strong>Equipo DECE (Art. 171 LOEI):</strong> puede registrar al Coordinador/a DECE y a todos los analistas/psicólogos DECE de Matutina y Vespertina para seguimiento de inasistencias recurrentes, fugas y riesgo del 10 %.
              </div>
            )}
            <div className="sm:col-span-2">
              <label className="block font-bold text-slate-600 mb-1">Cargo / Sección que aparecerá como Responsable *</label>
              <input
                required
                value={form.cargo}
                onChange={(e) => setForm({ ...form, cargo: e.target.value })}
                placeholder="Ej. Inspector de 1.º y 2.º BGU Matutina / Docente de Matemática"
                className="w-full px-3 py-2 rounded-xl border border-slate-300"
              />
            </div>
            <div>
              <label className="block font-bold text-slate-600 mb-1">Teléfono / WhatsApp</label>
              <input
                value={form.telefono}
                onChange={(e) => setForm({ ...form, telefono: e.target.value })}
                placeholder="09xxxxxxxx"
                className="w-full px-3 py-2 rounded-xl border border-slate-300"
              />
            </div>
            <div>
              <label className="block font-bold text-slate-600 mb-1">
                {editing ? 'Nueva Contraseña (dejar vacío para mantener)' : 'Contraseña Inicial (mín. 4 caracteres) *'}
              </label>
              <input
                type="password"
                required={!editing}
                minLength={editing ? undefined : 4}
                value={form.password}
                onChange={(e) => setForm({ ...form, password: e.target.value })}
                placeholder="••••••••"
                className="w-full px-3 py-2 rounded-xl border border-slate-300"
              />
            </div>
            {editing && (
              <div className="sm:col-span-2">
                <label className="inline-flex items-center gap-2 font-bold text-slate-700 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={form.activo}
                    onChange={(e) => setForm({ ...form, activo: e.target.checked })}
                  />
                  Cuenta activa (puede iniciar sesión y registrar asistencia)
                </label>
              </div>
            )}
          </div>

          <div className="flex justify-end gap-2 pt-2">
            <button type="button" onClick={() => setShowModal(false)} className="px-4 py-2 rounded-xl border border-slate-300 font-bold">
              Cancelar
            </button>
            <button type="submit" disabled={saving} className="px-5 py-2 rounded-xl bg-navy-900 hover:bg-navy-800 text-white font-bold">
              {saving ? 'Guardando...' : editing ? 'Guardar Cambios' : 'Crear Acceso Institucional'}
            </button>
          </div>
        </form>
      </Modal>

      {/* Modal Confirmar Eliminación de Personal */}
      <Modal
        open={Boolean(deleteTarget)}
        onClose={() => !deleting && setDeleteTarget(null)}
        title="Confirmar Eliminación de Personal"
        subtitle="Esta acción elimina la cuenta del sistema local y de Supabase Cloud"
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
                ¿Está seguro de eliminar a {deleteTarget.nombre}?
              </p>
              <p className="text-rose-800">
                Rol: <strong>{ROL_LABELS[deleteTarget.rol as RolUsuario] || deleteTarget.rol}</strong> · Cargo: {deleteTarget.cargo} · C.I. {deleteTarget.cedula}
              </p>
              <p className="text-rose-700 text-[11px]">
                Los registros históricos de asistencia de los estudiantes se conservan intactos.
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
                onClick={handleConfirmDelete}
                className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-rose-600 hover:bg-rose-700 text-white font-bold disabled:opacity-60"
              >
                <Trash2 className="w-3.5 h-3.5" />
                {deleting ? 'Eliminando...' : 'Sí, Eliminar Cuenta'}
              </button>
            </div>
          </div>
        )}
      </Modal>
    </div>
  );
};
