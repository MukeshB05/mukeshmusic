import type { AdminStatus, FestivalConfig } from '../types';
import { sanitizeFestCfg } from './festivals';

export interface ApiResult<T = Record<string, unknown>> {
  ok: boolean;
  status: number;
  data: T;
}

export async function adminRequest<T = Record<string, unknown>>(
  url: string,
  token: string,
  opts: RequestInit = {}
): Promise<ApiResult<T>> {
  const headers: Record<string, string> = {
    Accept: 'application/json',
    ...((opts.headers as Record<string, string>) || {}),
  };
  if (opts.body !== undefined) headers['Content-Type'] = 'application/json';
  if (token) headers.Authorization = `Bearer ${token}`;

  const res = await fetch(url, { ...opts, headers, cache: 'no-store' });
  const ct = (res.headers.get('content-type') || '').toLowerCase();
  if (!ct.includes('application/json')) {
    throw new Error('STATIC_HOST');
  }
  const data = (await res.json().catch(() => ({}))) as T;
  return { ok: res.ok, status: res.status, data };
}

export async function fetchAdminStatus(token: string): Promise<ApiResult<AdminStatus>> {
  return adminRequest<AdminStatus>('/api/admin/status', token);
}

export async function fetchPublicFestivals(): Promise<FestivalConfig | null> {
  try {
    const res = await fetch('/api/festivals', {
      headers: { Accept: 'application/json' },
      cache: 'no-store',
    });
    const ct = (res.headers.get('content-type') || '').toLowerCase();
    if (!res.ok || !ct.includes('application/json')) return null;
    const data = (await res.json()) as { config?: unknown };
    return sanitizeFestCfg(data?.config);
  } catch {
    return null;
  }
}

export async function saveServerFestivals(
  token: string,
  cfg: FestivalConfig
): Promise<ApiResult<{ ok?: boolean; error?: string; config?: FestivalConfig }>> {
  return adminRequest('/api/festivals', token, {
    method: 'PUT',
    body: JSON.stringify(cfg),
  });
}
