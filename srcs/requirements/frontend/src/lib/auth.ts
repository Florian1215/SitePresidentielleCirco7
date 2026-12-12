import { request } from './api';
import type { User } from './models';
import { clearSharedToken, readSharedToken, writeSharedToken } from './shared-token';
import { createStore, useStore } from './store';

const TOKEN_KEY = 'lfi7.token';

/**
 * Jeton de connexion : celui du cookie partagé avec le créateur de visuels (connexion faite sur l'un ou l'autre), sinon
 * celui enregistré dans ce navigateur (connexions antérieures au cookie : il est alors recopié dans le cookie).
 */
function readToken(): string | null {
  const shared = readSharedToken();
  if (shared) return shared;
  try {
    const token = localStorage.getItem(TOKEN_KEY);
    if (token) writeSharedToken(token);
    return token;
  } catch {
    return null;
  }
}

interface AuthState {
  token: string | null;
  user: User | null;
  /** L'utilisateur courant a été rechargé (ou il n'y a pas de jeton). */
  loaded: boolean;
}

export const authStore = createStore<AuthState>({ token: readToken(), user: null, loaded: false });

export function hasPerm(user: User | null, perm: string): boolean {
  return user?.permissions.includes(perm) ?? false;
}

function setToken(token: string) {
  writeSharedToken(token);
  try {
    localStorage.setItem(TOKEN_KEY, token);
  } catch {
    /* stockage indisponible : la session durera le temps de l'onglet */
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

let restoring: Promise<User | null> | undefined;

/** Recharge l'utilisateur courant à partir du jeton stocké (une seule fois au démarrage). */
export function restoreAuth(): Promise<User | null> {
  return (restoring ??= (async () => {
    if (!authStore.get().token) {
      authStore.set((s) => ({ ...s, loaded: true }));
      return null;
    }
    try {
      const user = await request<User>('/api/auth/me/');
      authStore.set((s) => ({ ...s, user, loaded: true }));
      return user;
    } catch (err) {
      // On ne déconnecte que si le jeton est refusé, pas en cas de panne réseau / 502.
      const status = (err as { status?: number })?.status;
      if (status === 401 || status === 403) clearAuth();
      authStore.set((s) => ({ ...s, loaded: true }));
      return null;
    }
  })());
}

export interface Credentials {
  email: string;
  password: string;
}

/** Connexion avec email et mot de passe. */
export async function login(credentials: Credentials) {
  const { token, user } = await request<{ token: string; user: User }>('/api/auth/login/', {
    method: 'POST',
    body: { ...credentials },
  });
  setToken(token);
  authStore.set((s) => ({ ...s, token, user }));
  return user;
}

/** Demande de compte : il reste en attente jusqu'à sa validation (email envoyé alors). Tous les champs sont obligatoires. */
export function register(credentials: Credentials & { first_name: string; last_name: string; action_group: number }) {
  return request<{ detail: string }>('/api/auth/register/', { method: 'POST', body: { ...credentials } });
}

export async function logout() {
  try {
    await request('/api/auth/logout/', { method: 'POST', body: {} });
  } catch {
    /* déconnexion locale quoi qu'il arrive */
  }
  clearAuth();
}

/**
 * Lien « Administration » : ouvre la session Django de /admin avec le jeton du site (pas de seconde connexion),
 * puis y va. En cas d'échec, /admin affiche simplement sa page de connexion.
 */
export async function openAdmin() {
  try {
    await request('/api/auth/admin-session/', { method: 'POST', body: {} });
  } catch {
    /* ignore */
  }
  window.location.href = '/admin/';
}

export function useAuth() {
  const state = useStore(authStore);
  return {
    ...state,
    isLoggedIn: state.user !== null,
    canWrite: hasPerm(state.user, 'blog.add_article'),
    /** Valider les articles « À valider » (relecteur·ices, rédacteur·ices, admins). */
    canReview: hasPerm(state.user, 'blog.review_article'),
    canPublish: hasPerm(state.user, 'blog.publish_article'),
    /** Admin du site : publication directe des articles. */
    isSuperAdmin: state.user?.is_admin ?? false,
    /** Membre du staff : nomme ou retire les admins du site. */
    canGrantAdmin: state.user?.can_grant_admin ?? false,
    canManageMembers: state.user?.can_manage_members ?? false,
    canManageRequests: state.user?.can_manage_requests ?? false,
    canUseTrackers: state.user?.can_use_trackers ?? false,
    /** Page « Catégories et auteurs ». */
    canManageTaxonomy: hasPerm(state.user, 'blog.change_category') || hasPerm(state.user, 'blog.change_collectiveauthor'),
    hasPerm: (perm: string) => hasPerm(state.user, perm),
  };
}
