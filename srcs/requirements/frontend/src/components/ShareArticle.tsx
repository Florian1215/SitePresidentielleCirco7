import { useEffect, useRef, useState } from 'react';
import type { Lang } from '../lib/i18n';
import type { Article } from '../lib/models';
import { downloadCanvas, fileSlug } from '../lib/qr';
import { canvasToFile, renderVisual, storyExcerpt } from '../lib/story';
import type { VisualFormat } from '../lib/story';

/** Le navigateur sait envoyer une image à une autre application (Instagram…) : téléphones surtout. */
function canShareFiles(file: File | null) {
  return !!file && typeof navigator.canShare === 'function' && navigator.canShare({ files: [file] });
}

/**
 * Bouton « Partager » d'un article (comptes connectés) : visuel Instagram au format story ou post, et lien à copier.
 * Article à valider : aperçu des visuels seulement (son lien ne s'ouvrirait pas pour le public).
 */
export function ShareArticle({ article }: { article: Article }) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <button type="button" className="btn btn-sm" onClick={() => setOpen(true)}>
        Partager
      </button>
      {open && <ShareDialog article={article} onClose={() => setOpen(false)} />}
    </>
  );
}

/** Formats proposés, comme dans l'éditeur d'affiche. */
const FORMATS: { format: VisualFormat; name: string; w: number; h: number }[] = [
  {
    format: 'story',
    name: 'Story Instagram',
    w: 1080,
    h: 1920,
  },
  {
    format: 'post',
    name: 'Post Instagram',
    w: 1080,
    h: 1350,
  },
];

/** Bouton secondaire : contour violet, fond lavande au survol. */
const SECONDARY = 'btn btn-outline btn-sm hover:bg-lavande! hover:text-violet!';
/** Le même, une fois l'action faite : contour et texte verts. */
const SECONDARY_DONE = 'btn btn-outline btn-sm border-vert! text-vert! hover:bg-transparent! hover:text-vert!';

/** Textes du visuel Instagram, dans la langue de l'article. */
const VISUAL_WORDS: Record<Lang, { by: string; link: string; locale: string }> = {
  fr: { by: 'Par', link: "Lire l'article", locale: 'fr-FR' },
  en: { by: 'By', link: 'Read the article', locale: 'en-GB' },
  de: { by: 'Von', link: 'Artikel lesen', locale: 'de-DE' },
};

interface Visual {
  canvas: HTMLCanvasElement;
  preview: string;
  file: File;
}

export function ShareDialog({ article, onClose }: { article: Article; onClose: () => void }) {
  const dialog = useRef<HTMLDialogElement>(null);
  /** Pas encore publié : on montre le visuel, sans lien, légende, téléchargement ni partage. */
  const previewOnly = article.status !== 'published';
  const title = previewOnly ? 'Aperçu du partage' : 'Partager l’article';
  const [format, setFormat] = useState<VisualFormat>('story');
  const [visuals, setVisuals] = useState<Partial<Record<VisualFormat, Visual>>>({});
  const [failed, setFailed] = useState(false);
  /** Message de confirmation sous les boutons (« ✓ Lien copié… »). */
  const url = `${window.location.origin}/blog/${article.slug}`;
  const [note, setNote] = useState('');
  /** Le bouton « Copier le lien de l'article » affiche « copié » quelques secondes. */
  const [linkCopied, setLinkCopied] = useState(false);
  const linkTimer = useRef(0);
  useEffect(() => () => window.clearTimeout(linkTimer.current), []);

  const copyLink = () => {
    navigator.clipboard.writeText(url).then(
      () => {
        setLinkCopied(true);
        window.clearTimeout(linkTimer.current);
        linkTimer.current = window.setTimeout(() => setLinkCopied(false), 2500);
      },
      () => undefined, // presse-papiers indisponible
    );
  };

  /** Lien venu d'Instagram : les visites sont comptées comme telles (page « Trackers »). */
  const igUrl = `${url}?utm_source=instagram`;
  /** Légende du post : titre, premières lignes, lien (pas cliquable dans un post, mais facile à recopier). */
  const caption = (() => {
    const text = storyExcerpt(article);
    const intro = text.length > 220 ? `${text.slice(0, 220).replace(/\s+\S*$/, '')}…` : text;
    return [article.title, intro, `👉 ${igUrl}`].filter(Boolean).join('\n\n');
  })();

  useEffect(() => {
    dialog.current?.showModal();
  }, []);

  // Visuel de l'onglet affiché, créé à la première ouverture de l'onglet
  const visual = visuals[format];
  useEffect(() => {
    if (visual) return;
    let alive = true;
    setFailed(false);
    // Textes du visuel dans la langue de l'article (et non celle du site)
    const words = VISUAL_WORDS[article.language] ?? VISUAL_WORDS.fr;
    renderVisual(article, format, {
      linkLabel: words.link,
      site: window.location.host,
      date: article.published_at
        ? new Date(article.published_at).toLocaleDateString(words.locale, { day: 'numeric', month: 'short', year: 'numeric' })
        : null,
      byLabel: words.by,
    })
      .then(async (canvas) => {
        const file = await canvasToFile(canvas, `${format}-${fileSlug(article.slug, 'article')}.png`);
        if (alive) setVisuals((v) => ({ ...v, [format]: { canvas, preview: URL.createObjectURL(file), file } }));
      })
      .catch(() => alive && setFailed(true));
    return () => {
      alive = false;
    };
  }, [article, format, visual]);

  // Aperçus : adresses temporaires libérées à la fermeture
  const previews = useRef<string[]>([]);
  previews.current = Object.values(visuals).map((v) => v.preview);
  useEffect(() => () => previews.current.forEach((p) => URL.revokeObjectURL(p)), []);

  const copy = (text: string, message: string) => {
    navigator.clipboard.writeText(text).then(
      () => setNote(message),
      () => undefined, // presse-papiers indisponible
    );
  };

  /** Texte copié avec l'image : le lien (sticker de la story) ou la légende (post). */
  const clip = format === 'story' ? igUrl : caption;
  const clipNote =
    format === 'story'
      ? '✓ Lien copié : ajoutez le sticker « Lien » et posez-le dans le cadre.'
      : '✓ Légende copiée : collez-la sous le post.';

  /** Partage par le menu du téléphone. Le texte est copié dans le même clic (le partage doit suivre le clic). */
  const share = () => {
    if (!visual) return;
    copy(clip, clipNote);
    navigator.share({ files: [visual.file] }).catch((err: unknown) => {
      if ((err as Error)?.name !== 'AbortError') setNote("Le partage n'a pas marché : téléchargez l'image.");
    });
  };

  const download = () => {
    if (!visual) return;
    copy(clip, clipNote);
    downloadCanvas(visual.canvas, visual.file.name);
  };

  const shareFiles = canShareFiles(visual?.file ?? null);

  const F = FORMATS.find((f) => f.format === format)!;

  // Pop-up : barre du haut (fermer, partager, télécharger), formats et liens à gauche, aperçu à droite
  return (
    <dialog
      ref={dialog}
      onClose={onClose}
      onClick={(e) => e.target === dialog.current && dialog.current?.close()}
      aria-label={title}
      className="m-auto max-h-[94dvh] w-[min(820px,96vw)] overflow-hidden rounded-[20px] border-0 p-0 text-noir shadow-site backdrop:bg-noir/70"
    >
      <div className="grid max-h-[94dvh] grid-rows-[auto_minmax(0,1fr)]">
        <header className="flex h-14 items-center gap-3 bg-[linear-gradient(90deg,var(--color-violet),var(--color-violet-vif))] pr-3 pl-5 text-white">
          <strong className="min-w-0 flex-1 truncate text-[15px]">{title}</strong>
          {shareFiles && !previewOnly && (
            <button
              type="button"
              onClick={share}
              disabled={!visual}
              className="btn btn-sm border-2 border-white/70! bg-transparent! text-white! hover:bg-white/15!"
            >
              Partager
            </button>
          )}
          {!previewOnly && (
            <button
              type="button"
              onClick={download}
              disabled={!visual}
              className="btn btn-sm bg-white! text-violet! hover:bg-lavande!"
            >
              <svg
                viewBox="0 0 24 24"
                className="h-4 w-4"
                fill="none"
                stroke="currentColor"
                strokeWidth="2.4"
                strokeLinecap="round"
                strokeLinejoin="round"
                aria-hidden="true"
              >
                <path d="M12 4v11M7 10l5 5 5-5M5 20h14" />
              </svg>
              Télécharger
            </button>
          )}
          <button
            type="button"
            aria-label="Fermer"
            className="grid h-9 w-9 shrink-0 cursor-pointer place-items-center rounded-lg border-0 bg-transparent text-[18px] text-white hover:bg-white/15"
            onClick={() => dialog.current?.close()}
          >
            ✕
          </button>
        </header>

        <div className="grid grid-cols-[minmax(0,1fr)_minmax(0,1fr)] overflow-y-auto max-[640px]:grid-cols-[minmax(0,1fr)]">
          {/* Formats, puis les liens à copier */}
          <div className="bg-white p-5">
            <div role="radiogroup" aria-label="Format" className="grid grid-cols-2 gap-2">
              {FORMATS.map((f) => {
                const on = format === f.format;
                return (
                  <button
                    key={f.format}
                    type="button"
                    role="radio"
                    aria-checked={on}
                    onClick={() => {
                      setFormat(f.format);
                      setNote('');
                    }}
                    className={`flex cursor-pointer flex-col items-center gap-2 rounded-xl border-2 bg-white px-2 py-3 text-center [font-family:inherit] ${on ? 'border-violet text-violet' : 'border-gris text-texte hover:border-gris-moyen'}`}
                  >
                    <span
                      className={`block rounded-[3px] border-2 ${on ? 'border-violet bg-lavande' : 'border-gris-moyen'}`}
                      style={{ width: 40 * Math.min(1, f.w / f.h), height: 40 }}
                      aria-hidden="true"
                    />
                    <span className="text-[13px] font-bold">{f.name}</span>
                  </button>
                );
              })}
            </div>
            {previewOnly ? (
              <p className="m-0 mt-4 rounded-xl border-2 border-dashed border-jaune bg-[#fff8d6] px-4 py-3 text-[14px] leading-[1.45]">
                <strong>Article à valider.</strong> Voici à quoi ressemblera le visuel. Le lien, la légende et le téléchargement
                seront disponibles une fois l’article publié.
              </p>
            ) : (
              <>
                {/* Boutons à la taille de leur texte */}
                <div className="mt-3 flex flex-wrap items-start gap-2">
                  <button type="button" onClick={copyLink} className={linkCopied ? SECONDARY_DONE : SECONDARY}>
                    {linkCopied ? '✓ Lien de l’article copié' : 'Copier le lien de l’article'}
                    <svg
                      viewBox="0 0 24 24"
                      className="h-4 w-4 shrink-0"
                      fill="none"
                      stroke="currentColor"
                      strokeWidth="2.4"
                      strokeLinecap="round"
                      strokeLinejoin="round"
                      aria-hidden="true"
                    >
                      <path d="M10 14a4 4 0 005.7 0l3-3a4 4 0 00-5.7-5.7l-1 1M14 10a4 4 0 00-5.7 0l-3 3a4 4 0 005.7 5.7l1-1" />
                    </svg>
                  </button>
                  {format === 'post' && (
                    <button type="button" onClick={() => copy(caption, '✓ Légende copiée')} className={SECONDARY}>
                      Copier la légende du post
                    </button>
                  )}
                </div>
                {note && (
                  <p role="status" className="m-0 mt-3 text-[14px] font-bold text-vert">
                    {note}
                  </p>
                )}
              </>
            )}
          </div>

          {/* Aperçu */}
          <div className="grid place-items-center bg-[#eceef2] p-6">
            <div
              className={`overflow-hidden rounded-[4px] bg-violet shadow-[0_10px_40px_rgba(33,35,32,.18)] ${format === 'story' ? 'w-[230px]' : 'w-[300px]'}`}
              style={{ aspectRatio: `${F.w} / ${F.h}` }}
            >
              {visual ? (
                <img src={visual.preview} alt={`Aperçu : ${F.name}`} className="block h-full w-full" />
              ) : (
                <div className="grid h-full place-items-center p-4 text-center text-[13px] text-creme/80">
                  {failed ? (
                    'Impossible de créer le visuel.'
                  ) : (
                    <span className="h-8 w-8 animate-spin rounded-full border-4 border-creme/30 border-t-creme" />
                  )}
                </div>
              )}
            </div>
          </div>
        </div>
      </div>
    </dialog>
  );
}
