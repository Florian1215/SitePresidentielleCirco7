/** Textes prêts à l'emploi (onglet « Texte » et « Charte ») ; tailles pour un carré de 1080. */
import type { Textbox } from 'fabric';
import { BRAND, TEXT_FONT, TITLE_FONT } from '../lib/brand';

export type TextPreset = Partial<Textbox> & { text: string; label: string; preview: { font: string; size: number; weight?: number; color: string; bg?: string; upper?: boolean } };

export const TEXT_PRESETS: Record<string, TextPreset> = {
  heading: {
    label: 'Ajouter un titre',
    text: 'AJOUTER UN TITRE',
    fontFamily: TITLE_FONT,
    fontSize: 110,
    fill: BRAND.violet,
    lineHeight: 0.98,
    width: 900,
    preview: { font: TITLE_FONT, size: 30, color: BRAND.violet, upper: true },
  },
  subheading: {
    label: 'Ajouter un sous-titre',
    text: 'Ajouter un sous-titre',
    fontFamily: TEXT_FONT,
    fontWeight: 700,
    fontSize: 60,
    fill: BRAND.noir,
    width: 800,
    preview: { font: TEXT_FONT, size: 20, weight: 700, color: BRAND.noir },
  },
  body: {
    label: 'Ajouter un corps de texte',
    text: 'Ajouter un peu de texte',
    fontFamily: TEXT_FONT,
    fontSize: 36,
    fill: BRAND.noir,
    lineHeight: 1.25,
    width: 700,
    preview: { font: TEXT_FONT, size: 15, color: BRAND.noir },
  },
};

/** Styles de la charte (comme sur le site : titres Config Titre, surlignages rouge et violet, sur-titres jaunes). */
export const BRAND_TEXT_STYLES: Record<string, TextPreset> = {
  title: {
    label: 'Titre de la charte',
    text: 'L’AVENIR EN COMMUN',
    fontFamily: TITLE_FONT,
    fontSize: 120,
    fill: BRAND.violet,
    lineHeight: 0.96,
    width: 940,
    preview: { font: TITLE_FONT, size: 26, color: BRAND.violet, upper: true },
  },
  eyebrow: {
    label: 'Sur-titre',
    text: 'RÉUNION PUBLIQUE',
    fontFamily: TEXT_FONT,
    fontWeight: 800,
    fontSize: 40,
    charSpacing: 120,
    fill: BRAND.jaune,
    width: 800,
    preview: { font: TEXT_FONT, size: 14, weight: 800, color: BRAND.jaune, bg: BRAND.violet, upper: true },
  },
  hlRouge: {
    label: 'Surligné rouge',
    text: ' ON SE MOBILISE ',
    fontFamily: TITLE_FONT,
    fontSize: 90,
    fill: BRAND.creme,
    textBackgroundColor: BRAND.rouge,
    width: 900,
    preview: { font: TITLE_FONT, size: 22, color: BRAND.creme, bg: BRAND.rouge, upper: true },
  },
  hlViolet: {
    label: 'Surligné violet',
    text: ' JEUDI 19 H ',
    fontFamily: TITLE_FONT,
    fontSize: 90,
    fill: BRAND.creme,
    textBackgroundColor: BRAND.violet,
    width: 900,
    preview: { font: TITLE_FONT, size: 22, color: BRAND.creme, bg: BRAND.violet, upper: true },
  },
  marker: {
    label: 'Surligné jaune',
    text: ' Tous et toutes ! ',
    fontFamily: TEXT_FONT,
    fontWeight: 800,
    fontSize: 64,
    fill: BRAND.noir,
    textBackgroundColor: BRAND.jaune,
    width: 900,
    preview: { font: TEXT_FONT, size: 18, weight: 800, color: BRAND.noir, bg: BRAND.jaune },
  },
  quote: {
    label: 'Citation',
    text: '« Une autre voie est possible. »',
    fontFamily: TEXT_FONT,
    fontWeight: 700,
    fontStyle: 'italic',
    fontSize: 56,
    fill: BRAND.noir,
    lineHeight: 1.15,
    width: 840,
    preview: { font: TEXT_FONT, size: 17, weight: 700, color: BRAND.noir },
  },
  number: {
    label: 'Chiffre clé',
    text: '1,7 M',
    fontFamily: TITLE_FONT,
    fontSize: 220,
    fill: BRAND.rouge,
    width: 900,
    preview: { font: TITLE_FONT, size: 34, color: BRAND.rouge },
  },
  url: {
    label: 'Adresse du site',
    text: 'europe-insoumise.org',
    fontFamily: TEXT_FONT,
    fontWeight: 700,
    fontSize: 36,
    fill: BRAND.violet,
    width: 700,
    preview: { font: TEXT_FONT, size: 15, weight: 700, color: BRAND.violet },
  },
};

export const ALL_TEXT_PRESETS = { ...TEXT_PRESETS, ...BRAND_TEXT_STYLES };

/** Propriétés passées au moteur (sans le libellé ni l'aperçu). */
export function presetProps(p: TextPreset) {
  const { label: _label, preview: _preview, ...props } = p;
  return props;
}
