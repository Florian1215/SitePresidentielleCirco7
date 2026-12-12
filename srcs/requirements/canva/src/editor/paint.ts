/** Couleurs et dégradés : passage entre la forme de l'interface (Paint) et celle de Fabric (couleur ou Gradient). */
import { Gradient } from 'fabric';
import type { GradientSpec } from '../lib/brand';

/** Remplissage : couleur (#rrggbb ou rgba), dégradé, ou rien. */
export type Paint = string | GradientSpec | null;

export function toFabric(paint: Paint): string | Gradient<'linear'> {
  if (paint === null) return 'transparent';
  if (typeof paint === 'string') return paint;
  const a = (paint.angle * Math.PI) / 180;
  const dx = Math.cos(a) / 2;
  const dy = Math.sin(a) / 2;
  return new Gradient({
    type: 'linear',
    gradientUnits: 'percentage',
    coords: { x1: 0.5 - dx, y1: 0.5 - dy, x2: 0.5 + dx, y2: 0.5 + dy },
    colorStops: paint.stops.map((s) => ({ offset: s.offset, color: s.color })),
  });
}

export function fromFabric(fill: unknown): Paint {
  if (fill === null || fill === undefined || fill === '' || fill === 'transparent') return null;
  if (typeof fill === 'string') return fill;
  const g = fill as { type?: string; coords?: Record<string, number>; colorStops?: { offset: number; color: string }[] };
  if (g.colorStops && g.coords) {
    const { x1 = 0, y1 = 0, x2 = 1, y2 = 0 } = g.coords;
    const angle = Math.round((Math.atan2(y2 - y1, x2 - x1) * 180) / Math.PI);
    return {
      type: 'linear',
      angle,
      stops: [...g.colorStops].sort((a, b) => a.offset - b.offset).map((s) => ({ offset: s.offset, color: s.color })),
    };
  }
  return null;
}

/** Aperçu CSS d'un remplissage (pastilles). */
export function paintCss(paint: Paint): string {
  if (paint === null) return 'transparent';
  if (typeof paint === 'string') return paint;
  return `linear-gradient(${paint.angle + 90}deg, ${paint.stops.map((s) => `${s.color} ${s.offset * 100}%`).join(', ')})`;
}

export function samePaint(a: Paint, b: Paint) {
  return JSON.stringify(a) === JSON.stringify(b);
}

/** Couleur claire ? (texte d'une pastille, contraste). */
export function isLight(color: string) {
  const m = color.match(/^#?([\da-f]{2})([\da-f]{2})([\da-f]{2})/i);
  if (!m) return true;
  const [r, g, b] = m.slice(1).map((h) => parseInt(h, 16));
  return 0.299 * r + 0.587 * g + 0.114 * b > 170;
}

/** Couleur (première couleur d'un dégradé) au format #rrggbb, pour le sélecteur du navigateur. */
export function firstColor(paint: Paint): string {
  const c = paint === null ? '#ffffff' : typeof paint === 'string' ? paint : paint.stops[0]?.color ?? '#ffffff';
  return /^#[\da-f]{6}$/i.test(c) ? c : '#4c0297';
}
