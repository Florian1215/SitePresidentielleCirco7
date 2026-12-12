/** Formats proposés à la création d'un design (et dans « Redimensionner »). */
export interface Format {
  id: string;
  name: string;
  group: string;
  width: number;
  height: number;
  /** Agrandissement conseillé à l'export (impression). */
  printScale?: number;
}

export const FORMATS: Format[] = [
  { id: 'insta-post', name: 'Carré', group: 'Réseaux sociaux', width: 1080, height: 1080 },
  { id: 'insta-portrait', name: 'Post Instagram portrait', group: 'Réseaux sociaux', width: 1080, height: 1350 },
  { id: 'story', name: 'Story / Réel', group: 'Réseaux sociaux', width: 1080, height: 1920 },
  { id: 'facebook-post', name: 'Post Facebook', group: 'Réseaux sociaux', width: 1200, height: 630 },
  { id: 'a4', name: 'Affiche A4', group: 'Impression', width: 1240, height: 1754, printScale: 2 },
  { id: 'presentation', name: 'Présentation 16:9', group: 'Autres', width: 1920, height: 1080 },
];

export function formatName(width: number, height: number) {
  return FORMATS.find((f) => f.width === width && f.height === height)?.name ?? 'Format personnalisé';
}
