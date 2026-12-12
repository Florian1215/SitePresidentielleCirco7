/**
 * Formes et lignes de l'onglet « Éléments ». Les formes complexes sont des tracés SVG dessinés dans une boîte de
 * 100 × 100, agrandis ensuite à la taille voulue.
 */
import { Circle, Ellipse, Path, Polygon, Rect, Triangle } from 'fabric';
import type { FabricObject } from 'fabric';

export type ShapeKind =
  | 'rect'
  | 'rounded'
  | 'circle'
  | 'ellipse'
  | 'triangle'
  | 'diamond'
  | 'pentagon'
  | 'hexagon'
  | 'octagon'
  | 'star'
  | 'star4'
  | 'burst'
  | 'heart'
  | 'arrow-right'
  | 'arrow-left'
  | 'chevron'
  | 'bubble'
  | 'bubble-round'
  | 'cross'
  | 'check'
  | 'blob'
  | 'half-circle'
  | 'parallelogram'
  | 'ribbon';

export type LineKind = 'line' | 'dashed' | 'dotted' | 'arrow' | 'double-arrow' | 'thick';

/** Tracés (boîte 100 × 100). */
const PATHS: Partial<Record<ShapeKind, string>> = {
  heart:
    'M50 92 C18 68 2 50 2 30 C2 14 14 4 28 4 C38 4 46 10 50 18 C54 10 62 4 72 4 C86 4 98 14 98 30 C98 50 82 68 50 92 Z',
  'arrow-right': 'M0 35 H60 V12 L100 50 L60 88 V65 H0 Z',
  'arrow-left': 'M100 35 H40 V12 L0 50 L40 88 V65 H100 Z',
  chevron: 'M0 0 H62 L100 50 L62 100 H0 L38 50 Z',
  bubble: 'M6 4 H94 Q100 4 100 10 V64 Q100 70 94 70 H40 L20 92 L24 70 H6 Q0 70 0 64 V10 Q0 4 6 4 Z',
  'bubble-round':
    'M50 4 C78 4 100 20 100 40 C100 60 78 76 50 76 C44 76 38 75 33 74 L12 92 L18 70 C7 63 0 52 0 40 C0 20 22 4 50 4 Z',
  cross: 'M35 0 H65 V35 H100 V65 H65 V100 H35 V65 H0 V35 H35 Z',
  check: 'M8 52 L22 38 L40 56 L80 14 L94 28 L40 84 Z',
  blob: 'M73 8 C90 16 100 36 96 56 C92 78 74 96 50 96 C26 96 6 82 3 60 C0 38 12 18 30 9 C44 2 58 1 73 8 Z',
  'half-circle': 'M0 75 A50 50 0 0 1 100 75 Z',
  parallelogram: 'M25 0 H100 L75 100 H0 Z',
  ribbon: 'M0 20 H100 L88 50 L100 80 H0 L12 50 Z',
};

function regular(sides: number, inner?: number, rotate = -90) {
  const points: { x: number; y: number }[] = [];
  const n = inner ? sides * 2 : sides;
  for (let i = 0; i < n; i++) {
    const r = inner && i % 2 === 1 ? inner : 50;
    const a = ((rotate + (360 / n) * i) * Math.PI) / 180;
    points.push({ x: 50 + r * Math.cos(a), y: 50 + r * Math.sin(a) });
  }
  return points;
}

export const SHAPES: { kind: ShapeKind; label: string }[] = [
  { kind: 'rect', label: 'Carré' },
  { kind: 'rounded', label: 'Carré arrondi' },
  { kind: 'circle', label: 'Cercle' },
  { kind: 'triangle', label: 'Triangle' },
  { kind: 'diamond', label: 'Losange' },
  { kind: 'pentagon', label: 'Pentagone' },
  { kind: 'hexagon', label: 'Hexagone' },
  { kind: 'octagon', label: 'Octogone' },
  { kind: 'star', label: 'Étoile' },
  { kind: 'star4', label: 'Étoile à 4 branches' },
  { kind: 'burst', label: 'Badge éclaté' },
  { kind: 'heart', label: 'Cœur' },
  { kind: 'arrow-right', label: 'Flèche droite' },
  { kind: 'arrow-left', label: 'Flèche gauche' },
  { kind: 'chevron', label: 'Chevron' },
  { kind: 'bubble', label: 'Bulle' },
  { kind: 'bubble-round', label: 'Bulle ronde' },
  { kind: 'cross', label: 'Croix' },
  { kind: 'check', label: 'Coche' },
  { kind: 'blob', label: 'Galet' },
  { kind: 'half-circle', label: 'Demi-cercle' },
  { kind: 'parallelogram', label: 'Parallélogramme' },
  { kind: 'ribbon', label: 'Bannière' },
  { kind: 'ellipse', label: 'Ellipse' },
];

export const LINES: { kind: LineKind; label: string }[] = [
  { kind: 'line', label: 'Ligne' },
  { kind: 'thick', label: 'Trait épais' },
  { kind: 'dashed', label: 'Tirets' },
  { kind: 'dotted', label: 'Pointillés' },
  { kind: 'arrow', label: 'Flèche' },
  { kind: 'double-arrow', label: 'Double flèche' },
];

/** Aperçu SVG (vignettes du panneau). */
export function shapePreview(kind: ShapeKind): string {
  switch (kind) {
    case 'rect':
      return '<rect x="4" y="4" width="92" height="92"/>';
    case 'rounded':
      return '<rect x="4" y="4" width="92" height="92" rx="18"/>';
    case 'circle':
      return '<circle cx="50" cy="50" r="46"/>';
    case 'ellipse':
      return '<ellipse cx="50" cy="50" rx="48" ry="32"/>';
    case 'triangle':
      return '<polygon points="50,4 96,96 4,96"/>';
    default: {
      const poly = polygonPoints(kind);
      if (poly) return `<polygon points="${poly.map((p) => `${p.x.toFixed(1)},${p.y.toFixed(1)}`).join(' ')}"/>`;
      return `<path d="${PATHS[kind]}"/>`;
    }
  }
}

function polygonPoints(kind: ShapeKind) {
  switch (kind) {
    case 'diamond':
      return [
        { x: 50, y: 0 },
        { x: 100, y: 50 },
        { x: 50, y: 100 },
        { x: 0, y: 50 },
      ];
    case 'pentagon':
      return regular(5);
    case 'hexagon':
      return regular(6, undefined, 0);
    case 'octagon':
      return regular(8, undefined, 22.5);
    case 'star':
      return regular(5, 21);
    case 'star4':
      return regular(4, 16);
    case 'burst':
      return regular(14, 40);
    default:
      return null;
  }
}

/** Crée une forme de `size` px de côté, remplie de `fill`. */
export function createShape(kind: ShapeKind, size: number, fill: string): FabricObject {
  const common = { fill, strokeUniform: true, strokeWidth: 0, stroke: null } as const;
  switch (kind) {
    case 'rect':
      return new Rect({ ...common, width: size, height: size });
    case 'rounded':
      return new Rect({ ...common, width: size, height: size, rx: size * 0.16, ry: size * 0.16 });
    case 'circle':
      return new Circle({ ...common, radius: size / 2 });
    case 'ellipse':
      return new Ellipse({ ...common, rx: size / 2, ry: size / 3 });
    case 'triangle':
      return new Triangle({ ...common, width: size, height: size * 0.9 });
    default: {
      const poly = polygonPoints(kind);
      const obj = poly ? new Polygon(poly, { ...common }) : new Path(PATHS[kind]!, { ...common });
      const k = size / Math.max(obj.width, obj.height);
      obj.set({ scaleX: k, scaleY: k });
      return obj;
    }
  }
}

/** Ligne (tracé horizontal, avec ou sans pointe de flèche). */
export function createLine(kind: LineKind, length: number, color: string): FabricObject {
  const width = kind === 'thick' ? Math.max(8, length / 30) : Math.max(4, length / 70);
  const head = width * 3.2;
  let d = `M0 0 L${length} 0`;
  if (kind === 'arrow' || kind === 'double-arrow') d += ` M${length - head} ${-head * 0.8} L${length} 0 L${length - head} ${head * 0.8}`;
  if (kind === 'double-arrow') d += ` M${head} ${-head * 0.8} L0 0 L${head} ${head * 0.8}`;
  return new Path(d, {
    fill: null,
    stroke: color,
    strokeWidth: width,
    strokeLineCap: 'round',
    strokeLineJoin: 'round',
    strokeUniform: true,
    strokeDashArray: kind === 'dashed' ? [width * 3, width * 2] : kind === 'dotted' ? [0.01, width * 2] : null,
  });
}

export function linePreview(kind: LineKind): string {
  const dash = kind === 'dashed' ? 'stroke-dasharray="12 8"' : kind === 'dotted' ? 'stroke-dasharray="0.1 9"' : '';
  const w = kind === 'thick' ? 10 : 5;
  let extra = '';
  if (kind === 'arrow' || kind === 'double-arrow') extra += '<path d="M80 38 L94 50 L80 62" fill="none"/>';
  if (kind === 'double-arrow') extra += '<path d="M20 38 L6 50 L20 62" fill="none"/>';
  return `<g stroke="currentColor" stroke-width="${w}" stroke-linecap="round" stroke-linejoin="round" fill="none"><path d="M6 50 H94" ${dash}/>${extra}</g>`;
}

/** Formes de masque proposées pour les images (cadres). */
export type MaskKind = 'none' | 'circle' | 'rounded' | 'heart' | 'star' | 'hexagon' | 'blob' | 'diamond' | 'arch';

export const MASKS: { kind: MaskKind; label: string; preview: string }[] = [
  { kind: 'none', label: 'Aucun', preview: '<rect x="8" y="14" width="84" height="72"/>' },
  { kind: 'rounded', label: 'Coins arrondis', preview: '<rect x="8" y="14" width="84" height="72" rx="16"/>' },
  { kind: 'circle', label: 'Cercle', preview: '<circle cx="50" cy="50" r="42"/>' },
  { kind: 'arch', label: 'Arche', preview: '<path d="M12 92 V48 A38 38 0 0 1 88 48 V92 Z"/>' },
  { kind: 'heart', label: 'Cœur', preview: `<path d="${PATHS.heart}"/>` },
  { kind: 'star', label: 'Étoile', preview: shapePreview('star') },
  { kind: 'hexagon', label: 'Hexagone', preview: shapePreview('hexagon') },
  { kind: 'diamond', label: 'Losange', preview: shapePreview('diamond') },
  { kind: 'blob', label: 'Galet', preview: `<path d="${PATHS.blob}"/>` },
];

/**
 * Masque d'une image : forme à la taille de l'image (dans son repère, avant agrandissement). `radius` : arrondi des
 * coins, en px affichés.
 */
export function createMask(kind: MaskKind, w: number, h: number, radius: number, scale: number): FabricObject | undefined {
  const common = { originX: 'center', originY: 'center', left: 0, top: 0 } as const;
  if (kind === 'none') {
    if (radius <= 0) return undefined;
    const r = radius / scale;
    return new Rect({ ...common, width: w, height: h, rx: r, ry: r });
  }
  if (kind === 'rounded') {
    const r = Math.max(radius, Math.min(w, h) * scale * 0.08) / scale;
    return new Rect({ ...common, width: w, height: h, rx: r, ry: r });
  }
  if (kind === 'circle') return new Circle({ ...common, radius: Math.min(w, h) / 2 });
  if (kind === 'arch') {
    const s = Math.min(w, h * 0.8);
    const d = `M0 ${h} V${s / 2} A${s / 2} ${s / 2} 0 0 1 ${s} ${s / 2} V${h} Z`;
    const p = new Path(d, { ...common });
    p.set({ scaleX: w / s });
    return p;
  }
  const shape = kind === 'heart' || kind === 'blob' ? new Path(PATHS[kind]!, common) : new Polygon(polygonPoints(kind)!, common);
  // La forme garde ses proportions, inscrite dans l'image
  const k = Math.min(w, h) / 100;
  shape.set({ scaleX: k, scaleY: k, left: 0, top: 0 });
  return shape;
}
