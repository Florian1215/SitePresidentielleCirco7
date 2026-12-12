import { QueryClient, useQuery } from '@tanstack/react-query';
import { authStore } from './auth';
import { designs, groupLogos, sharedPhotos, uploads } from './designs';

export const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      staleTime: 30_000,
      retry: (count, err) => count < 1 && ((err as { status?: number })?.status ?? 0) >= 500,
      refetchOnWindowFocus: false,
    },
  },
});

/** Clés du cache : elles dépendent du compte (designs du compte ou de ce navigateur). */
const who = () => authStore.get().user?.id ?? 'local';

export const keys = {
  designs: () => ['designs', who()] as const,
  localDesigns: ['designs', 'local-only'] as const,
  uploads: () => ['uploads', who()] as const,
};

export const useDesigns = () => useQuery({ queryKey: keys.designs(), queryFn: () => designs.list() });

/** Designs restés dans ce navigateur (à ajouter au compte une fois connecté·e). */
export const useLocalDesigns = (enabled: boolean) =>
  useQuery({ queryKey: keys.localDesigns, queryFn: () => designs.listLocal(), enabled });

export const useSharedPhotos = () => useQuery({ queryKey: ['shared-photos'], queryFn: () => sharedPhotos.list() });
export const sharedPhotosChanged = () => queryClient.invalidateQueries({ queryKey: ['shared-photos'] });

export const useGroupLogos = () => useQuery({ queryKey: ['group-logos'], queryFn: groupLogos, staleTime: 10 * 60_000 });

export const useUploads = () => useQuery({ queryKey: keys.uploads(), queryFn: () => uploads.list() });

export const designsChanged = () => queryClient.invalidateQueries({ queryKey: ['designs'] });
export const uploadsChanged = () => queryClient.invalidateQueries({ queryKey: ['uploads'] });

// Changement de compte : tout ce qui est en cache dépend du compte
let lastUser = authStore.get().user?.id ?? null;
authStore.subscribe(() => {
  const id = authStore.get().user?.id ?? null;
  if (id === lastUser) return;
  lastUser = id;
  void queryClient.invalidateQueries();
});
