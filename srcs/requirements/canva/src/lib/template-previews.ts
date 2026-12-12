import { useEffect, useState } from 'react';

/** Aperçus des modèles, calculés une fois par format (le moteur est chargé à la demande). */
const cache = new Map<string, Promise<string>>();

export function templatePreviewUrl(id: string, width: number, height: number): Promise<string> {
  const key = `${id}|${width}x${height}`;
  let p = cache.get(key);
  if (!p) {
    p = (async () => {
      const [{ templatePreview }, { TEMPLATES }] = await Promise.all([import('../editor/engine'), import('../editor/templates')]);
      const t = TEMPLATES.find((x) => x.id === id);
      if (!t) return '';
      return templatePreview(t.build(width, height), width, height, 480);
    })();
    cache.set(key, p);
    p.catch(() => cache.delete(key));
  }
  return p;
}

export function useTemplatePreview(id: string, width: number, height: number) {
  const [url, setUrl] = useState<string | null>(null);
  useEffect(() => {
    let alive = true;
    setUrl(null);
    templatePreviewUrl(id, width, height)
      .then((u) => alive && setUrl(u))
      .catch(() => {});
    return () => {
      alive = false;
    };
  }, [id, width, height]);
  return url;
}
