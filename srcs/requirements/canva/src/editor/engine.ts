/**
 * Moteur de l'éditeur, autour d'un canevas Fabric.js : pages, historique (annuler / rétablir), aimantation,
 * calques, presse-papiers, images (filtres, masques, recadrage), modèles et rendu hors écran (miniatures, export).
 *
 * Le canevas occupe tout l'espace de travail : la page y est placée par la transformation de la vue (zoom, défilement)
 * et découpée (clipPath), si bien qu'un objet qui dépasse de la page reste manipulable, comme dans Canva.
 * Les objets sont centrés sur leur position (left/top = centre, valeur par défaut de Fabric 7).
 */
import {
  ActiveSelection,
  Canvas,
  Circle,
  FabricImage,
  FabricObject,
  Group,
  InteractiveFabricObject,
  Path,
  PencilBrush,
  Point,
  Polygon,
  Rect,
  Shadow,
  StaticCanvas,
  Textbox,
  cache,
  classRegistry,
  filters,
  util,
} from 'fabric';
import QRCode from 'qrcode';
import { BRAND, TEXT_FONT } from '../lib/brand';
import type { DesignData, PageData } from '../lib/designs';
import { uid } from '../lib/designs';
import { loadFont, loadFontsFor } from '../lib/fonts';
import { toFabric } from './paint';
import type { Paint } from './paint';
import { createLine, createMask, createShape } from './shapes';
import type { LineKind, MaskKind, ShapeKind } from './shapes';
import { unit } from './templates';
import type { TemplateLayout } from './templates';

// ---------- Réglages globaux de Fabric ----------

/** Propriétés propres à l'éditeur, enregistrées avec chaque objet. */
FabricObject.customProperties = ['uid', 'name', 'kind', 'locked', 'mask', 'radius', 'adjust', 'crop', 'qr', 'caseOrig', 'clip', 'erase', 'layer'];

// Poignées façon Canva : ronds blancs cerclés de violet
Object.assign(InteractiveFabricObject.ownDefaults, {
  transparentCorners: false,
  cornerColor: '#ffffff',
  cornerStrokeColor: BRAND.violetVif,
  borderColor: BRAND.violetVif,
  cornerStyle: 'circle',
  cornerSize: 12,
  touchCornerSize: 28,
  borderScaleFactor: 2,
  padding: 2,
  borderOpacityWhenMoving: 0.6,
});

// ---------- Types ----------

export type Kind = 'background' | 'bgimage' | 'qr';
export type MarqueeKind = 'rect' | 'ellipse' | 'lasso';
type Pt = { x: number; y: number };
export type FilterPreset = 'none' | 'grayscale' | 'sepia' | 'vintage' | 'kodachrome' | 'polaroid' | 'violet' | 'rouge' | 'invert';

export interface Adjust {
  brightness: number;
  contrast: number;
  saturation: number;
  blur: number;
  hue: number;
  preset: FilterPreset;
}

export const NO_ADJUST: Adjust = { brightness: 0, contrast: 0, saturation: 0, blur: 0, hue: 0, preset: 'none' };

/** Recadrage : part retirée de chaque côté (0 à 1). */
export interface Crop {
  l: number;
  t: number;
  r: number;
  b: number;
}

export interface QrSpec {
  url: string;
  color: string;
  bg: string;
}

export type SelectionType = 'none' | 'text' | 'image' | 'qr' | 'shape' | 'line' | 'group' | 'multi' | 'adjust';

/** Calques spéciaux (« Nouveau calque ») : dessin (groupe qui reçoit les traits), réglages, couleur unie. */
export type LayerType = 'draw' | 'adjust' | 'solid';

export type AlignEdge = 'left' | 'center' | 'right' | 'top' | 'middle' | 'bottom';

/** Propriété propre à l'éditeur (customProperties). */
export function getProp<T = unknown>(o: FabricObject | undefined, key: string): T | undefined {
  return o ? ((o as unknown as Record<string, unknown>)[key] as T | undefined) : undefined;
}
export function setProp(o: FabricObject, key: string, value: unknown) {
  (o as unknown as Record<string, unknown>)[key] = value;
}

const isBackground = (o: FabricObject) => {
  const k = getProp<Kind>(o, 'kind');
  return k === 'background' || k === 'bgimage';
};
export const isText = (o: FabricObject | undefined): o is Textbox => o instanceof Textbox;
export const isImage = (o: FabricObject | undefined): o is FabricImage => o instanceof FabricImage;

/** Nom d'un calque (panneau « Calques »). */
export function layerLabel(o: FabricObject): string {
  const name = getProp<string>(o, 'name');
  if (name) return name;
  if (isText(o)) return o.text.replace(/\s+/g, ' ').trim().slice(0, 40) || 'Texte';
  if (getProp(o, 'kind') === 'qr') return 'QR code';
  if (getProp(o, 'kind') === 'background') return 'Fond';
  const layer = getProp<LayerType>(o, 'layer');
  if (layer === 'adjust') return 'Réglages';
  if (layer === 'solid') return 'Couleur unie';
  if (layer === 'draw') return 'Calque de dessin';
  if (isImage(o)) return 'Image';
  if (o instanceof Group) return `Groupe (${o.size()})`;
  if (o.type === 'path' && (!o.fill || o.fill === 'transparent')) return 'Ligne / dessin';
  return 'Forme';
}

export function selectionType(objects: FabricObject[]): SelectionType {
  if (!objects.length) return 'none';
  if (objects.length > 1) return 'multi';
  const o = objects[0];
  if (getProp(o, 'layer') === 'adjust') return 'adjust';
  if (isText(o)) return 'text';
  if (getProp(o, 'kind') === 'qr') return 'qr';
  if (isImage(o)) return 'image';
  if (o instanceof Group) return 'group';
  if (o.type === 'path' && (!o.fill || o.fill === 'transparent')) return 'line';
  return 'shape';
}

// ---------- Calque de réglages ----------

/** Filtre CSS des réglages (luminosité, contraste, saturation, teinte : -100 à 100, teinte en degrés). */
export function adjustCss(a: Adjust) {
  return `brightness(${1 + a.brightness / 100}) contrast(${1 + a.contrast / 100}) saturate(${1 + a.saturation / 100}) hue-rotate(${a.hue}deg)`;
}

/**
 * Calque de réglages (comme dans Photoshop) : il ne dessine rien lui-même, il redessine ce qui est déjà peint en
 * dessous de lui avec ses réglages (filtre CSS du canevas). Il couvre la page ; la découpe de la page fait le reste.
 */
export class AdjustLayer extends Rect {
  static override type = 'AdjustLayer';

  override render(ctx: CanvasRenderingContext2D) {
    if (!this.visible || !this.opacity) return;
    const a = { ...NO_ADJUST, ...(getProp<Adjust>(this, 'adjust') ?? {}) };
    ctx.save();
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.globalAlpha = this.opacity;
    ctx.filter = adjustCss(a);
    ctx.drawImage(ctx.canvas, 0, 0);
    ctx.restore();
  }
}
classRegistry.setClass(AdjustLayer);

// ---------- Rendu hors écran ----------

/** Objets sérialisés → objets Fabric (polices chargées avant, pour mesurer le texte avec la bonne). */
async function enliven(objects: Record<string, unknown>[]): Promise<FabricObject[]> {
  await loadFontsFor(objects);
  return (await util.enlivenObjects<FabricObject>(objects)).map((o) => {
    prepare(o);
    return o;
  });
}

/** Réglages qui ne sont pas enregistrés : fond non sélectionnable, verrou. */
function prepare(o: FabricObject) {
  if (isBackground(o)) o.set({ selectable: false, evented: false, hasControls: false, hoverCursor: 'default' });
  else applyLock(o, !!getProp(o, 'locked'));
  // Calques pleine page : choisis dans le panneau des calques, pas en cliquant sur la page (ils cacheraient le reste)
  const layer = getProp<LayerType>(o, 'layer');
  if (layer === 'adjust' || layer === 'solid') {
    o.set({ evented: false, hasControls: false, lockMovementX: true, lockMovementY: true, lockScalingX: true, lockScalingY: true, lockRotation: true });
  }
}

function applyLock(o: FabricObject, locked: boolean) {
  setProp(o, 'locked', locked || undefined);
  o.set({
    lockMovementX: locked,
    lockMovementY: locked,
    lockRotation: locked,
    lockScalingX: locked,
    lockScalingY: locked,
    hasControls: !locked,
  });
  if (isText(o)) o.set({ editable: !locked });
}

export interface RenderOptions {
  multiplier?: number;
  format?: 'png' | 'jpeg';
  quality?: number;
  /** Sans le fond de page (PNG transparent). */
  transparent?: boolean;
}

/** Dessine une page (objets sérialisés) hors écran et renvoie l'image (data URL). */
export async function renderPage(
  objects: Record<string, unknown>[],
  width: number,
  height: number,
  { multiplier = 1, format = 'png', quality = 0.92, transparent = false }: RenderOptions = {},
): Promise<string> {
  const objs = await enliven(objects);
  return renderObjects(objs, width, height, { multiplier, format, quality, transparent });
}

function renderObjects(objs: FabricObject[], width: number, height: number, opts: Required<RenderOptions>) {
  const el = document.createElement('canvas');
  const sc = new StaticCanvas(el, { width, height, enableRetinaScaling: false, renderOnAddRemove: false });
  sc.add(...objs.filter((o) => !(opts.transparent && getProp(o, 'kind') === 'background')));
  linkClips(sc.getObjects());
  sc.renderAll();
  const url = sc.toDataURL({ format: opts.format, quality: opts.quality, multiplier: opts.multiplier, enableRetinaScaling: false });
  void sc.dispose();
  return url;
}

// ---------- Masques d'écrêtage ----------

/**
 * Masque d'écrêtage (comme dans Photoshop) : un calque marqué « clip » ne s'affiche qu'à l'intérieur du calque de base,
 * le premier calque non écrêté en dessous de lui. La base sert directement de clipPath (même objet) : quand elle bouge,
 * l'écrêtage suit. Ce lien n'est pas enregistré (voir `toJson`) ; il est refait au chargement et à chaque changement.
 */
const clipLinked = new WeakSet<FabricObject>();

export function clipBase(objs: FabricObject[], index: number): FabricObject | undefined {
  for (let i = index - 1; i >= 0; i--) {
    const o = objs[i];
    if (isBackground(o)) return undefined;
    if (!getProp(o, 'clip')) return o;
  }
  return undefined;
}

export function linkClips(objs: FabricObject[]) {
  objs.forEach((o, i) => {
    const base = getProp(o, 'clip') ? clipBase(objs, i) : undefined;
    if (base) {
      base.absolutePositioned = true;
      o.clipPath = base;
      o.objectCaching = false;
      clipLinked.add(o);
    } else if (clipLinked.has(o)) {
      clipLinked.delete(o);
      o.clipPath = undefined;
      o.objectCaching = true;
      // Image avec sa propre forme (masque, coins arrondis) : on la remet
      if (isImage(o)) {
        const mask = getProp<MaskKind>(o, 'mask');
        const radius = getProp<number>(o, 'radius') ?? 0;
        if (mask || radius) applyMask(o, mask ?? 'none', radius);
      }
    }
    o.set({ dirty: true });
  });
}

/** Objet sérialisé, sans le lien d'écrêtage (la base est enregistrée à sa place dans la liste). */
export function toJson(o: FabricObject): Record<string, unknown> {
  const json = o.toObject() as Record<string, unknown>;
  if (getProp(o, 'clip')) delete json.clipPath;
  return json;
}

/** Modèle → objets Fabric pour une page de `width` × `height`. */
export async function buildTemplate(layout: TemplateLayout, width: number, height: number): Promise<FabricObject[]> {
  const u = unit(width, height);
  const fonts = layout.items.flatMap((i) => (i.t === 'text' ? [loadFont(i.font ?? TEXT_FONT, i.weight ?? 400)] : i.t === 'rect' && i.label ? [loadFont(i.label.font ?? TEXT_FONT, 400)] : []));
  await Promise.all(fonts);
  const out: FabricObject[] = [newBackground(width, height, toFabric(layout.background))];
  const stacked: { obj: FabricObject[]; stack: string }[] = [];
  const labels: [FabricObject, Textbox][] = [];

  for (const item of layout.items) {
    const left = item.x * width;
    const top = (item.y ?? 0.5) * height;
    const common = { left, top, angle: item.angle ?? 0, opacity: item.opacity ?? 1 };
    let objs: FabricObject[] = [];
    if (item.t === 'text') {
      objs = [
        new Textbox(item.text, {
          ...common,
          width: item.w * width,
          fontSize: item.size * u,
          fontFamily: item.font ?? TEXT_FONT,
          fontWeight: item.weight ?? 400,
          fontStyle: item.italic ? 'italic' : 'normal',
          fill: item.fill,
          textAlign: item.align ?? 'center',
          charSpacing: item.spacing ?? 0,
          lineHeight: item.lineHeight ?? 1.12,
          textBackgroundColor: item.highlight ?? '',
        }),
      ];
    } else if (item.t === 'rect') {
      const w = item.units ? item.w * u : item.w * width;
      const h = item.units ? item.h * u : item.h * height;
      const r = (item.radius ?? 0) * u;
      const rect = new Rect({ ...common, width: w, height: h, rx: r, ry: r, fill: toFabric(item.fill), strokeUniform: true });
      objs = [rect];
      if (item.label) {
        const label = new Textbox(item.label.text, {
          left,
          top,
          width: w,
          fontSize: item.label.size * u,
          fontFamily: item.label.font ?? TEXT_FONT,
          fill: item.label.fill,
          textAlign: 'center',
        });
        labels.push([rect, label]);
      }
    } else if (item.t === 'circle') {
      objs = [
        new Circle({
          ...common,
          radius: item.r * u,
          fill: toFabric(item.fill),
          stroke: item.stroke ?? null,
          strokeWidth: (item.strokeWidth ?? 0) * u,
          strokeUniform: true,
        }),
      ];
    } else if (item.t === 'image') {
      const w = item.units ? item.w * u : item.w * width;
      const h = item.units ? item.h * u : item.h * height;
      try {
        const img = await FabricImage.fromURL(item.src, { crossOrigin: 'anonymous' });
        if (item.contain) {
          // Image entière (logos) : à l'échelle de la boîte, sans recadrage
          const scale = Math.min(w / (img.width || 1), h / (img.height || 1));
          img.set({ scaleX: scale, scaleY: scale });
        } else coverInto(img, w, h);
        img.set(common);
        if (item.mask) applyMask(img, item.mask, 0);
        objs = [img];
      } catch {
        objs = [new Rect({ ...common, width: w, height: h, fill: BRAND.lavande })];
      }
      if (item.overlay) objs.push(new Rect({ ...common, width: w, height: h, fill: toFabric(item.overlay) }));
    }
    objs.forEach((o) => setProp(o, 'uid', uid()));
    out.push(...objs);
    if (item.stack) stacked.push({ obj: objs, stack: item.stack });
  }

  // Piles : les éléments mesurés sont posés les uns sous les autres
  for (const [id, def] of Object.entries(layout.stacks ?? {})) {
    const members = stacked.filter((s) => s.stack === id);
    const heights = members.map((m) => m.obj[0].getScaledHeight());
    const gap = def.gap * u;
    const total = heights.reduce((a, b) => a + b, 0) + gap * Math.max(0, members.length - 1);
    let y = def.y * height - (def.anchor === 'center' ? total / 2 : def.anchor === 'bottom' ? total : 0);
    members.forEach((m, i) => {
      m.obj.forEach((o) => o.set({ top: y + heights[i] / 2 }));
      y += heights[i] + gap;
    });
  }
  for (const [rect, label] of labels) {
    label.set({ left: rect.left, top: rect.top });
    setProp(label, 'uid', uid());
    out.splice(out.indexOf(rect) + 1, 0, label);
  }
  out.forEach((o) => o.setCoords());
  return out;
}

/** Aperçu d'un modèle (vignette du panneau « Modèles »). */
export async function templatePreview(layout: TemplateLayout, width: number, height: number, size = 220) {
  const objs = await buildTemplate(layout, width, height);
  return renderObjects(objs, width, height, { multiplier: size / Math.max(width, height), format: 'jpeg', quality: 0.8, transparent: false });
}

function newBackground(width: number, height: number, fill: string | ReturnType<typeof toFabric>) {
  const bg = new Rect({ left: width / 2, top: height / 2, width, height, fill, strokeWidth: 0 });
  setProp(bg, 'kind', 'background');
  setProp(bg, 'uid', uid());
  prepare(bg);
  return bg;
}

/** Image recadrée au centre pour remplir exactement une boîte de `w` × `h` (comme object-fit: cover). */
function coverInto(img: FabricImage, w: number, h: number) {
  const { width: iw, height: ih } = img.getOriginalSize();
  const scale = Math.max(w / iw, h / ih);
  const sw = w / scale;
  const sh = h / scale;
  img.set({ cropX: (iw - sw) / 2, cropY: (ih - sh) / 2, width: sw, height: sh, scaleX: scale, scaleY: scale });
  setProp(img, 'crop', { l: (iw - sw) / 2 / iw, t: (ih - sh) / 2 / ih, r: (iw - sw) / 2 / iw, b: (ih - sh) / 2 / ih });
}

function applyMask(img: FabricImage, kind: MaskKind, radius: number) {
  setProp(img, 'mask', kind === 'none' ? undefined : kind);
  setProp(img, 'radius', radius || undefined);
  img.clipPath = createMask(kind, img.width, img.height, radius, img.scaleX);
  img.set({ dirty: true });
}

function buildFilters(a: Adjust) {
  const list: InstanceType<(typeof filters)[keyof typeof filters]>[] = [];
  switch (a.preset) {
    case 'grayscale':
      list.push(new filters.Grayscale());
      break;
    case 'sepia':
      list.push(new filters.Sepia());
      break;
    case 'vintage':
      list.push(new filters.Vintage());
      break;
    case 'kodachrome':
      list.push(new filters.Kodachrome());
      break;
    case 'polaroid':
      list.push(new filters.Polaroid());
      break;
    case 'invert':
      list.push(new filters.Invert());
      break;
    case 'violet':
    case 'rouge':
      // Duotone : noir et blanc teinté d'une couleur de la charte
      list.push(new filters.Grayscale());
      list.push(new filters.BlendColor({ color: a.preset === 'violet' ? BRAND.violetVif : BRAND.rouge, mode: 'multiply', alpha: 1 }));
      list.push(new filters.Brightness({ brightness: 0.08 }));
      break;
  }
  if (a.brightness) list.push(new filters.Brightness({ brightness: a.brightness / 100 }));
  if (a.contrast) list.push(new filters.Contrast({ contrast: a.contrast / 100 }));
  if (a.saturation) list.push(new filters.Saturation({ saturation: a.saturation / 100 }));
  if (a.hue) list.push(new filters.HueRotation({ rotation: a.hue / 180 }));
  if (a.blur) list.push(new filters.Blur({ blur: a.blur / 100 }));
  return list;
}

/** Image d'un QR code (PNG). */
async function qrDataUrl(spec: QrSpec) {
  return QRCode.toDataURL(spec.url || ' ', {
    width: 1000,
    margin: 1,
    errorCorrectionLevel: 'M',
    color: { dark: spec.color, light: spec.bg === 'transparent' ? '#0000' : spec.bg },
  });
}

/** Nouveaux identifiants (copie d'une page ou d'objets). */
function reId(objects: Record<string, unknown>[]): Record<string, unknown>[] {
  return objects.map((o) => ({ ...o, uid: uid(), ...(Array.isArray(o.objects) ? { objects: reId(o.objects as Record<string, unknown>[]) } : {}) }));
}

export function blankPage(width: number, height: number, fill: Paint = '#ffffff'): PageData {
  return { id: uid(), objects: [newBackground(width, height, toFabric(fill)).toObject() as unknown as Record<string, unknown>] };
}

/** Objets d'une page agrandis pour un nouveau format (centrés, proportions gardées). */
function scalePage(page: PageData, from: { w: number; h: number }, to: { w: number; h: number }, scaleContent: boolean): PageData {
  const s = scaleContent ? Math.min(to.w / from.w, to.h / from.h) : 1;
  const dx = (to.w - from.w * s) / 2;
  const dy = (to.h - from.h * s) / 2;
  return {
    ...page,
    objects: page.objects.map((o) => {
      const kind = o.kind as Kind | undefined;
      if (kind === 'background') return { ...o, left: to.w / 2, top: to.h / 2, width: to.w, height: to.h, scaleX: 1, scaleY: 1 };
      if (kind === 'bgimage') {
        const w = (o.width as number) ?? 1;
        const h = (o.height as number) ?? 1;
        const k = Math.max(to.w / w, to.h / h);
        return { ...o, left: to.w / 2, top: to.h / 2, scaleX: k, scaleY: k };
      }
      return {
        ...o,
        left: (o.left as number) * s + dx,
        top: (o.top as number) * s + dy,
        scaleX: ((o.scaleX as number) ?? 1) * s,
        scaleY: ((o.scaleY as number) ?? 1) * s,
      };
    }),
  };
}

// ---------- Moteur ----------

interface History {
  stack: string[];
  index: number;
}

const HISTORY_MAX = 60;
const SNAP = 7; // px à l'écran

export class Engine {
  readonly canvas: Canvas;
  width: number;
  height: number;
  pages: PageData[];
  current = 0;
  zoom = 1;
  /** Miniatures des pages (barre des pages). */
  thumbs = new Map<string, string>();
  /** Incrémenté à chaque changement visible par l'interface. */
  version = 0;
  drawing = false;
  /** Stylo plume en cours : points d'ancrage (et poignée de sortie des points tirés), point survolé. */
  pen: { pts: { x: number; y: number; ox?: number; oy?: number }[]; drag: boolean; hover?: Point } | null = null;
  /** Outil de sélection (zone, comme dans Photoshop) : forme de la zone, points tracés, calque visé. */
  marquee: { kind: MarqueeKind; start?: Pt; end?: Pt; lasso: Pt[]; dragging: boolean } | null = null;
  marqueeTarget: FabricObject | null = null;
  /** Gomme (dessin à main levée qui efface). */
  erasing = false;
  /** Calque de dessin qui reçoit les traits du crayon. */
  drawTarget: Group | null = null;
  /** Le fond de la page est choisi dans le panneau des calques (ses réglages s'affichent à droite). */
  backgroundSelected = false;

  private tx = 0;
  /** Tant que l'on n'a ni zoomé ni déplacé la vue, la page reste ajustée à l'espace de travail. */
  private autoFit = true;
  private ty = 0;
  private history = new Map<string, History>();
  private silent = 0;
  private listeners = new Set<() => void>();
  private changeListeners = new Set<() => void>();
  private guides: { v: number[]; h: number[] } = { v: [], h: [] };
  private clipboard: Record<string, unknown>[] | null = null;
  private pasteCount = 0;
  private thumbTimer = 0;
  private ro: ResizeObserver;
  private disposed = false;
  private loadToken = 0;

  constructor(
    el: HTMLCanvasElement,
    private host: HTMLElement,
    design: { width: number; height: number; data: DesignData },
  ) {
    this.width = design.width;
    this.height = design.height;
    this.pages = design.data.pages?.length ? design.data.pages : [blankPage(design.width, design.height)];
    this.canvas = new Canvas(el, {
      width: host.clientWidth,
      height: host.clientHeight,
      preserveObjectStacking: true,
      controlsAboveOverlay: true,
      selectionColor: 'rgba(123,19,214,0.08)',
      selectionBorderColor: BRAND.violetVif,
      selectionLineWidth: 1.5,
      stopContextMenu: true,
      targetFindTolerance: 6,
      uniformScaling: true,
    });
    this.setClip();
    this.bindEvents();
    this.ro = new ResizeObserver(() => this.onResize());
    this.ro.observe(host);
  }

  // ----- Abonnements (interface React) -----

  subscribe = (fn: () => void) => {
    this.listeners.add(fn);
    return () => {
      this.listeners.delete(fn);
    };
  };
  getVersion = () => this.version;

  /** Contenu modifié (enregistrement automatique). */
  onChange(fn: () => void) {
    this.changeListeners.add(fn);
    return () => {
      this.changeListeners.delete(fn);
    };
  }

  notify() {
    this.version++;
    this.listeners.forEach((l) => l());
  }

  private changed() {
    this.changeListeners.forEach((l) => l());
    this.scheduleThumb();
  }

  async init() {
    await this.loadPage(0, false);
    this.fit();
    void this.renderAllThumbs();
  }

  get isDisposed() {
    return this.disposed;
  }

  dispose() {
    this.disposed = true;
    this.ro.disconnect();
    window.clearTimeout(this.thumbTimer);
    void this.canvas.dispose();
  }

  // ----- Vue : zoom et défilement -----

  private setClip() {
    this.canvas.clipPath = new Rect({
      left: this.width / 2,
      top: this.height / 2,
      width: this.width,
      height: this.height,
      absolutePositioned: true,
    });
  }

  private applyView() {
    this.canvas.setViewportTransform([this.zoom, 0, 0, this.zoom, this.tx, this.ty]);
    this.notify();
  }

  /** Position de la page dans l'espace de travail (ombre portée dessinée derrière le canevas). */
  pageRect() {
    return { left: this.tx, top: this.ty, width: this.width * this.zoom, height: this.height * this.zoom };
  }

  fit() {
    this.autoFit = true;
    const w = this.host.clientWidth;
    const h = this.host.clientHeight;
    const z = Math.max(0.02, Math.min((w - 72) / this.width, (h - 72) / this.height));
    this.zoom = z;
    this.tx = (w - this.width * z) / 2;
    this.ty = (h - this.height * z) / 2;
    this.applyView();
  }

  /** Zoom autour d'un point de l'écran (par défaut le centre de l'espace de travail). */
  setZoom(z: number, at?: { x: number; y: number }) {
    this.autoFit = false;
    const zoom = Math.min(8, Math.max(0.05, z));
    const p = at ?? { x: this.host.clientWidth / 2, y: this.host.clientHeight / 2 };
    const sx = (p.x - this.tx) / this.zoom;
    const sy = (p.y - this.ty) / this.zoom;
    this.zoom = zoom;
    this.tx = p.x - sx * zoom;
    this.ty = p.y - sy * zoom;
    this.clampPan();
    this.applyView();
  }

  panBy(dx: number, dy: number) {
    this.autoFit = false;
    this.tx -= dx;
    this.ty -= dy;
    this.clampPan();
    this.applyView();
  }

  private clampPan() {
    const w = this.host.clientWidth;
    const h = this.host.clientHeight;
    const pw = this.width * this.zoom;
    const ph = this.height * this.zoom;
    const margin = 80;
    // La page ne peut pas sortir de l'écran : il en reste toujours un morceau visible
    this.tx = Math.min(w - margin, Math.max(margin - pw, this.tx));
    this.ty = Math.min(h - margin, Math.max(margin - ph, this.ty));
    // Plus petite que l'écran : centrée
    if (pw <= w - 40) this.tx = (w - pw) / 2;
    if (ph <= h - 40) this.ty = (h - ph) / 2;
  }

  private onResize() {
    if (this.disposed) return;
    const w = this.host.clientWidth;
    const h = this.host.clientHeight;
    if (!w || !h) return;
    const ow = this.canvas.width;
    const oh = this.canvas.height;
    this.canvas.setDimensions({ width: w, height: h });
    if (this.autoFit) {
      this.fit();
      return;
    }
    this.tx += (w - ow) / 2;
    this.ty += (h - oh) / 2;
    this.clampPan();
    this.applyView();
  }

  /** Point de l'écran (coordonnées client) → point de la page. */
  toScene(clientX: number, clientY: number) {
    const r = this.host.getBoundingClientRect();
    return new Point((clientX - r.left - this.tx) / this.zoom, (clientY - r.top - this.ty) / this.zoom);
  }

  // ----- Évènements du canevas -----

  private bindEvents() {
    const c = this.canvas;
    c.on('object:moving', (e) => this.snap(e.target));
    c.on('mouse:up', () => {
      if (this.guides.v.length || this.guides.h.length) {
        this.guides = { v: [], h: [] };
        c.requestRenderAll();
      }
    });
    c.on('after:render', ({ ctx }) => {
      // Repères et tracés en cours : sur le canevas principal seulement (pas sur le calque de sélection de Fabric)
      if (ctx !== c.getContext()) return;
      this.drawGuides(ctx);
      this.drawPen(ctx);
      this.drawMarquee(ctx);
    });
    c.on('mouse:down', (e) => {
      // Clic sur la page (ou à côté) : le calque « Fond » n'est plus choisi
      if (this.backgroundSelected && !e.target) {
        this.backgroundSelected = false;
        this.notify();
      }
      if (this.pen) this.penDown(e.scenePoint);
      else if (this.marquee) this.marqueeDown(e.scenePoint);
    });
    c.on('mouse:move', (e) => {
      if (this.pen) this.penMove(e.scenePoint);
      else if (this.marquee?.dragging) this.marqueeMove(e.scenePoint);
    });
    c.on('mouse:up', () => {
      if (this.pen) this.pen.drag = false;
      if (this.marquee?.dragging) this.marqueeUp();
    });
    c.on('mouse:dblclick', () => this.pen && this.finishPen(false));
    c.on('object:modified', (e) => {
      this.normalize(e.target);
      this.commit();
    });
    c.on('text:changed', () => this.notify());
    c.on('text:editing:exited', () => this.commit());
    c.on('text:selection:changed', () => this.notify());
    c.on('selection:created', () => {
      this.backgroundSelected = false;
      this.notify();
    });
    c.on('selection:updated', () => this.notify());
    c.on('selection:cleared', () => {
      this.backgroundSelected = false;
      this.notify();
    });
    c.on('path:created', ({ path }) => {
      if (this.erasing) {
        c.remove(path);
        void this.eraseStroke(path);
        return;
      }
      path.set({ strokeUniform: true });
      setProp(path, 'uid', uid());
      // Calque de dessin choisi : le trait y entre
      const target = this.drawTarget;
      if (target && c.getObjects().includes(target)) {
        c.remove(path);
        target.add(path);
        target.setCoords();
      }
      this.commit();
    });
    c.on('mouse:wheel', ({ e }) => {
      e.preventDefault();
      e.stopPropagation();
      if (e.ctrlKey || e.metaKey) {
        const r = this.host.getBoundingClientRect();
        this.setZoom(this.zoom * Math.pow(0.996, e.deltaY), { x: e.clientX - r.left, y: e.clientY - r.top });
      } else if (e.shiftKey) this.panBy(e.deltaY, 0);
      else this.panBy(e.deltaX, e.deltaY);
    });
  }

  /** Mise à l'échelle terminée : rectangles et textes gardent une échelle de 1 (coins arrondis, taille du texte). */
  private normalize(o: FabricObject | undefined) {
    if (!o || o instanceof ActiveSelection) return;
    if (o.scaleX === 1 && o.scaleY === 1) return;
    // Zones effacées : elles suivent l'objet quand son échelle est reportée sur sa taille
    const cut = getProp(o, 'erase') ? o.clipPath : undefined;
    if (cut && ((o instanceof Rect && !isBackground(o)) || (isText(o) && Math.abs(o.scaleX - o.scaleY) <= 0.001))) {
      cut.set({ scaleX: cut.scaleX * o.scaleX, scaleY: cut.scaleY * o.scaleY, left: cut.left * o.scaleX, top: cut.top * o.scaleY });
    }
    if (o instanceof Rect && !isBackground(o)) {
      o.set({ width: o.width * o.scaleX, height: o.height * o.scaleY, scaleX: 1, scaleY: 1 });
    } else if (isText(o)) {
      const s = o.scaleX;
      if (Math.abs(o.scaleX - o.scaleY) > 0.001) return;
      const styles = o.styles as Record<string, Record<string, { fontSize?: number }>>;
      for (const line of Object.values(styles ?? {})) for (const ch of Object.values(line)) if (ch.fontSize) ch.fontSize *= s;
      o.set({ fontSize: o.fontSize * s, width: o.width * s, scaleX: 1, scaleY: 1 });
      o.initDimensions();
    } else if (isImage(o)) {
      const mask = getProp<MaskKind>(o, 'mask');
      const radius = getProp<number>(o, 'radius') ?? 0;
      if (radius && !mask) applyMask(o, 'none', radius);
    }
    o.setCoords();
  }

  // ----- Aimantation (repères roses) -----

  private snap(target: FabricObject) {
    const thr = SNAP / this.zoom;
    target.setCoords();
    const b = target.getBoundingRect();
    const xs = [b.left, b.left + b.width / 2, b.left + b.width];
    const ys = [b.top, b.top + b.height / 2, b.top + b.height];
    const candX = [0, this.width / 2, this.width];
    const candY = [0, this.height / 2, this.height];
    const moving = new Set(target instanceof ActiveSelection ? target.getObjects() : [target]);
    for (const o of this.canvas.getObjects()) {
      if (moving.has(o) || isBackground(o) || !o.visible) continue;
      const r = o.getBoundingRect();
      candX.push(r.left, r.left + r.width / 2, r.left + r.width);
      candY.push(r.top, r.top + r.height / 2, r.top + r.height);
    }
    const best = (vals: number[], cands: number[]) => {
      let d = Infinity;
      let line = NaN;
      for (const v of vals)
        for (const c of cands)
          if (Math.abs(c - v) < Math.abs(d) && Math.abs(c - v) < thr) {
            d = c - v;
            line = c;
          }
      return { d, line };
    };
    const bx = best(xs, candX);
    const by = best(ys, candY);
    this.guides = { v: [], h: [] };
    if (Number.isFinite(bx.d)) {
      target.set({ left: target.left + bx.d });
      this.guides.v.push(bx.line);
    }
    if (Number.isFinite(by.d)) {
      target.set({ top: target.top + by.d });
      this.guides.h.push(by.line);
    }
    target.setCoords();
  }

  private drawGuides(ctx: CanvasRenderingContext2D) {
    if (!this.guides.v.length && !this.guides.h.length) return;
    const r = this.canvas.getRetinaScaling();
    ctx.save();
    ctx.setTransform(r, 0, 0, r, 0, 0);
    ctx.strokeStyle = BRAND.roseVif;
    ctx.lineWidth = 1;
    ctx.setLineDash([4, 3]);
    for (const x of this.guides.v) {
      const sx = Math.round(x * this.zoom + this.tx) + 0.5;
      ctx.beginPath();
      ctx.moveTo(sx, this.ty);
      ctx.lineTo(sx, this.ty + this.height * this.zoom);
      ctx.stroke();
    }
    for (const y of this.guides.h) {
      const sy = Math.round(y * this.zoom + this.ty) + 0.5;
      ctx.beginPath();
      ctx.moveTo(this.tx, sy);
      ctx.lineTo(this.tx + this.width * this.zoom, sy);
      ctx.stroke();
    }
    ctx.restore();
  }

  // ----- Sérialisation, historique -----

  /** Objets de la page affichée, en coordonnées de la page (une sélection multiple est défaite le temps de lire). */
  serializeCurrent(): Record<string, unknown>[] {
    return this.withScene(() => this.canvas.getObjects().map(toJson));
  }

  /** Exécute `fn` sans sélection multiple (ses objets sont alors en coordonnées de la page), puis la rétablit. */
  private withScene<T>(fn: () => T): T {
    const active = this.canvas.getActiveObject();
    if (!(active instanceof ActiveSelection)) return fn();
    const objs = active.getObjects();
    this.silent++;
    this.canvas.discardActiveObject();
    try {
      return fn();
    } finally {
      const kept = objs.filter((o) => this.canvas.getObjects().includes(o));
      if (kept.length) this.canvas.setActiveObject(new ActiveSelection(kept, { canvas: this.canvas }));
      this.silent--;
    }
  }

  private hist(): History {
    const id = this.pages[this.current].id;
    let h = this.history.get(id);
    if (!h) {
      h = { stack: [], index: -1 };
      this.history.set(id, h);
    }
    return h;
  }

  /** Enregistre l'état de la page (historique, document) après une modification. */
  commit() {
    if (this.silent) return;
    linkClips(this.canvas.getObjects());
    const objects = this.serializeCurrent();
    const snap = JSON.stringify(objects);
    const h = this.hist();
    if (h.stack[h.index] === snap) {
      this.notify();
      return;
    }
    h.stack = h.stack.slice(0, h.index + 1);
    h.stack.push(snap);
    if (h.stack.length > HISTORY_MAX) h.stack.shift();
    h.index = h.stack.length - 1;
    this.pages[this.current] = { ...this.pages[this.current], objects };
    this.canvas.requestRenderAll();
    this.notify();
    this.changed();
  }

  canUndo() {
    return this.hist().index > 0;
  }
  canRedo() {
    const h = this.hist();
    return h.index < h.stack.length - 1;
  }

  async undo() {
    const h = this.hist();
    if (h.index <= 0) return;
    h.index--;
    await this.restore(h.stack[h.index]);
  }

  async redo() {
    const h = this.hist();
    if (h.index >= h.stack.length - 1) return;
    h.index++;
    await this.restore(h.stack[h.index]);
  }

  private async restore(snap: string) {
    const objects = JSON.parse(snap) as Record<string, unknown>[];
    await this.setObjects(objects);
    this.pages[this.current] = { ...this.pages[this.current], objects };
    this.notify();
    this.changed();
  }

  private async setObjects(objects: Record<string, unknown>[]) {
    const token = ++this.loadToken;
    const objs = await enliven(objects);
    if (token !== this.loadToken || this.disposed) return;
    this.silent++;
    this.canvas.discardActiveObject();
    this.canvas.remove(...this.canvas.getObjects());
    this.canvas.add(...objs);
    linkClips(this.canvas.getObjects());
    this.silent--;
    this.canvas.requestRenderAll();
  }

  /** Document complet (pages), la page affichée étant relue. */
  getData(): DesignData {
    if (this.disposed) return { version: 1, pages: [...this.pages] };
    this.pages[this.current] = { ...this.pages[this.current], objects: this.serializeCurrent() };
    return { version: 1, pages: [...this.pages] };
  }

  // ----- Pages -----

  private async loadPage(index: number, keepHistory = true) {
    this.current = index;
    const page = this.pages[index];
    await this.setObjects(page.objects);
    const h = this.hist();
    if (!keepHistory || h.index < 0) {
      h.stack = [JSON.stringify(page.objects)];
      h.index = 0;
    }
    this.notify();
  }

  async goToPage(index: number) {
    if (index === this.current || index < 0 || index >= this.pages.length) return;
    this.pages[this.current] = { ...this.pages[this.current], objects: this.serializeCurrent() };
    await this.loadPage(index);
  }

  async addPage(after = this.current, page?: PageData) {
    this.pages[this.current] = { ...this.pages[this.current], objects: this.serializeCurrent() };
    const p = page ?? blankPage(this.width, this.height);
    this.pages.splice(after + 1, 0, p);
    await this.loadPage(after + 1);
    void this.renderThumb(p.id);
    this.changed();
  }

  async duplicatePage(index = this.current) {
    const data = this.getData();
    const src = data.pages[index];
    await this.addPage(index, { id: uid(), objects: reId(src.objects) });
  }

  async deletePage(index = this.current) {
    if (this.pages.length <= 1) return;
    const [removed] = this.pages.splice(index, 1);
    this.history.delete(removed.id);
    this.thumbs.delete(removed.id);
    const next = Math.min(index, this.pages.length - 1);
    this.current = -1;
    await this.loadPage(next);
    this.changed();
  }

  movePage(index: number, to: number) {
    if (to < 0 || to >= this.pages.length || index === to) return;
    this.pages[this.current] = { ...this.pages[this.current], objects: this.serializeCurrent() };
    const currentId = this.pages[this.current].id;
    const [p] = this.pages.splice(index, 1);
    this.pages.splice(to, 0, p);
    this.current = this.pages.findIndex((x) => x.id === currentId);
    this.notify();
    this.changed();
  }

  /** Nouveau format pour toutes les pages ; `scaleContent` : le contenu est agrandi ou réduit (centré). */
  async resize(width: number, height: number, scaleContent: boolean) {
    const data = this.getData();
    const from = { w: this.width, h: this.height };
    this.pages = data.pages.map((p) => scalePage(p, from, { w: width, h: height }, scaleContent));
    this.width = width;
    this.height = height;
    this.history.clear();
    this.setClip();
    await this.loadPage(this.current, false);
    this.fit();
    void this.renderAllThumbs();
    this.changed();
  }

  // ----- Miniatures -----

  private scheduleThumb() {
    window.clearTimeout(this.thumbTimer);
    const id = this.pages[this.current]?.id;
    this.thumbTimer = window.setTimeout(() => id && void this.renderThumb(id), 600);
  }

  async renderThumb(pageId: string) {
    const page = this.pages.find((p) => p.id === pageId);
    if (!page || this.disposed) return;
    try {
      const url = await renderPage(page.objects, this.width, this.height, {
        multiplier: 180 / Math.max(this.width, this.height),
        format: 'jpeg',
        quality: 0.75,
      });
      this.thumbs.set(pageId, url);
      this.notify();
    } catch {
      /* image illisible : pas de miniature */
    }
  }

  async renderAllThumbs() {
    for (const p of [...this.pages]) await this.renderThumb(p.id);
  }

  /** Miniature du design (première page), envoyée avec l'enregistrement. */
  async designThumbnail(data = this.getData()) {
    return renderPage(data.pages[0].objects, this.width, this.height, {
      multiplier: 480 / Math.max(this.width, this.height),
      format: 'jpeg',
      quality: 0.8,
    });
  }

  // ----- Sélection -----

  active(): FabricObject | undefined {
    return this.canvas.getActiveObject();
  }

  /** Objets sélectionnés (ceux d'une sélection multiple, ou l'objet seul). */
  selected(): FabricObject[] {
    return this.canvas.getActiveObjects();
  }

  /** Objets modifiables par un réglage : ceux de la sélection, et ceux des groupes qu'elle contient. */
  private deep(objs = this.selected()): FabricObject[] {
    return objs.flatMap((o) => (o instanceof Group && !(o instanceof ActiveSelection) ? this.deep(o.getObjects()) : [o]));
  }

  select(o: FabricObject) {
    if (getProp(o, 'kind') === 'background') {
      this.canvas.discardActiveObject();
      this.backgroundSelected = true;
      this.canvas.requestRenderAll();
      this.notify();
      return;
    }
    if (isBackground(o)) return;
    if (this.drawing && !this.erasing && getProp(o, 'layer') === 'draw') {
      this.drawTarget = o as Group;
      this.notify();
      return;
    }
    if (this.marquee) {
      // Outil de sélection : le calque cliqué dans le panneau devient celui que l'on modifie
      this.marqueeTarget = o;
      this.notify();
      return;
    }
    this.canvas.setActiveObject(o);
    this.canvas.requestRenderAll();
  }

  /** Sélectionne plusieurs calques (Maj / Ctrl + clic dans le panneau des calques). */
  selectMany(objs: FabricObject[]) {
    const list = objs.filter((o) => !isBackground(o) && this.canvas.getObjects().includes(o));
    this.canvas.discardActiveObject();
    if (list.length === 1) this.canvas.setActiveObject(list[0]);
    else if (list.length) this.canvas.setActiveObject(new ActiveSelection(list, { canvas: this.canvas }));
    this.canvas.requestRenderAll();
    this.notify();
  }

  selectAll() {
    const objs = this.canvas.getObjects().filter((o) => !isBackground(o) && o.visible && !getProp(o, 'locked'));
    this.canvas.discardActiveObject();
    if (objs.length === 1) this.canvas.setActiveObject(objs[0]);
    else if (objs.length) this.canvas.setActiveObject(new ActiveSelection(objs, { canvas: this.canvas }));
    this.canvas.requestRenderAll();
  }

  deselect() {
    this.backgroundSelected = false;
    const a = this.active();
    if (isText(a) && a.isEditing) a.exitEditing();
    this.canvas.discardActiveObject();
    this.canvas.requestRenderAll();
  }

  /** Calques de la page, du premier plan à l'arrière-plan (sans le fond). */
  layers(): FabricObject[] {
    return this.canvas
      .getObjects()
      .filter((o) => getProp(o, 'kind') !== 'background')
      .reverse();
  }

  background(): FabricObject | undefined {
    return this.canvas.getObjects().find((o) => getProp(o, 'kind') === 'background');
  }

  backgroundImage(): FabricImage | undefined {
    return this.canvas.getObjects().find((o) => getProp(o, 'kind') === 'bgimage') as FabricImage | undefined;
  }

  /** Couleurs utilisées dans la page (« Couleurs du document »). */
  documentColors(): string[] {
    const set = new Set<string>();
    const visit = (o: FabricObject) => {
      for (const v of [o.fill, o.stroke, isText(o) ? o.textBackgroundColor : null]) {
        if (typeof v === 'string' && /^#[\da-f]{6}$/i.test(v)) set.add(v.toLowerCase());
      }
      if (o instanceof Group) o.getObjects().forEach(visit);
    };
    this.canvas.getObjects().forEach(visit);
    return [...set].slice(0, 14);
  }

  // ----- Ajout d'objets -----

  /** Ajoute un objet (au centre de la page, ou au point donné), le sélectionne et l'enregistre. */
  add(o: FabricObject, at?: Point) {
    setProp(o, 'uid', uid());
    o.set({ left: at?.x ?? this.width / 2, top: at?.y ?? this.height / 2 });
    const a = this.active();
    if (isText(a) && a.isEditing) a.exitEditing();
    this.canvas.add(o);
    o.setCoords();
    this.canvas.setActiveObject(o);
    this.commit();
    return o;
  }

  /** Taille de référence : 1 sur un carré de 1080. */
  get unit() {
    return unit(this.width, this.height);
  }

  async addText(props: Partial<Textbox> & { text: string }, at?: Point) {
    const u = this.unit;
    const fontFamily = props.fontFamily ?? TEXT_FONT;
    await loadFont(fontFamily, props.fontWeight ?? 400);
    const { text, ...rest } = props;
    const t = new Textbox(text, {
      fontFamily,
      fill: BRAND.noir,
      textAlign: 'center',
      lineHeight: 1.12,
      ...rest,
      fontSize: (props.fontSize ?? 40) * u,
      width: Math.min(this.width * 0.84, (props.width ?? 700) * u),
    });
    this.add(t, at);
    return t;
  }

  addShape(kind: ShapeKind, fill: string = BRAND.violet, at?: Point) {
    return this.add(createShape(kind, Math.min(this.width, this.height) * 0.3, fill), at);
  }

  addLine(kind: LineKind, color: string = BRAND.noir, at?: Point) {
    return this.add(createLine(kind, this.width * 0.4, color), at);
  }

  async addImage(src: string, at?: Point) {
    const img = await FabricImage.fromURL(src, { crossOrigin: 'anonymous' });
    const { width: iw, height: ih } = img.getOriginalSize();
    const k = Math.min((this.width * 0.6) / iw, (this.height * 0.6) / ih, 1.5);
    img.set({ scaleX: k, scaleY: k });
    return this.add(img, at);
  }

  async addQr(spec: QrSpec, at?: Point) {
    const img = await FabricImage.fromURL(await qrDataUrl(spec));
    const size = Math.min(this.width, this.height) * 0.3;
    img.set({ scaleX: size / img.width, scaleY: size / img.height });
    setProp(img, 'kind', 'qr');
    setProp(img, 'qr', spec);
    return this.add(img, at);
  }

  async updateQr(img: FabricImage, spec: QrSpec) {
    const w = img.getScaledWidth();
    await img.setSrc(await qrDataUrl(spec));
    img.set({ scaleX: w / img.width, scaleY: w / img.height });
    setProp(img, 'qr', spec);
    this.commit();
  }

  /** Remplace le contenu de la page par un modèle, ou l'ajoute sur une nouvelle page si celle-ci n'est pas vide. */
  async applyTemplate(layout: TemplateLayout) {
    const objs = await buildTemplate(layout, this.width, this.height);
    const objects = objs.map((o) => o.toObject() as Record<string, unknown>);
    const empty = this.canvas.getObjects().every(isBackground);
    if (!empty) {
      await this.addPage(this.current, { id: uid(), objects });
      this.history.get(this.pages[this.current].id)!.stack = [JSON.stringify(objects)];
      return;
    }
    await this.setObjects(objects);
    this.commit();
  }

  // ----- Réglages de la sélection -----

  /**
   * Applique `fn` à chaque objet réglable de la sélection, puis enregistre (`commit` faux : aperçu pendant le
   * glissement d'un curseur, enregistré au relâchement par `commit()`).
   */
  update(fn: (o: FabricObject) => void, objects = this.deep(), commit = true) {
    objects.forEach((o) => {
      fn(o);
      o.set({ dirty: true });
      o.setCoords();
    });
    this.active()?.setCoords();
    this.canvas.requestRenderAll();
    if (commit) this.commit();
    else this.notify();
  }

  /** Aperçu sans enregistrer (curseurs). */
  live(fn: (o: FabricObject) => void, objects = this.deep()) {
    this.update(fn, objects, false);
  }

  /** Remplissage (couleur ou dégradé) des objets sélectionnés ; texte en cours de modification : la partie sélectionnée. */
  setFill(paint: Paint) {
    const a = this.active();
    if (isText(a) && a.isEditing && a.selectionStart !== a.selectionEnd && typeof paint === 'string') {
      a.setSelectionStyles({ fill: paint });
      this.canvas.requestRenderAll();
      this.commit();
      return;
    }
    this.update((o) => {
      if (o.type === 'path' && (!o.fill || o.fill === 'transparent') && o.stroke) o.set({ stroke: toFabric(paint) });
      else {
        o.set({ fill: toFabric(paint) });
        if (isText(o)) stripStyles(o, ['fill']);
      }
    });
  }

  setPageBackground(paint: Paint) {
    const bg = this.background();
    if (!bg) return;
    bg.set({ fill: toFabric(paint ?? '#ffffff'), dirty: true });
    this.canvas.requestRenderAll();
    this.commit();
  }

  /** Propriétés de texte : sur la partie sélectionnée en cours de frappe, sinon sur tout le texte. */
  async setTextProps(props: Partial<Pick<Textbox, 'fontFamily' | 'fontWeight' | 'fontStyle' | 'underline' | 'linethrough' | 'fontSize' | 'textBackgroundColor' | 'textAlign' | 'charSpacing' | 'lineHeight' | 'stroke' | 'strokeWidth'>>) {
    if (props.fontFamily || props.fontWeight || props.fontStyle) {
      const t = this.deep().find(isText);
      await loadFont(props.fontFamily ?? t?.fontFamily ?? TEXT_FONT, props.fontWeight ?? t?.fontWeight ?? 400, (props.fontStyle as string) ?? 'normal');
      if (props.fontFamily) cache.clearFontCache(props.fontFamily);
    }
    const a = this.active();
    const charLevel = ['fontFamily', 'fontWeight', 'fontStyle', 'underline', 'linethrough', 'fontSize', 'textBackgroundColor'];
    if (isText(a) && a.isEditing && a.selectionStart !== a.selectionEnd && Object.keys(props).every((k) => charLevel.includes(k))) {
      a.setSelectionStyles(props);
      a.initDimensions();
      this.canvas.requestRenderAll();
      this.commit();
      return;
    }
    this.update((o) => {
      if (!isText(o)) return;
      o.set(props);
      stripStyles(o, Object.keys(props));
      o.initDimensions();
    });
  }

  /** Majuscules : le texte d'origine est gardé pour revenir en arrière. */
  toggleUppercase() {
    this.update((o) => {
      if (!isText(o)) return;
      const orig = getProp<string>(o, 'caseOrig');
      if (orig !== undefined && o.text === orig.toUpperCase()) {
        o.set({ text: orig });
        setProp(o, 'caseOrig', undefined);
      } else {
        setProp(o, 'caseOrig', o.text);
        o.set({ text: o.text.toUpperCase() });
      }
      o.initDimensions();
    });
  }

  setStroke(color: string | null, width?: number) {
    this.update((o) => {
      if (isText(o)) {
        o.set({ stroke: color, strokeWidth: color ? (width ?? o.strokeWidth) || 2 : 0, paintFirst: 'stroke', strokeLineJoin: 'round' });
        o.initDimensions();
      } else o.set({ stroke: color, strokeWidth: color ? (width ?? o.strokeWidth) || 4 : 0 });
    });
  }

  setStrokeWidth(width: number) {
    this.update((o) => {
      o.set({ strokeWidth: width });
      if (!o.stroke) o.set({ stroke: BRAND.noir });
      if (isText(o)) o.initDimensions();
    });
  }

  setDash(dash: 'solid' | 'dashed' | 'dotted') {
    this.update((o) => {
      const w = o.strokeWidth || 4;
      o.set({ strokeDashArray: dash === 'dashed' ? [w * 3, w * 2] : dash === 'dotted' ? [0.01, w * 2] : null, strokeLineCap: 'round' });
    });
  }

  setRadius(r: number, commit = true) {
    this.update(
      (o) => {
        if (o instanceof Rect) o.set({ rx: r, ry: r });
        else if (isImage(o)) applyMask(o, getProp<MaskKind>(o, 'mask') ?? 'none', r);
      },
      this.deep(),
      commit,
    );
  }

  setShadow(preset: 'none' | 'soft' | 'hard' | 'glow' | 'lift', color: string = BRAND.noir) {
    const u = this.unit;
    const make = () => {
      switch (preset) {
        case 'soft':
          return new Shadow({ color: hexA(color, 0.35), blur: 30 * u, offsetX: 0, offsetY: 12 * u });
        case 'hard':
          return new Shadow({ color, blur: 0, offsetX: 8 * u, offsetY: 8 * u });
        case 'glow':
          return new Shadow({ color: hexA(color, 0.9), blur: 40 * u, offsetX: 0, offsetY: 0 });
        case 'lift':
          return new Shadow({ color: hexA(color, 0.5), blur: 14 * u, offsetX: 0, offsetY: 6 * u });
        default:
          return null;
      }
    };
    this.update((o) => o.set({ shadow: make() }), this.selected());
  }

  setOpacity(v: number) {
    this.update((o) => o.set({ opacity: v }), this.selected());
  }

  flip(axis: 'x' | 'y') {
    this.update((o) => o.set(axis === 'x' ? { flipX: !o.flipX } : { flipY: !o.flipY }), this.selected());
  }

  toggleLock(objs = this.selected()) {
    const lock = !objs.every((o) => getProp(o, 'locked'));
    this.update((o) => applyLock(o, lock), objs);
  }

  /** Affiche ou masque plusieurs calques. */
  setVisible(objs: FabricObject[], visible: boolean) {
    objs.forEach((o) => o.set({ visible }));
    if (!visible) this.canvas.discardActiveObject();
    this.canvas.requestRenderAll();
    this.commit();
  }

  /** Image d'une page en grand (diaporama), au plus `side` px de côté. */
  async slide(index: number, side: number) {
    const data = this.getData();
    return renderPage(data.pages[index].objects, this.width, this.height, { multiplier: side / Math.max(this.width, this.height), format: 'png' });
  }

  toggleVisible(o: FabricObject) {
    o.set({ visible: !o.visible });
    if (!o.visible && this.selected().includes(o)) this.canvas.discardActiveObject();
    this.canvas.requestRenderAll();
    this.commit();
  }

  rename(o: FabricObject, name: string) {
    setProp(o, 'name', name.trim() || undefined);
    this.commit();
  }

  /** Position et taille exactes (panneau « Position ») ; x, y : coin haut gauche du cadre. */
  setGeometry(g: { x?: number; y?: number; w?: number; h?: number; angle?: number }) {
    const o = this.active();
    if (!o) return;
    if (g.angle !== undefined) o.rotate(g.angle);
    if (g.w !== undefined && g.w > 0) {
      const k = g.w / o.getScaledWidth();
      o.set({ scaleX: o.scaleX * k, scaleY: o.scaleY * (o.lockScalingFlip || isText(o) || isImage(o) ? k : 1) });
    }
    if (g.h !== undefined && g.h > 0 && !isText(o)) {
      const k = g.h / o.getScaledHeight();
      o.set({ scaleY: o.scaleY * k, ...(isImage(o) ? { scaleX: o.scaleX * k } : {}) });
    }
    o.setCoords();
    const b = o.getBoundingRect();
    if (g.x !== undefined) o.set({ left: o.left + (g.x - b.left) });
    if (g.y !== undefined) o.set({ top: o.top + (g.y - b.top) });
    o.setCoords();
    this.normalize(o);
    this.canvas.requestRenderAll();
    this.commit();
  }

  nudge(dx: number, dy: number) {
    const o = this.active();
    if (!o || getProp(o, 'locked')) return;
    o.set({ left: o.left + dx, top: o.top + dy });
    o.setCoords();
    this.canvas.requestRenderAll();
    this.commit();
  }

  // ----- Ordre, alignement, groupes -----

  order(where: 'front' | 'forward' | 'backward' | 'back') {
    const c = this.canvas;
    const objs = this.selected();
    const sorted = [...objs].sort((a, b) => c.getObjects().indexOf(a) - c.getObjects().indexOf(b));
    if (where === 'front' || where === 'forward') sorted.reverse();
    for (const o of sorted) {
      if (where === 'front') c.bringObjectToFront(o);
      else if (where === 'back') c.sendObjectToBack(o);
      else if (where === 'forward') c.bringObjectForward(o);
      else c.sendObjectBackwards(o);
    }
    this.keepBackgroundsBehind();
    this.commit();
  }

  /** Déplace un calque à une position de la liste des calques (glisser-déposer du panneau). */
  moveLayer(o: FabricObject, layerIndex: number) {
    const layers = this.layers();
    const target = layers[layerIndex];
    if (!target) return;
    const all = this.canvas.getObjects();
    this.canvas.moveObjectTo(o, all.indexOf(target));
    this.keepBackgroundsBehind();
    this.commit();
  }

  /**
   * Glisser-déposer du panneau des calques : place `items` (un calque, ou ceux de la sélection) à l'emplacement `gap`
   * de la liste des calques (0 : tout en haut ; layers().length : tout en bas, juste au-dessus du fond).
   */
  moveLayersTo(items: FabricObject[], gap: number) {
    const layers = this.layers();
    const moving = layers.filter((o) => items.includes(o) && getProp(o, 'kind') !== 'bgimage');
    if (!moving.length) return;
    const wasSelected = this.selected();
    this.canvas.discardActiveObject();
    const rest = layers.filter((o) => !moving.includes(o));
    rest.splice(layers.slice(0, gap).filter((o) => !moving.includes(o)).length, 0, ...moving);
    const base = this.canvas.getObjects().length - rest.length;
    [...rest].reverse().forEach((o, i) => this.canvas.moveObjectTo(o, base + i));
    this.keepBackgroundsBehind();
    const keep = wasSelected.filter((o) => this.canvas.getObjects().includes(o));
    if (keep.length === 1) this.canvas.setActiveObject(keep[0]);
    else if (keep.length) this.canvas.setActiveObject(new ActiveSelection(keep, { canvas: this.canvas }));
    this.commit();
  }

  private keepBackgroundsBehind() {
    const bgImg = this.backgroundImage();
    if (bgImg) this.canvas.moveObjectTo(bgImg, 0);
    const bg = this.background();
    if (bg) this.canvas.moveObjectTo(bg, 0);
  }

  /** Aligne l'objet sur la page, ou les objets d'une sélection multiple entre eux. */
  align(edge: AlignEdge) {
    const objs = this.selected();
    if (!objs.length) return;
    this.withScene(() => {
      let box = { left: 0, top: 0, width: this.width, height: this.height };
      if (objs.length > 1) {
        const rects = objs.map((o) => o.getBoundingRect());
        const l = Math.min(...rects.map((r) => r.left));
        const t = Math.min(...rects.map((r) => r.top));
        const r = Math.max(...rects.map((r) => r.left + r.width));
        const b = Math.max(...rects.map((r) => r.top + r.height));
        box = { left: l, top: t, width: r - l, height: b - t };
      }
      for (const o of objs) {
        if (getProp(o, 'locked')) continue;
        o.setCoords();
        const r = o.getBoundingRect();
        let dx = 0;
        let dy = 0;
        if (edge === 'left') dx = box.left - r.left;
        if (edge === 'center') dx = box.left + box.width / 2 - (r.left + r.width / 2);
        if (edge === 'right') dx = box.left + box.width - (r.left + r.width);
        if (edge === 'top') dy = box.top - r.top;
        if (edge === 'middle') dy = box.top + box.height / 2 - (r.top + r.height / 2);
        if (edge === 'bottom') dy = box.top + box.height - (r.top + r.height);
        o.set({ left: o.left + dx, top: o.top + dy });
        o.setCoords();
      }
    });
    this.commit();
  }

  /** Espacement égal entre les objets sélectionnés (au moins 3). */
  distribute(axis: 'x' | 'y') {
    const objs = this.selected();
    if (objs.length < 3) return;
    this.withScene(() => {
      const items = objs.map((o) => ({ o, r: o.getBoundingRect() }));
      const pos = (r: { left: number; top: number }) => (axis === 'x' ? r.left : r.top);
      const size = (r: { width: number; height: number }) => (axis === 'x' ? r.width : r.height);
      items.sort((a, b) => pos(a.r) - pos(b.r));
      const start = pos(items[0].r);
      const end = Math.max(...items.map((i) => pos(i.r) + size(i.r)));
      const gap = (end - start - items.reduce((s, i) => s + size(i.r), 0)) / (items.length - 1);
      let cursor = start;
      for (const { o, r } of items) {
        const d = cursor - pos(r);
        o.set(axis === 'x' ? { left: o.left + d } : { top: o.top + d });
        o.setCoords();
        cursor += size(r) + gap;
      }
    });
    this.commit();
  }

  group() {
    const objs = this.selected();
    if (objs.length < 2) return;
    const c = this.canvas;
    const index = Math.max(...objs.map((o) => c.getObjects().indexOf(o)));
    c.discardActiveObject();
    c.remove(...objs);
    const g = new Group(objs, { subTargetCheck: false, interactive: false });
    setProp(g, 'uid', uid());
    c.insertAt(Math.min(index - objs.length + 1, c.getObjects().length), g);
    c.setActiveObject(g);
    this.commit();
  }

  ungroup() {
    const g = this.active();
    if (!(g instanceof Group) || g instanceof ActiveSelection) return;
    const c = this.canvas;
    const index = c.getObjects().indexOf(g);
    const objs = g.removeAll();
    c.remove(g);
    c.insertAt(index, ...objs);
    objs.forEach((o) => o.setCoords());
    c.setActiveObject(new ActiveSelection(objs, { canvas: c }));
    this.commit();
  }

  remove(objs = this.selected()) {
    const a = this.active();
    if (isText(a) && a.isEditing) return;
    const removable = objs.filter((o) => !getProp(o, 'locked'));
    if (!removable.length) return;
    this.canvas.discardActiveObject();
    this.canvas.remove(...removable);
    this.commit();
  }

  // ----- Presse-papiers -----

  copy() {
    const objs = this.selected();
    if (!objs.length) return false;
    this.clipboard = this.withScene(() => objs.map(toJson));
    this.pasteCount = 0;
    return true;
  }

  cut() {
    if (this.copy()) this.remove();
  }

  hasClipboard() {
    return !!this.clipboard?.length;
  }

  async paste() {
    if (!this.clipboard?.length) return;
    this.pasteCount++;
    const offset = 24 * this.unit * this.pasteCount;
    const objs = await enliven(reId(this.clipboard).map((o) => ({ ...o, left: (o.left as number) + offset, top: (o.top as number) + offset })));
    const c = this.canvas;
    c.discardActiveObject();
    c.add(...objs);
    objs.forEach((o) => o.setCoords());
    c.setActiveObject(objs.length === 1 ? objs[0] : new ActiveSelection(objs, { canvas: c }));
    this.commit();
  }

  async duplicate() {
    const saved = this.clipboard;
    const count = this.pasteCount;
    if (!this.copy()) return;
    await this.paste();
    this.clipboard = saved;
    this.pasteCount = count;
  }

  // ----- Images -----

  setAdjust(img: FabricImage, adjust: Adjust, commit = true) {
    setProp(img, 'adjust', adjust);
    img.filters = buildFilters(adjust);
    img.applyFilters();
    img.set({ dirty: true });
    this.canvas.requestRenderAll();
    if (commit) this.commit();
    else this.notify();
  }

  setMask(img: FabricImage, kind: MaskKind) {
    applyMask(img, kind, getProp<number>(img, 'radius') ?? 0);
    this.canvas.requestRenderAll();
    this.commit();
  }

  /** Recadrage : la taille affichée de la partie gardée ne change pas d'échelle, le centre reste en place. */
  setCrop(img: FabricImage, crop: Crop, commit = true) {
    const { width: iw, height: ih } = img.getOriginalSize();
    const c = {
      l: clamp(crop.l, 0, 0.9),
      t: clamp(crop.t, 0, 0.9),
      r: clamp(crop.r, 0, 0.9),
      b: clamp(crop.b, 0, 0.9),
    };
    if (c.l + c.r > 0.95) c.r = 0.95 - c.l;
    if (c.t + c.b > 0.95) c.b = 0.95 - c.t;
    img.set({ cropX: c.l * iw, cropY: c.t * ih, width: iw * (1 - c.l - c.r), height: ih * (1 - c.t - c.b) });
    setProp(img, 'crop', c);
    applyMask(img, getProp<MaskKind>(img, 'mask') ?? 'none', getProp<number>(img, 'radius') ?? 0);
    img.setCoords();
    this.canvas.requestRenderAll();
    if (commit) this.commit();
    else this.notify();
  }

  async replaceImage(img: FabricImage, src: string) {
    const w = img.getScaledWidth();
    const h = img.getScaledHeight();
    await img.setSrc(src, { crossOrigin: 'anonymous' });
    coverInto(img, w, h);
    applyMask(img, getProp<MaskKind>(img, 'mask') ?? 'none', getProp<number>(img, 'radius') ?? 0);
    const adjust = getProp<Adjust>(img, 'adjust');
    if (adjust) {
      img.filters = buildFilters(adjust);
      img.applyFilters();
    }
    img.setCoords();
    this.canvas.requestRenderAll();
    this.commit();
  }

  /** L'image devient le fond de la page (recadrée pour la remplir, non sélectionnable). */
  setAsBackground(img: FabricImage) {
    const old = this.backgroundImage();
    if (old && old !== img) this.canvas.remove(old);
    img.set({ angle: 0, flipX: false, flipY: false, left: this.width / 2, top: this.height / 2 });
    img.clipPath = undefined;
    setProp(img, 'mask', undefined);
    const { width: iw, height: ih } = img.getOriginalSize();
    img.set({ cropX: 0, cropY: 0, width: iw, height: ih });
    coverInto(img, this.width, this.height);
    setProp(img, 'kind', 'bgimage');
    applyLock(img, false);
    prepare(img);
    this.canvas.discardActiveObject();
    this.keepBackgroundsBehind();
    this.canvas.moveObjectTo(img, 1);
    this.canvas.requestRenderAll();
    this.commit();
  }

  async setBackgroundImageFromUrl(src: string) {
    const img = await FabricImage.fromURL(src, { crossOrigin: 'anonymous' });
    setProp(img, 'uid', uid());
    this.canvas.add(img);
    this.setAsBackground(img);
  }

  /** Le fond image redevient une image normale (sélectionnée). */
  detachBackground() {
    const img = this.backgroundImage();
    if (!img) return;
    setProp(img, 'kind', undefined);
    img.set({ selectable: true, evented: true, hasControls: true, hoverCursor: null });
    this.canvas.setActiveObject(img);
    this.commit();
  }

  removeBackgroundImage() {
    const img = this.backgroundImage();
    if (!img) return;
    this.canvas.remove(img);
    this.commit();
  }

  // ----- Masque d'écrêtage -----

  /** Le calque est-il écrêté (et sur quelle base) ? */
  clipInfo(o: FabricObject): { clipped: boolean; base?: FabricObject } {
    if (!getProp(o, 'clip')) return { clipped: false };
    const objs = this.canvas.getObjects();
    return { clipped: true, base: clipBase(objs, objs.indexOf(o)) };
  }

  /** Active ou retire le masque d'écrêtage des calques choisis (sur le calque juste en dessous). */
  toggleClip(objs = this.selected()) {
    const list = objs.filter((o) => !isBackground(o) && !getProp(o, 'erase'));
    if (!list.length) return;
    const on = !list.every((o) => getProp(o, 'clip'));
    for (const o of list) {
      if (on && isImage(o) && getProp(o, 'mask')) applyMask(o, 'none', getProp<number>(o, 'radius') ?? 0);
      setProp(o, 'clip', on || undefined);
    }
    this.commit();
  }

  /** Nouveau groupe : avec la sélection (2 calques ou plus). */
  canGroup() {
    return this.selected().length > 1;
  }

  // ----- Stylo plume (forme vectorielle) -----

  setPen(on: boolean) {
    if (on) {
      this.setDrawing(false);
      if (this.marquee) this.setMarquee(null);
      this.canvas.discardActiveObject();
      this.pen = { pts: [], drag: false };
    } else {
      this.pen = null;
      this.canvas.clearContext(this.canvas.contextTop);
    }
    this.canvas.selection = !on;
    this.canvas.skipTargetFind = on;
    this.canvas.defaultCursor = on ? 'crosshair' : 'default';
    this.canvas.requestRenderAll();
    this.notify();
  }

  private penDown(p: Point) {
    const pen = this.pen!;
    const first = pen.pts[0];
    // Clic sur le premier point : la forme se ferme
    if (first && pen.pts.length >= 2 && Math.hypot(p.x - first.x, p.y - first.y) * this.zoom < 10) {
      this.finishPen(true);
      return;
    }
    pen.pts.push({ x: p.x, y: p.y });
    pen.drag = true;
    this.canvas.requestRenderAll();
  }

  private penMove(p: Point) {
    const pen = this.pen!;
    pen.hover = p;
    const last = pen.pts[pen.pts.length - 1];
    // Point tiré : sa poignée de courbe suit la souris
    if (pen.drag && last && Math.hypot(p.x - last.x, p.y - last.y) * this.zoom > 3) {
      last.ox = p.x;
      last.oy = p.y;
    }
    this.canvas.requestRenderAll();
  }

  /** Tracé SVG des points du stylo (courbes de Bézier là où une poignée a été tirée). */
  private penPath(closed: boolean, extra?: Point) {
    const pts = [...this.pen!.pts, ...(extra ? [{ x: extra.x, y: extra.y }] : [])];
    const out = (q: (typeof pts)[number]) => (q.ox !== undefined ? { x: q.ox, y: q.oy! } : q);
    const inn = (q: (typeof pts)[number]) => (q.ox !== undefined ? { x: 2 * q.x - q.ox, y: 2 * q.y - q.oy! } : q);
    const seg = (a: (typeof pts)[number], b: (typeof pts)[number]) => {
      const c1 = out(a);
      const c2 = inn(b);
      return c1 === a && c2 === b ? `L ${b.x} ${b.y}` : `C ${c1.x} ${c1.y} ${c2.x} ${c2.y} ${b.x} ${b.y}`;
    };
    let d = `M ${pts[0].x} ${pts[0].y}`;
    for (let i = 1; i < pts.length; i++) d += ` ${seg(pts[i - 1], pts[i])}`;
    if (closed) d += ` ${seg(pts[pts.length - 1], pts[0])} Z`;
    return d;
  }

  /** Termine la forme : fermée (remplie) ou ouverte (trait). Moins de 2 points : rien. */
  finishPen(closed: boolean) {
    const pen = this.pen;
    if (!pen) return;
    // Double-clic : ses deux clics ont posé des points au même endroit
    const same = (a: { x: number; y: number }, b: { x: number; y: number }) => Math.hypot(a.x - b.x, a.y - b.y) * this.zoom < 4;
    pen.pts = pen.pts.filter((q, i) => i === 0 || !same(q, pen.pts[i - 1]));
    if (pen.pts.length >= 2) {
      const u = this.unit;
      const path = new Path(this.penPath(closed), {
        fill: closed ? BRAND.violet : '',
        stroke: closed ? null : BRAND.noir,
        strokeWidth: closed ? 0 : 8 * u,
        strokeUniform: true,
        strokeLineCap: 'round',
        strokeLineJoin: 'round',
      });
      setProp(path, 'uid', uid());
      setProp(path, 'name', closed ? 'Forme libre' : 'Tracé');
      this.setPen(false);
      this.canvas.add(path);
      path.setCoords();
      this.canvas.setActiveObject(path);
      this.commit();
    } else this.setPen(false);
  }

  private drawPen(ctx: CanvasRenderingContext2D) {
    const pen = this.pen;
    if (!pen || !pen.pts.length) return;
    const r = this.canvas.getRetinaScaling();
    ctx.save();
    ctx.setTransform(r * this.zoom, 0, 0, r * this.zoom, r * this.tx, r * this.ty);
    const px = 1 / this.zoom;
    ctx.lineWidth = 1.5 * px;
    ctx.strokeStyle = BRAND.violetVif;
    ctx.stroke(new Path2D(this.penPath(false, pen.drag ? undefined : pen.hover)));
    for (const q of pen.pts) {
      if (q.ox !== undefined) {
        ctx.beginPath();
        ctx.moveTo(2 * q.x - q.ox, 2 * q.y - q.oy!);
        ctx.lineTo(q.ox, q.oy!);
        ctx.stroke();
        for (const [hx, hy] of [
          [q.ox, q.oy!],
          [2 * q.x - q.ox, 2 * q.y - q.oy!],
        ]) {
          ctx.beginPath();
          ctx.arc(hx, hy, 3.5 * px, 0, Math.PI * 2);
          ctx.fillStyle = BRAND.violetVif;
          ctx.fill();
        }
      }
      ctx.fillStyle = '#ffffff';
      ctx.fillRect(q.x - 4 * px, q.y - 4 * px, 8 * px, 8 * px);
      ctx.strokeRect(q.x - 4 * px, q.y - 4 * px, 8 * px, 8 * px);
    }
    ctx.restore();
  }

  // ----- Nouveaux calques -----

  /** Nouveau calque (au-dessus de la sélection, sinon tout en haut), sélectionné. */
  addLayer(type: LayerType, color: string = BRAND.violet) {
    const box = { left: this.width / 2, top: this.height / 2, width: this.width, height: this.height, strokeWidth: 0 };
    let o: FabricObject;
    if (type === 'adjust') {
      o = new AdjustLayer({ ...box, fill: 'transparent' });
      setProp(o, 'adjust', { ...NO_ADJUST });
    } else if (type === 'solid') o = new Rect({ ...box, fill: color });
    else o = new Group([], { left: this.width / 2, top: this.height / 2, subTargetCheck: false, interactive: false });
    setProp(o, 'uid', uid());
    setProp(o, 'layer', type);
    prepare(o);
    const sel = this.selected();
    const objs = this.canvas.getObjects();
    const at = sel.length ? Math.max(...sel.map((x) => objs.indexOf(x))) + 1 : objs.length;
    this.canvas.discardActiveObject();
    this.canvas.insertAt(at, o);
    if (type === 'draw') {
      this.setDrawing(true);
      this.drawTarget = o as Group;
    } else this.canvas.setActiveObject(o);
    this.commit();
    return o;
  }

  /** Réglages d'un calque de réglages (`commit` faux : aperçu pendant le glissement). */
  setLayerAdjust(o: FabricObject, adjust: Adjust, commit = true) {
    setProp(o, 'adjust', adjust);
    this.canvas.requestRenderAll();
    if (commit) this.commit();
    else this.notify();
  }

  // ----- Effacement (gomme, outil de sélection) -----

  /** L'objet peut-il être effacé ? (Pas le fond, ni un calque verrouillé, écrêté ou découpé par une forme d'image.) */
  canErase(o: FabricObject) {
    if (isBackground(o) || getProp(o, 'locked') || getProp(o, 'clip') || !o.visible || getProp(o, 'layer') === 'adjust') return false;
    return !o.clipPath || !!getProp(o, 'erase');
  }

  /**
   * Efface de `o` la forme `shape` (en coordonnées de la page) : les formes effacées forment un groupe, clipPath
   * inversé de l'objet, exprimé dans son repère (il suit l'objet quand on le déplace ou le tourne).
   */
  private eraseWith(o: FabricObject, shape: FabricObject) {
    const m = util.multiplyTransformMatrices(util.invertTransform(o.calcTransformMatrix()), shape.calcTransformMatrix());
    util.applyTransformToObject(shape, m);
    const prev = getProp(o, 'erase') && o.clipPath instanceof Group ? o.clipPath.removeAll() : [];
    const group = new Group([...prev, shape], { inverted: true, objectCaching: false });
    o.clipPath = group;
    setProp(o, 'erase', true);
    o.set({ dirty: true });
  }

  /** Trait de gomme : efface les calques qu'il touche. */
  private async eraseStroke(path: FabricObject) {
    path.setCoords();
    const box = path.getBoundingRect();
    const hit = this.canvas.getObjects().filter((o) => this.canErase(o) && intersects(o.getBoundingRect(), box));
    for (const o of hit) {
      const stroke = await path.clone();
      stroke.set({ stroke: '#000000', fill: null, opacity: 1 });
      this.eraseWith(o, stroke);
    }
    this.canvas.requestRenderAll();
    if (hit.length) this.commit();
  }

  /** Retire tout ce qui a été effacé du calque. */
  restoreErased(o: FabricObject) {
    if (!getProp(o, 'erase')) return;
    o.clipPath = undefined;
    setProp(o, 'erase', undefined);
    o.set({ dirty: true });
    this.commit();
  }

  // ----- Outil de sélection (zone rectangle, ellipse, lasso) -----

  /** Active l'outil (forme de la zone), ou le quitte (null). */
  setMarquee(kind: MarqueeKind | null) {
    if (kind) {
      if (this.pen) this.setPen(false);
      if (this.drawing) this.setDrawing(false);
      const a = this.active();
      if (!this.marquee) this.marqueeTarget = a && !(a instanceof ActiveSelection) ? a : null;
      this.canvas.discardActiveObject();
      this.marquee = { kind, lasso: [], dragging: false, start: this.marquee?.start, end: this.marquee?.end };
      if (this.marquee.start && kind === 'lasso') this.marquee.start = this.marquee.end = undefined;
    } else {
      this.marquee = null;
      this.marqueeTarget = null;
    }
    this.canvas.selection = !kind;
    this.canvas.skipTargetFind = !!kind;
    this.canvas.defaultCursor = kind ? 'crosshair' : 'default';
    this.canvas.requestRenderAll();
    this.notify();
  }

  private marqueeDown(p: Point) {
    const m = this.marquee!;
    m.dragging = true;
    m.start = m.end = { x: p.x, y: p.y };
    m.lasso = [{ x: p.x, y: p.y }];
    this.canvas.requestRenderAll();
  }

  private marqueeMove(p: Point) {
    const m = this.marquee!;
    m.end = { x: p.x, y: p.y };
    const last = m.lasso[m.lasso.length - 1];
    if (m.kind === 'lasso' && Math.hypot(p.x - last.x, p.y - last.y) * this.zoom > 3) m.lasso.push({ x: p.x, y: p.y });
    this.canvas.requestRenderAll();
  }

  private marqueeUp() {
    const m = this.marquee!;
    m.dragging = false;
    // Simple clic : plus de zone
    if (!this.hasMarquee()) {
      m.start = m.end = undefined;
      m.lasso = [];
    }
    this.canvas.requestRenderAll();
    this.notify();
  }

  /** Points du contour de la zone (coordonnées de la page). */
  marqueePoints(): Pt[] {
    const m = this.marquee;
    if (!m?.start || !m.end) return [];
    if (m.kind === 'lasso') return m.lasso;
    const [x1, y1, x2, y2] = [Math.min(m.start.x, m.end.x), Math.min(m.start.y, m.end.y), Math.max(m.start.x, m.end.x), Math.max(m.start.y, m.end.y)];
    if (m.kind === 'rect') return [{ x: x1, y: y1 }, { x: x2, y: y1 }, { x: x2, y: y2 }, { x: x1, y: y2 }];
    const [cx, cy, rx, ry] = [(x1 + x2) / 2, (y1 + y2) / 2, (x2 - x1) / 2, (y2 - y1) / 2];
    return Array.from({ length: 96 }, (_, i) => ({ x: cx + rx * Math.cos((i / 96) * Math.PI * 2), y: cy + ry * Math.sin((i / 96) * Math.PI * 2) }));
  }

  hasMarquee() {
    const pts = this.marqueePoints();
    if (pts.length < 3) return false;
    const xs = pts.map((p) => p.x);
    const ys = pts.map((p) => p.y);
    return (Math.max(...xs) - Math.min(...xs)) * this.zoom > 4 && (Math.max(...ys) - Math.min(...ys)) * this.zoom > 4;
  }

  private marqueeBox() {
    const pts = this.marqueePoints();
    const xs = pts.map((p) => p.x);
    const ys = pts.map((p) => p.y);
    return { left: Math.min(...xs), top: Math.min(...ys), width: Math.max(...xs) - Math.min(...xs), height: Math.max(...ys) - Math.min(...ys) };
  }

  /** Calque modifié par l'outil : celui choisi, sinon le plus haut qui touche la zone. */
  marqueeLayer(): FabricObject | undefined {
    const t = this.marqueeTarget;
    if (t && this.canvas.getObjects().includes(t)) return t;
    if (!this.hasMarquee()) return undefined;
    const box = this.marqueeBox();
    return [...this.canvas.getObjects()].reverse().find((o) => !isBackground(o) && o.visible && intersects(o.getBoundingRect(), box));
  }

  clearMarquee() {
    if (!this.marquee) return;
    this.marquee.start = this.marquee.end = undefined;
    this.marquee.lasso = [];
    this.canvas.requestRenderAll();
    this.notify();
  }

  /** Efface la zone du calque (`outside` : efface tout sauf la zone). Faux si le calque ne peut pas être effacé. */
  eraseMarquee(outside = false): boolean {
    const o = this.marqueeLayer();
    if (!o || !this.hasMarquee() || !this.canErase(o)) return false;
    const pts = this.marqueePoints();
    let shape: FabricObject;
    if (outside) {
      const big = 4 * Math.max(this.width, this.height);
      const d = `M ${-big} ${-big} H ${big} V ${big} H ${-big} Z M ${pts.map((p) => `${p.x} ${p.y}`).join(' L ')} Z`;
      shape = new Path(d, { fill: '#000000', fillRule: 'evenodd' });
    } else shape = new Polygon(pts, { fill: '#000000' });
    this.eraseWith(o, shape);
    this.commit();
    return true;
  }

  /** Nouveau calque : la zone remplie d'une couleur. */
  fillMarquee(color: string) {
    if (!this.hasMarquee()) return;
    const shape = new Polygon(this.marqueePoints(), { fill: color });
    setProp(shape, 'uid', uid());
    setProp(shape, 'name', 'Zone remplie');
    const t = this.marqueeLayer();
    const objs = this.canvas.getObjects();
    this.canvas.insertAt(t ? objs.indexOf(t) + 1 : objs.length, shape);
    this.marqueeTarget = shape;
    this.commit();
  }

  /** Sélectionne les calques qui touchent la zone (et quitte l'outil). */
  selectInMarquee() {
    if (!this.hasMarquee()) return;
    const box = this.marqueeBox();
    const objs = this.canvas.getObjects().filter((o) => !isBackground(o) && o.visible && !getProp(o, 'locked') && intersects(o.getBoundingRect(), box));
    this.setMarquee(null);
    this.selectMany(objs);
  }

  private drawMarquee(ctx: CanvasRenderingContext2D) {
    const pts = this.marqueePoints();
    if (pts.length < 2) return;
    const r = this.canvas.getRetinaScaling();
    ctx.save();
    ctx.setTransform(r * this.zoom, 0, 0, r * this.zoom, r * this.tx, r * this.ty);
    ctx.beginPath();
    pts.forEach((p, i) => (i ? ctx.lineTo(p.x, p.y) : ctx.moveTo(p.x, p.y)));
    if (!(this.marquee?.kind === 'lasso' && this.marquee.dragging)) ctx.closePath();
    ctx.lineWidth = 1.5 / this.zoom;
    ctx.fillStyle = 'rgba(123, 19, 214, 0.08)';
    ctx.fill();
    ctx.strokeStyle = '#ffffff';
    ctx.setLineDash([]);
    ctx.stroke();
    ctx.strokeStyle = '#000000';
    ctx.setLineDash([5 / this.zoom, 4 / this.zoom]);
    ctx.stroke();
    ctx.restore();
  }

  // ----- Dessin à main levée -----

  setDrawing(on: boolean, color: string = BRAND.violet, width = 12, eraser = false) {
    if (on && this.pen) this.setPen(false);
    if (on && this.marquee) this.setMarquee(null);
    if (on && !this.drawing) {
      const a = this.active();
      this.drawTarget = a && getProp(a, 'layer') === 'draw' ? (a as Group) : null;
    }
    if (!on) this.drawTarget = null;
    this.drawing = on;
    this.erasing = on && eraser;
    this.canvas.isDrawingMode = on;
    if (on) {
      const brush = new PencilBrush(this.canvas);
      brush.color = eraser ? 'rgba(232, 58, 90, 0.45)' : color;
      brush.width = width * this.unit;
      brush.decimate = 2;
      this.canvas.freeDrawingBrush = brush;
      this.canvas.discardActiveObject();
    }
    this.canvas.requestRenderAll();
    this.notify();
  }
}

/** Retire des styles par caractère les propriétés réglées sur tout le texte. */
function stripStyles(o: Textbox, keys: string[]) {
  const styles = o.styles as Record<string, Record<string, Record<string, unknown>>>;
  for (const line of Object.values(styles ?? {})) for (const ch of Object.values(line)) for (const k of keys) delete ch[k];
}

function clamp(v: number, min: number, max: number) {
  return Math.min(max, Math.max(min, v || 0));
}

/** #rrggbb + opacité → rgba(). */
function hexA(hex: string, alpha: number) {
  const m = hex.match(/^#([\da-f]{2})([\da-f]{2})([\da-f]{2})$/i);
  if (!m) return hex;
  return `rgba(${parseInt(m[1], 16)},${parseInt(m[2], 16)},${parseInt(m[3], 16)},${alpha})`;
}

/** Deux rectangles se touchent-ils ? */
function intersects(a: { left: number; top: number; width: number; height: number }, b: { left: number; top: number; width: number; height: number }) {
  return a.left < b.left + b.width && b.left < a.left + a.width && a.top < b.top + b.height && b.top < a.top + a.height;
}
