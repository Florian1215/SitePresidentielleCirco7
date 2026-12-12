/**
 * Modèles aux couleurs de la charte. Chaque modèle se calcule pour la taille de la page (tous les formats) :
 * tailles en unités `u` (1 u = 1 px sur un carré de 1080), positions en fractions de la page.
 *
 * Les éléments d'une même pile (`stack`) sont posés les uns sous les autres une fois mesurés (le texte peut faire
 * plusieurs lignes), la pile étant centrée, en haut ou en bas à la hauteur demandée.
 */
import { BRAND, TEXT_FONT, TITLE_FONT } from '../lib/brand';
import type { GradientSpec } from '../lib/brand';
import type { MaskKind } from './shapes';

type Fill = string | GradientSpec;

interface Base {
  /** Centre horizontal (fraction de la largeur). */
  x: number;
  /** Centre vertical (fraction de la hauteur), sauf dans une pile. */
  y?: number;
  stack?: string;
  angle?: number;
  opacity?: number;
}

export type TemplateItem =
  | (Base & {
      t: 'text';
      text: string;
      /** Largeur (fraction de la largeur de la page). */
      w: number;
      size: number;
      font?: string;
      weight?: number | string;
      italic?: boolean;
      fill: string;
      align?: 'left' | 'center' | 'right';
      spacing?: number;
      lineHeight?: number;
      highlight?: string;
    })
  | (Base & {
      t: 'rect';
      w: number;
      h: number;
      fill: Fill;
      radius?: number;
      /** w et h en u plutôt qu'en fractions */
      units?: boolean;
      /** Texte centré sur le rectangle (bouton). */
      label?: { text: string; size: number; font?: string; fill: string };
    })
  | (Base & { t: 'circle'; r: number; fill: Fill; stroke?: string; strokeWidth?: number })
  | (Base & {
      t: 'image';
      src: string;
      w: number;
      h: number;
      units?: boolean;
      mask?: MaskKind;
      overlay?: Fill;
      /** Image entière dans la boîte, sans recadrage (logos), plutôt que la remplir. */
      contain?: boolean;
    });

export interface StackDef {
  y: number;
  anchor: 'top' | 'center' | 'bottom';
  gap: number;
}

export interface TemplateLayout {
  background: Fill;
  items: TemplateItem[];
  stacks?: Record<string, StackDef>;
}

export interface Template {
  id: string;
  name: string;
  /** Format le mieux adapté (id de lib/formats) : celui de la vignette et du design créé depuis l'accueil. */
  format: string;
  build: (w: number, h: number) => TemplateLayout;
}

/** Unité : 1 px sur un carré de 1080 ; les formats étroits ou bas réduisent tout. */
export const unit = (w: number, h: number) => Math.min(w, h * 1.1) / 1080;

/** Logo blanc sur fond transparent : pour les fonds foncés. */
const LOGO = '/site/brand/circo7-logo-transparent.png';
/** Logo rond violet : pour les fonds clairs. */
const LOGO_ROUND = '/site/brand/circo7-rounded-512.png';

export const TEMPLATES: Template[] = [
  {
    id: 'reunion',
    format: 'a4',
    name: 'Réunion publique',
    build: () => ({
      background: BRAND.violet,
      stacks: { main: { y: 0.46, anchor: 'center', gap: 34 } },
      items: [
        { t: 'text', stack: 'main', x: 0.5, w: 0.84, text: 'RÉUNION PUBLIQUE', size: 40, font: TEXT_FONT, weight: 800, fill: BRAND.jaune, spacing: 120 },
        { t: 'text', stack: 'main', x: 0.5, w: 0.86, text: 'L’AVENIR EN COMMUN, ON EN PARLE ?', size: 128, font: TITLE_FONT, fill: BRAND.creme, lineHeight: 0.95 },
        { t: 'text', stack: 'main', x: 0.5, w: 0.8, text: ' JEUDI 12 JUIN · 19 H ', size: 58, font: TITLE_FONT, fill: BRAND.creme, highlight: BRAND.rouge },
        { t: 'text', stack: 'main', x: 0.5, w: 0.8, text: 'Café des Langues, 12 rue de la Paix — Berlin', size: 36, font: TEXT_FONT, weight: 500, fill: BRAND.creme },
        { t: 'image', x: 0.5, y: 0.9, src: LOGO, w: 150, h: 175, units: true, contain: true },
      ],
    }),
  },
  {
    id: 'citation',
    format: 'insta-post',
    name: 'Citation',
    build: () => ({
      background: BRAND.creme,
      stacks: { main: { y: 0.47, anchor: 'center', gap: 30 } },
      items: [
        { t: 'rect', x: 0.5, y: 0.035, w: 1, h: 0.07, fill: BRAND.violet },
        { t: 'text', stack: 'main', x: 0.5, w: 0.8, text: '“', size: 260, font: TITLE_FONT, fill: BRAND.rouge, lineHeight: 0.7 },
        { t: 'text', stack: 'main', x: 0.5, w: 0.8, text: 'Formez ce front populaire dont le peuple a besoin !', size: 66, font: TEXT_FONT, weight: 700, fill: BRAND.noir, lineHeight: 1.15 },
        { t: 'rect', stack: 'main', x: 0.5, w: 90, h: 8, fill: BRAND.rouge, units: true },
        { t: 'text', stack: 'main', x: 0.5, w: 0.8, text: 'JEAN-LUC MÉLENCHON', size: 44, font: TITLE_FONT, fill: BRAND.violet },
        { t: 'text', stack: 'main', x: 0.5, w: 0.8, text: 'La France insoumise', size: 32, font: TEXT_FONT, fill: BRAND.noir },
      ],
    }),
  },
  {
    id: 'chiffre',
    format: 'facebook-post',
    name: 'Chiffre clé',
    build: () => ({
      background: BRAND.rouge,
      stacks: { main: { y: 0.48, anchor: 'center', gap: 22 } },
      items: [
        { t: 'text', stack: 'main', x: 0.5, w: 0.84, text: 'LE SAVIEZ-VOUS ?', size: 42, font: TEXT_FONT, weight: 800, fill: BRAND.jaune, spacing: 100 },
        { t: 'text', stack: 'main', x: 0.5, w: 0.92, text: '1,7 MILLION', size: 190, font: TITLE_FONT, fill: BRAND.creme, lineHeight: 0.9 },
        { t: 'text', stack: 'main', x: 0.5, w: 0.78, text: 'de Français·es vivent à l’étranger et peuvent voter en 2027.', size: 50, font: TEXT_FONT, weight: 600, fill: BRAND.creme, lineHeight: 1.15 },
        { t: 'text', x: 0.5, y: 0.93, w: 0.8, text: 'Source : ministère des Affaires étrangères', size: 24, font: TEXT_FONT, fill: BRAND.rose },
      ],
    }),
  },
  {
    id: 'mobilisation',
    format: 'story',
    name: 'Mobilisation',
    build: () => ({
      background: BRAND.jaune,
      stacks: { main: { y: 0.5, anchor: 'center', gap: 14 } },
      items: [
        { t: 'circle', x: 0.88, y: 0.1, r: 210, fill: BRAND.rouge, opacity: 0.95 },
        { t: 'text', x: 0.86, y: 0.1, w: 0.3, text: 'SAMEDI', size: 54, font: TITLE_FONT, fill: BRAND.creme, angle: -12 },
        { t: 'text', stack: 'main', x: 0.5, w: 0.88, text: 'TOUTES ET TOUS', size: 150, font: TITLE_FONT, fill: BRAND.violet, lineHeight: 0.92 },
        { t: 'text', stack: 'main', x: 0.5, w: 0.88, text: ' DANS LA RUE ! ', size: 150, font: TITLE_FONT, fill: BRAND.creme, highlight: BRAND.violet, lineHeight: 1 },
        { t: 'text', stack: 'main', x: 0.5, w: 0.8, text: '14 h · Alexanderplatz', size: 56, font: TEXT_FONT, weight: 800, fill: BRAND.noir },
        { t: 'image', x: 0.5, y: 0.9, src: LOGO_ROUND, w: 150, h: 150, units: true, contain: true },
      ],
    }),
  },
  {
    id: 'actu',
    format: 'insta-portrait',
    name: 'Actu',
    build: () => ({
      background: BRAND.noir,
      stacks: { main: { y: 0.57, anchor: 'top', gap: 24 } },
      items: [
        { t: 'image', x: 0.5, y: 0.26, src: '/site/img/web/manif_berlin-1600.webp', w: 1, h: 0.52 },
        { t: 'text', stack: 'main', x: 0.5, w: 0.86, text: ' ACTU ', size: 44, font: TITLE_FONT, fill: BRAND.creme, highlight: BRAND.rouge, align: 'left' },
        { t: 'text', stack: 'main', x: 0.5, w: 0.86, text: 'LES INSOUMIS·ES DE BERLIN MOBILISÉ·ES CONTRE LA VIE CHÈRE', size: 84, font: TITLE_FONT, fill: BRAND.creme, align: 'left', lineHeight: 0.98 },
        { t: 'text', x: 0.5, y: 0.92, w: 0.86, text: 'europe-insoumise.org', size: 32, font: TEXT_FONT, weight: 700, fill: BRAND.jaune, align: 'left' },
      ],
    }),
  },
  {
    id: 'programme',
    format: 'insta-portrait',
    name: 'Programme',
    build: () => ({
      background: BRAND.violet,
      stacks: { main: { y: 0.1, anchor: 'top', gap: 30 } },
      items: [
        { t: 'text', stack: 'main', x: 0.5, w: 0.84, text: 'NOTRE PROGRAMME', size: 40, font: TEXT_FONT, weight: 800, fill: BRAND.jaune, spacing: 100, align: 'left' },
        { t: 'text', stack: 'main', x: 0.5, w: 0.84, text: 'L’AVENIR EN COMMUN', size: 120, font: TITLE_FONT, fill: BRAND.creme, align: 'left', lineHeight: 0.95 },
        { t: 'text', stack: 'main', x: 0.5, w: 0.84, text: '●  Bloquer les prix des produits de première nécessité', size: 46, font: TEXT_FONT, weight: 600, fill: BRAND.creme, align: 'left', lineHeight: 1.15 },
        { t: 'text', stack: 'main', x: 0.5, w: 0.84, text: '●  Retraite à 60 ans après 40 annuités', size: 46, font: TEXT_FONT, weight: 600, fill: BRAND.creme, align: 'left', lineHeight: 1.15 },
        { t: 'text', stack: 'main', x: 0.5, w: 0.84, text: '●  Planification écologique', size: 46, font: TEXT_FONT, weight: 600, fill: BRAND.creme, align: 'left', lineHeight: 1.15 },
        { t: 'image', x: 0.86, y: 0.9, src: LOGO, w: 140, h: 164, units: true, contain: true },
      ],
    }),
  },
  {
    id: 'inscription',
    format: 'story',
    name: 'Listes électorales',
    build: () => ({
      background: BRAND.lavande,
      stacks: { main: { y: 0.46, anchor: 'center', gap: 30 } },
      items: [
        { t: 'rect', x: 0.5, y: 0.97, w: 1, h: 0.06, fill: BRAND.rouge },
        { t: 'text', stack: 'main', x: 0.5, w: 0.84, text: 'PRÉSIDENTIELLE 2027', size: 42, font: TEXT_FONT, weight: 800, fill: BRAND.rouge, spacing: 100 },
        { t: 'text', stack: 'main', x: 0.5, w: 0.86, text: 'INSCRIVEZ-VOUS SUR LES LISTES ÉLECTORALES', size: 112, font: TITLE_FONT, fill: BRAND.violet, lineHeight: 0.95 },
        { t: 'text', stack: 'main', x: 0.5, w: 0.8, text: ' Avant le 6 mars 2027 ', size: 54, font: TITLE_FONT, fill: BRAND.creme, highlight: BRAND.violet },
        { t: 'text', stack: 'main', x: 0.5, w: 0.76, text: 'En ligne sur service-public.fr ou auprès de votre consulat.', size: 36, font: TEXT_FONT, weight: 500, fill: BRAND.noir, lineHeight: 1.2 },
      ],
    }),
  },
  {
    id: 'photo',
    format: 'insta-post',
    name: 'Photo et titre',
    build: () => ({
      background: BRAND.violet,
      stacks: { main: { y: 0.92, anchor: 'bottom', gap: 20 } },
      items: [
        { t: 'image', x: 0.5, y: 0.31, src: '/site/img/web/photo_foule_melenchon-1600.webp', w: 1, h: 0.62 },
        { t: 'text', stack: 'main', x: 0.5, w: 0.86, text: 'ILS ONT L’ARGENT,', size: 112, font: TITLE_FONT, fill: BRAND.creme, lineHeight: 0.95 },
        { t: 'text', stack: 'main', x: 0.5, w: 0.86, text: ' NOUS SOMMES LE NOMBRE ', size: 86, font: TITLE_FONT, fill: BRAND.creme, highlight: BRAND.rouge },
      ],
    }),
  },
  {
    id: 'agenda',
    format: 'insta-portrait',
    name: 'Agenda de la semaine',
    build: () => ({
      background: BRAND.creme,
      stacks: { main: { y: 0.08, anchor: 'top', gap: 24 } },
      items: [
        { t: 'text', stack: 'main', x: 0.5, w: 0.84, text: 'CETTE SEMAINE', size: 40, font: TEXT_FONT, weight: 800, fill: BRAND.rouge, spacing: 100, align: 'left' },
        { t: 'text', stack: 'main', x: 0.5, w: 0.84, text: 'ON SE MOBILISE', size: 120, font: TITLE_FONT, fill: BRAND.violet, align: 'left', lineHeight: 0.95 },
        { t: 'text', stack: 'main', x: 0.5, w: 0.84, text: ' MAR. 10 ', size: 46, font: TITLE_FONT, fill: BRAND.creme, highlight: BRAND.violet, align: 'left' },
        { t: 'text', stack: 'main', x: 0.5, w: 0.84, text: 'Porte-à-porte à Neukölln — 18 h', size: 44, font: TEXT_FONT, weight: 600, fill: BRAND.noir, align: 'left' },
        { t: 'text', stack: 'main', x: 0.5, w: 0.84, text: ' JEU. 12 ', size: 46, font: TITLE_FONT, fill: BRAND.creme, highlight: BRAND.rouge, align: 'left' },
        { t: 'text', stack: 'main', x: 0.5, w: 0.84, text: 'Réunion publique à Mitte — 19 h', size: 44, font: TEXT_FONT, weight: 600, fill: BRAND.noir, align: 'left' },
        { t: 'text', stack: 'main', x: 0.5, w: 0.84, text: ' SAM. 14 ', size: 46, font: TITLE_FONT, fill: BRAND.noir, highlight: BRAND.jaune, align: 'left' },
        { t: 'text', stack: 'main', x: 0.5, w: 0.84, text: 'Tractage au marché de Kreuzberg — 11 h', size: 44, font: TEXT_FONT, weight: 600, fill: BRAND.noir, align: 'left' },
      ],
    }),
  },
  {
    id: 'minimal',
    format: 'presentation',
    name: 'Sobre',
    build: () => ({
      background: BRAND.blanc,
      stacks: { main: { y: 0.5, anchor: 'center', gap: 28 } },
      items: [
        { t: 'text', stack: 'main', x: 0.5, w: 0.84, text: 'VOTRE TITRE ICI', size: 130, font: TITLE_FONT, fill: BRAND.violet, lineHeight: 0.95 },
        { t: 'rect', stack: 'main', x: 0.5, w: 160, h: 12, fill: BRAND.rouge, units: true },
        { t: 'text', stack: 'main', x: 0.5, w: 0.72, text: 'Un sous-titre pour donner envie d’en savoir plus.', size: 44, font: TEXT_FONT, weight: 500, fill: BRAND.noir, lineHeight: 1.2 },
      ],
    }),
  },
  {
    id: 'urgence',
    format: 'facebook-post',
    name: 'Appel à l’action',
    build: () => ({
      background: BRAND.rouge,
      stacks: { main: { y: 0.48, anchor: 'center', gap: 36 } },
      items: [
        { t: 'text', stack: 'main', x: 0.5, w: 0.86, text: 'ON A BESOIN DE TOI', size: 140, font: TITLE_FONT, fill: BRAND.creme, lineHeight: 0.92 },
        { t: 'text', stack: 'main', x: 0.5, w: 0.76, text: 'Rejoins un groupe d’action près de chez toi et fais campagne avec nous.', size: 46, font: TEXT_FONT, weight: 600, fill: BRAND.creme, lineHeight: 1.2 },
        {
          t: 'rect',
          stack: 'main',
          x: 0.5,
          w: 560,
          h: 110,
          fill: BRAND.jaune,
          radius: 55,
          units: true,
          label: { text: 'JE M’ENGAGE', size: 60, font: TITLE_FONT, fill: BRAND.violet },
        },
        { t: 'image', x: 0.5, y: 0.9, src: LOGO, w: 130, h: 152, units: true, contain: true },
      ],
    }),
  },
];

