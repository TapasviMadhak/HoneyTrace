// Centralized API client. Every request goes through secureFetch so the
// operator key (if the user saved one) is attached consistently.
//
// The key lives only in this browser's localStorage. It is never baked into
// the build: anything in VITE_* env vars ends up in the public JS bundle.

const STORAGE_KEY = 'honeytrace_api_key';
export const API_KEY_CHANGED_EVENT = 'honeytrace:api-key-changed';

export function getApiKey(): string {
  if (typeof window === 'undefined') return '';
  return (localStorage.getItem(STORAGE_KEY) || '').trim();
}

export function hasApiKey(): boolean {
  return getApiKey() !== '';
}

export function saveApiKey(key: string): void {
  const trimmed = key.trim();
  if (trimmed) localStorage.setItem(STORAGE_KEY, trimmed);
  else localStorage.removeItem(STORAGE_KEY);
  window.dispatchEvent(new Event(API_KEY_CHANGED_EVENT));
}

export function getAuthHeaders(): Record<string, string> {
  const key = getApiKey();
  return key ? { 'X-API-Key': key } : {};
}

export async function secureFetch(url: string, options: RequestInit = {}): Promise<Response> {
  const headers = {
    ...getAuthHeaders(),
    ...((options.headers as Record<string, string>) || {}),
  };
  return fetch(url, { ...options, headers });
}

/** True when the server refused because the operator key is missing/wrong or admin is disabled. */
export function isAuthFailure(res: Response): boolean {
  return res.status === 401 || res.status === 403 || res.status === 503;
}

/**
 * Download a protected file using the header, not an ?api_key= query string
 * (query strings end up in server logs and browser history).
 */
export async function downloadWithAuth(url: string, filename: string): Promise<'ok' | 'auth' | 'error'> {
  try {
    const res = await secureFetch(url);
    if (isAuthFailure(res)) return 'auth';
    if (!res.ok) return 'error';
    const blob = await res.blob();
    const href = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = href;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(href), 1000);
    return 'ok';
  } catch {
    return 'error';
  }
}
