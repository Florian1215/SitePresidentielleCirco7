/**
 * Charte graphique 2027 (la même que le site) : couleurs, polices, logos et photos proposés en premier dans l'éditeur.
 * Les fichiers du site (logos, photos, polices Config) sont servis sous /site/ par le nginx de l'app.
 */

export interface BrandColor {
  hex: string;
  name: string;
}

/** Couleurs principales puis secondaires de la charte : présélectionnées dans tous les choix de couleur. */
export const BRAND_COLORS: BrandColor[] = [
  { hex: '#4c0297', name: 'Violet' },
  { hex: '#d1271c', name: 'Rouge' },
  { hex: '#fffcf4', name: 'Crème' },
  { hex: '#212320', name: 'Charbon' },
  { hex: '#7b13d6', name: 'Violet vif' },
  { hex: '#f91616', name: 'Rouge vif' },
  { hex: '#3885f4', name: 'Bleu' },
  { hex: '#ed5fb1', name: 'Rose' },
  { hex: '#f9c900', name: 'Jaune' },
  { hex: '#2e9959', name: 'Vert' },
  { hex: '#e5cbff', name: 'Lavande' },
  { hex: '#ffd2cf', name: 'Rose pâle' },
  { hex: '#ffffff', name: 'Blanc' },
  { hex: '#34016a', name: 'Violet foncé' },
];

export const BRAND = {
  violet: '#4c0297',
  violetDark: '#34016a',
  violetVif: '#7b13d6',
  rouge: '#d1271c',
  rougeVif: '#f91616',
  creme: '#fffcf4',
  noir: '#212320',
  jaune: '#f9c900',
  lavande: '#e5cbff',
  rose: '#ffd2cf',
  roseVif: '#ed5fb1',
  bleu: '#3885f4',
  vert: '#2e9959',
  blanc: '#ffffff',
} as const;

/** Dégradé linéaire (angle en degrés, 0 = de gauche à droite). */
export interface GradientSpec {
  type: 'linear';
  angle: number;
  stops: { offset: number; color: string }[];
}

export const BRAND_GRADIENTS: { name: string; gradient: GradientSpec }[] = [
  { name: 'Violet', gradient: lin(90, BRAND.violet, BRAND.violetVif) },
  { name: 'Violet → rouge', gradient: lin(135, BRAND.violet, BRAND.rouge) },
  { name: 'Rouge → rose', gradient: lin(135, BRAND.rouge, BRAND.roseVif) },
  { name: 'Coucher de soleil', gradient: lin(160, BRAND.jaune, BRAND.rougeVif) },
  { name: 'Nuit', gradient: lin(180, BRAND.violetDark, BRAND.noir) },
  { name: 'Lavande', gradient: lin(180, BRAND.creme, BRAND.lavande) },
  { name: 'Bleu → violet', gradient: lin(135, BRAND.bleu, BRAND.violetVif) },
  { name: 'Rose pâle', gradient: lin(180, BRAND.creme, BRAND.rose) },
];

function lin(angle: number, a: string, b: string): GradientSpec {
  return { type: 'linear', angle, stops: [{ offset: 0, color: a }, { offset: 1, color: b }] };
}

export interface FontDef {
  family: string;
  label: string;
  /** Graisses disponibles (la première est celle par défaut). */
  weights: number[];
  category: 'charte' | 'titre' | 'texte' | 'manuscrit';
}

/** Polices : celles de la charte d'abord (Config, servie par le site), puis des polices libres embarquées. */
export const FONTS: FontDef[] = [
  { family: 'Config Titre', label: 'Config Titre (charte)', weights: [400], category: 'charte' },
  { family: 'Config', label: 'Config (charte)', weights: [400, 300, 500, 700, 800, 900], category: 'charte' },
  { family: 'Anton', label: 'Anton', weights: [400], category: 'titre' },
  { family: 'Bebas Neue', label: 'Bebas Neue', weights: [400], category: 'titre' },
  { family: 'Archivo Black', label: 'Archivo Black', weights: [400], category: 'titre' },
  { family: 'Oswald', label: 'Oswald', weights: [400, 700], category: 'titre' },
  { family: 'Montserrat', label: 'Montserrat', weights: [400, 700, 900], category: 'texte' },
  { family: 'Poppins', label: 'Poppins', weights: [400, 700, 900], category: 'texte' },
  { family: 'Inter', label: 'Inter', weights: [400, 700, 900], category: 'texte' },
  { family: 'Space Grotesk', label: 'Space Grotesk', weights: [400, 700], category: 'texte' },
  { family: 'Playfair Display', label: 'Playfair Display', weights: [400, 700, 900], category: 'texte' },
  { family: 'DM Serif Display', label: 'DM Serif Display', weights: [400], category: 'texte' },
  { family: 'Lora', label: 'Lora', weights: [400, 700], category: 'texte' },
  { family: 'Roboto Slab', label: 'Roboto Slab', weights: [400, 700, 900], category: 'texte' },
  { family: 'Permanent Marker', label: 'Permanent Marker', weights: [400], category: 'manuscrit' },
  { family: 'Caveat', label: 'Caveat', weights: [400, 700], category: 'manuscrit' },
  { family: 'Pacifico', label: 'Pacifico', weights: [400], category: 'manuscrit' },
];

export const TITLE_FONT = 'Config Titre';
export const TEXT_FONT = 'Config';

export interface BrandAsset {
  src: string;
  thumb: string;
  name: string;
}

export const LOGOS: BrandAsset[] = [
  { src: '/site/brand/circo7-rounded-512.png', thumb: '/site/brand/circo7-rounded-192.webp', name: 'Logo circo 7 (rond)' },
  { src: '/site/brand/circo7-square-512.png', thumb: '/site/brand/circo7-square-192.webp', name: 'Logo circo 7 (carré)' },
  { src: '/site/brand/circo7-sticker.jpg', thumb: '/site/brand/circo7-sticker.jpg', name: 'Sticker circo 7' },
];

const PHOTO_NAMES: [string, string][] = [
  ['manif_berlin', 'Manifestation à Berlin'],
  ['photo_foule_melenchon', 'Foule en meeting'],
  ['manif_melenchon', 'Manifestation'],
  ['melenchon', 'Jean-Luc Mélenchon'],
  ['melenchon_dedicasse', 'Dédicace'],
  ['meeting_lille', 'Meeting à Lille'],
  ['reunion_publique', 'Réunion publique'],
  ['stand_lfi', 'Stand insoumis'],
  ['equipe_berlin', 'Équipe de Berlin'],
  ['interview_berlin', 'Interview à Berlin'],
  ['permanence_sociale', 'Permanence sociale'],
  ['rassemblement_palestine', 'Rassemblement'],
  ['vote_asma', 'Vote'],
  ['elus_afe', 'Élu·es AFE'],
  ['berlin_brandebourg', 'Porte de Brandebourg'],
  ['berlin_fernsehturm', 'Fernsehturm, Berlin'],
];

/** Photos de la campagne (celles du site) : miniature en 800 px, image insérée en 1600 px. */
export const PHOTOS: BrandAsset[] = PHOTO_NAMES.map(([file, name]) => ({
  src: `/site/img/web/${file}-1600.webp`,
  thumb: `/site/img/web/${file}-800.webp`,
  name,
}));
