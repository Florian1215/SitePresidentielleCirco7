import { useState } from 'react';
import { Link } from 'react-router';
import { Icon, Spinner } from '../components/ui';
import { useEngine } from './useEngine';

export type SaveState = 'saved' | 'dirty' | 'saving' | 'error';

/**
 * Barre du haut de l'éditeur : accueil (mes designs), annuler / rétablir, titre (modifiable) ; au milieu, l'état de
 * l'enregistrement ; à droite, Partager et Télécharger. En lecture seule : titre figé, « Dupliquer » pour modifier.
 */
export function TopBar({
  title,
  onTitle,
  save,
  local,
  readOnly,
  onSaveToAccount,
  onDuplicate,
  onShare,
  onExport,
}: {
  title: string;
  onTitle: (t: string) => void;
  save: SaveState;
  local: boolean;
  readOnly: boolean;
  onSaveToAccount?: () => void;
  onDuplicate?: () => void;
  onShare: () => void;
  onExport: () => void;
}) {
  const engine = useEngine();
  const [draft, setDraft] = useState<string | null>(null);

  const status = readOnly ? (
    <>
      <Icon name="eye" className="h-4 w-4" /> Lecture seule
    </>
  ) : save === 'saving' ? (
    <>
      <Spinner className="h-4 w-4" /> Enregistrement…
    </>
  ) : save === 'dirty' ? (
    <>
      <Icon name="cloud" className="h-4 w-4" /> Modifications…
    </>
  ) : save === 'error' ? (
    <>
      <Icon name="close" className="h-4 w-4" /> Non enregistré
    </>
  ) : local ? (
    <>
      <Icon name="device" className="h-4 w-4" /> Dans ce navigateur
    </>
  ) : (
    <>
      <Icon name="cloudOk" className="h-4 w-4" /> Enregistré
    </>
  );

  return (
    <header className="z-40 flex h-14 shrink-0 items-center gap-1 bg-[linear-gradient(90deg,var(--color-violet),var(--color-violet-vif))] px-2 text-white sm:gap-2 sm:px-3">
      <Link
        to="/"
        className="grid h-10 w-10 shrink-0 place-items-center rounded-lg text-white no-underline hover:bg-white/15"
        title="Mes designs"
        aria-label="Mes designs"
      >
        <Icon name="home" className="h-[22px] w-[22px]" />
      </Link>

      {!readOnly && (
        <>
          <button
            type="button"
            className="tool-btn text-white hover:bg-white/15 disabled:opacity-35"
            onClick={() => void engine.undo()}
            disabled={!engine.canUndo()}
            title="Annuler (Ctrl+Z)"
            aria-label="Annuler"
          >
            <Icon name="undo" />
          </button>
          <button
            type="button"
            className="tool-btn text-white hover:bg-white/15 disabled:opacity-35"
            onClick={() => void engine.redo()}
            disabled={!engine.canRedo()}
            title="Rétablir (Ctrl+Maj+Z)"
            aria-label="Rétablir"
          >
            <Icon name="redo" />
          </button>
        </>
      )}

      {readOnly ? (
        <span className="min-w-0 truncate px-2.5 text-[15px] font-bold" title={title}>
          {title}
        </span>
      ) : (
        <input
          className="max-w-[min(320px,34vw)] min-w-[90px] truncate [field-sizing:content] rounded-lg border border-transparent bg-transparent px-2.5 py-1.5 text-[15px] font-bold text-white outline-none placeholder:text-white/60 hover:border-white/40 focus:border-white focus:bg-white/10"
          value={draft ?? title}
          aria-label="Titre du design (cliquer pour renommer)"
          title="Renommer"
          maxLength={200}
          onFocus={(e) => {
            setDraft(title);
            e.target.select();
          }}
          onChange={(e) => setDraft(e.target.value)}
          onBlur={() => {
            if (draft !== null && draft.trim() && draft !== title) onTitle(draft.trim());
            setDraft(null);
          }}
          onKeyDown={(e) => {
            if (e.key === 'Enter') e.currentTarget.blur();
            if (e.key === 'Escape') {
              setDraft(null);
              e.currentTarget.blur();
            }
          }}
        />
      )}

      {/* État de l'enregistrement, centré entre le titre et les boutons de droite */}
      <div className="flex min-w-0 flex-1 items-center justify-center gap-2">
        <span
          className="hidden items-center gap-1.5 px-2 text-[12px] font-medium text-white/85 md:flex"
          role="status"
          title={local ? 'Sans connexion, ce design est gardé dans ce navigateur.' : undefined}
        >
          {status}
        </span>
        {onSaveToAccount && (
          <button
            type="button"
            className="btn btn-sm hidden bg-jaune text-noir hover:bg-white md:inline-flex"
            onClick={onSaveToAccount}
          >
            <Icon name="cloud" className="h-4 w-4" />
            Enregistrer sur mon compte
          </button>
        )}
      </div>

      {readOnly && onDuplicate && (
        <button type="button" className="btn btn-sm bg-jaune text-noir hover:bg-white" onClick={onDuplicate}>
          <Icon name="copy" className="h-4 w-4" />
          <span className="hidden sm:inline">Dupliquer pour modifier</span>
        </button>
      )}
      <button
        type="button"
        className="btn btn-sm border border-white/60 bg-transparent px-[13px] py-[7px] text-white hover:bg-white/15"
        onClick={onShare}
      >
        <Icon name="share" className="h-4 w-4" />
        <span className="hidden sm:inline">Partager</span>
      </button>
      <button type="button" className="btn btn-sm bg-white text-violet hover:bg-lavande" onClick={onExport}>
        <Icon name="download" className="h-4 w-4" />
        <span className="hidden sm:inline">Télécharger</span>
      </button>
    </header>
  );
}
