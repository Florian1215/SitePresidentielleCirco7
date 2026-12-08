/**
 * Affiches d'un groupe d'action (PNG), faites dans l'éditeur d'affiche (/groupes/<slug>/affiche) :
 * un titre en plusieurs lignes (couleur et surlignage au choix, couleurs du site uniquement), les prochains
 * rendez-vous du groupe en cartes simplifiées, le logo du groupe en bas à droite, et en bas à gauche un QR code vers
 * la page du groupe (ou son adresse).
 *
 * Tout est dessiné sur une largeur de 1080 ; l'affiche A4 est agrandie à l'export (300 dpi).
 */
import type { Lang } from './i18n';
import type { CampaignEvent } from './models';
import { renderQr } from './qr';
import { TEXT_FONT, TITLE_FONT, drawLogo, loadImage, wrap } from './story';

/** Couleurs proposées : celles du site. */
export const SWATCHES = {
  violet: { hex: '#4c0297', name: 'Violet' },
  'violet-vif': { hex: '#7b13d6', name: 'Violet vif' },
  rouge: { hex: '#d1271c', name: 'Rouge' },
  noir: { hex: '#212320', name: 'Noir' },
  creme: { hex: '#fffcf4', name: 'Crème' },
  blanc: { hex: '#ffffff', name: 'Blanc' },
  jaune: { hex: '#f9c900', name: 'Jaune' },
  lavande: { hex: '#e5cbff', name: 'Lavande' },
  rose: { hex: '#ffd2cf', name: 'Rose' },
} as const;
export type SwatchName = keyof typeof SWATCHES;
/** Une couleur du site, ou une couleur précise choisie à la roue (« #rrggbb »). */
export type Swatch = SwatchName | `#${string}`;

export const isCustom = (s: Swatch): s is `#${string}` => s.startsWith('#');
export const colorHex = (s: Swatch) => (isCustom(s) ? s : SWATCHES[s].hex);

/** Fond foncé : textes du pied en clair. */
const DARK: SwatchName[] = ['violet', 'violet-vif', 'rouge', 'noir'];
export function isDark(s: Swatch) {
  if (!isCustom(s)) return DARK.includes(s);
  // Couleur précise : d'après sa luminance
  const n = parseInt(s.slice(1, 7), 16);
  const lin = (c: number) => ((c /= 255) <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4);
  const L = 0.2126 * lin((n >> 16) & 255) + 0.7152 * lin((n >> 8) & 255) + 0.0722 * lin(n & 255);
  return L < 0.4;
}

export type PosterFormat = 'story' | 'post' | 'square' | 'a4';

interface FormatSpec {
  name: string;
  /** Hauteur (pour une largeur de 1080). */
  h: number;
  /** Zone sûre (story : Instagram couvre le haut et le bas). */
  top: number;
  bottom: number;
  /** Agrandissement à l'export. */
  scale: number;
  titleMax: number;
  footer: number;
}

export const FORMATS: Record<PosterFormat, FormatSpec> = {
  story: { name: 'Story Instagram', h: 1920, top: 210, bottom: 1710, scale: 1, titleMax: 150, footer: 170 },
  post: { name: 'Post Instagram', h: 1350, top: 80, bottom: 1270, scale: 1, titleMax: 128, footer: 140 },
  square: { name: 'Carré', h: 1080, top: 72, bottom: 1008, scale: 1, titleMax: 112, footer: 120 },
  // A4 portrait : 1080 × 1527,6, exporté en 2480 × 3508 (300 dpi)
  a4: { name: 'Affiche A4', h: 1527.6, top: 90, bottom: 1438, scale: 2480 / 1080, titleMax: 140, footer: 170 },
};

export const W = 1080;
const M = 80;

export interface TitleLine {
  text: string;
  color: Swatch;
  /** Fond surligné derrière la ligne (null : aucun). */
  highlight: Swatch | null;
  /** Ligne masquée sur l'affiche (gardée dans l'éditeur). */
  hidden?: boolean;
}

export interface PosterState {
  format: PosterFormat;
  background: Swatch;
  /** Petit texte au-dessus du titre (nom du groupe) ; vide : aucun. */
  eyebrow: string;
  eyebrowColor: Swatch;
  lines: TitleLine[];
  align: 'left' | 'center';
  /** Rendez-vous affichés, dans l'ordre de l'agenda. */
  eventIds: string[];
  /** QR code vers la page du groupe (sans QR code, aucun lien). */
  qr: boolean;
  /** Titre d'un rendez-vous sur l'affiche, s'il est changé (sinon le sien, sans la ville en tête). */
  eventTitles: Record<string, string>;
  /** Lieu d'un rendez-vous sur l'affiche, s'il est changé (sinon le sien). */
  eventPlaces: Record<string, string>;
  /** Rendez-vous dont le titre, ou le lieu, n'est pas affiché (œil). */
  hiddenTitles: string[];
  hiddenPlaces: string[];
  /** Rendez-vous en images seulement (comme sur le site), deux par ligne. */
  imagesOnly: boolean;
  /** Sur-titre masqué sur l'affiche. */
  eyebrowHidden: boolean;
  /** Langue des dates et des petits textes de l'affiche. */
  lang: Lang;
}

/** Textes de l'affiche, dans sa langue. */
export const POSTER_WORDS: Record<Lang, { title: [string, string]; qr: string; locale: string; none: string }> = {
  fr: { title: ['Nos prochains', 'rendez-vous'], qr: 'Toutes nos infos', locale: 'fr-FR', none: 'Choisissez des rendez-vous' },
  en: { title: ['Our upcoming', 'events'], qr: 'All our news', locale: 'en-GB', none: 'Choose some events' },
  de: { title: ['Unsere nächsten', 'Termine'], qr: 'Alle Infos', locale: 'de-DE', none: 'Wähle Termine aus' },
};

/** Parties de l'affiche (coordonnées sur 1080 de large) : cadre de sélection dans l'éditeur. */
export type PosterPart = 'title' | 'events' | 'logo' | 'qr';
export type Box = { x: number; y: number; w: number; h: number };

export interface PosterResult {
  boxes: Partial<Record<PosterPart, Box>>;
  /** Rendez-vous choisis qui ne tiennent pas dans ce format. */
  hidden: number;
}

export interface PosterData {
  events: CampaignEvent[];
  logo: string | null;
  /** Adresse de la page du groupe (QR code, ou texte en pied). */
  url: string;
  /** Ville de chaque rendez-vous à côté des heures : oui pour toute la circo, non pour un groupe (sa ville va de soi). */
  showCity: boolean;
}

let fontsReady: Promise<unknown> | null = null;
const loadFonts = () =>
  (fontsReady ??= Promise.all([
    document.fonts.load(TITLE_FONT(80)),
    document.fonts.load(TEXT_FONT(40)),
    document.fonts.load(TEXT_FONT(40, 700)),
    document.fonts.load(TEXT_FONT(40, 800)),
  ]).catch(() => undefined));

const qrs = new Map<string, Promise<HTMLCanvasElement>>();
/** QR code sans fond (aucun cadre) : modules de la couleur demandée, directement sur le fond de l'affiche. */
const qrFor = (url: string, color: string) => {
  const key = `${color} ${url}`;
  let qr = qrs.get(key);
  if (!qr) qrs.set(key, (qr = renderQr(url, { style: 'classic', fg: color, bg: null })));
  return qr;
};

/** Date et heures d'un rendez-vous, dans la langue de l'affiche (heures Zetkin « flottantes » : lues telles quelles). */
function eventDate(e: CampaignEvent, lang: Lang) {
  const locale = POSTER_WORDS[lang].locale;
  const start = new Date(e.start);
  const end = new Date(e.end);
  const fmt = (d: Date, o: Intl.DateTimeFormatOptions) => d.toLocaleString(locale, o);
  const hour = (d: Date) => {
    const s = fmt(d, { hour: '2-digit', minute: '2-digit', hour12: false });
    return lang === 'fr' ? s.replace(':', 'h') : s;
  };
  const sameDay = start.toDateString() === end.toDateString();
  return {
    day: String(start.getDate()),
    month: fmt(start, { month: 'short' }).replace('.', '').toUpperCase(),
    weekday: fmt(start, { weekday: 'short' }).replace('.', ''),
    hours: sameDay ? `${hour(start)} – ${hour(end)}` : `${hour(start)} → ${fmt(end, { day: 'numeric', month: 'short' })}`,
  };
}

/** Dessine l'affiche dans `el` (redimensionné) ; `scale` : 1 pour l'aperçu, celui du format pour l'export. */
export async function renderPoster(
  el: HTMLCanvasElement,
  state: PosterState,
  data: PosterData,
  { scale = 1, preview = false } = {},
): Promise<PosterResult> {
  const F = FORMATS[state.format];
  await loadFonts();
  // Images d'abord : le dessin se fait ensuite d'un seul coup (pas de clignotement de l'aperçu)
  // Violet sur un fond clair, crème sur un fond foncé : lisible sans cadre blanc
  const qrColor = isDark(state.background) ? SWATCHES.creme.hex : SWATCHES.violet.hex;
  const qr = state.qr ? await qrFor(data.url, qrColor).catch(() => null) : null;

  el.width = Math.round(W * scale);
  el.height = Math.round(F.h * scale);
  const ctx = el.getContext('2d')!;
  ctx.setTransform(scale, 0, 0, scale, 0, 0);
  const boxes: PosterResult['boxes'] = {};

  // Fond
  ctx.fillStyle = colorHex(state.background);
  ctx.fillRect(0, 0, W, F.h);
  const dark = isDark(state.background);

  // Logo du groupe dans le coin en bas à droite ; QR code (en option) dans le coin en bas à gauche
  const CORNER = 44;
  const logoSide = Math.round(F.footer * 0.82);
  const logoY = F.h - CORNER - logoSide;
  await drawLogo(ctx, data.logo, W - CORNER - logoSide, logoY, logoSide);
  boxes.logo = { x: W - CORNER - logoSide, y: logoY, w: logoSide, h: logoSide };
  ctx.textBaseline = 'alphabetic';
  // Bas des rendez-vous : au-dessus du QR code, sinon jusqu'au logo (plus de place pour les cartes)
  let footerTop = logoY;
  if (qr) {
    const qrSide = F.footer;
    const qrY = F.h - CORNER - qrSide;
    ctx.drawImage(qr, CORNER, qrY, qrSide, qrSide);
    ctx.font = TEXT_FONT(Math.round(qrSide * 0.2), 800);
    ctx.fillStyle = dark ? SWATCHES.creme.hex : SWATCHES.violet.hex;
    ctx.fillText(`← ${POSTER_WORDS[state.lang].qr}`, CORNER + qrSide + 24, qrY + qrSide / 2 + qrSide * 0.07);
    boxes.qr = { x: CORNER, y: qrY, w: qrSide, h: qrSide };
    footerTop = Math.min(footerTop, qrY);
  }

  // Titre : sur-titre, puis les lignes (même taille, la plus grande qui tient)
  let y = F.top;
  const titleTop = y;
  if (state.eyebrow.trim() && !state.eyebrowHidden) {
    ctx.font = TEXT_FONT(34, 800);
    ctx.fillStyle = colorHex(state.eyebrowColor);
    ctx.textBaseline = 'top';
    const text = state.eyebrow.trim().toUpperCase();
    const tw = Math.min(ctx.measureText(text).width, W - M * 2);
    ctx.fillText(text, state.align === 'center' ? (W - tw) / 2 : M, y, W - M * 2);
    y += 62;
  }
  // Lignes masquées (œil) : pas sur l'affiche ; sans titre, les rendez-vous prennent sa place
  const lines = state.lines.filter((l) => l.text.trim() && !l.hidden);
  let size = F.titleMax;
  const pad = (s: number) => Math.round(s * 0.22);
  for (; size > 48; size -= 4) {
    ctx.font = TITLE_FONT(size);
    const fits = lines.every(
      (l) => ctx.measureText(l.text.trim().toUpperCase()).width + (l.highlight ? pad(size) * 2 : 0) <= W - M * 2,
    );
    if (fits) break;
  }
  ctx.font = TITLE_FONT(size);
  ctx.textBaseline = 'middle';
  for (const [i, l] of lines.entries()) {
    const text = l.text.trim().toUpperCase();
    const tw = Math.min(ctx.measureText(text).width, W - M * 2);
    const px = l.highlight ? pad(size) : 0;
    const boxW = tw + px * 2;
    const boxX = state.align === 'center' ? (W - boxW) / 2 : M;
    const lineH = Math.round(size * (l.highlight ? 1.24 : 1.04));
    // Deux lignes surlignées qui se suivent : un petit espace entre les deux fonds
    if (i > 0 && l.highlight && lines[i - 1].highlight) y += 10;
    if (l.highlight) {
      ctx.fillStyle = colorHex(l.highlight);
      ctx.beginPath();
      ctx.roundRect(boxX, y, boxW, lineH, 8);
      ctx.fill();
    }
    ctx.fillStyle = colorHex(l.color);
    // La police des titres est un peu haute : léger décalage pour centrer les capitales dans le fond
    ctx.fillText(text, boxX + px, y + lineH / 2 + size * 0.06, W - M * 2);
    y += lineH;
  }
  // Ni sur-titre ni titre : les rendez-vous commencent en haut
  if (y > titleTop) {
    boxes.title = { x: M, y: titleTop, w: W - M * 2, h: y - titleTop };
    y += 56;
  }

  // Rendez-vous : cartes de la même hauteur, entre le titre et le pied
  const chosen = data.events.filter((e) => state.eventIds.includes(e.id));
  const areaTop = y;
  const areaH = footerTop - 36 - areaTop;
  const GAP = 22;
  let shown: CampaignEvent[];
  if (state.imagesOnly) {
    // Images seulement : deux par ligne, format de l'image du site (16:10), plus basses s'il le faut
    const tileW = (W - M * 2 - GAP) / 2;
    const MIN_TILE = 150;
    const rowsFit = Math.max(0, Math.floor((areaH + GAP) / (MIN_TILE + GAP)));
    shown = chosen.slice(0, rowsFit * 2);
    const rows = Math.ceil(shown.length / 2);
    const tileH = rows ? Math.min(tileW / 1.6, (areaH - GAP * (rows - 1)) / rows) : 0;
    const blockH = tileH * rows + GAP * (rows - 1);
    const top = areaTop + Math.max(0, (areaH - blockH) / 2);
    if (shown.length) boxes.events = { x: M, y: top, w: W - M * 2, h: blockH };
    const images = await Promise.all(shown.map((e) => (e.image ? loadImage(e.image).catch(() => null) : null)));
    for (const [i, e] of shown.entries()) {
      const row = Math.floor(i / 2);
      // Nombre impair : le dernier reste à gauche, sur sa ligne
      const tx = M + (i % 2) * (tileW + GAP);
      drawEventTile(ctx, e, images[i], state.lang, tx, top + row * (tileH + GAP), tileW, tileH, dark);
    }
  } else {
    const MIN_H = 140;
    const MAX_H = state.format === 'story' ? 330 : 280;
    const fit = Math.max(0, Math.floor((areaH + GAP) / (MIN_H + GAP)));
    shown = chosen.slice(0, fit);
    const cardH = shown.length ? Math.min(MAX_H, (areaH - GAP * (shown.length - 1)) / shown.length) : 0;
    // Peu de rendez-vous : le bloc est centré dans l'espace libre
    let cy = areaTop + Math.max(0, (areaH - (cardH * shown.length + GAP * (shown.length - 1))) / 2);
    if (shown.length) boxes.events = { x: M, y: cy, w: W - M * 2, h: cardH * shown.length + GAP * (shown.length - 1) };
    // Images des rendez-vous (Zetkin, CORS autorisé) ; illisible : fond violet
    const images = await Promise.all(shown.map((e) => (e.image ? loadImage(e.image).catch(() => null) : null)));
    for (const [i, e] of shown.entries()) {
      const title = state.hiddenTitles.includes(e.id) ? '' : state.eventTitles[e.id]?.trim() || shortTitle(e);
      const place = state.hiddenPlaces.includes(e.id) ? '' : state.eventPlaces[e.id]?.trim() || eventPlace(e);
      drawEventCard(ctx, e, title, place, data.showCity, images[i], state.lang, M, cy, W - M * 2, cardH, dark);
      cy += cardH + GAP;
    }
  }
  if (!shown.length && preview && areaH > 80) {
    // Aperçu seulement : où vont les rendez-vous
    ctx.setLineDash([16, 12]);
    ctx.lineWidth = 4;
    ctx.strokeStyle = dark ? 'rgba(255,255,255,.5)' : 'rgba(76,2,151,.35)';
    ctx.beginPath();
    ctx.roundRect(M, areaTop, W - M * 2, Math.min(areaH, 360), 28);
    ctx.stroke();
    ctx.setLineDash([]);
    ctx.font = TEXT_FONT(34, 700);
    ctx.textAlign = 'center';
    ctx.fillStyle = dark ? 'rgba(255,255,255,.75)' : SWATCHES.violet.hex;
    ctx.fillText(POSTER_WORDS[state.lang].none, W / 2, areaTop + Math.min(areaH, 360) / 2);
    ctx.textAlign = 'start';
    boxes.events = { x: M, y: areaTop, w: W - M * 2, h: Math.min(areaH, 360) };
  }

  ctx.setTransform(1, 0, 0, 1, 0, 0);
  return { boxes, hidden: chosen.length - shown.length };
}

/** Lieu d'un rendez-vous sur une ligne. */
export const eventPlace = (e: CampaignEvent) => e.location.replace(/\s*\n+\s*/g, ', ').trim();

/** Titre sans le nom de la ville en tête (« Berlin - Stammtisch… ») : la ville est déjà écrite au-dessus. */
export function shortTitle(e: CampaignEvent) {
  if (!e.city) return e.title;
  const city = e.city.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  return e.title.replace(new RegExp(`^${city}\\s*[-–—:|]\\s*`, 'i'), '') || e.title;
}

/**
 * Image d'un rendez-vous comme sur le site : l'affiche entière, sur un fond flouté de la même image ; sans image,
 * dégradé violet.
 */
function drawEventImage(
  ctx: CanvasRenderingContext2D,
  img: HTMLImageElement | null,
  x: number,
  y: number,
  w: number,
  h: number,
  radii: number | number[],
) {
  ctx.save();
  ctx.beginPath();
  ctx.roundRect(x, y, w, h, radii);
  ctx.clip();
  const g = ctx.createLinearGradient(x, y, x + w, y + h);
  g.addColorStop(0, SWATCHES.violet.hex);
  g.addColorStop(1, SWATCHES['violet-vif'].hex);
  ctx.fillStyle = g;
  ctx.fillRect(x, y, w, h);
  if (img) {
    const cover = Math.max(w / img.naturalWidth, h / img.naturalHeight) * 1.2;
    const fit = Math.min(w / img.naturalWidth, h / img.naturalHeight);
    if ('filter' in ctx) {
      ctx.filter = 'blur(14px) saturate(1.2)';
      ctx.globalAlpha = 0.75;
      const cw = img.naturalWidth * cover;
      const ch = img.naturalHeight * cover;
      ctx.drawImage(img, x + (w - cw) / 2, y + (h - ch) / 2, cw, ch);
      ctx.filter = 'none';
      ctx.globalAlpha = 1;
    }
    const fw = img.naturalWidth * fit;
    const fh = img.naturalHeight * fit;
    ctx.drawImage(img, x + (w - fw) / 2, y + (h - fh) / 2, fw, fh);
  }
  ctx.restore();
}

/** Feuille de calendrier : mois sur bande rouge, jour, jour de la semaine. */
function drawDateSheet(
  ctx: CanvasRenderingContext2D,
  d: ReturnType<typeof eventDate>,
  bx: number,
  by: number,
  bw: number,
  bh: number,
) {
  const band = Math.round(bh * 0.27);
  const r = Math.round(bw * 0.17);
  ctx.save();
  ctx.shadowColor = 'rgba(0,0,0,.3)';
  ctx.shadowBlur = 14;
  ctx.shadowOffsetY = 4;
  ctx.fillStyle = '#ffffff';
  ctx.beginPath();
  ctx.roundRect(bx, by, bw, bh, r);
  ctx.fill();
  ctx.restore();
  ctx.save();
  ctx.beginPath();
  ctx.roundRect(bx, by, bw, bh, r);
  ctx.clip();
  ctx.fillStyle = SWATCHES.rouge.hex;
  ctx.fillRect(bx, by, bw, band);
  ctx.restore();
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillStyle = '#ffffff';
  ctx.font = TEXT_FONT(Math.round(band * 0.6), 800);
  ctx.fillText(d.month, bx + bw / 2, by + band / 2 + 1, bw - 8);
  ctx.font = TITLE_FONT(Math.round(bh * 0.42));
  ctx.fillStyle = SWATCHES.noir.hex;
  ctx.fillText(d.day, bx + bw / 2, by + band + (bh - band) * 0.43);
  ctx.font = TEXT_FONT(Math.round(bh * 0.15), 700);
  ctx.fillStyle = '#4a4a4a';
  ctx.fillText(d.weekday, bx + bw / 2, by + bh - (bh - band) * 0.17, bw - 8);
  ctx.textAlign = 'start';
}

/** Mode « images seulement » : l'image du rendez-vous comme sur le site, la date en bas à gauche. */
function drawEventTile(
  ctx: CanvasRenderingContext2D,
  e: CampaignEvent,
  img: HTMLImageElement | null,
  lang: Lang,
  x: number,
  y: number,
  w: number,
  h: number,
  onDark: boolean,
) {
  const R = 22;
  ctx.save();
  ctx.shadowColor = onDark ? 'rgba(0,0,0,.3)' : 'rgba(33,35,32,.16)';
  ctx.shadowBlur = 24;
  ctx.shadowOffsetY = 8;
  ctx.fillStyle = SWATCHES.violet.hex;
  ctx.beginPath();
  ctx.roundRect(x, y, w, h, R);
  ctx.fill();
  ctx.restore();
  drawEventImage(ctx, img, x, y, w, h, R);
  // Feuille de calendrier comme sur le site (64 px sur une carte d'environ 400 px de large)
  const bw = Math.round(Math.min(w * 0.17, h * 0.3));
  const bh = Math.round(bw * 1.22);
  drawDateSheet(ctx, eventDate(e, lang), x + Math.round(bw * 0.22), y + h - bh - Math.round(bw * 0.2), bw, bh);
}

/** Carte d'un rendez-vous : son image avec la date, heure et ville, titre, lieu (pas de description ni de bouton). */
function drawEventCard(
  ctx: CanvasRenderingContext2D,
  e: CampaignEvent,
  name: string,
  placeText: string,
  showCity: boolean,
  img: HTMLImageElement | null,
  lang: Lang,
  x: number,
  y: number,
  w: number,
  h: number,
  onDark: boolean,
) {
  const d = eventDate(e, lang);
  const p = Math.round(h * 0.11);
  // Texte un peu plus grand sur une carte haute, sans déborder de sa largeur
  const f = Math.min(h / 200, 1.1);

  ctx.save();
  ctx.shadowColor = onDark ? 'rgba(0,0,0,.25)' : 'rgba(33,35,32,.12)';
  ctx.shadowBlur = 24;
  ctx.shadowOffsetY = 8;
  ctx.fillStyle = '#ffffff';
  ctx.beginPath();
  ctx.roundRect(x, y, w, h, 26);
  ctx.fill();
  ctx.restore();

  // Image du rendez-vous à gauche de la carte, la date par-dessus
  const iw = Math.round(Math.min(h * 1.5, w * 0.3));
  drawEventImage(ctx, img, x, y, iw, h, [26, 0, 0, 26]);
  const bh = Math.round(h * 0.54);
  const bw = Math.round(bh * 0.8);
  // En bas à gauche de l'image
  drawDateSheet(ctx, d, x + Math.round(h * 0.06), y + h - bh - Math.round(h * 0.06), bw, bh);

  // Texte : heures et ville, titre (2 lignes au plus), lieu
  const tx = x + iw + Math.round(p * 1.2);
  const tw = x + w - p - tx;
  const room = h - p * 1.4;
  const place0 = placeText;
  const meta = [d.hours, showCity && e.city].filter(Boolean).join(' · ');
  // Titre sur 2 lignes au plus quand il y a un lieu (3 sinon), le lieu en gris juste après. S'il manque de la
  // place : le texte rapetisse un peu (jusqu'à 75 %), puis moins de lignes de titre, le lieu en dernier recours
  let k = 1;
  let metaSize = 0;
  let titleSize = 0;
  let placeSize = 0;
  const heightOf = (titleLines: number, withPlace: boolean) =>
    metaSize * 1.25 + 8 * k + titleLines * titleSize * 1.14 + (withPlace ? 6 * k + placeSize * 1.25 : 0);
  let title: string[] = [];
  for (; ; k -= 0.05) {
    metaSize = Math.round(32 * f * k);
    titleSize = Math.round(41 * f * k);
    placeSize = Math.round(29 * f * k);
    ctx.font = TEXT_FONT(titleSize, 800);
    title = name ? wrap(ctx, name, tw, place0 ? 2 : 3).lines : [];
    if (heightOf(title.length, !!place0) <= room || k <= 0.75) break;
  }
  for (let n = title.length - 1; n >= 1 && heightOf(title.length, !!place0) > room; n--) title = wrap(ctx, name, tw, n).lines;
  const place = heightOf(title.length, !!place0) <= room ? place0 : '';
  const blockH = heightOf(title.length, !!place);
  let ty = y + (h - blockH) / 2;
  ctx.textBaseline = 'top';
  ctx.font = TEXT_FONT(metaSize, 800);
  ctx.fillStyle = SWATCHES.rouge.hex;
  ctx.fillText(meta, tx, ty, tw);
  ty += metaSize * 1.25 + 8 * k;
  ctx.font = TEXT_FONT(titleSize, 800);
  ctx.fillStyle = SWATCHES.noir.hex;
  for (const line of title) {
    ctx.fillText(line, tx, ty, tw);
    ty += titleSize * 1.14;
  }
  if (place) {
    ty += 6 * k;
    ctx.font = TEXT_FONT(placeSize, 500);
    ctx.fillStyle = '#4a4a4a';
    ctx.fillText(wrap(ctx, place, tw, 1).lines[0] ?? '', tx, ty, tw);
  }
}

/** Modèles prêts à l'emploi : format et couleurs (le texte et les rendez-vous choisis sont gardés). */
export interface PosterPreset {
  id: string;
  name: string;
  format: PosterFormat;
  background: Swatch;
  eyebrowColor: Swatch;
  lines: Pick<TitleLine, 'color' | 'highlight'>[];
  align: PosterState['align'];
  qr: boolean;
}

export const PRESETS: PosterPreset[] = [
  {
    id: 'story-violet',
    name: 'Story violette',
    format: 'story',
    background: 'violet',
    eyebrowColor: 'jaune',
    lines: [
      { color: 'creme', highlight: null },
      { color: 'blanc', highlight: 'rouge' },
    ],
    align: 'center',
    qr: false,
  },
  {
    id: 'post-creme',
    name: 'Post crème',
    format: 'post',
    background: 'creme',
    eyebrowColor: 'rouge',
    lines: [
      { color: 'violet', highlight: null },
      { color: 'blanc', highlight: 'rouge' },
    ],
    align: 'center',
    qr: false,
  },
  {
    id: 'post-rouge',
    name: 'Post rouge',
    format: 'post',
    background: 'rouge',
    eyebrowColor: 'creme',
    lines: [
      { color: 'blanc', highlight: null },
      { color: 'blanc', highlight: 'violet' },
    ],
    align: 'left',
    qr: false,
  },
  {
    id: 'a4-print',
    name: 'Affiche à imprimer',
    format: 'a4',
    background: 'creme',
    eyebrowColor: 'violet',
    lines: [
      { color: 'violet', highlight: null },
      { color: 'creme', highlight: 'violet' },
    ],
    align: 'center',
    qr: false,
  },
  {
    id: 'square-jaune',
    name: 'Carré jaune',
    format: 'square',
    background: 'jaune',
    eyebrowColor: 'violet',
    lines: [
      { color: 'violet', highlight: null },
      { color: 'jaune', highlight: 'violet' },
    ],
    align: 'left',
    qr: false,
  },
];

/** Applique un modèle : couleurs ligne par ligne (les lignes en plus prennent celles de la dernière). */
export function applyPreset(state: PosterState, preset: PosterPreset): PosterState {
  return {
    ...state,
    format: preset.format,
    background: preset.background,
    eyebrowColor: preset.eyebrowColor,
    align: preset.align,
    qr: preset.qr,
    lines: state.lines.map((l, i) => ({ ...l, ...preset.lines[Math.min(i, preset.lines.length - 1)] })),
  };
}
