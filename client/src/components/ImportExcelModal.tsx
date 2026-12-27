import React, { useState } from 'react';
import { FileSpreadsheet, Upload, Download, CheckCircle2, AlertTriangle } from 'lucide-react';
import { apiFetch, getToken } from '../lib/api';
import { Modal } from './Modal';

interface ImportExcelModalProps {
  open: boolean;
  onClose: () => void;
  onImported: () => void;
}

export const ImportExcelModal: React.FC<ImportExcelModalProps> = ({ open, onClose, onImported }) => {
  const [fileName, setFileName] = useState('');
  const [base64, setBase64] = useState('');
  const [preview, setPreview] = useState<any>(null);
  const [result, setResult] = useState<any>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');

  const plantillaUrl = `/api/importar/plantilla?token=${encodeURIComponent(getToken() || '')}`;

  const resetState = () => {
    setFileName('');
    setBase64('');
    setPreview(null);
    setResult(null);
    setError('');
  };

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setError('');
    setResult(null);
    setPreview(null);
    setFileName(file.name);

    const reader = new FileReader();
    reader.onload = async () => {
      const dataUrl = String(reader.result || '');
      const b64 = dataUrl.includes(',') ? dataUrl.split(',')[1] : dataUrl;
      setBase64(b64);
      setLoading(true);
      try {
        const res = await apiFetch('/api/importar/preview', {
          method: 'POST',
          body: JSON.stringify({ filename: file.name, content_base64: b64 }),
        });
        setPreview(res);
      } catch (err: any) {
        setError(err.message);
      } finally {
        setLoading(false);
      }
    };
    reader.readAsDataURL(file);
  };

  const handleConfirmImport = async () => {
    if (!base64) return;
    setLoading(true);
    setError('');
    try {
      const res = await apiFetch('/api/importar/confirmar', {
        method: 'POST',
        body: JSON.stringify({ filename: fileName, content_base64: base64 }),
      });
      setResult(res);
      onImported();
    } catch (err: any) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  };

  return (
    <Modal
      open={open}
      onClose={() => {
        resetState();
        onClose();
      }}
      size="xl"
      title="Carga Masiva de Estudiantes desde Excel (.xlsx) o CSV"
      subtitle="Optimizado para cargar los ~2.000 estudiantes de la Unidad Educativa Fiscal Portoviejo (Matutina y Vespertina)"
    >
      <div className="space-y-4 text-xs">
        <div className="bg-navy-50 border border-navy-200 rounded-xl p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div>
            <p className="font-extrabold text-navy-900">Paso 1: Descarga la plantilla oficial UEFP (.xlsx)</p>
            <p className="text-slate-600 mt-0.5">
              Soporta EGB, BGU Ciencias, Bachillerato Internacional y Bachillerato Técnico (solo jornadas <strong>Matutina</strong> y <strong>Vespertina</strong>). Crea cursos nuevos automáticamente y evita cédulas duplicadas.
            </p>
          </div>
          <a
            href={plantillaUrl}
            className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white font-bold shrink-0"
          >
            <Download className="w-4 h-4" /> Plantilla Excel (.xlsx)
          </a>
        </div>

        {/* Selector de archivo */}
        <label className="block border-2 border-dashed border-slate-300 hover:border-navy-500 rounded-2xl p-6 text-center cursor-pointer bg-slate-50/70 transition">
          <input
            type="file"
            accept=".xlsx,.csv"
            onChange={handleFileChange}
            className="hidden"
          />
          <FileSpreadsheet className="w-9 h-9 text-navy-700 mx-auto mb-2" />
          <p className="text-sm font-extrabold text-navy-900">
            {fileName ? `Archivo seleccionado: ${fileName}` : 'Paso 2: Haz clic aquí para seleccionar tu archivo Excel (.xlsx) o CSV'}
          </p>
          <p className="text-slate-500 mt-1">
            Capacidad comprobada para 2.000+ estudiantes en una sola importación atómica.
          </p>
        </label>

        {loading && (
          <div className="p-4 rounded-xl bg-sky-50 border border-sky-200 text-sky-900 font-bold text-center">
            Procesando y validando registros...
          </div>
        )}

        {error && (
          <div className="p-3.5 rounded-xl bg-rose-50 border border-rose-200 text-rose-800 font-semibold flex items-center gap-2">
            <AlertTriangle className="w-4 h-4 shrink-0" /> {error}
          </div>
        )}

        {result && (
          <div className="p-4 rounded-xl bg-emerald-50 border border-emerald-300 text-emerald-950 space-y-1">
            <p className="text-sm font-extrabold flex items-center gap-2">
              <CheckCircle2 className="w-5 h-5 text-emerald-600" />
              ¡Importación completada en {result.duracion_ms} ms!
            </p>
            <p>
              <strong>{result.importados}</strong> estudiantes procesados ({result.nuevos} nuevos, {result.actualizaciones} actualizados) ·{' '}
              <strong>{result.cursos_creados}</strong> curso(s)/paralelo(s) nuevo(s) creado(s) con malla MINEDUC.
            </p>
          </div>
        )}

        {preview && !result && (
          <div className="space-y-3">
            <div className="grid grid-cols-2 sm:grid-cols-5 gap-2.5">
              <div className="bg-white border border-slate-200 rounded-xl p-3 text-center">
                <p className="text-[10px] uppercase font-bold text-slate-500">Total Filas</p>
                <p className="text-lg font-extrabold text-navy-900 tabular-nums">{preview.total_filas}</p>
              </div>
              <div className="bg-emerald-50 border border-emerald-200 rounded-xl p-3 text-center">
                <p className="text-[10px] uppercase font-bold text-emerald-700">Nuevos</p>
                <p className="text-lg font-extrabold text-emerald-700 tabular-nums">{preview.nuevos}</p>
              </div>
              <div className="bg-sky-50 border border-sky-200 rounded-xl p-3 text-center">
                <p className="text-[10px] uppercase font-bold text-sky-700">Actualizarán</p>
                <p className="text-lg font-extrabold text-sky-700 tabular-nums">{preview.actualizaciones}</p>
              </div>
              <div className="bg-purple-50 border border-purple-200 rounded-xl p-3 text-center">
                <p className="text-[10px] uppercase font-bold text-purple-700">Cursos Nuevos</p>
                <p className="text-lg font-extrabold text-purple-800 tabular-nums">
                  {preview.cursos_nuevos_a_crear.length}
                </p>
              </div>
              <div className="bg-rose-50 border border-rose-200 rounded-xl p-3 text-center">
                <p className="text-[10px] uppercase font-bold text-rose-700">Con Errores</p>
                <p className="text-lg font-extrabold text-rose-700 tabular-nums">{preview.con_errores}</p>
              </div>
            </div>

            {preview.cursos_nuevos_a_crear.length > 0 && (
              <div className="bg-purple-50 border border-purple-200 rounded-xl p-3 text-purple-950">
                <strong>Cursos nuevos que se crearán automáticamente:</strong>{' '}
                {preview.cursos_nuevos_a_crear.slice(0, 8).join(', ')}
                {preview.cursos_nuevos_a_crear.length > 8 && ` y ${preview.cursos_nuevos_a_crear.length - 8} más`}
              </div>
            )}

            {preview.errores.length > 0 && (
              <div className="bg-rose-50 border border-rose-200 rounded-xl p-3 max-h-36 overflow-y-auto space-y-1">
                <p className="font-extrabold text-rose-900">Filas omitidas por validación ({preview.con_errores}):</p>
                {preview.errores.map((e: any, i: number) => (
                  <p key={i} className="text-rose-800">
                    Fila {e.fila} ({e.cedula || 'sin cédula'}): {e.errores.join('; ')}
                  </p>
                ))}
              </div>
            )}

            {preview.muestra.length > 0 && (
              <div className="border border-slate-200 rounded-xl overflow-x-auto max-h-52">
                <table className="w-full text-[11px]">
                  <thead className="bg-slate-50 text-slate-600 uppercase text-[10px] sticky top-0">
                    <tr>
                      <th className="px-2.5 py-2 text-left">Acción</th>
                      <th className="px-2.5 py-2 text-left">Cédula</th>
                      <th className="px-2.5 py-2 text-left">Estudiante</th>
                      <th className="px-2.5 py-2 text-left">Curso / Especialidad</th>
                      <th className="px-2.5 py-2 text-left">Jornada</th>
                      <th className="px-2.5 py-2 text-left">Representante</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {preview.muestra.map((r: any, idx: number) => (
                      <tr key={idx}>
                        <td className="px-2.5 py-1.5 font-bold text-emerald-700">{r.accion}</td>
                        <td className="px-2.5 py-1.5 font-mono">{r.cedula}</td>
                        <td className="px-2.5 py-1.5 font-semibold">{r.apellidos} {r.nombres}</td>
                        <td className="px-2.5 py-1.5">{r.grado} {r.especialidad} &ldquo;{r.paralelo}&rdquo;</td>
                        <td className="px-2.5 py-1.5">{r.jornada}</td>
                        <td className="px-2.5 py-1.5">{r.representante_nombre} ({r.representante_telefono})</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}

            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={resetState}
                className="px-4 py-2 rounded-xl border border-slate-300 font-bold text-slate-600"
              >
                Elegir otro archivo
              </button>
              <button
                type="button"
                disabled={loading || preview.validas === 0}
                onClick={handleConfirmImport}
                className="inline-flex items-center gap-2 px-5 py-2 rounded-xl bg-navy-900 hover:bg-navy-800 text-white font-bold disabled:opacity-50"
              >
                <Upload className="w-4 h-4" />
                Confirmar Carga de {preview.validas} Estudiante(s)
              </button>
            </div>
          </div>
        )}
      </div>
    </Modal>
  );
};
