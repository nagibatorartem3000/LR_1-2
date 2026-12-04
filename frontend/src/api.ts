// Простой клиент API. Все обращения к серверу идут через /api.
export class ApiError extends Error {
  status: number;
  constructor(status: number, message: string) {
    super(message);
    this.status = status;
  }
}

async function request(path: string, options: RequestInit = {}): Promise<any> {
  const res = await fetch('/api' + path, {
    headers: { 'Content-Type': 'application/json' },
    ...options
  });
  let data: any = null;
  try {
    data = await res.json();
  } catch {
    data = null;
  }
  if (!res.ok) {
    const msg = (data && data.detail) ? data.detail : 'Ошибка сервера (код ' + res.status + ')';
    throw new ApiError(res.status, msg);
  }
  return data;
}

export const api = {
  get: (path: string) => request(path),
  post: (path: string, body?: any) =>
    request(path, { method: 'POST', body: JSON.stringify(body || {}) }),
  put: (path: string, body?: any) =>
    request(path, { method: 'PUT', body: JSON.stringify(body || {}) }),
  del: (path: string) => request(path, { method: 'DELETE' }),
  upload: async function (path: string, formData: FormData) {
    const res = await fetch('/api' + path, { method: 'POST', body: formData });
    let data: any = null;
    try { data = await res.json(); } catch { data = null; }
    if (!res.ok) {
      const msg = (data && data.detail) ? data.detail : 'Ошибка при загрузке файла';
      throw new ApiError(res.status, msg);
    }
    return data;
  }
};

export function fmtMoney(v: number | null | undefined): string {
  const n = v || 0;
  return new Intl.NumberFormat('ru-RU', { maximumFractionDigits: 2 }).format(n) + ' ₽';
}

export function fmtDate(s: string | null | undefined): string {
  if (!s) return '';
  const d = new Date(s);
  if (isNaN(d.getTime())) return s;
  return d.toLocaleDateString('ru-RU');
}

export function fmtDateTime(s: string | null | undefined): string {
  if (!s) return '';
  const d = new Date(s);
  if (isNaN(d.getTime())) return s;
  return d.toLocaleString('ru-RU');
}
