import { useEffect, useState } from 'react';
import type { MouseEvent } from 'react';
import { Link } from 'react-router';
import { CATEGORY_ICONS } from '../data/category-icons';
import type { CategoryIcon } from '../data/category-icons';
import LIVRE from '../data/livre.json';
import type { LivreChapter, LivrePart } from '../data/programme.data';
import { useAuth } from '../lib/auth';
import { CAMPAIGN } from '../lib/campaign';
import { useI18n } from '../lib/i18n';
import { useProgramme } from '../lib/programme';
import { usePageTitle } from '../lib/title';

function CatIcon({ icon, className = '' }: { icon: CategoryIcon; className?: string }) {
  const i = CATEGORY_ICONS[icon];
  return (
    <svg
      className={`h-[1em] w-[1em] shrink-0 fill-(--bordure) ${className}`}
      viewBox={i.viewBox}
      aria-hidden="true"
      focusable="false"
    >
      <path d={i.d} />
    </svg>
  );
}

/** Chapitres et mesures de chaque partie (texte du livre, en français). */
const LIVRE_BY_SLUG: Record<string, LivrePart> = Object.fromEntries((LIVRE as LivrePart[]).map((p) => [p.slug, p]));

/** Coche des mesures clés, dans un rond de la couleur de la partie. */
const KEY_ITEM =
  "relative pl-[28px] text-[17px] leading-[1.4] font-bold before:absolute before:top-0.5 before:left-0 before:grid before:h-5 before:w-5 before:place-items-center before:rounded-full before:bg-(--fond) before:text-[12px] before:font-black before:text-(--bordure) before:content-['✓']";

/** Un chapitre : ses mesures clés, puis, à déplier, chaque section avec son texte et toutes ses mesures. */
function Chapter({ chapter, n }: { chapter: LivreChapter; n: number }) {
  const i18n = useI18n();
  const t = i18n.d.programme;
  const keys = chapter.sections.filter((s) => s.key);
  const count = chapter.sections.reduce((total, s) => total + s.mesures.length + (s.key ? 1 : 0), 0);
  return (
    <section className="mx-[clamp(20px,4vw,40px)] border-t border-gris py-6">
      <h3 className="mt-0 mb-4 text-[clamp(20px,2.4vw,24px)] leading-[1.15] text-(--titre)">
        <small className="mb-1 block font-texte text-[12px] font-bold tracking-[0.08em] text-(--bordure) uppercase">
          {i18n.f(t.chapter, { n })}
        </small>
        {chapter.title}
      </h3>
      {keys.length > 0 && (
        <ul className="m-0 mb-4 grid list-none gap-2.5 p-0">
          {keys.map((s) => (
            <li key={s.title} className={KEY_ITEM}>
              {s.key}
            </li>
          ))}
        </ul>
      )}
      <details className="group">
        <summary className="flex w-fit cursor-pointer list-none items-center gap-2 font-bold text-violet hover:underline [&::-webkit-details-marker]:hidden">
          {i18n.f(t.seeDetail, { n: count })}
          {/* Triangle aux coins arrondis : vers la droite fermé, vers le bas ouvert */}
          <svg
            viewBox="0 0 12 12"
            aria-hidden="true"
            className="h-3 w-3 shrink-0 transition-transform duration-200 group-open:rotate-90 motion-reduce:transition-none"
          >
            <path
              d="M3.5 2.2 9.3 5.4a.7.7 0 0 1 0 1.2L3.5 9.8a.7.7 0 0 1-1-.6V2.8a.7.7 0 0 1 1-.6Z"
              fill="currentColor"
              stroke="currentColor"
              strokeWidth="1.2"
              strokeLinejoin="round"
            />
          </svg>
        </summary>
        <div className="mt-5 grid gap-7">
          {chapter.sections.map((s) => (
            <div key={s.title}>
              <h4 className="mt-0 mb-2 font-texte text-[17px] font-bold text-noir">{s.title}</h4>
              {s.intro && <p className="mt-0 mb-3 text-[15px] leading-[1.6] text-texte">{s.intro}</p>}
              {s.key && (
                <p className="mt-0 mb-3 rounded-lg border-l-4 border-(--bordure) bg-(--fond) px-4 py-3 text-[15px] leading-[1.5] font-bold text-noir">
                  <span className="mb-0.5 block text-[12px] tracking-[0.08em] text-(--titre) uppercase">{t.keyMeasure}</span>
                  {s.key}
                </p>
              )}
              <ul className="m-0 grid gap-1.5 pl-[1.2em] text-[15px] leading-[1.5] marker:text-(--bordure)">
                {s.mesures.map((m) => (
                  <li key={m}>{m}</li>
                ))}
              </ul>
            </div>
          ))}
        </div>
      </details>
    </section>
  );
}

function scrollTo(slug: string, event?: MouseEvent) {
  const el = document.getElementById(slug);
  if (!el) return;
  event?.preventDefault();
  el.scrollIntoView({ behavior: 'smooth', block: 'start' });
  // Chemin complet : avec <base href="/">, un simple '#slug' renverrait vers l'accueil
  history.replaceState(history.state, '', location.pathname + location.search + '#' + slug);
}

export default function Programme() {
  usePageTitle('programme');
  const i18n = useI18n();
  const t = i18n.d.programme;
  const { categories } = useProgramme();
  /** Le simulateur de l'impôt universel n'est visible qu'une fois connecté·e. */
  const { isLoggedIn } = useAuth();
  /** Parties dépliées : toutes repliées par défaut, sauf celle de l'ancre (#ecologie… depuis l'accueil). */
  const [open, setOpen] = useState<Set<string>>(() => new Set([decodeURIComponent(location.hash.slice(1))]));

  const toggle = (slug: string) =>
    setOpen((prev) => {
      const next = new Set(prev);
      if (!next.delete(slug)) next.add(slug);
      return next;
    });

  /** Bouton du haut de page : déplie la partie, puis y descend (une fois son contenu affiché). */
  const openAndScroll = (slug: string, event?: MouseEvent) => {
    event?.preventDefault();
    setOpen((prev) => new Set(prev).add(slug));
    setTimeout(() => scrollTo(slug));
  };

  useEffect(() => {
    // La page étant chargée paresseusement, on rejoue l'ancre (#ecologie, #monde…) une fois rendue.
    const hash = location.hash.slice(1);
    if (!hash) return;
    const timer = setTimeout(() => scrollTo(decodeURIComponent(hash)));
    return () => clearTimeout(timer);
  }, []);

  return (
    <div>
      <section className="page-hero">
        <div className="site-container hero-copy">
          <span className="eyebrow">{t.eyebrow}</span>
          <h1>{t.title}</h1>
          <p className="lead">{t.lead}</p>
          <nav className="hero-chips mt-2 flex flex-wrap gap-2" aria-label={t.navAria}>
            {categories.map((cat) => (
              <a
                key={cat.slug}
                href={'#' + cat.slug}
                className={`inline-flex items-center gap-2 rounded-md border border-(--bordure) bg-(--fond) px-3.5 py-2 text-[14px] font-bold text-(--titre) no-underline transition-transform duration-150 hover:translate-y-px cat-${cat.color}`}
                onClick={(e) => openAndScroll(cat.slug, e)}
              >
                <CatIcon icon={cat.icon} />
                {cat.title}
              </a>
            ))}
          </nav>
        </div>
      </section>

      <section className="section">
        <div className="site-container grid max-w-[900px] gap-6">
          {t.frenchOnly && <p className="alert m-0 bg-lavande text-[15px]">{t.frenchOnly}</p>}
          {categories.map((cat, i) => {
            const isOpen = open.has(cat.slug);
            return (
              <article
                key={cat.slug}
                className={`scroll-mt-[110px] overflow-hidden rounded-site border border-(--bordure) bg-white cat-${cat.color}`}
                id={cat.slug}
              >
                {/* En-tête cliquable : déplie ou replie la partie */}
                <h2 className="m-0 text-[clamp(26px,3.6vw,38px)] leading-[1.1]">
                  <button
                    type="button"
                    aria-expanded={isOpen}
                    aria-controls={`${cat.slug}-contenu`}
                    onClick={() => toggle(cat.slug)}
                    className={`flex w-full cursor-pointer items-center gap-[18px] border-0 bg-(--fond) px-[clamp(20px,4vw,40px)] py-[18px] text-left [font:inherit] text-(--titre) uppercase hover:brightness-[0.97] ${isOpen ? 'border-b border-(--bordure)' : ''}`}
                  >
                    <CatIcon icon={cat.icon} className="text-[1.3em]" />
                    <span className="flex-1">
                      <small className="mb-1 block font-texte text-[13px] font-bold tracking-[0.08em] text-(--bordure)">
                        {i18n.f(t.part, { n: i + 1 })}
                      </small>
                      {cat.title}
                    </span>
                    <span
                      aria-hidden="true"
                      className={`text-[0.7em] text-(--bordure) transition-transform duration-200 ${isOpen ? 'rotate-180' : ''}`}
                    >
                      ▾
                    </span>
                  </button>
                </h2>
                {isOpen && (
                  <div id={`${cat.slug}-contenu`} className="pt-6">
                    <p className="mx-[clamp(20px,4vw,40px)] mt-0 mb-2 text-[17px] leading-[1.6]">{cat.intro}</p>
                    {LIVRE_BY_SLUG[cat.slug]?.chapters.map((chapter, j) => (
                      <Chapter key={chapter.title} chapter={chapter} n={j + 1} />
                    ))}
                  </div>
                )}
              </article>
            );
          })}
        </div>
      </section>

      {/* Programme complet : le livre « L'Avenir en commun » (site national) */}
      <section className="section-sm pt-0">
        <div className="site-container flex items-center justify-center gap-4 max-[600px]:flex-col max-[600px]:text-center">
          {/* Le livre rétrécit si la place manque (largeur max. 250 px), en gardant ses proportions */}
          <a
            href={CAMPAIGN.links.programmeComplet}
            target="_blank"
            rel="noopener"
            tabIndex={-1}
            aria-hidden="true"
            className="block w-[250px] max-w-[40%] min-w-0 shrink max-[600px]:w-[200px] max-[600px]:max-w-[60%]"
          >
            <img
              src="/img/web/book-300.webp"
              srcSet="/img/web/book-300.webp 300w, /img/web/book-600.webp 600w"
              sizes="(max-width: 600px) 200px, 250px"
              width="250"
              height="277"
              alt=""
              loading="lazy"
              className="block aspect-[927/1028] h-auto w-full object-contain transition-transform hover:scale-[1.03]"
            />
          </a>
          <div>
            <h2 className="mb-4">{t.fullTitle}</h2>
            <a href={CAMPAIGN.links.programmeComplet} target="_blank" rel="noopener" className="btn">
              {t.fullBtn} ↗
            </a>
          </div>
        </div>
      </section>

      {/* Bandeau pleine largeur vers le simulateur de l'impôt universel */}
      {isLoggedIn && (
        <section id="impot-universel" className="section-sm bg-lavande">
          <div className="site-container grid grid-cols-[auto_minmax(0,640px)_auto] items-center justify-center gap-[clamp(20px,4vw,40px)] max-[760px]:grid-cols-1 max-[760px]:justify-items-center max-[760px]:text-center">
            <span
              className="grid h-20 w-20 place-items-center rounded-full bg-white font-titre text-[44px] text-rouge max-[760px]:h-16 max-[760px]:w-16 max-[760px]:text-[34px]"
              aria-hidden="true"
            >
              €
            </span>
            <div>
              <span className="mb-1 block text-[13px] font-bold tracking-[0.08em] text-rouge uppercase">{t.impotEyebrow}</span>
              <h2 className="m-0 text-[clamp(26px,3.4vw,38px)]">{t.impotTitle}</h2>
              <p className="mt-2 mb-0 text-[16px] leading-[1.5]">{t.impotText}</p>
            </div>
            <div className="flex flex-col items-center gap-2">
              <Link to="/impot-universel" className="btn btn-rouge">
                {t.impotBtn} →
              </Link>
              <span className="text-[13px] font-bold">{t.impotMeta}</span>
            </div>
          </div>
        </section>
      )}
    </div>
  );
}
