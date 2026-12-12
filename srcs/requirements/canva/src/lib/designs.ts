/**
 * Designs : enregistrés sur le compte (API) quand on est connecté·e, sinon dans ce navigateur (IndexedDB).
 * Les identifiants des designs locaux commencent par « local- ».
 */
import { request } from './api';
import { authStore } from './auth';
import { localDb } from './local-db';

/** Page : objets Fabric sérialisés. */
export interface PageData {
  id: string;
  objects: Record<string, unknown>[];
}

export interface DesignData {
  version: 1;
  pages: PageData[];
}

/** Droits sur un design : le sien, ou partagé (modification, lecture). Designs du navigateur : toujours « owner ». */
export type DesignRole = 'owner' | 'edit' | 'view';

export interface DesignSummary {
  id: string;
  /** Absent pour les designs du navigateur (= owner). */
  role?: DesignRole;
  /** Compte propriétaire, pour un design partagé. */
  owner_name?: string | null;
  title: string;
  width: number;
  height: number;
  thumbnail: string | null;
  updated_at: string;
}

export interface Design extends DesignSummary {
  data: DesignData;
}

export interface DesignPatch {
  title?: string;
  width?: number;
  height?: number;
  data?: DesignData;
  /** Miniature (data URL JPEG). */
  thumbnail?: string;
}

export const isLocalId = (id: string) => id.startsWith('local-');

export const uid = () =>
  typeof crypto !== 'undefined' && 'randomUUID' in crypto
    ? crypto.randomUUID()
    : `${Date.now().toString(36)}-${Math.random().toString(36).slice(2)}`;

const loggedIn = () => !!authStore.get().user;

export const designs = {
  async list(): Promise<DesignSummary[]> {
    if (loggedIn()) return request<DesignSummary[]>('/api/canva/designs/');
    return this.listLocal();
  },

  async listLocal(): Promise<DesignSummary[]> {
    const all = await localDb.all<Design>('designs');
    return all
      .map(({ data: _data, ...summary }) => summary)
      .sort((a, b) => b.updated_at.localeCompare(a.updated_at));
  },

  async get(id: string): Promise<Design> {
    if (isLocalId(id)) {
      const d = await localDb.get<Design>('designs', id);
      if (!d) throw Object.assign(new Error('introuvable'), { status: 404 });
      return d;
    }
    return request<Design>(`/api/canva/designs/${id}/`);
  },

  async create(init: { title: string; width: number; height: number; data: DesignData; thumbnail?: string }): Promise<Design> {
    if (loggedIn()) return request<Design>('/api/canva/designs/', { method: 'POST', body: { ...init } });
    const design: Design = {
      id: `local-${uid()}`,
      title: init.title,
      width: init.width,
      height: init.height,
      data: init.data,
      thumbnail: init.thumbnail ?? null,
      updated_at: new Date().toISOString(),
    };
    await localDb.put('designs', design);
    return design;
  },

  async save(id: string, patch: DesignPatch): Promise<void> {
    if (isLocalId(id)) {
      const d = await localDb.get<Design>('designs', id);
      if (!d) return;
      await localDb.put('designs', { ...d, ...patch, thumbnail: patch.thumbnail ?? d.thumbnail, updated_at: new Date().toISOString() });
      return;
    }
    await request(`/api/canva/designs/${id}/`, { method: 'PATCH', body: { ...patch } });
  },

  async remove(id: string): Promise<void> {
    if (isLocalId(id)) return localDb.delete('designs', id);
    await request(`/api/canva/designs/${id}/`, { method: 'DELETE' });
  },

  /** Copie du design (sur son propre compte, même pour un design partagé) ; renvoie l'id de la copie. */
  async duplicate(id: string): Promise<string> {
    if (isLocalId(id)) {
      const d = await this.get(id);
      const copy = { ...d, id: `local-${uid()}`, title: `${d.title} (copie)`, updated_at: new Date().toISOString() };
      await localDb.put('designs', copy);
      return copy.id;
    }
    return (await request<DesignSummary>(`/api/canva/designs/${id}/duplicate/`, { method: 'POST', body: {} })).id;
  },

  /**
   * Ajoute un design de ce navigateur au compte : ses images (data URL) sont d'abord envoyées sur le serveur, puis le
   * design local est supprimé.
   */
  async moveToAccount(id: string): Promise<Design> {
    const d = await this.get(id);
    const data = await externalizeImages(d.data);
    const created = await request<Design>('/api/canva/designs/', {
      method: 'POST',
      body: { title: d.title, width: d.width, height: d.height, data, thumbnail: d.thumbnail ?? undefined },
    });
    await localDb.delete('designs', id);
    return created;
  },
};

// ---------- Partage ----------

export type LinkAccess = 'none' | 'view' | 'edit';

export interface Sharing {
  link_access: LinkAccess;
  people: { id: number; name: string; role: 'view' | 'edit' }[];
}

export const sharing = {
  get: (id: string) => request<Sharing>(`/api/canva/designs/${id}/sharing/`),
  save: (id: string, s: Sharing) =>
    request<Sharing>(`/api/canva/designs/${id}/sharing/`, {
      method: 'PUT',
      body: { link_access: s.link_access, people: s.people.map((p) => ({ id: p.id, role: p.role })) },
    }),
  people: (q: string) => request<{ id: number; name: string }[]>(`/api/canva/people/?q=${encodeURIComponent(q)}`),
};

// ---------- Images importées ----------

export interface UploadedImage {
  id: string;
  url: string;
  width: number;
  height: number;
}

interface LocalUpload extends UploadedImage {
  created: string;
}

const MAX_SIDE = 2400;

/** Réduit une image trop grande (2400 px) ; garde le PNG (transparence), sinon JPEG. */
export async function prepareImage(file: Blob): Promise<{ blob: Blob; width: number; height: number; dataUrl: string }> {
  const url = URL.createObjectURL(file);
  try {
    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const i = new Image();
      i.onload = () => resolve(i);
      i.onerror = reject;
      i.src = url;
    });
    const scale = Math.min(1, MAX_SIDE / Math.max(img.naturalWidth, img.naturalHeight));
    const width = Math.round(img.naturalWidth * scale);
    const height = Math.round(img.naturalHeight * scale);
    const keep = scale === 1 && ['image/jpeg', 'image/png', 'image/webp', 'image/gif', 'image/svg+xml'].includes(file.type);
    if (keep) return { blob: file, width, height, dataUrl: await blobToDataUrl(file) };
    const canvas = document.createElement('canvas');
    canvas.width = width;
    canvas.height = height;
    canvas.getContext('2d')!.drawImage(img, 0, 0, width, height);
    const type = file.type === 'image/png' || file.type === 'image/webp' ? 'image/png' : 'image/jpeg';
    const dataUrl = canvas.toDataURL(type, 0.9);
    const blob = await (await fetch(dataUrl)).blob();
    return { blob, width, height, dataUrl };
  } finally {
    URL.revokeObjectURL(url);
  }
}

export function blobToDataUrl(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const r = new FileReader();
    r.onload = () => resolve(r.result as string);
    r.onerror = () => reject(r.error);
    r.readAsDataURL(blob);
  });
}

export const uploads = {
  async list(): Promise<UploadedImage[]> {
    if (loggedIn()) {
      const list = await request<(Omit<UploadedImage, 'id'> & { id: number })[]>('/api/canva/uploads/');
      return list.map((u) => ({ ...u, id: String(u.id) }));
    }
    const all = await localDb.all<LocalUpload>('uploads');
    return all.sort((a, b) => b.created.localeCompare(a.created));
  },

  async add(file: Blob, name = 'image'): Promise<UploadedImage> {
    const prepared = await prepareImage(file);
    if (loggedIn()) {
      const body = new FormData();
      const ext = prepared.blob.type.split('/')[1]?.replace('svg+xml', 'svg') ?? 'png';
      body.append('image', prepared.blob, `${name.replace(/\.[^.]+$/, '').slice(0, 60) || 'image'}.${ext}`);
      const u = await request<Omit<UploadedImage, 'id'> & { id: number }>('/api/canva/uploads/', { method: 'POST', body });
      return { ...u, id: String(u.id) };
    }
    const local: LocalUpload = {
      id: `local-${uid()}`,
      url: prepared.dataUrl,
      width: prepared.width,
      height: prepared.height,
      created: new Date().toISOString(),
    };
    await localDb.put('uploads', local);
    return local;
  },

  async remove(id: string) {
    if (isLocalId(id)) return localDb.delete('uploads', id);
    await request(`/api/canva/uploads/${id}/`, { method: 'DELETE' });
  },
};

/** Photos partagées : visibles de tout le monde, importées par les admins du site. */
export const sharedPhotos = {
  async list(): Promise<UploadedImage[]> {
    const list = await request<(Omit<UploadedImage, 'id'> & { id: number })[]>('/api/canva/photos/');
    return list.map((u) => ({ ...u, id: String(u.id) }));
  },

  async add(file: Blob, name = 'photo') {
    const prepared = await prepareImage(file);
    const body = new FormData();
    const ext = prepared.blob.type.split('/')[1] ?? 'jpeg';
    body.append('image', prepared.blob, `${name.replace(/\.[^.]+$/, '').slice(0, 60) || 'photo'}.${ext}`);
    await request('/api/canva/photos/', { method: 'POST', body });
  },

  async remove(id: string) {
    await request(`/api/canva/photos/${id}/`, { method: 'DELETE' });
  },
};

/** Logos des groupes d'action (ceux qui en ont un), pour l'onglet « Médias ». */
export async function groupLogos(): Promise<{ src: string; thumb: string; name: string }[]> {
  const groups = await request<{ name: string; logo: string | null }[]>('/api/action-groups/');
  return groups.filter((g) => g.logo).map((g) => ({ src: g.logo!, thumb: g.logo!, name: g.name }));
}

/** Remplace les images « data: » d'un design par des images envoyées sur le compte. */
export async function externalizeImages(data: DesignData): Promise<DesignData> {
  const cache = new Map<string, string>();
  const visit = async (o: unknown): Promise<unknown> => {
    if (Array.isArray(o)) return Promise.all(o.map(visit));
    if (!o || typeof o !== 'object') return o;
    const obj = { ...(o as Record<string, unknown>) };
    for (const [k, v] of Object.entries(obj)) {
      if (k === 'src' && typeof v === 'string' && v.startsWith('data:image/')) {
        if (!cache.has(v)) {
          const blob = await (await fetch(v)).blob();
          cache.set(v, (await uploads.add(blob)).url);
        }
        obj[k] = cache.get(v);
      } else if (v && typeof v === 'object') {
        obj[k] = await visit(v);
      }
    }
    return obj;
  };
  return (await visit(data)) as DesignData;
}
