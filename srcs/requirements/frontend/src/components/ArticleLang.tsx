import { LANGS, useI18n } from '../lib/i18n';
import type { Lang } from '../lib/i18n';
import { Flag } from './Flag';

/**
 * Langue d'un article (drapeau et nom de la langue, écrit dans cette langue : « Deutsch »), affichée seulement quand
 * elle n'est pas celle du site : on sait avant de cliquer que l'article est dans une autre langue.
 */
export function ArticleLang({ lang }: { lang: Lang }) {
  const i18n = useI18n();
  if (lang === i18n.lang) return null;
  const label = LANGS.find((l) => l.code === lang)?.label ?? lang;
  return (
    <span className="badge inline-flex items-center gap-1.5" lang={lang}>
      <Flag lang={lang} className="h-[11px] w-[16px]" />
      {label}
    </span>
  );
}
