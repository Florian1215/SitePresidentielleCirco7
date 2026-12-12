import { request } from './api';
import { clearSharedToken, readSharedToken, writeSharedToken } from './shared-token';
import { createStore, useStore } from './store';

export interface User {
  id: number;
  username: string;
  first_name: string;
  last_name: string;
  is_staff: boolean;
  is_admin: boolean;
  action_group: { id: number; slug: string; name: string } | null;
}

const TOKEN_KEY = 'lfi7.canva.token';
const SITE_KEY = 'lfi7.canva.site';

/**
 * Domaines dont le site peut transmettre sa connexion par le lien « Canva » (#auth=…). Un autre site ne peut pas
 * nous connecter à un compte à son insu.
 */
const TRUSTED_SITES = ['europe-insoumise.org', 'bajeanno.com', 'localhost', '127.0.0.1'];

function trusted(origin: string) {
  try {
    const host = new URL(origin).hostname;
    return TRUSTED_SITES.some((d) => host === d || host.endsWith('.' + d));
  } catch {
    return false;
  }
}

/**
 * Lien « Canva » du site : #site=<adresse du site>&auth=<jeton>. Le jeton est rangé (cookie partagé + navigateur),
 * puis le fragment est effacé de l'adresse.
 */
function consumeHandoff(): string | null {
  const hash = window.location.hash.slice(1);
  if (!hash.includes('site=') && !hash.includes('auth=')) return null;
  const params = new URLSearchParams(hash);
  const site = params.get('site');
  const auth = params.get('auth');
  window.history.replaceState(null, '', window.location.pathname + window.location.search);
  if (!site || !trusted(site)) return null;
  try {
    localStorage.setItem(SITE_KEY, site);
  } catch {
    /* ignore */
  }
  if (!auth) return null;
  writeSharedToken(auth);
  try {
    localStorage.setItem(TOKEN_KEY, auth);
  } catch {
    /* ignore */
  }
  return auth;
}

function readToken(): string | null {
  const handed = consumeHandoff();
  if (handed) return handed;
  const shared = readSharedToken();
  if (shared) return shared;
  try {
    return localStorage.getItem(TOKEN_KEY);
  } catch {
    return null;
  }
}

/** Adresse du site de campagne (lien de retour) : celle d'où l'on vient, sinon celle déduite de l'adresse de l'app. */
export function siteUrl(): string {
  try {
    const saved = localStorage.getItem(SITE_KEY);
    if (saved) return saved;
  } catch {
    /* ignore */
  }
  const { protocol, hostname, port } = window.location;
  if (port === '4300') return `${protocol}//${hostname}:4200`;
  if (port === '8081') return `${protocol}//${hostname}:8080`;
  return 'https://europe-insoumise.org';
}

interface AuthState {
  token: string | null;
  user: User | null;
  loaded: boolean;
}

export const authStore = createStore<AuthState>({ token: readToken(), user: null, loaded: false });

function setToken(token: string) {
  writeSharedToken(token);
  try {
    localStorage.setItem(TOKEN_KEY, token);
  } catch {
    /* ignore */
  }
}

export function clearAuth() {
  authStore.set((s) => ({ ...s, token: null, user: null }));
  clearSharedToken();
  try {
    localStorage.removeItem(TOKEN_KEY);
  } catch {
    /* ignore */
  }
}

/** Recharge le compte à partir du jeton (au démarrage). */
export async function restoreAuth() {
  if (!authStore.get().token) {
    authStore.set((s) => ({ ...s, loaded: true }));
    return;
  }
  try {
    const user = await request<User>('/api/auth/me/');
    authStore.set((s) => ({ ...s, user, loaded: true }));
  } catch (err) {
    const status = (err as { status?: number })?.status;
    if (status === 401 || status === 403) clearAuth();
    authStore.set((s) => ({ ...s, loaded: true }));
  }
}

export async function login(email: string, password: string) {
  const { token, user } = await request<{ token: string; user: User }>('/api/auth/login/', {
    method: 'POST',
    body: { email, password },
  });
  setToken(token);
  authStore.set((s) => ({ ...s, token, user }));
  return user;
}

export async function logout() {
  try {
    await request('/api/auth/logout/', { method: 'POST', body: {} });
  } catch {
    /* déconnexion locale quoi qu'il arrive */
  }
  clearAuth();
}

/** Connexion faite ou perdue dans un autre onglet (ou sur le site) : on le voit en revenant sur l'onglet. */
export function watchSharedToken() {
  const check = () => {
    const shared = readSharedToken();
    const current = authStore.get().token;
    if (shared && shared !== current) {
      authStore.set((s) => ({ ...s, token: shared }));
      void (async () => {
        try {
          const user = await request<User>('/api/auth/me/');
          authStore.set((s) => ({ ...s, user }));
        } catch {
          /* ignore */
        }
      })();
    }
  };
  window.addEventListener('focus', check);
  document.addEventListener('visibilitychange', check);
}

export function useAuth() {
  const state = useStore(authStore);
  return { ...state, isLoggedIn: state.user !== null };
}
