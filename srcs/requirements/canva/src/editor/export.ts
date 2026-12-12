/** Téléchargement des pages : PNG, JPG, PDF (toutes les pages dans un fichier) ou SVG. */
import { StaticCanvas, util } from 'fabric';
import type { FabricObject } from 'fabric';
import { blobToDataUrl } from '../lib/designs';
import { loadFontsFor } from '../lib/fonts';
import type { Engine } from './engine';
import { renderPage } from './engine';

export type ExportType = 'png' | 'jpg' | 'pdf' | 'svg';

export interface ExportOptions {
  type: ExportType;
  scale: number;
  /** Index des pages à exporter. */
  pages: number[];
  quality: number;
  title: string;
}

export function fileSlug(title: string) {
  return (
    title
      .normalize('NFD')
      .replace(/[̀-ͯ]/g, '')
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-|-$/g, '')
      .slice(0, 60) || 'design'
  );
}

async function download(url: string, filename: string) {
  // Les très longues data URL passent mal dans un lien : on passe par un Blob
  const href = url.startsWith('data:') ? URL.createObjectURL(await (await fetch(url)).blob()) : url;
  const a = document.createElement('a');
  a.href = href;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  if (href !== url) setTimeout(() => URL.revokeObjectURL(href), 10_000);
}

const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));

export async function exportDesign(engine: Engine, opts: ExportOptions) {
  const data = engine.getData();
  const { width, height } = engine;
  const name = fileSlug(opts.title);
  const pages = opts.pages.map((i) => ({ i, page: data.pages[i] })).filter((p) => p.page);
  const suffix = (i: number) => (pages.length > 1 || data.pages.length > 1 ? `-page-${i + 1}` : '');

  if (opts.type === 'png' || opts.type === 'jpg') {
    for (const { i, page } of pages) {
      const url = await renderPage(page.objects, width, height, {
        multiplier: opts.scale,
        format: opts.type === 'png' ? 'png' : 'jpeg',
        quality: opts.quality,
      });
      await download(url, `${name}${suffix(i)}.${opts.type}`);
      // Plusieurs fichiers : un court délai, sinon le navigateur n'en garde qu'un
      if (pages.length > 1) await wait(400);
    }
    return;
  }

  if (opts.type === 'pdf') {
    const { jsPDF } = await import('jspdf');
    const orientation = width > height ? 'landscape' : 'portrait';
    const pdf = new jsPDF({ orientation, unit: 'px', format: [width, height], hotfixes: ['px_scaling'], compress: true });
    for (const [n, { page }] of pages.entries()) {
      if (n > 0) pdf.addPage([width, height], orientation);
      const url = await renderPage(page.objects, width, height, { multiplier: opts.scale, format: 'jpeg', quality: 0.95 });
      pdf.addImage(url, 'JPEG', 0, 0, width, height, undefined, 'FAST');
    }
    pdf.save(`${name}.pdf`);
    return;
  }

  // SVG : une page par fichier, images incluses (data URL) pour qu'il s'ouvre ailleurs
  for (const { i, page } of pages) {
    const objects = await inlineImages(page.objects);
    await loadFontsFor(objects);
    const objs = await util.enlivenObjects<FabricObject>(objects);
    const sc = new StaticCanvas(document.createElement('canvas'), { width, height, renderOnAddRemove: false });
    sc.add(...objs);
    const svg = sc.toSVG();
    void sc.dispose();
    await download(URL.createObjectURL(new Blob([svg], { type: 'image/svg+xml' })), `${name}${suffix(i)}.svg`);
    if (pages.length > 1) await wait(400);
  }
}

async function inlineImages(objects: Record<string, unknown>[]): Promise<Record<string, unknown>[]> {
  const visit = async (o: unknown): Promise<unknown> => {
    if (Array.isArray(o)) return Promise.all(o.map(visit));
    if (!o || typeof o !== 'object') return o;
    const out: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(o as Record<string, unknown>)) {
      if (k === 'src' && typeof v === 'string' && !v.startsWith('data:')) {
        try {
          out[k] = await blobToDataUrl(await (await fetch(v)).blob());
        } catch {
          out[k] = v;
        }
      } else out[k] = v && typeof v === 'object' ? await visit(v) : v;
    }
    return out;
  };
  return (await visit(objects)) as Record<string, unknown>[];
}

/** Partage de la page affichée (téléphones) : renvoie false si le navigateur ne sait pas partager de fichier. */
export async function sharePage(engine: Engine, title: string): Promise<boolean> {
  const data = engine.getData();
  const url = await renderPage(data.pages[engine.current].objects, engine.width, engine.height, { format: 'png' });
  const blob = await (await fetch(url)).blob();
  const file = new File([blob], `${fileSlug(title)}.png`, { type: 'image/png' });
  if (!navigator.canShare?.({ files: [file] })) return false;
  await navigator.share({ files: [file], title });
  return true;
}
