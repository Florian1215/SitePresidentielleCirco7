/**
 * Visuels Instagram d'un article (PNG) : image de couverture en haut, catégorie, titre, premières lignes, signature,
 * et en haut à droite le logo du groupe d'action de l'article (sinon celui de Circo 7).
 *   - story (1080 × 1920) : en bas, un cadre vide où poser le sticker « Lien » d'Instagram. Instagram couvre le haut
 *     (barre de progression, nom du compte) et le bas (champ de réponse) : le texte reste entre safeTop et safeBottom ;
 *   - post (1080 × 1350, portrait 4:5, le plus grand format du fil) : en bas, l'adresse du site (pas de lien
 *     cliquable dans un post).
 */
import type { Article } from './models';

export type VisualFormat = 'story' | 'post';

interface Layout {
  w: number;
  h: number;
  safeTop: number;
  safeBottom: number;
  coverH: number;
  titleMax: number;
  titleLines: number;
  bodyMax: number;
  logo: number;
}

const LAYOUTS: Record<VisualFormat, Layout> = {
  story: { w: 1080, h: 1920, safeTop: 230, safeBottom: 1680, coverH: 900, titleMax: 104, titleLines: 5, bodyMax: 6, logo: 180 },
  post: { w: 1080, h: 1350, safeTop: 64, safeBottom: 1286, coverH: 640, titleMax: 92, titleLines: 4, bodyMax: 3, logo: 150 },
};

const MARGIN = 84;

const VIOLET = '#4c0297';
const VIOLET_DARK = '#34016a';
const JAUNE = '#f9c900';
const NOIR = '#212320';
const BLANC = '#ffffff';
const LOGO = '/brand/circo7-square-512.png';

export const TITLE_FONT = (size: number) => `${size}px 'Config Titre', 'Arial Narrow', Impact, sans-serif`;
export const TEXT_FONT = (size: number, weight = 400) => `${weight} ${size}px Config, system-ui, sans-serif`;

/** Premières lignes de l'article : son chapeau, sinon le début du texte (sans HTML). */
export function storyExcerpt(article: Article): string {
  if (article.excerpt.trim()) return article.excerpt.trim();
  const doc = new DOMParser().parseFromString(article.content ?? '', 'text/html');
  // Un espace entre les paragraphes : « fin.Début » deviendrait un seul mot
  doc.body.querySelectorAll('p, h1, h2, h3, h4, li, br, blockquote').forEach((el) => el.append(' '));
  return (doc.body.textContent ?? '').replace(/\s+/g, ' ').trim();
}

/**
 * Image chargée et exportable. Une image d'un autre domaine sans CORS « salirait » le dessin pour toujours
 * (export PNG impossible) : on l'essaie d'abord sur un petit canevas à part, et on la refuse si elle le salit.
 * Gardée en mémoire : un visuel redessiné à chaque frappe (éditeur d'affiche) ne la recharge pas.
 */
const images = new Map<string, Promise<HTMLImageElement>>();

export function loadImage(src: string): Promise<HTMLImageElement> {
  let img = images.get(src);
  if (!img) {
    img = fetchImage(src).then((loaded) => {
      const probe = document.createElement('canvas').getContext('2d')!;
      probe.drawImage(loaded, 0, 0, 1, 1);
      probe.getImageData(0, 0, 1, 1); // lève une erreur si l'image n'est pas exportable
      return loaded;
    });
    img.catch(() => images.delete(src));
    images.set(src, img);
  }
  return img;
}

function fetchImage(src: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    // Image d'un autre domaine (stockage externe) : sans CORS, le dessin ne pourrait pas être exporté
    if (new URL(src, window.location.href).origin !== window.location.origin) img.crossOrigin = 'anonymous';
    img.onload = () => resolve(img);
    img.onerror = reject;
    img.src = src;
  });
}

/** Découpe le texte en lignes de largeur `max` ; au-delà de `maxLines`, la dernière ligne finit par « … ». */
export function wrap(
  ctx: CanvasRenderingContext2D,
  text: string,
  max: number,
  maxLines: number,
): { lines: string[]; cut: boolean } {
  const lines: string[] = [];
  let line = '';
  // Mots coupables après un trait d'union (« Friedrichshain-Kreuzberg ») : un mot long ne disparaît pas en « … »
  const pieces = text
    .split(/\s+/)
    .filter(Boolean)
    .flatMap((word) => word.split(/(?<=-)(?=.)/).map((part, i) => ({ part, space: i === 0 })));
  for (const { part, space } of pieces) {
    const next = line ? `${line}${space ? ' ' : ''}${part}` : part;
    if (ctx.measureText(next).width <= max || !line) {
      line = next;
    } else {
      lines.push(line);
      line = part;
    }
  }
  if (line) lines.push(line);
  const cut = lines.length > maxLines;
  lines.length = Math.min(lines.length, maxLines);
  if (cut && lines.length) {
    let last = lines[lines.length - 1];
    // Mot par mot ; un seul mot trop long : lettre par lettre
    while (last && ctx.measureText(`${last}…`).width > max)
      last = /\s/.test(last) ? last.replace(/\s*\S+$/, '') : last.slice(0, -1);
    lines[lines.length - 1] = `${last.replace(/[\s,;:.–—-]+$/, '')}…`;
  }
  return { lines, cut };
}

/** Image recadrée pour remplir le rectangle (comme `object-fit: cover`). */
function drawCover(ctx: CanvasRenderingContext2D, img: HTMLImageElement, x: number, y: number, w: number, h: number) {
  const scale = Math.max(w / img.naturalWidth, h / img.naturalHeight);
  const sw = w / scale;
  const sh = h / scale;
  ctx.drawImage(img, (img.naturalWidth - sw) / 2, (img.naturalHeight - sh) / 2, sw, sh, x, y, w, h);
}

/**
 * Logo dans le carré (x, y, side), en icône aux coins arrondis qui remplit tout le carré : celui du groupe d'action,
 * sinon (absent ou illisible) le logo carré de la circo 7.
 */
export async function drawLogo(ctx: CanvasRenderingContext2D, groupLogo: string | null, x: number, y: number, side: number) {
  for (const src of [groupLogo, LOGO]) {
    if (!src) continue;
    try {
      const img = await loadImage(src);
      ctx.save();
      ctx.beginPath();
      ctx.roundRect(x, y, side, side, Math.round(side * 0.22));
      ctx.clip();
      drawCover(ctx, img, x, y, side, side);
      ctx.restore();
      return;
    } catch {
      /* logo illisible : le suivant */
    }
  }
}

export interface VisualOptions {
  /** Story : libellé au-dessus du cadre du sticker « Lien ». */
  linkLabel: string;
  /** Adresse du site (ex. « circo7.fr ») : bas de la story, pied du post. */
  site: string;
  /** Date de publication déjà mise en forme. */
  date: string | null;
  byLabel: string;
}

export async function renderVisual(article: Article, format: VisualFormat, opts: VisualOptions): Promise<HTMLCanvasElement> {
  const L = LAYOUTS[format];
  const W = L.w;
  const TEXT_W = W - MARGIN * 2;
  const el = document.createElement('canvas');
  el.width = W;
  el.height = L.h;
  const ctx = el.getContext('2d')!;

  // Polices du site : chargées avant de mesurer le texte
  await Promise.all([
    document.fonts.load(TITLE_FONT(80)),
    document.fonts.load(TEXT_FONT(40)),
    document.fonts.load(TEXT_FONT(40, 700)),
  ]).catch(() => undefined);

  // Fond violet, plus sombre vers le bas (après l'image : son fondu arrive sur le violet du site)
  const bg = ctx.createLinearGradient(0, 0, 0, L.h);
  bg.addColorStop(0, VIOLET);
  bg.addColorStop(L.coverH / L.h, VIOLET);
  bg.addColorStop(1, VIOLET_DARK);
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, W, L.h);

  // Image de couverture : haut du visuel, fondue dans le violet
  let hasCover = false;
  if (article.cover_image) {
    try {
      const img = await loadImage(article.cover_image);
      drawCover(ctx, img, 0, 0, W, L.coverH);
      hasCover = true;
      const fade = ctx.createLinearGradient(0, L.coverH * 0.45, 0, L.coverH);
      fade.addColorStop(0, 'rgba(76,2,151,0)');
      fade.addColorStop(1, VIOLET);
      ctx.fillStyle = fade;
      ctx.fillRect(0, 0, W, L.coverH);
    } catch {
      /* couverture illisible : fond uni */
    }
  }

  // Logo en haut à droite (plus grand sur un fond uni)
  const logoSide = hasCover ? L.logo : Math.round(L.logo * 1.4);
  const logoY = format === 'story' ? L.safeTop - 30 : L.safeTop;
  await drawLogo(ctx, article.action_group_detail?.logo ?? null, W - MARGIN - logoSide, logoY, logoSide);

  // Bas du visuel. Story : libellé et cadre pointillé du sticker « Lien ». Post : adresse du site.
  const BOX_H = 150;
  const boxY = L.safeBottom - BOX_H;
  const labelY = boxY - 30;
  const footerTop = format === 'story' ? labelY - 60 : L.safeBottom - 50;

  // Bloc de texte : catégorie, titre, extrait, signature ; posé au-dessus du bas du visuel
  const category = article.category_detail?.name ?? '';
  const excerpt = storyExcerpt(article);
  const textTop = hasCover ? L.coverH - (format === 'story' ? 170 : 130) : logoY + logoSide + 60;
  const textBottom = footerTop - 30;

  // Titre : la plus grande taille qui tient dans le nombre de lignes du format
  let size = L.titleMax;
  let title: string[] = [];
  for (; size >= 56; size -= 4) {
    ctx.font = TITLE_FONT(size);
    const w = wrap(ctx, article.title.toUpperCase(), TEXT_W, L.titleLines);
    title = w.lines;
    if (!w.cut) break;
  }
  const titleLine = Math.round(size * 1.02);

  ctx.font = TEXT_FONT(40);
  const bodyLine = 56;
  const CAT_H = category ? 64 + 34 : 0;
  const BY_H = 50 + 40;
  const roomForBody = textBottom - textTop - CAT_H - title.length * titleLine - 36 - BY_H;
  const bodyLines = excerpt ? Math.max(0, Math.min(L.bodyMax, Math.floor(roomForBody / bodyLine))) : 0;
  const body = bodyLines ? wrap(ctx, excerpt, TEXT_W, bodyLines).lines : [];
  const blockH = CAT_H + title.length * titleLine + (body.length ? 36 + body.length * bodyLine : 0) + BY_H;
  // Sans image, le bloc est centré dans l'espace libre ; avec image, il commence sur le fondu
  let y = hasCover ? Math.max(textTop, textBottom - blockH) : textTop + Math.max(0, (textBottom - textTop - blockH) / 2);

  ctx.textBaseline = 'top';
  if (category) {
    ctx.font = TEXT_FONT(34, 800);
    const pad = 26;
    const w = Math.min(ctx.measureText(category.toUpperCase()).width + pad * 2, TEXT_W);
    ctx.fillStyle = JAUNE;
    ctx.beginPath();
    ctx.roundRect(MARGIN, y, w, 64, 32);
    ctx.fill();
    ctx.fillStyle = NOIR;
    ctx.fillText(category.toUpperCase(), MARGIN + pad, y + 15, TEXT_W - pad * 2);
    y += CAT_H;
  }

  ctx.font = TITLE_FONT(size);
  ctx.fillStyle = BLANC;
  for (const line of title) {
    ctx.fillText(line, MARGIN, y, TEXT_W);
    y += titleLine;
  }

  if (body.length) {
    y += 36;
    ctx.font = TEXT_FONT(40);
    ctx.fillStyle = 'rgba(255,255,255,.88)';
    for (const line of body) {
      ctx.fillText(line, MARGIN, y, TEXT_W);
      y += bodyLine;
    }
  }

  y += 40;
  ctx.font = TEXT_FONT(36, 700);
  ctx.fillStyle = JAUNE;
  const by = [`${opts.byLabel} ${article.author_name}`, opts.date].filter(Boolean).join(' · ');
  ctx.fillText(by, MARGIN, y, TEXT_W);

  ctx.textAlign = 'center';
  ctx.textBaseline = 'alphabetic';
  if (format === 'story') {
    // Libellé et cadre du sticker « Lien »
    ctx.font = TEXT_FONT(38, 800);
    ctx.fillStyle = BLANC;
    ctx.fillText(`${opts.linkLabel} ↓`, W / 2, labelY);
    ctx.setLineDash([18, 14]);
    ctx.lineWidth = 5;
    ctx.strokeStyle = 'rgba(255,255,255,.75)';
    ctx.beginPath();
    ctx.roundRect(W / 2 - 330, boxY, 660, BOX_H, 40);
    ctx.stroke();
    ctx.setLineDash([]);
    // Adresse du site, sous la zone protégée (visible quand on regarde la story en entier)
    ctx.font = TEXT_FONT(32, 700);
    ctx.fillStyle = 'rgba(255,255,255,.7)';
    ctx.fillText(opts.site, W / 2, L.safeBottom + 90);
  } else {
    // Post : filet et adresse du site, en pied
    ctx.fillStyle = 'rgba(255,255,255,.25)';
    ctx.fillRect(MARGIN, footerTop, TEXT_W, 2);
    ctx.font = TEXT_FONT(34, 700);
    ctx.fillStyle = 'rgba(255,255,255,.85)';
    ctx.fillText(opts.site, W / 2, L.safeBottom);
  }
  ctx.textAlign = 'start';

  return el;
}

export function canvasToFile(el: HTMLCanvasElement, name: string): Promise<File> {
  return new Promise((resolve, reject) =>
    el.toBlob(
      (blob) => (blob ? resolve(new File([blob], name, { type: 'image/png' })) : reject(new Error('export'))),
      'image/png',
    ),
  );
}
