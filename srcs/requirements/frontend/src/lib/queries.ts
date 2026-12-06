import { QueryClient, keepPreviousData, useQuery } from '@tanstack/react-query';
import type { QueryKey } from '@tanstack/react-query';
import { api } from './api';
import type { ArticleQuery } from './api';
import { authStore } from './auth';
import { langStore } from './i18n';
import type { ActionGroupDetail, Article } from './models';

/**
 * Cache des données de l'API (TanStack Query) : une donnée déjà chargée est réutilisée d'une page à l'autre
 * au lieu d'être redemandée au serveur. Après une création, une modification ou une suppression, on met à jour
 * le cache (setQueryData) et/ou on le marque comme périmé (invalidateQueries) : les écrans qui l'affichent se
 * rechargent alors d'eux-mêmes.
 */
export const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      // Données considérées fraîches 1 min : pas de nouvelle requête en naviguant entre les pages
      staleTime: 60_000,
      gcTime: 10 * 60_000,
      retry: (count, err) => count < 1 && ((err as { status?: number })?.status ?? 0) >= 500,
      refetchOnWindowFocus: false,
    },
  },
});

/** Clés du cache : chaque famille commence par le même préfixe, pour pouvoir tout invalider d'un coup. */
export const keys = {
  articles: ['articles'] as const,
  /** Paramètres normalisés : { page: 1 } et {} donnent la même clé (même requête). */
  articleList: (q: ArticleQuery) =>
    ['articles', 'list', { ...q, page: q.page && q.page > 1 ? q.page : undefined, search: q.search || undefined }] as const,
  allArticles: (status?: string) => ['articles', 'all', status ?? null] as const,
  article: (slug: string) => ['articles', 'detail', slug] as const,
  articleComments: (slug: string) => ['articles', 'comments', slug] as const,
  categories: ['categories'] as const,
  collectiveAuthors: ['collectiveAuthors'] as const,
  signers: ['signers'] as const,
  members: ['members'] as const,
  trackers: ['trackers'] as const,
  visitStats: ['visitStats'] as const,
  actionGroups: ['actionGroups'] as const,
  actionGroupList: ['actionGroups', 'list'] as const,
  actionGroup: (key: string) => ['actionGroups', 'detail', key] as const,
  announcements: ['announcements'] as const,
  footerLinks: ['footerLinks'] as const,
  events: ['events'] as const,
  faq: ['faq'] as const,
  pollingStations: ['pollingStations'] as const,
  engageForms: ['engageForms'] as const,
  supportersCount: ['supportersCount'] as const,
};

const invalidate = (...list: QueryKey[]) => Promise.all(list.map((queryKey) => queryClient.invalidateQueries({ queryKey })));

/** Remplace un élément (même id) dans toutes les listes en cache sous cette clé. */
function replaceIn<T extends { id: number }>(queryKey: QueryKey, item: T) {
  queryClient.setQueriesData<T[]>({ queryKey }, (list) => list?.map((x) => (x.id === item.id ? item : x)));
}

// ---------- Après une modification ----------

/** Article créé, modifié, validé, publié ou supprimé : listes, détail, pastille « À valider », compteurs. */
export function articleChanged(updated?: Article) {
  if (updated) {
    queryClient.setQueryData(keys.article(updated.slug), updated);
    replaceIn(['articles', 'all'], updated);
  }
  return invalidate(keys.articles, keys.categories, keys.collectiveAuthors);
}

export function articleRemoved(slug: string) {
  queryClient.removeQueries({ queryKey: keys.article(slug) });
  queryClient.removeQueries({ queryKey: keys.articleComments(slug) });
  queryClient.setQueriesData<Article[]>({ queryKey: ['articles', 'all'] }, (list) => list?.filter((a) => a.slug !== slug));
  return invalidate(keys.articles, keys.categories, keys.collectiveAuthors);
}

/** Catégories ou signatures collectives modifiées : leurs noms apparaissent aussi sur les articles et dans l'éditeur. */
export const taxonomyChanged = () => invalidate(keys.categories, keys.collectiveAuthors, keys.signers, keys.articles);

/** Compte modifié (acceptation, rôle, retrait…) : liste des membres et auteur·ices proposé·es dans l'éditeur. */
export const membersChanged = () => invalidate(keys.members, keys.signers);

export const trackersChanged = () => invalidate(keys.trackers, keys.visitStats);

/** Page d'un groupe modifiée : on range la nouvelle version sous son adresse et son identifiant. */
export function groupChanged(g: ActionGroupDetail) {
  queryClient.setQueryData(keys.actionGroup(g.slug), g);
  queryClient.setQueryData(keys.actionGroup(String(g.id)), g);
  return invalidate(keys.actionGroupList);
}

// ---------- Lectures ----------

export const useArticles = (q: ArticleQuery, enabled = true) =>
  useQuery({
    queryKey: keys.articleList(q),
    queryFn: ({ signal }) => api.articles(q, signal),
    placeholderData: keepPreviousData,
    enabled,
  });

export const useAllArticles = (status?: string, enabled = true) =>
  useQuery({ queryKey: keys.allArticles(status), queryFn: ({ signal }) => api.allArticles(status, signal), enabled });

export const useArticle = (slug: string | undefined) =>
  useQuery({ queryKey: keys.article(slug ?? ''), queryFn: ({ signal }) => api.article(slug!, signal), enabled: !!slug });

export const useArticleComments = (slug: string) =>
  useQuery({ queryKey: keys.articleComments(slug), queryFn: () => api.articleComments(slug) });

export const useCategories = () => useQuery({ queryKey: keys.categories, queryFn: () => api.categories() });

export const useCollectiveAuthors = () => useQuery({ queryKey: keys.collectiveAuthors, queryFn: () => api.collectiveAuthors() });

export const useSigners = () => useQuery({ queryKey: keys.signers, queryFn: () => api.signers() });

export const useMembers = (enabled = true) =>
  useQuery({ queryKey: keys.members, queryFn: ({ signal }) => api.members(signal), enabled });

export const useTrackers = () => useQuery({ queryKey: keys.trackers, queryFn: ({ signal }) => api.trackers(signal) });

export const useVisitStats = () => useQuery({ queryKey: keys.visitStats, queryFn: ({ signal }) => api.visitStats(signal) });

export const useActionGroups = (enabled = true) =>
  useQuery({ queryKey: keys.actionGroupList, queryFn: () => api.actionGroups(), enabled });

export const useActionGroup = (key: string) =>
  useQuery({ queryKey: keys.actionGroup(key), queryFn: ({ signal }) => api.actionGroup(key, signal), enabled: !!key });

export const useAnnouncements = () => useQuery({ queryKey: keys.announcements, queryFn: () => api.announcements() });

const NO_LINKS = { friend_sites: [], socials: [] };
export const useFooterLinks = () =>
  useQuery({ queryKey: keys.footerLinks, queryFn: () => api.footerLinks(), placeholderData: NO_LINKS });

export const useEvents = () => useQuery({ queryKey: keys.events, queryFn: () => api.events(), staleTime: 5 * 60_000 });

export const useFaq = () => useQuery({ queryKey: keys.faq, queryFn: ({ signal }) => api.faq(signal) });

export const usePollingStations = () => useQuery({ queryKey: keys.pollingStations, queryFn: () => api.pollingStations() });

export const useEngageForms = () => useQuery({ queryKey: keys.engageForms, queryFn: ({ signal }) => api.engageForms(signal) });

/** Compteur de soutiens : rechargé toutes les 30 s tant qu'il est affiché. */
export const useSupportersCount = () =>
  useQuery({ queryKey: keys.supportersCount, queryFn: () => api.supportersCount(), refetchInterval: 30_000, staleTime: 30_000 });

// ---------- Connexion et langue ----------

// Changement de compte (connexion, déconnexion, jeton expiré) : ce qu'on voit dépend du compte,
// on vide le cache et on recharge ce qui est affiché.
let lastUserId = authStore.get().user?.id ?? null;
authStore.subscribe(() => {
  const id = authStore.get().user?.id ?? null;
  if (id === lastUserId) return;
  lastUserId = id;
  queryClient.resetQueries();
});

// Changement de langue : le serveur répond dans la langue demandée, on recharge.
let lastLang = langStore.get();
langStore.subscribe(() => {
  const lang = langStore.get();
  if (lang === lastLang) return;
  lastLang = lang;
  void queryClient.invalidateQueries();
});
