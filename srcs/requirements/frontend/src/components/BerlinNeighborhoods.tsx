import { useMemo, useState } from 'react';
import { BERLIN_DISTRICTS, BERLIN_VIEWBOX, POTSDAM_CENTER } from '../data/berlin-map';
import { apiErrorMessage } from '../lib/api';
import { useI18n } from '../lib/i18n';
import type { Neighborhood } from '../lib/models';

const [, , VB_W, VB_H] = BERLIN_VIEWBOX.split(' ').map(Number);

/** Logo d'un arrondissement (public/kiez), aussi celui de ses groupes qui n'en ont pas. */
export const districtLogo = (district: string) => (district ? `/kiez/${district}.webp` : null);

/** « Quartier » du groupe des jeunes de toute la ville (core/berlin.py). */
const YOUTH = 'jeunes';

/** Taille d'un logo sur la carte (unités du viewBox, la carte fait 1000 de large). */
const MARK = 62;

/** Tous les quartiers : les arrondissements de Berlin, et Potsdam. */
const DISTRICTS: { id: string; name: string; center: [number, number] }[] = [
  ...BERLIN_DISTRICTS.map((d) => ({ id: d.id as string, name: d.name, center: d.center })),
  { id: 'potsdam', name: 'Potsdam', center: POTSDAM_CENTER },
];
const DISTRICT_NAMES: Record<string, string> = Object.fromEntries(DISTRICTS.map((d) => [d.id, d.name]));

/**
 * État d'un quartier : `ap` groupe sur Action populaire (lien) ; `active` groupe qui existe, pas encore sur Action
 * populaire (affiché actif, sans lien) ; `none` pas encore de groupe (estompé).
 */
type Status = 'ap' | 'active' | 'none';

/** Un quartier sur la carte et dans la liste. */
interface Entry {
  key: string;
  district: string;
  name: string;
  /** Son groupe sur Action populaire (statut `ap`). */
  group: Neighborhood | null;
  status: Status;
  x: number;
  y: number;
}

const ORDER: Record<Status, number> = { ap: 0, active: 1, none: 2 };

interface Props {
  groups: Neighborhood[];
  /** Quartiers marqués actifs (groupe pas encore sur Action populaire). */
  activeDistricts: string[];
  /** Gestionnaires du groupe : enregistre les quartiers actifs (absent : pas de bouton « Actif »). */
  onChangeActive?: (districts: string[]) => Promise<void>;
}

/**
 * Section « Les insoumis·es de Berlin s'organisent par quartier » (page de Berlin Insoumise) : carte de Berlin découpée
 * en arrondissements avec le logo de chaque quartier (au survol : son groupe ; au clic : sa page Action populaire).
 * Tous les quartiers sont affichés : avec un groupe sur Action populaire, avec un groupe pas encore dessus (actif, sans
 * lien), ou sans groupe (estompé). Puis la liste des quartiers (utile sur téléphone, sans survol), avec pour les
 * gestionnaires un bouton « Actif » par quartier, et un bandeau pour le groupe des jeunes.
 */
export function BerlinNeighborhoods({ groups: all, activeDistricts, onChangeActive }: Props) {
  const t = useI18n().d.groupPage;
  /** Le groupe des jeunes (toute la ville) : bandeau sous la carte, pas sur la carte ni dans la liste. */
  const youth = all.filter((g) => g.district === YOUTH);
  const [active, setActive] = useState<string | null>(null);
  /** Quartier dont le bouton « Actif » est en cours d'enregistrement, et erreur éventuelle. */
  const [saving, setSaving] = useState<string | null>(null);
  const [error, setError] = useState('');
  /** Mode édition (bouton crayon, gestionnaires du groupe) : boutons « Actif » des quartiers. */
  // Gestionnaires seulement : la liste des quartiers, directement avec les boutons « Actif »
  const canEdit = !!onChangeActive;
  const showSwitches = canEdit;

  const entries = useMemo<Entry[]>(() => {
    const out: Entry[] = [];
    for (const d of DISTRICTS) {
      const groups = all.filter((g) => g.district === d.id);
      if (!groups.length) {
        const status = activeDistricts.includes(d.id) ? 'active' : 'none';
        out.push({ key: d.id, district: d.id, name: d.name, group: null, status, x: d.center[0], y: d.center[1] });
        continue;
      }
      // Plusieurs groupes dans un quartier : leurs logos côte à côte
      groups.forEach((group, k) =>
        out.push({
          key: `${d.id}:${group.id}`,
          district: d.id,
          name: d.name,
          group,
          status: 'ap',
          x: d.center[0] + (k - (groups.length - 1) / 2) * (MARK + 8),
          y: d.center[1],
        }),
      );
    }
    return out;
  }, [all, activeDistricts]);

  /** Groupes sans quartier connu (ni jeunes) : seulement dans la liste. */
  const others = all.filter((g) => g.district !== YOUTH && !DISTRICT_NAMES[g.district]);
  /** Liste : quartiers sur Action populaire, puis actifs, puis sans groupe. */
  const listed = [...entries].sort((a, b) => ORDER[a.status] - ORDER[b.status]);

  const current = entries.find((e) => e.key === active) ?? null;
  const hover = (key: string) => ({
    onMouseEnter: () => setActive(key),
    onMouseLeave: () => setActive((a) => (a === key ? null : a)),
    onFocus: () => setActive(key),
    onBlur: () => setActive((a) => (a === key ? null : a)),
  });

  async function toggle(district: string, on: boolean) {
    if (!onChangeActive) return;
    setSaving(district);
    setError('');
    try {
      await onChangeActive(on ? [...activeDistricts, district] : activeDistricts.filter((d) => d !== district));
    } catch (err) {
      setError(apiErrorMessage(err));
    } finally {
      setSaving(null);
    }
  }

  return (
    <>
      <section className="section-sm bg-creme" id="quartiers" aria-labelledby="quartiers-title">
        <div className="site-container">
          <h2 id="quartiers-title" className="mb-6 text-[clamp(26px,3vw,38px)]">
            {t.neighborhoodsTitle} <span className="text-rouge">{t.neighborhoodsTitleEm}</span>
          </h2>

          <div className="relative mx-auto max-w-[900px]">
            <svg viewBox={BERLIN_VIEWBOX} className="block h-auto w-full" role="img" aria-label={t.neighborhoodsMap}>
              <defs>
                <clipPath id="kiez-logo" clipPathUnits="objectBoundingBox">
                  <rect width="1" height="1" rx="0.18" />
                </clipPath>
              </defs>
              {BERLIN_DISTRICTS.map((d) => {
                const first = entries.find((e) => e.district === d.id);
                // Quartier sans groupe actif : grisé, comme son logo
                const off = !first || first.status === 'none';
                const hover = current?.district === d.id;
                const fill = off ? (hover ? 'fill-[#a8a2b4]' : 'fill-[#c4bfcc]') : hover ? 'fill-violet-vif' : 'fill-violet';
                return (
                  <path
                    key={d.id}
                    d={d.d}
                    className={`transition-colors ${fill}`}
                    stroke="#fffcf4"
                    strokeWidth={2.5}
                    strokeLinejoin="round"
                    onMouseEnter={() => first && setActive(first.key)}
                    onMouseLeave={() => setActive((a) => (first && a === first.key ? null : a))}
                  />
                );
              })}

              {entries.map((e) => {
                const on = e.key === active;
                const faded = e.status === 'none';
                const size = on ? MARK * 1.25 : MARK;
                const logo = (
                  <>
                    {/* Cadre blanc autour du logo */}
                    <rect
                      x={e.x - size / 2 - 3}
                      y={e.y - size / 2 - 3}
                      width={size + 6}
                      height={size + 6}
                      rx={(size + 6) * 0.18}
                      fill="#fff"
                      opacity={faded ? 0.9 : 1}
                    />
                    <image
                      href={(e.group?.logo || districtLogo(e.district))!}
                      x={e.x - size / 2}
                      y={e.y - size / 2}
                      width={size}
                      height={size}
                      clipPath="url(#kiez-logo)"
                      preserveAspectRatio="xMidYMid slice"
                      className={faded ? 'grayscale' : ''}
                      opacity={faded ? (on ? 0.9 : 0.7) : 1}
                    />
                  </>
                );
                return e.group ? (
                  <a
                    key={e.key}
                    href={e.group.url}
                    target="_blank"
                    rel="noopener"
                    aria-label={`${e.group.name} — ${t.neighborhoodsJoin}`}
                    className="cursor-pointer outline-none"
                    {...hover(e.key)}
                  >
                    {logo}
                  </a>
                ) : (
                  <g
                    key={e.key}
                    tabIndex={0}
                    aria-label={`${e.name} — ${e.status === 'active' ? t.neighborhoodsSoon : t.neighborhoodsNone}`}
                    className="outline-none"
                    {...hover(e.key)}
                  >
                    {logo}
                  </g>
                );
              })}
            </svg>

            {/* Bulle du quartier survolé : logo, groupe, et lien (ou « bientôt » / « pas encore de groupe ») */}
            {current && (
              <div
                className="pointer-events-none absolute z-10 w-[240px] -translate-x-1/2 -translate-y-[calc(100%+40px)] rounded-xl bg-white p-3 shadow-[0_12px_32px_rgba(0,0,0,.25)]"
                style={{ left: `${(current.x / VB_W) * 100}%`, top: `${(current.y / VB_H) * 100}%` }}
                role="status"
              >
                <div className="flex items-center gap-3">
                  <EntryLogo entry={current} className="h-14 w-14" />
                  <div className="min-w-0">
                    <strong className="block text-[16px] leading-tight text-violet">{current.group?.name ?? current.name}</strong>
                    {current.group && <span className="text-[13px] text-texte">{current.name}</span>}
                  </div>
                </div>
                {current.status === 'ap' ? (
                  <span className="mt-2 block text-[13px] font-bold text-rouge">{t.neighborhoodsJoin} ↗</span>
                ) : current.status === 'active' ? (
                  <span className="mt-2 block text-[13px] font-bold text-vert">{t.neighborhoodsSoon}</span>
                ) : (
                  <span className="mt-2 block text-[13px] text-texte">{t.neighborhoodsNone}</span>
                )}
                {/* Petite pointe vers le logo */}
                <span className="absolute -bottom-2 left-1/2 h-4 w-4 -translate-x-1/2 rotate-45 bg-white" aria-hidden="true" />
              </div>
            )}
          </div>

          {/* Tous les quartiers, avec leur logo et le bouton « Actif » : pour les gestionnaires seulement (les
              autres ont la carte) ; les groupes sans quartier restent listés pour tous */}
          {(canEdit || others.length > 0) && (
            <ul className="m-0 mt-8 grid list-none grid-cols-[repeat(auto-fill,minmax(260px,1fr))] gap-3 p-0">
              {canEdit &&
                listed.map((e) => (
                  <li
                    key={e.key}
                    className="relative"
                    onMouseEnter={() => setActive(e.key)}
                    onMouseLeave={() => setActive((a) => (a === e.key ? null : a))}
                  >
                    {e.group ? (
                      <a
                        href={e.group.url}
                        target="_blank"
                        rel="noopener"
                        aria-label={`${e.group.name} — ${t.neighborhoodsJoin}`}
                        className={`flex h-full items-center gap-3 rounded-xl border-2 bg-white p-3 text-inherit no-underline transition-colors hover:border-violet ${active === e.key ? 'border-violet' : 'border-transparent'} ${showSwitches ? 'pr-24' : ''}`}
                      >
                        <EntryLogo entry={e} className="h-12 w-12" />
                        <span className="min-w-0">
                          <strong className="block leading-tight text-violet">{e.group.name}</strong>
                          <span className="text-[13px] text-texte">{e.name} ↗</span>
                        </span>
                      </a>
                    ) : e.status === 'active' ? (
                      <div
                        className={`flex h-full items-center gap-3 rounded-xl border-2 border-transparent bg-white p-3 ${showSwitches ? 'pr-24' : ''}`}
                      >
                        <EntryLogo entry={e} className="h-12 w-12" />
                        <span className="min-w-0">
                          <strong className="block leading-tight text-violet">{e.name}</strong>
                          <span className="text-[13px] text-vert">{t.neighborhoodsSoon}</span>
                        </span>
                      </div>
                    ) : (
                      <div
                        className={`flex h-full items-center gap-3 rounded-xl border-2 border-dashed p-3 transition-colors ${active === e.key ? 'border-gris-moyen' : 'border-gris'} ${showSwitches ? 'pr-24' : ''}`}
                      >
                        <EntryLogo entry={e} className="h-12 w-12 opacity-60 grayscale" />
                        <span className="min-w-0">
                          <strong className="block leading-tight text-texte">{e.name}</strong>
                          <span className="text-[13px] text-gris-moyen">{t.neighborhoodsNone}</span>
                        </span>
                      </div>
                    )}

                    {showSwitches && (
                      <ActiveSwitch
                        checked={e.status !== 'none'}
                        // Groupe sur Action populaire : toujours actif
                        locked={e.status === 'ap'}
                        busy={saving === e.district}
                        label={e.name}
                        onChange={(on) => toggle(e.district, on)}
                      />
                    )}
                  </li>
                ))}
              {others.map((g) => (
                <li key={g.id}>
                  <a
                    href={g.url}
                    target="_blank"
                    rel="noopener"
                    aria-label={`${g.name} — ${t.neighborhoodsJoin}`}
                    className="flex h-full items-center gap-3 rounded-xl border-2 border-transparent bg-white p-3 text-inherit no-underline transition-colors hover:border-violet"
                  >
                    <GroupLogo group={g} className="h-12 w-12" />
                    <span className="min-w-0">
                      <strong className="block leading-tight text-violet">{g.name}</strong>
                      <span className="text-[13px] text-texte">Berlin ↗</span>
                    </span>
                  </a>
                </li>
              ))}
            </ul>
          )}
          {error && (
            <p className="m-0 mt-3 text-[14px] text-rouge" role="alert">
              {error}
            </p>
          )}
        </div>
      </section>

      {/* Bandeau pleine largeur : le groupe des jeunes */}
      {youth.map((g) => (
        <section key={g.id} className="bg-rouge text-white" aria-labelledby={`jeunes-${g.id}`}>
          <div className="site-container flex flex-wrap items-center gap-x-8 gap-y-4 py-[clamp(24px,4vw,40px)]">
            <GroupLogo
              group={g}
              className="h-[clamp(88px,12vw,128px)] w-[clamp(88px,12vw,128px)] rounded-2xl! shadow-[0_8px_24px_rgba(0,0,0,.25)]"
            />
            <div className="min-w-[240px] flex-1">
              <h2 id={`jeunes-${g.id}`} className="m-0 text-[clamp(24px,3vw,34px)] text-white">
                {t.youthTitle}
              </h2>
              <p className="m-0 mt-1 text-[17px] text-white/90">{g.name}</p>
            </div>
            <a href={g.url} target="_blank" rel="noopener" className="btn bg-white! text-rouge! hover:bg-creme!">
              {t.neighborhoodsJoin} ↗
            </a>
          </div>
        </section>
      ))}
    </>
  );
}

/** Interrupteur « Actif » d'un quartier (gestionnaires du groupe), en haut à droite de sa carte. */
function ActiveSwitch({
  checked,
  locked,
  busy,
  label,
  onChange,
}: {
  checked: boolean;
  locked: boolean;
  busy: boolean;
  label: string;
  onChange: (on: boolean) => void;
}) {
  return (
    <label
      className={`absolute top-1/2 right-3 flex -translate-y-1/2 items-center gap-2 text-[12px] font-bold ${checked ? 'text-vert' : 'text-gris-moyen'} ${locked || busy ? 'cursor-default' : 'cursor-pointer'}`}
      title={locked ? 'Groupe sur Action populaire : toujours actif' : undefined}
    >
      Actif
      <input
        type="checkbox"
        role="switch"
        className="peer sr-only"
        checked={checked}
        disabled={locked || busy}
        aria-label={`${label} : quartier actif`}
        onChange={(ev) => onChange(ev.target.checked)}
      />
      <span
        className={`relative h-6 w-10 rounded-full transition-colors peer-focus-visible:outline-2 peer-focus-visible:outline-offset-2 peer-focus-visible:outline-violet ${checked ? 'bg-vert' : 'bg-gris'} ${locked ? 'opacity-50' : ''} ${busy ? 'animate-pulse' : ''}`}
        aria-hidden="true"
      >
        <span
          className={`absolute top-1 left-1 h-4 w-4 rounded-full bg-white shadow transition-transform ${checked ? 'translate-x-4' : ''}`}
        />
      </span>
    </label>
  );
}

/** Logo d'un quartier : celui de son groupe s'il en a un, sinon celui de l'arrondissement. */
function EntryLogo({ entry, className }: { entry: Entry; className: string }) {
  const src = entry.group?.logo || districtLogo(entry.district)!;
  return <img src={src} alt="" className={`${className} shrink-0 rounded-lg object-cover`} loading="lazy" />;
}

/** Logo du groupe, sinon celui de son quartier, sinon une pastille violette avec son initiale. */
function GroupLogo({ group, className }: { group: Neighborhood; className: string }) {
  const src = group.logo || districtLogo(group.district);
  return src ? (
    <img src={src} alt="" className={`${className} shrink-0 rounded-lg object-cover`} loading="lazy" />
  ) : (
    <span
      className={`${className} grid shrink-0 place-items-center rounded-lg bg-violet font-titre text-[22px] text-creme`}
      aria-hidden="true"
    >
      {group.name.charAt(0)}
    </span>
  );
}
