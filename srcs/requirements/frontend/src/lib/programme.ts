import { useMemo } from 'react';
import { CATEGORIES, URGENCES } from '../data/programme.data';
import type { Category } from '../data/programme.data';
import { PROGRAMME_DE } from '../data/programme.de';
import { PROGRAMME_EN } from '../data/programme.en';
import { useI18n } from './i18n';
import type { Lang } from './i18n';

/**
 * Textes traduits du programme. La structure (parties, couleurs, pictos) et le texte de référence, en français,
 * viennent de data/programme.data.ts ; les traductions ne contiennent que les titres des parties et les urgences,
 * dans le même ordre. Les chapitres et les mesures (data/livre.json) n'existent qu'en français.
 */
export interface ProgrammeText {
  urgences: { title: string; text: string; mesures: string[] }[];
  categories: { title: string }[];
}

type Urgence = (typeof URGENCES)[number];

const TEXTS: Partial<Record<Lang, ProgrammeText>> = { en: PROGRAMME_EN, de: PROGRAMME_DE };

function localize(lang: Lang): { categories: Category[]; urgences: Urgence[] } {
  const t = TEXTS[lang];
  if (!t) return { categories: CATEGORIES, urgences: URGENCES };
  return {
    categories: CATEGORIES.map((cat, i) => ({ ...cat, title: t.categories[i]?.title ?? cat.title })),
    urgences: URGENCES.map((u, i) => {
      const tu = t.urgences[i];
      return { ...u, title: tu?.title ?? u.title, text: tu?.text ?? u.text, mesures: tu?.mesures ?? u.mesures };
    }),
  };
}

/** Le programme dans la langue courante (se met à jour au changement de langue). */
export function useProgramme() {
  const { lang } = useI18n();
  return useMemo(() => localize(lang), [lang]);
}
