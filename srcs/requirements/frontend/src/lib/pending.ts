import { keys, queryClient, useAllArticles, useMembers } from './queries';

/**
 * Pastilles de la barre noire, calculées à partir du cache partagé : la liste « À valider » et celle des membres
 * sont les mêmes requêtes que celles des pages Articles et Membres, et sont invalidées après chaque modification.
 */

/** Nombre d'articles « À valider » que le compte connecté peut valider. */
export function usePendingCount(enabled: boolean) {
  const { data } = useAllArticles('pending', enabled);
  return enabled ? (data?.filter((a) => a.can_approve).length ?? 0) : 0;
}

/** Nombre de demandes de compte en attente (administrateur·ices, gestionnaires de GA). */
export function usePendingMembersCount(enabled: boolean) {
  const { data } = useMembers(enabled);
  return enabled ? (data?.filter((m) => m.status === 'pending').length ?? 0) : 0;
}

/** À chaque changement de page : on ne recharge les pastilles que si leurs données ont plus d'une minute. */
export function refreshPendingIfStale() {
  for (const queryKey of [keys.allArticles('pending'), keys.members])
    void queryClient.refetchQueries({ queryKey, type: 'active', stale: true });
}
