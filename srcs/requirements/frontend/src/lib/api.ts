import { fr } from '../i18n/fr';
import type { Dict } from '../i18n/fr';
import { authStore, clearAuth } from './auth';
import { langStore } from './i18n';
import type { Lang } from './i18n';
import type {
  ActionGroup,
  ActionGroupDetail,
  ActionGroupLink,
  GroupNotifications,
  GroupPhoto,
  Announcement,
  FaqEntry,
  ApiCountry,
  Article,
  CampaignEvent,
  Category,
  CollectiveAuthor,
  FooterLinks,
  Member,
  MemberRole,
  Paginated,
  ReviewComment,
  ReviewCommentStatus,
  EngageForms,
  Tracker,
  VisitStats,
  Signers,
  PollingStation,
} from './models';

/** Erreur d'appel à l'API : `status` 0 = serveur injoignable, `error` = corps de la réponse (erreurs DRF). */
export class ApiError extends Error {
  constructor(
    readonly status: number,
    readonly error: unknown,
  ) {
    super(`HTTP ${status}`);
  }
}

/** Images d'un groupe d'action modifiables depuis sa page. */
export type GroupImageField = 'logo' | 'cover';

type Init = { method?: string; body?: BodyInit | Record<string, unknown>; params?: Record<string, string>; signal?: AbortSignal };

/**
 * Appel à l'API Django :
 *   - envoie la langue choisie (Django traduit alors ses messages standard : validation…) ;
 *   - ajoute le jeton de connexion ; s'il est refusé (expiré, révoqué), on se déconnecte
 *     et on rejoue la requête en anonyme.
 */
export async function request<T>(url: string, init: Init = {}): Promise<T> {
  const query = init.params && Object.keys(init.params).length ? '?' + new URLSearchParams(init.params) : '';
  const isJson = init.body !== undefined && !(init.body instanceof FormData);
  const send = async (withToken: boolean) => {
    const headers: Record<string, string> = { Accept: 'application/json' };
    if (url.startsWith('/api/')) headers['Accept-Language'] = langStore.get();
    if (isJson) headers['Content-Type'] = 'application/json';
    const token = authStore.get().token;
    if (withToken && token && url.startsWith('/api/')) headers['Authorization'] = `Token ${token}`;
    try {
      return await fetch(url + query, {
        method: init.method ?? 'GET',
        headers,
        body: isJson ? JSON.stringify(init.body) : (init.body as BodyInit | undefined),
        signal: init.signal,
      });
    } catch (err) {
      if ((err as Error)?.name === 'AbortError') throw err;
      throw new ApiError(0, null);
    }
  };

  const hadToken = !!authStore.get().token;
  let res = await send(true);
  if (res.status === 401 && hadToken) {
    clearAuth();
    res = await send(false);
  }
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

export interface ArticleQuery {
  page?: number;
  search?: string;
  category?: string;
  status?: string;
  /** Articles liés à ce groupe d'action. */
  actionGroup?: number;
}

export interface ArticlePayload {
  title: string;
  excerpt: string;
  /** Langue de l'article. */
  language: Lang;
  content: string;
  category: number | null;
  /** Groupe d'action lié (null : aucun). */
  actionGroup?: number | null;
  status: string;
  cover?: File | null;
  removeCover?: boolean;
  /** Signature : id des comptes et des signatures collectives. */
  authors?: number[];
  collectives?: number[];
}

/** Texte du bouton « Je m'engage » d'un groupe, dans chaque langue. */
export type EngageLabelField = 'engage_label_fr' | 'engage_label_en' | 'engage_label_de';

/** Demande de compte vue depuis l'email : `gone` = refusée ou supprimée, `refused` = vient d'être refusée. */
export interface MemberRequest {
  status: 'pending' | 'active' | 'revoked' | 'gone' | 'refused';
  first_name?: string;
  last_name?: string;
  email?: string;
  action_group?: string | null;
}

export const api = {
  articles(q: ArticleQuery = {}, signal?: AbortSignal) {
    const params: Record<string, string> = {};
    if (q.page && q.page > 1) params['page'] = String(q.page);
    if (q.search) params['search'] = q.search;
    if (q.category) params['category'] = q.category;
    if (q.status) params['status'] = q.status;
    if (q.actionGroup) params['action_group'] = String(q.actionGroup);
    return request<Paginated<Article>>('/api/articles/', { params, signal });
  },

  article(slug: string, signal?: AbortSignal) {
    return request<Article>(`/api/articles/${encodeURIComponent(slug)}/`, { signal });
  },

  saveArticle(data: ArticlePayload, slug?: string) {
    const body = new FormData();
    body.append('title', data.title);
    body.append('excerpt', data.excerpt);
    body.append('language', data.language);
    body.append('content', data.content);
    body.append('category', data.category === null ? '' : String(data.category));
    if (data.actionGroup !== undefined) body.append('action_group', data.actionGroup === null ? '' : String(data.actionGroup));
    body.append('status', data.status);
    if (data.cover) body.append('cover_image', data.cover);
    if (data.removeCover) body.append('remove_cover', 'true');
    if (data.authors && data.collectives)
      body.append('signature', JSON.stringify({ authors: data.authors, collectives: data.collectives }));
    return slug
      ? request<Article>(`/api/articles/${encodeURIComponent(slug)}/`, { method: 'PATCH', body })
      : request<Article>('/api/articles/', { method: 'POST', body });
  },

  /** Image insérée dans le corps d'un article depuis l'éditeur. */
  uploadArticleImage(file: File) {
    const body = new FormData();
    body.append('image', file);
    return request<{ url: string }>('/api/articles/images/', { method: 'POST', body });
  },

  /** Valide un article « À valider » ; il est publié dès qu'il a assez de validations. */
  approveArticle(slug: string) {
    return request<Article>(`/api/articles/${encodeURIComponent(slug)}/approve/`, { method: 'POST', body: {} });
  },

  /** Tous les articles visibles par le compte connecté (toutes les pages), éventuellement d'un seul statut. */
  async allArticles(status?: string, signal?: AbortSignal) {
    const all: Article[] = [];
    for (let page = 1; page <= 50; page++) {
      const res = await this.articles({ status, page }, signal);
      all.push(...res.results);
      if (!res.next) break;
    }
    return all;
  },

  /** Tous les articles « À valider ». */
  pendingArticles(signal?: AbortSignal) {
    return this.allArticles('pending', signal);
  },

  /** Commentaires de relecture d'un article. */
  articleComments(slug: string) {
    return request<ReviewComment[]>(`/api/articles/${encodeURIComponent(slug)}/comments/`);
  },

  addArticleComment(slug: string, text: string) {
    return request<ReviewComment>(`/api/articles/${encodeURIComponent(slug)}/comments/`, { method: 'POST', body: { text } });
  },

  /** « Pris en compte » (done), « pas pris en compte » (declined) ou à traiter (open). */
  setArticleCommentStatus(slug: string, id: number, status: ReviewCommentStatus) {
    return request<ReviewComment>(`/api/articles/${encodeURIComponent(slug)}/comments/${id}/`, {
      method: 'PATCH',
      body: { status },
    });
  },

  deleteArticleComment(slug: string, id: number) {
    return request<unknown>(`/api/articles/${encodeURIComponent(slug)}/comments/${id}/`, { method: 'DELETE' });
  },

  /** Publication directe, sans validations (administrateur·ice principal·e). */
  publishArticle(slug: string) {
    return request<Article>(`/api/articles/${encodeURIComponent(slug)}/publish/`, { method: 'POST', body: {} });
  },

  /** Auteur·ices et signatures collectives proposés dans l'éditeur. */
  signers() {
    return request<Signers>('/api/articles/signers/');
  },

  /** Page « Membres » : tous les comptes et demandes de compte. */
  members(signal?: AbortSignal) {
    return request<Member[]>('/api/members/', { signal });
  },

  memberAction(id: number, action: 'accept' | 'revoke' | 'restore', role?: MemberRole) {
    return request<Member>(`/api/members/${id}/`, { method: 'POST', body: role ? { action, role } : { action } });
  },

  setMemberRole(id: number, role: MemberRole) {
    return request<Member>(`/api/members/${id}/`, { method: 'PATCH', body: { role } });
  },

  /** Crée un lien « nouveau mot de passe » pour ce membre (identifiant + code), à lui transmettre. */
  memberResetLink(id: number) {
    return request<{ uid: string; token: string; valid_days: number }>(`/api/members/${id}/reset-link/`, {
      method: 'POST',
      body: {},
    });
  },

  /** Demande de compte ouverte depuis les boutons Accepter / Refuser de l'email (lien signé, sans connexion). */
  memberRequest(token: string) {
    return request<MemberRequest>(`/api/members/request/${encodeURIComponent(token)}/`);
  },

  decideMemberRequest(token: string, action: 'accept' | 'refuse') {
    return request<MemberRequest>(`/api/members/request/${encodeURIComponent(token)}/`, {
      method: 'POST',
      body: { action },
    });
  },

  /** Vérifie un lien « nouveau mot de passe » ; renvoie le prénom de la personne. */
  checkResetLink(uid: string, token: string) {
    return request<{ first_name: string }>(`/api/auth/reset/${encodeURIComponent(uid)}/${encodeURIComponent(token)}/`);
  },

  resetPassword(uid: string, token: string, password: string) {
    return request<{ detail: string }>(`/api/auth/reset/${encodeURIComponent(uid)}/${encodeURIComponent(token)}/`, {
      method: 'POST',
      body: { password },
    });
  },

  /** « Je m'engage » : formulaire Zetkin de chaque ville (page « Je soutiens »). */
  engageForms(signal?: AbortSignal) {
    return request<EngageForms>('/api/engage-forms/', { signal });
  },

  /** Page « Trackers » : liens de suivi et nombre de visites. */
  trackers(signal?: AbortSignal) {
    return request<Tracker[]>('/api/trackers/', { signal });
  },

  visitStats(signal?: AbortSignal) {
    return request<VisitStats>('/api/visits/stats/', { signal });
  },

  createTracker(name: string) {
    return request<Tracker>('/api/trackers/', { method: 'POST', body: { name } });
  },

  renameTracker(id: number, name: string) {
    return request<Tracker>(`/api/trackers/${id}/`, { method: 'PATCH', body: { name } });
  },

  deleteTracker(id: number) {
    return request<unknown>(`/api/trackers/${id}/`, { method: 'DELETE' });
  },

  /** Refuse (supprime) une demande de compte en attente. */
  refuseMember(id: number) {
    return request<unknown>(`/api/members/${id}/`, { method: 'DELETE' });
  },

  deleteArticle(slug: string) {
    return request<unknown>(`/api/articles/${encodeURIComponent(slug)}/`, { method: 'DELETE' });
  },

  categories() {
    return request<Category[]>('/api/categories/');
  },

  createCategory(name: string) {
    return request<Category>('/api/categories/', { method: 'POST', body: { name } });
  },

  renameCategory(slug: string, name: string) {
    return request<Category>(`/api/categories/${encodeURIComponent(slug)}/`, { method: 'PATCH', body: { name } });
  },

  /** Supprime une catégorie : ses articles restent, sans catégorie. */
  deleteCategory(slug: string) {
    return request<unknown>(`/api/categories/${encodeURIComponent(slug)}/`, { method: 'DELETE' });
  },

  /** Signatures collectives (« Berlin Insoumise »…). */
  collectiveAuthors() {
    return request<CollectiveAuthor[]>('/api/collective-authors/');
  },

  createCollectiveAuthor(name: string) {
    return request<CollectiveAuthor>('/api/collective-authors/', { method: 'POST', body: { name } });
  },

  renameCollectiveAuthor(id: number, name: string) {
    return request<CollectiveAuthor>(`/api/collective-authors/${id}/`, { method: 'PATCH', body: { name } });
  },

  /** Supprime une signature collective : elle disparaît des articles qu'elle signait. */
  deleteCollectiveAuthor(id: number) {
    return request<unknown>(`/api/collective-authors/${id}/`, { method: 'DELETE' });
  },

  countries() {
    return request<ApiCountry[]>('/api/countries/');
  },

  /** Prochains événements (calendrier Zetkin), partagés entre l'accueil et la page Agenda. */
  events() {
    return request<CampaignEvent[]>('/api/events/').catch(() => [] as CampaignEvent[]);
  },

  /** Nombre de soutiens à la candidature (compteur d'Action populaire, via le backend). */
  supportersCount() {
    return request<{ count: number | null }>('/api/supporters-count/');
  },

  actionGroups() {
    return request<ActionGroup[]>('/api/action-groups/');
  },

  /** Page d'un groupe d'action. */
  /** Page d'un groupe d'action, par son adresse (slug) ou son identifiant (anciens liens). */
  actionGroup(key: number | string, signal?: AbortSignal) {
    return request<ActionGroupDetail>(`/api/action-groups/${encodeURIComponent(key)}/`, { signal });
  },

  /** Modification de la page d'un groupe (membres du groupe, admins). `links` remplace tous les réseaux. */
  updateActionGroup(
    id: number,
    body: {
      description?: string;
      links?: ActionGroupLink[];
      engage_url?: string;
      engage_url_en?: string;
      engage_url_de?: string;
      /** Section « par quartier » : quartiers actifs sans groupe sur Action populaire */
      active_districts?: string[];
    } & Partial<Record<EngageLabelField, string>> &
      Partial<GroupNotifications>,
  ) {
    return request<ActionGroupDetail>(`/api/action-groups/${id}/`, { method: 'PATCH', body });
  },

  /** Logo ou image d'en-tête du groupe : ajout ou remplacement, et suppression. */
  uploadGroupImage<K extends GroupImageField>(id: number, field: K, image: File) {
    const body = new FormData();
    body.append('image', image);
    return request<Record<K, string | null>>(`/api/action-groups/${id}/${field}/`, { method: 'PUT', body });
  },

  deleteGroupImage<K extends GroupImageField>(id: number, field: K) {
    return request<Record<K, string | null>>(`/api/action-groups/${id}/${field}/`, { method: 'DELETE' });
  },

  uploadGroupPhoto(id: number, image: File, caption = '') {
    const body = new FormData();
    body.append('image', image);
    body.append('caption', caption);
    return request<GroupPhoto>(`/api/action-groups/${id}/photos/`, { method: 'POST', body });
  },

  deleteGroupPhoto(id: number, photoId: number) {
    return request<unknown>(`/api/action-groups/${id}/photos/${photoId}/`, { method: 'DELETE' });
  },

  /** Bureaux de vote affichés sur la carte de la page Voter. */
  pollingStations() {
    return request<PollingStation[]>('/api/polling-stations/');
  },

  /** Messages du bandeau défilant en haut du site. */
  announcements() {
    return request<Announcement[]>('/api/announcements/');
  },

  /** Questions fréquentes de la page « Voter ». */
  faq(signal?: AbortSignal) {
    return request<FaqEntry[]>('/api/faq/', { signal });
  },

  /** Sites amis et réseaux sociaux (partagés par le pied de page et la page « Je soutiens » via le cache). */
  footerLinks() {
    return request<FooterLinks>('/api/footer-links/').catch((): FooterLinks => ({ friend_sites: [], socials: [] }));
  },
};

/** Transforme une erreur DRF en message lisible (messages génériques dans la langue passée, français par défaut). */
export function apiErrorMessage(err: unknown, messages: Dict['errors'] = fr.errors): string {
  const e = err as { status?: number; error?: unknown };
  if (e?.status === 0) return messages.unreachable;
  if (e?.status === 429) return messages.tooMany;
  const body = e?.error;
  if (body && typeof body === 'object') {
    const parts: string[] = [];
    for (const [key, val] of Object.entries(body as Record<string, unknown>)) {
      const msg = Array.isArray(val) ? val.join(' ') : String(val);
      parts.push(key === 'detail' || key === 'non_field_errors' ? msg : `${key} : ${msg}`);
    }
    if (parts.length) return parts.join(' — ');
  }
  return messages.generic;
}
