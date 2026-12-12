import { authStore, clearAuth } from './auth';

/** Erreur d'appel à l'API : `status` 0 = serveur injoignable, `error` = corps de la réponse (erreurs DRF). */
export class ApiError extends Error {
  constructor(
    readonly status: number,
    readonly error: unknown,
  ) {
    super(`HTTP ${status}`);
  }
}

type Init = { method?: string; body?: BodyInit | Record<string, unknown>; signal?: AbortSignal };

/**
 * Appel à l'API Django du site (même origine : le nginx de l'app transmet /api) : ajoute le jeton de connexion ;
 * s'il est refusé (expiré, révoqué), on se déconnecte.
 */
export async function request<T>(url: string, init: Init = {}): Promise<T> {
  const isJson = init.body !== undefined && !(init.body instanceof FormData);
  const headers: Record<string, string> = { Accept: 'application/json', 'Accept-Language': 'fr' };
  if (isJson) headers['Content-Type'] = 'application/json';
  const token = authStore.get().token;
  if (token) headers['Authorization'] = `Token ${token}`;
  let res: Response;
  try {
    res = await fetch(url, {
      method: init.method ?? 'GET',
      headers,
      body: isJson ? JSON.stringify(init.body) : (init.body as BodyInit | undefined),
      signal: init.signal,
    });
  } catch (err) {
    if ((err as Error)?.name === 'AbortError') throw err;
    throw new ApiError(0, null);
  }
  if (res.status === 401 && token) clearAuth();
  const text = await res.text();
  let body: unknown = null;
  try {
    body = text ? JSON.parse(text) : null;
  } catch {
    body = text;
  }
  if (!res.ok) throw new ApiError(res.status, body);
  return body as T;
}

/** Message lisible d'une erreur d'API. */
export function apiErrorMessage(err: unknown): string {
  const e = err as { status?: number; error?: unknown };
  if (e?.status === 0) return 'Serveur injoignable : vérifiez votre connexion.';
  if (e?.status === 429) return 'Trop de tentatives : réessayez dans un moment.';
  if (e?.status === 413) return 'Fichier trop lourd.';
  const body = e?.error;
  if (body && typeof body === 'object') {
    const parts = Object.values(body as Record<string, unknown>).map((val) => (Array.isArray(val) ? val.join(' ') : String(val)));
    if (parts.length) return parts.join(' — ');
  }
  return 'Une erreur est survenue. Réessayez.';
}
