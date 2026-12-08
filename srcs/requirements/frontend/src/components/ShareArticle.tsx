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

const TABS: { format: VisualFormat; label: string }[] = [
  { format: 'story', label: 'Partager en story' },
  { format: 'post', label: 'Partager en post' },
];

/** Bouton secondaire : contour violet, fond lavande au survol (le bouton plein reste réservé à l'action principale). */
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

  return (
    <dialog
      ref={dialog}
      onClose={onClose}
      onClick={(e) => e.target === dialog.current && dialog.current?.close()}
      aria-label="Partager l’article"
      className="m-auto w-[min(780px,96vw)] max-h-[94dvh] overflow-hidden rounded-[20px] border-0 p-0 shadow-site backdrop:bg-noir/70"
    >
      <div className="grid max-h-[94dvh] grid-rows-[auto_minmax(0,1fr)]">
        {/* Onglets */}
        <div className="flex items-center gap-3 border-b border-gris bg-creme px-4 py-3">
          <div role="tablist" aria-label="Format" className="flex flex-1 gap-1 rounded-full bg-gris p-1">
            {TABS.map((t) => (
              <button
                key={t.format}
                type="button"
                role="tab"
                aria-selected={format === t.format}
                onClick={() => {
                  setFormat(t.format);
                  setNote('');
                }}
                className={`flex-1 cursor-pointer rounded-full border-0 px-3 py-2 font-texte text-[14px] font-extrabold transition-colors ${format === t.format ? 'bg-violet text-creme shadow' : 'bg-transparent text-noir hover:bg-white'}`}
              >
                {t.label}
              </button>
            ))}
          </div>
          <button
            type="button"
            aria-label="Fermer"
            className="grid h-10 w-10 shrink-0 cursor-pointer place-items-center rounded-full border-0 bg-gris text-[18px] text-noir hover:bg-lavande"
            onClick={() => dialog.current?.close()}
          >
            ✕
          </button>
        </div>

        <div role="tabpanel" className="grid grid-cols-[minmax(0,1fr)_minmax(0,1fr)] overflow-y-auto max-[640px]:grid-cols-[minmax(0,1fr)]">
          {/* Aperçu, en grand */}
          <div className="grid min-h-[500px] place-items-center bg-[linear-gradient(160deg,var(--color-violet-vif),var(--color-violet)_50%,var(--color-violet-dark))] p-8 max-[640px]:min-h-0 max-[640px]:p-6">
            <div
              className={`overflow-hidden rounded-[18px] bg-violet shadow-[0_24px_60px_rgba(0,0,0,.45)] ${format === 'story' ? 'aspect-[9/16] w-[240px] max-[640px]:w-[180px]' : 'aspect-[4/5] w-[300px] max-[640px]:w-[240px]'}`}
            >
              {visual ? (
                <img src={visual.preview} alt={format === 'story' ? 'Aperçu de la story' : 'Aperçu du post'} className="block h-full w-full" />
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

          {/* Une action principale, une phrase d'aide */}
          <div className="grid content-center gap-4 bg-creme p-6">
            <h2 className="m-0 text-[26px] leading-tight text-violet">{format === 'story' ? 'Story Instagram' : 'Post Instagram'}</h2>
            <p className="m-0 text-[15px] text-texte">
              {format === 'story'
                ? 'Publiez l’image en story, puis ajoutez le sticker « Lien » dans le cadre : le lien est copié automatiquement.'
                : 'Publiez l’image dans votre fil : la légende, avec le lien de l’article, est copiée automatiquement.'}
            </p>
            <div className="grid gap-2">
              {shareFiles && (
                <button
                  type="button"
                  onClick={share}
                  disabled={!visual}
                  className="btn border-0! bg-[linear-gradient(45deg,var(--color-jaune),var(--color-rouge)_45%,var(--color-violet-vif))]! hover:brightness-110"
                >
                  Partager sur Instagram
                </button>
              )}
              <button type="button" onClick={download} disabled={!visual} className={shareFiles ? SECONDARY : 'btn'}>
                Télécharger l’image
              </button>
              <button
                type="button"
                onClick={copyLink}
                className={linkCopied ? SECONDARY_DONE : SECONDARY}
              >
                {linkCopied ? '✓ Lien de l’article copié' : 'Copier le lien de l’article'}
              </button>
            </div>
            <p role="status" className="m-0 min-h-[20px] text-[14px] font-bold text-vert">
              {note}
            </p>
          </div>
        </div>
      </div>
    </dialog>
  );
}
