import { useState } from 'react';
import { Link } from 'react-router';
import { useAuth } from '../lib/auth';
import { useI18n } from '../lib/i18n';
import { ArticleLang } from './ArticleLang';
import type { Article } from '../lib/models';
import { photoSrc } from './Photo';
import { ShareDialog } from './ShareArticle';
import type { PhotoName } from './Photo';

/** Visuels par défaut des articles sans image : photos de mobilisation (pas de portraits individuels). */
const FALLBACKS: PhotoName[] = [
  'berlinBrandebourg',
  'reunionPublique',
  'manifBerlin',
  'rassemblementPalestine',
  'equipeBerlin',
  'interviewBerlin',
  'berlinFernsehturm',
  'meetingLille',
];

export function fallback(id: number) {
  return photoSrc(FALLBACKS[Math.abs(id) % FALLBACKS.length], 800);
}

export function ArticleCard({ article: a }: { article: Article }) {
  const i18n = useI18n();
  const { isLoggedIn } = useAuth();
  const [sharing, setSharing] = useState(false);
  /** Comptes connectés : partager (article publié, ou aperçu s'il est à valider) et modifier (si le compte en a le droit), en haut à droite au survol. */
  const canShare = isLoggedIn && (a.status === 'published' || a.status === 'pending');
  /** Article à valider : cadre jaune en pointillés plutôt qu'une étiquette. */
  const pending = a.status === 'pending';
  return (
    <div className="group relative h-full transition-transform duration-150 ease-[ease] hover:-translate-y-[3px]">
      <Link
        to={`/blog/${a.slug}`}
        className={`flex h-full flex-col overflow-hidden rounded-site bg-white text-inherit no-underline shadow-site ${pending ? 'border-[5px] border-dashed border-jaune' : ''}`}
      >
        <div className="aspect-video bg-lavande">
          <img
            className="h-full w-full object-cover"
            src={a.cover_image || fallback(a.id)}
            alt=""
            loading="lazy"
            decoding="async"
          />
        </div>
        <div className="flex flex-1 flex-col px-[22px] pt-5 pb-6">
          <div className="mb-3 flex flex-wrap items-center gap-2">
            {a.status === 'draft' && <span className="badge badge-draft">{i18n.d.article.draft}</span>}
            {pending && <span className="sr-only">{i18n.d.article.pending}</span>}
            {a.category_detail && <span className="badge">{a.category_detail.name}</span>}
            <ArticleLang lang={a.language} />
            <span className="text-[13px] text-texte">{i18n.date(a.published_at || a.created_at)}</span>
          </div>
          <h3 className="mb-2 text-[24px]">{a.title}</h3>
          {a.excerpt && <p className="muted text-[15px]">{a.excerpt}</p>}
          <span className="mt-auto font-bold text-rouge">{i18n.d.article.readMore}</span>
        </div>
      </Link>

      {/* Hors du lien de la carte (pas de bouton dans un lien) ; visibles au survol, au clavier, et toujours sur tactile */}
      {(canShare || a.can_edit) && (
        <div className="absolute top-3 right-3 z-10 flex gap-1.5 opacity-0 transition-opacity group-focus-within:opacity-100 group-hover:opacity-100 [@media(hover:none)]:opacity-100">
          {canShare && (
            <button
              type="button"
              onClick={() => setSharing(true)}
              title={pending ? 'Aperçu du partage' : 'Partager'}
              aria-label={`${pending ? 'Aperçu du partage de' : 'Partager'} « ${a.title} »`}
              className={ICON_BUTTON}
            >
              <svg viewBox="0 0 24 24" className="h-[18px] w-[18px]" {...ICON}>
                <path d="M4 12v7a2 2 0 002 2h12a2 2 0 002-2v-7M16 6l-4-4-4 4M12 2v13" />
              </svg>
            </button>
          )}
          {a.can_edit && (
            <Link to={`/blog/${a.slug}/modifier`} title="Modifier" aria-label={`Modifier « ${a.title} »`} className={ICON_BUTTON}>
              <svg viewBox="0 0 24 24" className="h-[18px] w-[18px]" {...ICON}>
                <path d="M12 20h9M16.5 3.5a2.1 2.1 0 013 3L7 19l-4 1 1-4z" />
              </svg>
            </Link>
          )}
        </div>
      )}
      {sharing && <ShareDialog article={a} onClose={() => setSharing(false)} />}
    </div>
  );
}

const ICON_BUTTON =
  'grid h-9 w-9 cursor-pointer place-items-center rounded-full border-0 bg-white/95 text-violet no-underline shadow-[0_2px_8px_rgba(0,0,0,.25)] transition-colors hover:bg-violet hover:text-white';
const ICON = {
  fill: 'none',
  stroke: 'currentColor',
  strokeWidth: 2,
  strokeLinecap: 'round',
  strokeLinejoin: 'round',
  'aria-hidden': true,
} as const;
