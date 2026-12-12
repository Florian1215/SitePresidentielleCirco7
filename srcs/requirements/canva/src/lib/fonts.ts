/**
 * Polices de l'éditeur : Config (charte, fichiers du site) déclarée dans index.css, les autres embarquées
 * (@fontsource, hébergées avec l'app : aucun appel à un service externe).
 */
import '@fontsource/anton/400.css';
import '@fontsource/bebas-neue/400.css';
import '@fontsource/archivo-black/400.css';
import '@fontsource/oswald/400.css';
import '@fontsource/oswald/700.css';
import '@fontsource/montserrat/400.css';
import '@fontsource/montserrat/700.css';
import '@fontsource/montserrat/900.css';
import '@fontsource/poppins/400.css';
import '@fontsource/poppins/700.css';
import '@fontsource/poppins/900.css';
import '@fontsource/inter/400.css';
import '@fontsource/inter/700.css';
import '@fontsource/inter/900.css';
import '@fontsource/space-grotesk/400.css';
import '@fontsource/space-grotesk/700.css';
import '@fontsource/playfair-display/400.css';
import '@fontsource/playfair-display/700.css';
import '@fontsource/playfair-display/900.css';
import '@fontsource/dm-serif-display/400.css';
import '@fontsource/lora/400.css';
import '@fontsource/lora/700.css';
import '@fontsource/roboto-slab/400.css';
import '@fontsource/roboto-slab/700.css';
import '@fontsource/roboto-slab/900.css';
import '@fontsource/permanent-marker/400.css';
import '@fontsource/caveat/400.css';
import '@fontsource/caveat/700.css';
import '@fontsource/pacifico/400.css';

const loaded = new Set<string>();

/** Charge une police (et sa graisse) avant de dessiner du texte avec : sinon le texte serait mesuré avec une autre. */
export async function loadFont(family: string, weight: number | string = 400, style = 'normal') {
  const key = `${family}|${weight}|${style}`;
  if (loaded.has(key)) return;
  try {
    await document.fonts.load(`${style} ${weight} 40px "${family}"`, 'AaÉé0123');
    loaded.add(key);
  } catch {
    /* police indisponible : le navigateur en prendra une autre */
  }
}

/** Toutes les polices utilisées par des objets sérialisés (textes, styles par caractère). */
export function fontsIn(objects: unknown[]): { family: string; weight: string | number; style: string }[] {
  const found = new Map<string, { family: string; weight: string | number; style: string }>();
  const visit = (o: unknown) => {
    if (!o || typeof o !== 'object') return;
    const obj = o as Record<string, unknown>;
    if (typeof obj.fontFamily === 'string') {
      const f = { family: obj.fontFamily, weight: (obj.fontWeight as string | number) ?? 400, style: (obj.fontStyle as string) ?? 'normal' };
      found.set(`${f.family}|${f.weight}|${f.style}`, f);
    }
    for (const v of Object.values(obj)) if (v && typeof v === 'object') visit(v);
  };
  objects.forEach(visit);
  return [...found.values()];
}

export async function loadFontsFor(objects: unknown[]) {
  await Promise.all(fontsIn(objects).map((f) => loadFont(f.family, f.weight, f.style)));
}
