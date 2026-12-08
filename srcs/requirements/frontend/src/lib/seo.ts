import { useEffect } from 'react';
import { useLocation } from 'react-router';
import { LANGS, useI18n } from './i18n';
import type { Lang } from './i18n';

/**
 * Référencement, dans la balise <head> (Google lit l'application après avoir lancé son JavaScript) :
 *   - adresse canonique de la page dans la langue affichée (français sans paramètre, sinon ?lang=en|de) ;
 *   - liens hreflang vers les autres langues (comme dans /sitemap.xml, backend : core/seo.py) ;
 *   - « noindex » sur les espaces réservés aux comptes et les outils (comme dans /robots.txt) ;
 *   - description de la page (par défaut, celle d'index.html).
 */

/** Pages à ne pas indexer (même liste que DISALLOW dans backend/core/seo.py). */
const PRIVATE = [
  /^\/redaction(\/|$)/,
  /^\/connexion/,
  /^\/mot-de-passe\//,
  /^\/demande\//,
  /^\/blog\/(ecrire|affiche)$/,
  /^\/blog\/[^/]+\/modifier$/,
  /^\/groupes\/[^/]+\/affiche$/,
];
/** Un article n'existe que dans sa langue : pas de versions traduites. */
const SINGLE_LANG = /^\/blog\/[^/]+$/;

/** Description du site par langue (en français : celle d'index.html). */
const DEFAULT_DESCRIPTION: Record<Lang, string> = {
  fr: document.querySelector<HTMLMetaElement>('meta[name="description"]')?.content ?? '',
  en: 'Presidential election 2027: the programme of La France insoumise for French citizens in Germany, Central Europe and the Balkans. Register on the consular electoral rolls.',
  de: 'Präsidentschaftswahl 2027: das Programm von La France insoumise für Französinnen und Franzosen in Deutschland, Mitteleuropa und auf dem Balkan. Lassen Sie sich in die konsularischen Wählerlisten eintragen.',
};
let currentLang: Lang = 'fr';

/** Balise <meta name=…> ou <link rel=… hreflang=…> de <head>, créée au besoin. */
function headTag<T extends HTMLElement>(selector: string, create: () => T): T {
  return document.head.querySelector<T>(selector) ?? document.head.appendChild(create());
}
const meta = (name: string) => headTag(`meta[name="${name}"]`, () => Object.assign(document.createElement('meta'), { name }));

export const langUrl = (path: string, lang: Lang) => `${window.location.origin}${path}${lang === 'fr' ? '' : `?lang=${lang}`}`;

/** Description de la page (texte brut, raccourci) ; vide : celle du site. */
export function setDescription(text: string | null | undefined) {
  const clean = (text ?? '').replace(/\s+/g, ' ').trim();
  meta('description').content = clean
    ? clean.length > 160
      ? `${clean.slice(0, 157).replace(/\s+\S*$/, '')}…`
      : clean
    : DEFAULT_DESCRIPTION[currentLang];
}

/** Page « introuvable » : pas d'indexation (sinon Google la prendrait pour une vraie page). */
export function useNoIndex() {
  useEffect(() => {
    meta('robots').content = 'noindex';
    return () => {
      meta('robots').content = 'index, follow';
    };
  }, []);
}

/** À placer une fois dans l'application : suit la page et la langue. */
export function SeoHead() {
  const { pathname } = useLocation();
  const { lang } = useI18n();
  useEffect(() => {
    currentLang = lang;
    const isPrivate = PRIVATE.some((re) => re.test(pathname));
    meta('robots').content = isPrivate ? 'noindex, nofollow' : 'index, follow';
    // Description par défaut à chaque changement de page (les pages article et groupe mettent la leur)
    setDescription(null);

    const single = SINGLE_LANG.test(pathname) && pathname !== '/blog';
    const canonical = headTag('link[rel="canonical"]', () => Object.assign(document.createElement('link'), { rel: 'canonical' }));
    canonical.href = single ? `${window.location.origin}${pathname}` : langUrl(pathname, lang);

    document.head.querySelectorAll('link[rel="alternate"][hreflang]').forEach((l) => l.remove());
    if (isPrivate || single) return;
    for (const [code, href] of [
      ...LANGS.map((l) => [l.code, langUrl(pathname, l.code)] as const),
      ['x-default', langUrl(pathname, 'fr')] as const,
    ]) {
      document.head.appendChild(Object.assign(document.createElement('link'), { rel: 'alternate', hreflang: code, href }));
    }
  }, [pathname, lang]);
  return null;
}
