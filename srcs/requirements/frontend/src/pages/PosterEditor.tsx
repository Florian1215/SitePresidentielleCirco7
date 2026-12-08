import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import type { MouseEvent as ReactMouseEvent, ReactNode } from 'react';
import { Link, useParams } from 'react-router';
import { Flag } from '../components/Flag';
import { LANGS, useI18n } from '../lib/i18n';
import type { ActionGroupDetail, CampaignEvent } from '../lib/models';
import {
  FORMATS,
  POSTER_WORDS,
  PRESETS,
  eventPlace,
  shortTitle,
  SWATCHES,
  W,
  applyPreset,
  renderPoster,
  type Box,
  type PosterData,
  type PosterFormat,
  type PosterPart,
  type PosterResult,
  type PosterState,
  type Swatch,
  type SwatchName,
  colorHex,
  isCustom,
} from '../lib/poster';
import { downloadCanvas, fileSlug } from '../lib/qr';
import { useActionGroup, useEvents } from '../lib/queries';
import { canvasToFile } from '../lib/story';
import { usePageTitle } from '../lib/title';

/**
 * Éditeur d'affiche d'un groupe d'action (/groupes/<slug>/affiche), dans l'esprit de Canva : à gauche les outils
 * (modèles, texte, fond, rendez-vous, format), au centre l'affiche. Un clic sur une partie de l'affiche ouvre l'outil
 * qui la règle. L'affiche se télécharge en PNG (ou se partage directement depuis un téléphone).
 */
type Tool = 'presets' | 'text' | 'background' | 'events' | 'format';

const TOOLS: { key: Tool; label: string; icon: ReactNode }[] = [
  {
    key: 'presets',
    label: 'Modèles',
    icon: <path d="M4 4h7v7H4zM13 4h7v7h-7zM4 13h7v7H4zM13 13h7v7h-7z" />,
  },
  { key: 'text', label: 'Texte', icon: <path d="M5 6V4h14v2M12 4v16M9 20h6" /> },
  {
    key: 'background',
    label: 'Fond',
    icon: <path d="M12 3s6 6.5 6 11a6 6 0 01-12 0c0-4.5 6-11 6-11z" />,
  },
  {
    key: 'events',
    label: 'Events',
    icon: <path d="M4 6h16v14H4zM4 10h16M8 3v5M16 3v5" />,
  },
  { key: 'format', label: 'Format', icon: <path d="M7 3h10v18H7zM3 8v8M21 8v8" /> },
];

/** Partie de l'affiche → outil qui la règle. */
const PART_TOOL: Record<PosterPart, Tool> = { title: 'text', events: 'events', logo: 'format', qr: 'format' };

const MAX_LINES = 5;

/**
 * Ce dont l'affiche a besoin : les rendez-vous, le logo (sinon celui de la circo 7), le nom (sur-titre par défaut),
 * et la page vers laquelle revenir.
 */
interface PosterSource {
  name: string;
  slug: string;
  events: CampaignEvent[];
  logo: string | null;
  /** Ville de l'agenda (message quand il n'y a aucun rendez-vous). */
  city: string;
  /** Page d'origine : retour, et lien du QR code. */
  page: string;
  pageLabel: string;
  /** Ville des rendez-vous sur l'affiche (toute la circo seulement). */
  showCity: boolean;
}

const groupSource = (g: ActionGroupDetail): PosterSource => ({
  name: g.name,
  slug: g.slug,
  events: g.events,
  logo: g.logo,
  city: g.calendar_city ?? '',
  page: `/groupes/${g.slug}`,
  pageLabel: `la page de ${g.name}`,
  showCity: false,
});

/** Toute la circo 7 : les rendez-vous de tous les groupes d'action, avec le logo de la circo. */
const circoSource = (events: CampaignEvent[]): PosterSource => ({
  name: 'Insoumis·es · 7e circo',
  slug: 'circo7',
  events,
  logo: null,
  city: '',
  page: '/blog#agenda',
  pageLabel: 'l’agenda',
  showCity: true,
});

function initialState(g: PosterSource, lang: PosterState['lang']): PosterState {
  const words = POSTER_WORDS[lang].title;
  const base: PosterState = {
    format: 'story',
    background: 'violet',
    eyebrow: g.name,
    eyebrowColor: 'jaune',
    lines: words.map((text) => ({ text, color: 'creme' as Swatch, highlight: null })),
    align: 'center',
    eventIds: g.events.slice(0, 5).map((e) => e.id),
    qr: false,
    eventTitles: {},
    eventPlaces: {},
    hiddenTitles: [],
    hiddenPlaces: [],
    imagesOnly: false,
    eyebrowHidden: false,
    lang,
  };
  return applyPreset(base, PRESETS[0]);
}

export default function PosterEditor() {
  const { slug } = useParams();
  const i18n = useI18n();
  // Avec un groupe : ses rendez-vous ; sans : ceux de toute la circo
  const groupQuery = useActionGroup(slug ?? '');
  const eventsQuery = useEvents();
  const source = useMemo(
    () => (slug ? groupQuery.data && groupSource(groupQuery.data) : eventsQuery.data && circoSource(eventsQuery.data)),
    [slug, groupQuery.data, eventsQuery.data],
  );
  const isError = slug ? groupQuery.isError : eventsQuery.isError;
  usePageTitle(source ? `Affiche — ${source.name}` : null);

  // Plein écran : la page derrière ne défile pas
  useEffect(() => {
    const prev = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => {
      document.body.style.overflow = prev;
    };
  }, []);

  return (
    <div className="fixed inset-0 z-[100] flex flex-col bg-[#eceef2] text-noir">
      {source ? (
        <Editor group={source} defaultLang={i18n.lang} />
      ) : (
        <div className="grid flex-1 place-items-center text-[15px] text-texte">
          {isError ? (
            <p>
              Groupe introuvable. <Link to="/circonscription">Retour</Link>
            </p>
          ) : (
            <p>Chargement…</p>
          )}
        </div>
      )}
    </div>
  );
}

function Editor({ group, defaultLang }: { group: PosterSource; defaultLang: PosterState['lang'] }) {
  const [state, setState] = useState<PosterState>(() => initialState(group, defaultLang));
  const [tool, setTool] = useState<Tool>('presets');
  const [result, setResult] = useState<PosterResult>({ boxes: {}, hidden: 0 });
  const [hover, setHover] = useState<PosterPart | null>(null);
  const [busy, setBusy] = useState<'download' | 'share' | null>(null);
  const [note, setNote] = useState('');

  const data = useMemo<PosterData>(
    () => ({
      events: group.events,
      logo: group.logo,
      showCity: group.showCity,
      url: `${window.location.origin}${group.page.replace(/#.*/, '')}?lang=${state.lang}`,
    }),
    [group, state.lang],
  );
  const update = (patch: Partial<PosterState>) => setState((s) => ({ ...s, ...patch }));
  const F = FORMATS[state.format];

  // Aperçu : dessiné à part puis recopié d'un coup (pas de clignotement pendant la frappe)
  const canvas = useRef<HTMLCanvasElement>(null);
  const renderId = useRef(0);
  useEffect(() => {
    const id = ++renderId.current;
    const off = document.createElement('canvas');
    renderPoster(off, state, data, { scale: 1, preview: true }).then((r) => {
      const el = canvas.current;
      if (id !== renderId.current || !el) return;
      el.width = off.width;
      el.height = off.height;
      el.getContext('2d')!.drawImage(off, 0, 0);
      setResult(r);
    });
  }, [state, data]);

  // Taille de l'aperçu : la plus grande qui tient dans l'espace de travail
  const stage = useRef<HTMLDivElement>(null);
  const [stageSize, setStageSize] = useState({ w: 0, h: 0 });
  useLayoutEffect(() => {
    const el = stage.current;
    if (!el) return;
    const ro = new ResizeObserver(([entry]) => setStageSize({ w: entry.contentRect.width, h: entry.contentRect.height }));
    ro.observe(el);
    return () => ro.disconnect();
  }, []);
  const displayW = Math.max(120, Math.min(stageSize.w - 48, ((stageSize.h - 56) * W) / F.h));
  const k = displayW / W;

  const partAt = (ev: ReactMouseEvent<HTMLCanvasElement>): PosterPart | null => {
    const rect = ev.currentTarget.getBoundingClientRect();
    const x = (ev.clientX - rect.left) / k;
    const y = (ev.clientY - rect.top) / k;
    for (const [part, b] of Object.entries(result.boxes) as [PosterPart, Box][]) {
      if (x >= b.x && x <= b.x + b.w && y >= b.y && y <= b.y + b.h) return part;
    }
    return null;
  };

  const filename = `affiche-${fileSlug(group.slug, 'groupe')}-${state.format}.png`;
  async function exportCanvas() {
    const el = document.createElement('canvas');
    await renderPoster(el, state, data, { scale: F.scale });
    return el;
  }
  async function download() {
    setBusy('download');
    setNote('');
    try {
      downloadCanvas(await exportCanvas(), filename);
      setNote('Affiche téléchargée.');
    } catch {
      setNote('L’affiche n’a pas pu être créée. Réessayez.');
    } finally {
      setBusy(null);
    }
  }
  const canShareFiles =
    typeof navigator !== 'undefined' && !!navigator.canShare?.({ files: [new File([''], 'a.png', { type: 'image/png' })] });
  async function share() {
    setBusy('share');
    setNote('');
    try {
      const file = await canvasToFile(await exportCanvas(), filename);
      await navigator.share({ files: [file] });
    } catch (err) {
      if ((err as Error).name !== 'AbortError') setNote('Le partage n’a pas marché : téléchargez l’image.');
    } finally {
      setBusy(null);
    }
  }

  const selected = (Object.keys(PART_TOOL) as PosterPart[]).filter((p) => PART_TOOL[p] === tool && p !== 'logo');

  return (
    <>
      {/* Barre du haut : retour, nom, téléchargement */}
      <header className="flex h-14 shrink-0 items-center gap-3 bg-[linear-gradient(90deg,var(--color-violet),var(--color-violet-vif))] px-3 text-white sm:px-5">
        <Link
          to={group.page}
          className="grid h-9 w-9 shrink-0 place-items-center rounded-lg text-white no-underline hover:bg-white/15"
          aria-label={`Retour à ${group.pageLabel}`}
          title="Retour à la page du groupe"
        >
          <svg
            viewBox="0 0 24 24"
            className="h-5 w-5"
            fill="none"
            stroke="currentColor"
            strokeWidth="2.4"
            strokeLinecap="round"
            strokeLinejoin="round"
            aria-hidden="true"
          >
            <path d="M15 5l-7 7 7 7" />
          </svg>
        </Link>
        <div className="min-w-0 flex-1 leading-tight">
          <strong className="block truncate text-[15px]">Affiche des prochains events</strong>
          <span className="block truncate text-[12px] text-white/75">
            {group.name} · {F.name}
          </span>
        </div>
        {note && (
          <span className="hidden text-[13px] text-white/90 md:block" role="status">
            {note}
          </span>
        )}
        {canShareFiles && (
          <button
            type="button"
            onClick={share}
            disabled={!!busy}
            className="btn btn-sm border-2 border-white/70! bg-transparent! text-white! hover:bg-white/15!"
          >
            {busy === 'share' ? 'Partage…' : 'Partager'}
          </button>
        )}
        <button
          type="button"
          onClick={download}
          disabled={!!busy}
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
          {busy === 'download' ? 'Création…' : 'Télécharger'}
        </button>
      </header>

      <div className="flex min-h-0 flex-1 flex-col lg:flex-row">
        {/* Outils (colonne d'icônes) */}
        <nav
          aria-label="Outils"
          className="order-2 flex shrink-0 gap-1 overflow-x-auto border-t border-gris bg-white p-1.5 lg:order-1 lg:w-[84px] lg:flex-col lg:border-t-0 lg:border-r lg:p-2"
        >
          {TOOLS.map((t) => (
            <button
              key={t.key}
              type="button"
              onClick={() => setTool(t.key)}
              aria-pressed={tool === t.key}
              className={`flex min-w-[68px] flex-1 cursor-pointer flex-col items-center gap-1 rounded-xl border-0 px-1 py-2 text-[11px] font-bold transition-colors lg:flex-none ${tool === t.key ? 'bg-lavande text-violet' : 'bg-transparent text-texte hover:bg-gris-clair hover:text-violet'}`}
            >
              <svg
                viewBox="0 0 24 24"
                className="h-6 w-6"
                fill="none"
                stroke="currentColor"
                strokeWidth="2"
                strokeLinecap="round"
                strokeLinejoin="round"
                aria-hidden="true"
              >
                {t.icon}
              </svg>
              {t.label}
            </button>
          ))}
        </nav>

        {/* Panneau de l'outil choisi */}
        <aside
          aria-label={TOOLS.find((t) => t.key === tool)?.label}
          className="order-3 min-h-0 flex-1 overflow-y-auto border-gris bg-white p-5 lg:order-2 lg:w-[420px] lg:flex-none lg:border-r"
        >
          {tool === 'presets' && <PresetsPanel state={state} data={data} onPick={(p) => setState((s) => applyPreset(s, p))} />}
          {tool === 'text' && (
            <TextPanel
              state={state}
              onChange={(patch) => {
                update(patch);
              }}
            />
          )}
          {tool === 'background' && <BackgroundPanel state={state} onChange={update} />}
          {tool === 'events' && <EventsPanel group={group} state={state} hidden={result.hidden} onChange={update} />}
          {tool === 'format' && (
            <FormatPanel
              state={state}
              onChange={(patch) => {
                // Autre langue : chaque ligne encore au texte par défaut (dans une des langues) est traduite ; une
                // ligne écrite à la main reste telle quelle. Couleurs, surlignage et œil sont gardés.
                if (patch.lang) {
                  const words = POSTER_WORDS[patch.lang].title;
                  const isDefault = (text: string, i: number) =>
                    Object.values(POSTER_WORDS).some((w) => w.title[i]?.toLowerCase() === text.trim().toLowerCase());
                  patch.lines = state.lines.map((l, i) => (words[i] && isDefault(l.text, i) ? { ...l, text: words[i] } : l));
                }
                update(patch);
              }}
            />
          )}
        </aside>

        {/* Espace de travail : l'affiche */}
        <div
          ref={stage}
          className="relative order-1 grid h-[46dvh] min-w-0 shrink-0 place-items-center overflow-hidden lg:order-3 lg:h-auto lg:flex-1"
        >
          {/* Événements de trop : toujours visible, quel que soit l'outil ou le défilement du panneau */}
          {result.hidden > 0 && (
            <p
              className="absolute top-3 left-3 z-10 m-0 max-w-[min(360px,calc(100%-24px))] rounded-lg bg-rose px-3 py-2 text-[13px] text-rouge-dark shadow-[0_4px_14px_rgba(33,35,32,.12)]"
              role="status"
            >
              {result.hidden === 1 ? '1 event ne tient' : `${result.hidden} events ne tiennent`} pas dans ce format :
              masquez-en, ou choisissez un format plus grand.
            </p>
          )}
          <div className="relative" style={{ width: displayW }}>
            <canvas
              ref={canvas}
              className="block h-auto w-full cursor-pointer rounded-[4px] bg-white shadow-[0_10px_40px_rgba(33,35,32,.18)]"
              style={{ aspectRatio: `${W} / ${F.h}` }}
              onMouseMove={(ev) => setHover(partAt(ev))}
              onMouseLeave={() => setHover(null)}
              onClick={(ev) => {
                const part = partAt(ev);
                setTool(part ? PART_TOOL[part] : 'background');
              }}
              role="img"
              aria-label={`Aperçu de l’affiche (${F.name}) : ${state.lines.map((l) => l.text).join(' ')}`}
            />
            {/* Cadres façon Canva : partie survolée (pointillés), partie en cours de réglage (trait plein) */}
            {(Object.entries(result.boxes) as [PosterPart, Box][]).map(([part, b]) => {
              const on = selected.includes(part);
              if (!on && hover !== part) return null;
              return (
                <div
                  key={part}
                  aria-hidden="true"
                  className={`pointer-events-none absolute rounded-[3px] border-2 ${on ? 'border-violet-vif' : 'border-dashed border-violet-vif/70'}`}
                  style={{ left: b.x * k - 6, top: b.y * k - 6, width: b.w * k + 12, height: b.h * k + 12 }}
                />
              );
            })}
          </div>
          <p className="absolute bottom-2 left-0 m-0 w-full text-center text-[12px] text-texte">
            {F.name} · {Math.round(W * F.scale)} × {Math.round(F.h * F.scale)} px
            {note && <span className="md:hidden"> · {note}</span>}
          </p>
        </div>
      </div>
    </>
  );
}

/* ——— Panneaux ——— */

function PanelTitle({ children, hint }: { children: ReactNode; hint?: string }) {
  return (
    <div className="mb-4">
      <h2 className="m-0 font-texte text-[17px] font-extrabold text-noir normal-case">{children}</h2>
      {hint && <p className="m-0 mt-1 text-[13px] text-texte">{hint}</p>}
    </div>
  );
}

function Label({ children }: { children: ReactNode }) {
  return <span className="mb-1.5 block text-[12px] font-bold tracking-[.04em] text-texte uppercase">{children}</span>;
}

/** Pastilles de couleur (couleurs du site) ; `none` : ajoute « aucune ». */
function Swatches({
  value,
  onChange,
  none,
  size = 'h-8 w-8',
  label,
}: {
  value: Swatch | null;
  onChange: (s: Swatch | null) => void;
  none?: boolean;
  size?: string;
  label: string;
}) {
  const ring = (on: boolean) => (on ? 'ring-2 ring-violet-vif ring-offset-2' : 'hover:ring-2 hover:ring-gris ring-offset-2');
  const custom = value !== null && isCustom(value);
  return (
    <div role="radiogroup" aria-label={label} className={`flex flex-wrap ${size === 'h-6 w-6' ? 'gap-1.5' : 'gap-2'}`}>
      {none && (
        <button
          type="button"
          role="radio"
          aria-checked={value === null}
          title="Aucun"
          aria-label="Aucun"
          onClick={() => onChange(null)}
          className={`${size} relative cursor-pointer overflow-hidden rounded-full border border-gris-moyen bg-white p-0 ${ring(value === null)}`}
        >
          <span className="absolute top-1/2 left-[-10%] h-[2px] w-[120%] -rotate-45 bg-rouge" />
        </button>
      )}
      {(Object.keys(SWATCHES) as SwatchName[]).map((s) => (
        <button
          key={s}
          type="button"
          role="radio"
          aria-checked={value === s}
          title={SWATCHES[s].name}
          aria-label={SWATCHES[s].name}
          onClick={() => onChange(s)}
          className={`${size} cursor-pointer rounded-full border border-black/15 p-0 ${ring(value === s)}`}
          style={{ background: SWATCHES[s].hex }}
        />
      ))}
      {/* Roue chromatique : une couleur précise (sélecteur du navigateur) */}
      <label
        title="Couleur précise"
        className={`${size} relative shrink-0 cursor-pointer rounded-full ${ring(custom)}`}
        style={{ background: 'conic-gradient(#f00, #ff0, #0f0, #0ff, #00f, #f0f, #f00)' }}
      >
        {custom && (
          <span
            className="pointer-events-none absolute inset-[22%] rounded-full border-2 border-white"
            style={{ background: value }}
          />
        )}
        <input
          type="color"
          aria-label="Couleur précise"
          value={custom ? value : '#4c0297'}
          onChange={(e) => onChange(e.target.value as Swatch)}
          className="absolute inset-0 h-full w-full cursor-pointer appearance-none rounded-full border-0 p-0 opacity-0"
        />
      </label>
    </div>
  );
}

/** Pastille de la couleur choisie et son nom ; un clic ouvre un petit choix de couleurs. */
function ColorChip({
  name,
  value,
  none,
  label,
  onChange,
}: {
  name: string;
  value: Swatch | null;
  none?: boolean;
  label: string;
  onChange: (s: Swatch | null) => void;
}) {
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!open) return;
    const close = (e: Event) => {
      if (e instanceof KeyboardEvent ? e.key === 'Escape' : !ref.current?.contains(e.target as Node)) setOpen(false);
    };
    document.addEventListener('mousedown', close);
    document.addEventListener('keydown', close);
    return () => {
      document.removeEventListener('mousedown', close);
      document.removeEventListener('keydown', close);
    };
  }, [open]);
  const valueName = value === null ? 'Aucun' : isCustom(value) ? value.toUpperCase() : SWATCHES[value].name;
  return (
    <div ref={ref} className="relative">
      <button
        type="button"
        aria-expanded={open}
        aria-label={`${label} : ${valueName}`}
        title={valueName}
        onClick={() => setOpen((o) => !o)}
        className={`flex cursor-pointer items-center gap-1.5 rounded-full border-0 py-1 pr-2.5 pl-1 text-[12px] font-bold text-texte hover:bg-lavande ${open ? 'bg-lavande' : 'bg-transparent'}`}
      >
        <span
          className="relative h-5 w-5 shrink-0 overflow-hidden rounded-full border border-black/15"
          style={{ background: value === null ? '#fff' : colorHex(value) }}
        >
          {value === null && <span className="absolute top-1/2 left-[-10%] h-[2px] w-[120%] -rotate-45 bg-rouge" />}
        </span>
        {name}
      </button>
      {open && (
        <div className="absolute top-full left-0 z-20 mt-1 w-[200px] rounded-xl bg-white p-3 shadow-[0_8px_28px_rgba(33,35,32,.18)]">
          <Swatches label={label} value={value} none={none} onChange={onChange} size="h-6 w-6" />
        </div>
      )}
    </div>
  );
}

function PresetsPanel({
  state,
  data,
  onPick,
}: {
  state: PosterState;
  data: PosterData;
  onPick: (p: (typeof PRESETS)[number]) => void;
}) {
  return (
    <>
      <PanelTitle hint="Format et couleurs prêts à l’emploi : votre texte et vos events sont gardés.">Modèles</PanelTitle>
      <div className="grid grid-cols-2 gap-3">
        {PRESETS.map((p) => (
          <button
            key={p.id}
            type="button"
            onClick={() => onPick(p)}
            className="group flex cursor-pointer flex-col items-stretch gap-1.5 rounded-xl border-0 bg-transparent p-0 text-left"
          >
            <span className="grid h-[180px] place-items-center rounded-xl bg-gris-clair p-2 transition-colors group-hover:bg-lavande">
              <PresetThumb state={applyPreset(state, p)} data={data} />
            </span>
            <span className="text-[13px] font-bold text-noir group-hover:text-violet">{p.name}</span>
            <span className="-mt-1 text-[11px] text-texte">{FORMATS[p.format].name}</span>
          </button>
        ))}
      </div>
    </>
  );
}

/** Miniature d'un modèle, avec le contenu actuel (redessinée un peu après la dernière modification). */
function PresetThumb({ state, data }: { state: PosterState; data: PosterData }) {
  const ref = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    const timer = window.setTimeout(() => {
      if (ref.current) void renderPoster(ref.current, state, data, { scale: 0.3 });
    }, 150);
    return () => window.clearTimeout(timer);
  }, [state, data]);
  const h = FORMATS[state.format].h;
  return (
    <canvas
      ref={ref}
      className="block max-h-full max-w-full rounded-[3px] shadow-[0_4px_14px_rgba(33,35,32,.15)]"
      // Taille fixe : la plus grande qui tient dans la case (130 × 164)
      style={{ width: Math.min(130, (164 * W) / h), height: Math.min(164, (130 * h) / W) }}
      aria-hidden="true"
    />
  );
}

function TextPanel({ state, onChange }: { state: PosterState; onChange: (patch: Partial<PosterState>) => void }) {
  const setLine = (i: number, patch: Partial<PosterState['lines'][number]>) =>
    onChange({ lines: state.lines.map((l, j) => (j === i ? { ...l, ...patch } : l)) });
  return (
    <>
      <PanelTitle hint="Chaque ligne du titre a sa couleur, et peut être surlignée.">Texte</PanelTitle>

      {/* Comme des calques (et comme les rendez-vous) : une ligne pleine largeur par texte, l'œil à gauche, le texte
          modifiable d'un clic ; couleur et surlignage en sous-calques */}
      <ul className="m-0 -mx-5 list-none border-t border-gris p-0">
        <li className="border-b border-gris">
          <LayerRow hidden={state.eyebrowHidden} label="le sur-titre" onHide={(eyebrowHidden) => onChange({ eyebrowHidden })}>
            <LayerName>Sur-titre</LayerName>
            <InlineEdit
              value={state.eyebrow}
              fallback=""
              placeholder="Aucun"
              label="Sur-titre"
              hidden={state.eyebrowHidden}
              maxLength={60}
              className="text-[13px] leading-snug font-extrabold tracking-wide text-noir uppercase"
              onChange={(eyebrow) => onChange({ eyebrow })}
            />
          </LayerRow>
          <SubLayer dim={state.eyebrowHidden} last>
            <ColorChip
              name="Couleur"
              label="Couleur du sur-titre"
              value={state.eyebrowColor}
              onChange={(c) => c && onChange({ eyebrowColor: c })}
            />
          </SubLayer>
        </li>
        {state.lines.map((l, i) => (
          <li key={i} className="border-b border-gris">
            <LayerRow hidden={!!l.hidden} label={`la ligne ${i + 1}`} onHide={(hidden) => setLine(i, { hidden })}>
              <LayerName>Ligne {i + 1}</LayerName>
              <InlineEdit
                value={l.text}
                fallback=""
                placeholder="Ligne vide"
                label={`Ligne ${i + 1} du titre`}
                hidden={!!l.hidden}
                maxLength={40}
                className="font-titre text-[18px] leading-tight text-noir uppercase"
                onChange={(text) => setLine(i, { text })}
              />
              {state.lines.length > 1 && (
                <button
                  type="button"
                  onClick={() => onChange({ lines: state.lines.filter((_, j) => j !== i) })}
                  aria-label={`Supprimer la ligne ${i + 1}`}
                  title="Supprimer la ligne"
                  className="grid h-6 w-6 shrink-0 cursor-pointer place-items-center rounded-lg border-0 bg-transparent text-gris-moyen hover:bg-rose hover:text-rouge"
                >
                  <svg
                    viewBox="0 0 24 24"
                    className="h-4 w-4"
                    fill="none"
                    stroke="currentColor"
                    strokeWidth="2.2"
                    strokeLinecap="round"
                    aria-hidden="true"
                  >
                    <path d="M4 7h16M9 7V4h6v3M6 7l1 13h10l1-13" />
                  </svg>
                </button>
              )}
            </LayerRow>
            <SubLayer dim={!!l.hidden} last>
              <ColorChip
                name="Couleur"
                label={`Couleur de la ligne ${i + 1}`}
                value={l.color}
                onChange={(c) => c && setLine(i, { color: c })}
              />
              <ColorChip
                name="Surlignage"
                label={`Surlignage de la ligne ${i + 1}`}
                value={l.highlight}
                none
                onChange={(c) => setLine(i, { highlight: c })}
              />
            </SubLayer>
          </li>
        ))}
      </ul>
      {state.lines.length < MAX_LINES && (
        <button
          type="button"
          className="btn btn-outline btn-sm mt-3 hover:bg-lavande! hover:text-violet!"
          onClick={() => {
            const last = state.lines[state.lines.length - 1];
            onChange({ lines: [...state.lines, { text: '', color: last?.color ?? 'violet', highlight: null }] });
          }}
        >
          + Ajouter une ligne
        </button>
      )}

      <div className="mt-6">
        <Label>Alignement</Label>
        <Segmented
          value={state.align}
          options={[
            { value: 'left', label: 'À gauche' },
            { value: 'center', label: 'Centré' },
          ]}
          onChange={(align) => onChange({ align })}
        />
      </div>
    </>
  );
}

/** Calque : l'œil tout à gauche, puis son contenu ; masqué : grisé (l'œil reste net). */
function LayerRow({
  hidden,
  label,
  onHide,
  children,
}: {
  hidden: boolean;
  label: string;
  onHide: (hidden: boolean) => void;
  children: ReactNode;
}) {
  return (
    <div className="flex items-center gap-2 py-1.5 pr-5 pl-3 hover:bg-creme">
      <EyeToggle small hidden={hidden} label={label} onChange={onHide} />
      <div className={`flex min-w-0 flex-1 items-center gap-2 ${hidden ? 'opacity-45' : ''}`}>{children}</div>
    </div>
  );
}

/** Nom d'un calque, en petit devant son texte. */
function LayerName({ children }: { children: ReactNode }) {
  return <span className="w-14 shrink-0 text-[11px] font-bold text-gris-moyen uppercase">{children}</span>;
}

/** Sous-calque : en retrait derrière la barre grise, sous l'œil de son calque. */
function SubLayer({ dim, last = false, children }: { dim: boolean; last?: boolean; children: ReactNode }) {
  return (
    <div className={`flex items-center gap-2 pr-5 pl-3 ${last ? 'pb-2' : 'pb-1'} ${dim ? 'opacity-45' : ''}`}>
      <span className="w-6 shrink-0" aria-hidden="true" />
      <div className="flex min-w-0 flex-1 items-center gap-1 py-0.5 pl-1">{children}</div>
    </div>
  );
}

/** Œil : affiche ou masque un texte sur l'affiche (il reste dans l'éditeur). */
function EyeToggle({
  hidden,
  label,
  onChange,
  small = false,
}: {
  hidden: boolean;
  label: string;
  onChange: (hidden: boolean) => void;
  small?: boolean;
}) {
  return (
    <button
      type="button"
      onClick={() => onChange(!hidden)}
      aria-pressed={hidden}
      aria-label={hidden ? `Afficher ${label}` : `Masquer ${label}`}
      title={hidden ? 'Afficher sur l’affiche' : 'Masquer sur l’affiche'}
      className={`grid shrink-0 cursor-pointer place-items-center rounded-lg border-0 bg-transparent hover:bg-lavande hover:text-violet ${small ? 'h-6 w-6' : 'h-9 w-9'} ${hidden ? 'text-gris-moyen' : 'text-violet'}`}
    >
      <svg
        viewBox="0 0 24 24"
        className={small ? 'h-4 w-4' : 'h-[18px] w-[18px]'}
        fill="none"
        stroke="currentColor"
        strokeWidth="2.1"
        strokeLinecap="round"
        strokeLinejoin="round"
        aria-hidden="true"
      >
        <path d="M2 12s3.6-7 10-7 10 7 10 7-3.6 7-10 7S2 12 2 12z" />
        <circle cx="12" cy="12" r="3" />
        {hidden && <path d="M4 4l16 16" />}
      </svg>
    </button>
  );
}

function Segmented<T extends string>({
  value,
  options,
  onChange,
}: {
  value: T;
  options: { value: T; label: ReactNode }[];
  onChange: (v: T) => void;
}) {
  return (
    <div className="inline-flex rounded-xl bg-gris-clair p-1">
      {options.map((o) => (
        <button
          key={o.value}
          type="button"
          aria-pressed={value === o.value}
          onClick={() => onChange(o.value)}
          className={`flex cursor-pointer items-center gap-1.5 rounded-lg border-0 px-3 py-1.5 text-[13px] font-bold ${value === o.value ? 'bg-white text-violet shadow-sm' : 'bg-transparent text-texte hover:text-violet'}`}
        >
          {o.label}
        </button>
      ))}
    </div>
  );
}

function BackgroundPanel({ state, onChange }: { state: PosterState; onChange: (patch: Partial<PosterState>) => void }) {
  return (
    <>
      <PanelTitle hint="Les couleurs du site, ou une couleur précise avec la roue.">Fond</PanelTitle>
      <Swatches
        label="Couleur du fond"
        value={state.background}
        onChange={(s) => s && onChange({ background: s })}
        size="h-12 w-12"
      />
    </>
  );
}

function EventsPanel({
  group,
  state,
  hidden,
  onChange,
}: {
  group: PosterSource;
  state: PosterState;
  hidden: number;
  onChange: (patch: Partial<PosterState>) => void;
}) {
  const locale = POSTER_WORDS[state.lang].locale;
  /** Ajoute ou retire un identifiant d'une liste (dans l'ordre de l'agenda pour les rendez-vous). */
  const toggleIn = (list: string[], id: string, on: boolean) => {
    const ids = new Set(list);
    if (on) ids.add(id);
    else ids.delete(id);
    return group.events.filter((x) => ids.has(x.id)).map((x) => x.id);
  };
  if (!group.events.length) {
    return (
      <>
        <PanelTitle>Events</PanelTitle>
        <p className="m-0 text-[14px] text-texte">
          Aucun event à venir dans l’agenda{group.city ? ` de ${group.city}` : ''} pour l’instant.
        </p>
      </>
    );
  }
  const all = state.eventIds.length === group.events.length;
  return (
    <>
      <div className="mb-3 flex items-baseline justify-between gap-3">
        <h2 className="m-0 font-texte text-[17px] font-extrabold text-noir normal-case">Events</h2>
        <button
          type="button"
          className="cursor-pointer border-0 bg-transparent p-0 text-[13px] font-bold text-violet underline"
          onClick={() => onChange({ eventIds: all ? [] : group.events.map((e) => e.id) })}
        >
          {all ? 'Tout masquer' : 'Tout afficher'}
        </button>
      </div>
      {/* Affichage : cartes (image, titre, lieu) ou images seulement, deux par ligne */}
      <div className="mb-3">
        <Segmented
          value={state.imagesOnly ? 'images' : 'cards'}
          options={[
            { value: 'cards', label: 'Cartes' },
            { value: 'images', label: 'Images seulement' },
          ]}
          onChange={(v) => onChange({ imagesOnly: v === 'images' })}
        />
      </div>
      {/* Comme des calques : une ligne pleine largeur par rendez-vous, les yeux en colonne à gauche, titre et lieu en
          sous-calques ; masqué : grisé */}
      <ul className="m-0 -mx-5 list-none border-t border-gris p-0">
        {group.events.map((e) => {
          const on = state.eventIds.includes(e.id);
          const titleHidden = state.hiddenTitles.includes(e.id);
          const placeHidden = state.hiddenPlaces.includes(e.id);
          const date = new Date(e.start).toLocaleString(locale, { weekday: 'short', day: 'numeric', month: 'short' });
          return (
            <li key={e.id} className="border-b border-gris">
              {/* Calque du rendez-vous : œil, vignette, date */}
              <div className="flex items-center gap-2 py-1.5 pr-5 pl-3 hover:bg-creme">
                <EyeToggle
                  small
                  hidden={!on}
                  label="cet event"
                  onChange={(h) => onChange({ eventIds: toggleIn(state.eventIds, e.id, !h) })}
                />
                <span className={`flex min-w-0 flex-1 items-center gap-2.5 ${on ? '' : 'opacity-45'}`}>
                  <span className="h-9 w-12 shrink-0 overflow-hidden rounded bg-violet">
                    {e.image && <img src={e.image} alt="" className="h-full w-full object-cover" />}
                  </span>
                  <span className="min-w-0">
                    <span className="block text-[12px] font-bold text-rouge capitalize">{date}</span>
                    {state.imagesOnly && (
                      // Images seulement : le titre n'est pas sur l'affiche, juste pour reconnaître le rendez-vous
                      <span className="block truncate text-[13px] font-bold text-noir">{e.title}</span>
                    )}
                  </span>
                </span>
              </div>
              {!state.imagesOnly && (
                <div className={on ? '' : 'opacity-45'}>
                  {/* Sous-calques : titre puis lieu ; un clic pour les retaper, l'œil pour les masquer */}
                  <div className="flex items-start gap-2 py-0.5 pr-5 pl-3 hover:bg-creme">
                    <span className="w-6 shrink-0" aria-hidden="true" />
                    <span className="flex min-w-0 flex-1 items-start gap-1 pl-2">
                      <EyeToggle
                        small
                        hidden={titleHidden}
                        label="le titre"
                        onChange={(h) => onChange({ hiddenTitles: toggleIn(state.hiddenTitles, e.id, h) })}
                      />
                      <InlineEdit
                        value={state.eventTitles[e.id] ?? ''}
                        fallback={shortTitle(e)}
                        label="Titre sur l’affiche"
                        hidden={titleHidden}
                        className="text-[14px] leading-snug font-bold text-noir"
                        onChange={(v) => onChange({ eventTitles: { ...state.eventTitles, [e.id]: v } })}
                      />
                    </span>
                  </div>
                  <div className="flex items-start gap-2 pt-0.5 pr-5 pb-1.5 pl-3 hover:bg-creme">
                    <span className="w-6 shrink-0" aria-hidden="true" />
                    <span className="flex min-w-0 flex-1 items-start gap-1 pl-2">
                      <EyeToggle
                        small
                        hidden={placeHidden}
                        label="le lieu"
                        onChange={(h) => onChange({ hiddenPlaces: toggleIn(state.hiddenPlaces, e.id, h) })}
                      />
                      <InlineEdit
                        value={state.eventPlaces[e.id] ?? ''}
                        fallback={eventPlace(e)}
                        placeholder="Ajouter un lieu"
                        label="Lieu sur l’affiche"
                        hidden={placeHidden}
                        className="text-[13px] leading-snug text-texte"
                        onChange={(v) => onChange({ eventPlaces: { ...state.eventPlaces, [e.id]: v } })}
                      />
                    </span>
                  </div>
                </div>
              )}
            </li>
          );
        })}
      </ul>
    </>
  );
}

/**
 * Texte modifiable sur place : affiché comme du texte, un clic le transforme en champ (Entrée ou clic ailleurs :
 * gardé ; Échap : annulé). Vide : le texte d'origine (`fallback`).
 */
function InlineEdit({
  value,
  fallback,
  placeholder = '',
  label,
  hidden,
  className,
  maxLength = 90,
  onChange,
}: {
  value: string;
  fallback: string;
  maxLength?: number;
  placeholder?: string;
  label: string;
  hidden: boolean;
  className: string;
  onChange: (v: string) => void;
}) {
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState('');
  const shown = value.trim() || fallback;
  /** Hauteur de la zone de texte : celle de son contenu. */
  const fit = (el: HTMLTextAreaElement | null) => {
    if (!el) return;
    el.style.height = 'auto';
    el.style.height = `${el.scrollHeight}px`;
  };
  if (editing) {
    return (
      // Zone de texte à la hauteur du texte : un titre sur deux lignes reste sur deux lignes (pas de retour à la ligne :
      // Entrée valide)
      <textarea
        ref={fit}
        autoFocus
        rows={1}
        value={draft}
        maxLength={maxLength}
        aria-label={label}
        placeholder={fallback || placeholder}
        className={`block min-h-0 min-w-0 flex-1 resize-none overflow-hidden rounded-md border-0 bg-white px-1.5 py-0.5 outline-2 outline-violet focus:border-0 focus:outline-2 focus:outline-violet ${className}`}
        onChange={(e) => {
          setDraft(e.target.value.replace(/\n/g, ' '));
          fit(e.target);
        }}
        onFocus={(e) => e.target.select()}
        onBlur={() => {
          onChange(draft.trim() === fallback ? '' : draft);
          setEditing(false);
        }}
        onKeyDown={(e) => {
          if (e.key === 'Enter') {
            e.preventDefault();
            e.currentTarget.blur();
          }
          if (e.key === 'Escape') setEditing(false);
        }}
      />
    );
  }
  return (
    <button
      type="button"
      title="Cliquer pour modifier"
      aria-label={`${label} : ${shown || placeholder} (modifier)`}
      onClick={() => {
        setDraft(shown);
        setEditing(true);
      }}
      className={`min-w-0 flex-1 cursor-text rounded-md border-0 bg-transparent px-1.5 py-0.5 text-left [font-family:inherit] hover:bg-white/80 hover:outline hover:outline-1 hover:outline-gris-moyen ${hidden ? 'line-through opacity-50' : ''} ${className} ${shown ? '' : 'text-gris-moyen! italic'}`}
    >
      {shown || placeholder}
    </button>
  );
}

function FormatPanel({ state, onChange }: { state: PosterState; onChange: (patch: Partial<PosterState>) => void }) {
  return (
    <>
      <PanelTitle>Format</PanelTitle>
      <div role="radiogroup" aria-label="Format" className="grid grid-cols-2 gap-2">
        {(Object.keys(FORMATS) as PosterFormat[]).map((f) => {
          const spec = FORMATS[f];
          const on = state.format === f;
          return (
            <button
              key={f}
              type="button"
              role="radio"
              aria-checked={on}
              onClick={() => onChange({ format: f })}
              className={`flex cursor-pointer flex-col items-center gap-2 rounded-xl border-2 bg-white px-2 py-3 text-center ${on ? 'border-violet text-violet' : 'border-gris text-texte hover:border-gris-moyen'}`}
            >
              <span
                className={`block rounded-[3px] border-2 ${on ? 'border-violet bg-lavande' : 'border-gris-moyen'}`}
                style={{ width: 40 * Math.min(1, W / spec.h), height: 40 * Math.min(1, spec.h / W) }}
                aria-hidden="true"
              />
              <span className="text-[13px] font-bold">{spec.name}</span>
              <span className="-mt-1.5 text-[11px]">
                {Math.round(W * spec.scale)} × {Math.round(spec.h * spec.scale)}
              </span>
            </button>
          );
        })}
      </div>

      <div className="mt-6">
        <Label>Langue de l’affiche</Label>
        <Segmented
          value={state.lang}
          options={LANGS.map((l) => ({
            value: l.code,
            label: (
              <>
                <Flag lang={l.code} className="h-3 w-[18px]" />
                {l.short}
              </>
            ),
          }))}
          onChange={(lang) => onChange({ lang })}
        />
      </div>
    </>
  );
}
