const TOKEN_KEY = 'uefp_siga_token';

export function getToken(): string | null {
  return localStorage.getItem(TOKEN_KEY);
}

export function setToken(token: string | null) {
  if (token) localStorage.setItem(TOKEN_KEY, token);
  else localStorage.removeItem(TOKEN_KEY);
}

export class ApiError extends Error {
  status: number;
  constructor(message: string, status: number) {
    super(message);
    this.status = status;
  }
}

export async function apiFetch<T = any>(
  path: string,
  options: RequestInit = {}
): Promise<T> {
  const token = getToken();
  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
    ...(options.headers as Record<string, string> | undefined),
  };
  if (token) {
    headers.Authorization = `Bearer ${token}`;
  }

  const res = await fetch(path, {
    cache: 'no-store',
    ...options,
    headers,
  });

  if (res.status === 401 && !path.includes('/auth/login')) {
    setToken(null);
    window.dispatchEvent(new CustomEvent('uefp:unauthorized'));
  }

  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    throw new ApiError(data.error || 'Ocurrió un error al comunicarse con el servidor.', res.status);
  }
  return data as T;
}

export function getCsvDownloadUrl(params: Record<string, string | number | undefined>) {
  const token = getToken();
  const usp = new URLSearchParams();
  if (token) usp.set('token', token);
  for (const [k, v] of Object.entries(params)) {
    if (v !== undefined && v !== '' && v !== 'TODOS') {
      usp.set(k, String(v));
    }
  }
  return `/api/reportes/export-csv?${usp.toString()}`;
}

export async function downloadStudentDossierPdf(estudianteId: number, fallbackName = 'Expediente_Estudiante.pdf') {
  const token = getToken();
  const res = await fetch(`/api/estudiantes/${estudianteId}/expediente.pdf`, {
    method: 'GET',
    cache: 'no-store',
    headers: token ? { Authorization: `Bearer ${token}` } : {},
  });
  if (!res.ok) {
    const err = await res.json().catch(() => ({}));
    throw new ApiError(err.error || 'No se pudo generar el expediente PDF.', res.status);
  }
  const blob = await res.blob();
  const disp = res.headers.get('Content-Disposition') || '';
  const match = disp.match(/filename="?([^"]+)"?/i);
  const filename = match?.[1] || fallbackName;
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 4000);
}
