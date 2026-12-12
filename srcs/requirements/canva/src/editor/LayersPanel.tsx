/**
 * Calques (colonne de droite, comme dans Photoshop) : du premier plan à l'arrière-plan, le fond de la page en bas.
 * Clic : sélectionner · Maj + clic : tous les calques entre les deux · Cmd / Ctrl + clic : ajouter ou retirer un calque.
 * Glisser pour changer l'ordre, double-clic pour renommer. Calque choisi : barre d'actions (dupliquer, ordre,
 * masque d'écrêtage, supprimer). En bas : groupes, nouveau calque (dessin, réglages, photo, couleur unie).
 */
import { useRef, useState } from 'react';
import type { ReactNode } from 'react';
import { ActiveSelection, Group } from 'fabric';
import type { FabricObject } from 'fabric';
import { Swatch } from '../components/ColorPicker';
import { Icon, Popover } from '../components/ui';
import type { IconName } from '../components/ui';
import { BRAND, BRAND_COLORS } from '../lib/brand';
import { getProp, isImage, layerLabel } from './engine';
import type { Engine } from './engine';
import { paintCss, fromFabric } from './paint';
import { useEngine } from './useEngine';

const isGroup = (o: FabricObject): o is Group => o instanceof Group && !(o instanceof ActiveSelection);
const uidOf = (o: FabricObject) => getProp<string>(o, 'uid');

export function LayersPanel({ onFiles }: { onFiles: (files: File[]) => void }) {
  const engine = useEngine();
  const layers = engine.layers();
  const bg = engine.background();
  // Outil de sélection : le calque surligné est celui que la zone modifie ; dessin : le calque qui reçoit les traits
  const target = engine.marquee ? engine.marqueeLayer() : engine.drawing ? engine.drawTarget : undefined;
  const sel = engine.marquee || engine.drawing ? (target ? [target] : []) : engine.selected();
  const selected = new Set(sel);
  /** Glisser un calque : calques déplacés, emplacement visé (ligne violette), déplacement commencé. */
  const [drag, setDrag] = useState<{ items: FabricObject[]; gap: number | null } | null>(null);
  const list = useRef<HTMLUListElement>(null);
  /** Un glisser vient de finir : le clic qui suit ne sélectionne pas. */
  const dragged = useRef(false);

  /** Emplacement sous le pointeur : avant la première ligne dont le milieu est plus bas que lui. */
  const gapAt = (y: number) => {
    const rows = [...(list.current?.querySelectorAll<HTMLElement>('[data-layer-row]') ?? [])];
    const hit = rows.find((el) => {
      const b = el.getBoundingClientRect();
      return y < b.top + b.height / 2;
    });
    return hit ? Number(hit.dataset.layerRow) : rows.length;
  };

  const startDrag = (o: FabricObject, e: React.PointerEvent) => {
    if (e.button !== 0 || (e.target as HTMLElement).closest('button, input')) return;
    const y0 = e.clientY;
    const items = selected.has(o) && !engine.marquee && !engine.drawing ? layers.filter((x) => selected.has(x)) : [o];
    let started = false;
    const move = (ev: PointerEvent) => {
      if (!started && Math.abs(ev.clientY - y0) < 5) return;
      started = true;
      setDrag({ items, gap: gapAt(ev.clientY) });
    };
    const up = (ev: PointerEvent) => {
      window.removeEventListener('pointermove', move);
      window.removeEventListener('pointerup', up);
      if (!started) return;
      dragged.current = true;
      setTimeout(() => (dragged.current = false), 0);
      setDrag(null);
      engine.moveLayersTo(items, gapAt(ev.clientY));
    };
    window.addEventListener('pointermove', move);
    window.addEventListener('pointerup', up);
  };
  const [renaming, setRenaming] = useState<FabricObject | null>(null);
  const [open, setOpen] = useState<Set<FabricObject>>(new Set());
  /** Dernier calque cliqué (point de départ de Maj + clic). */
  const anchor = useRef<string | undefined>(undefined);
  const single = sel.length === 1 ? sel[0] : undefined;
  const allClipped = sel.length > 0 && sel.every((o) => getProp(o, 'clip'));

  const pick = (o: FabricObject, e: React.MouseEvent) => {
    if (dragged.current) return;
    const from = layers.findIndex((x) => uidOf(x) === anchor.current);
    if (e.shiftKey && from >= 0 && !engine.marquee && !engine.drawing) {
      const to = layers.indexOf(o);
      engine.selectMany(layers.slice(Math.min(from, to), Math.max(from, to) + 1));
      return;
    }
    anchor.current = uidOf(o);
    if ((e.metaKey || e.ctrlKey) && !engine.marquee && !engine.drawing) {
      engine.selectMany(selected.has(o) ? sel.filter((x) => x !== o) : [...sel, o]);
    } else engine.select(o);
  };

  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <div className="flex items-center justify-between border-b border-gris px-3 py-2">
        <h2 className="m-0 text-[13px] font-extrabold text-noir">Calques</h2>
        <span className="text-[11px] text-texte">
          {layers.length ? `${layers.length} calque${layers.length > 1 ? 's' : ''}` : ''}
        </span>
      </div>

      <div className="scroll-thin min-h-0 flex-1 overflow-y-auto p-2">
        <ul ref={list} className={`m-0 list-none space-y-0.5 p-0 ${drag ? 'cursor-grabbing' : ''}`}>
          {layers.map((o, i) => {
            const bgImg = getProp(o, 'kind') === 'bgimage';
            const locked = !!getProp(o, 'locked');
            const clip = engine.clipInfo(o);
            const group = isGroup(o);
            const expanded = open.has(o);
            return (
              <li key={uidOf(o) ?? i}>
                {drag?.gap === i && <DropLine />}
                <div
                  data-layer-row={i}
                  onPointerDown={(e) => !bgImg && renaming !== o && startDrag(o, e)}
                  onClick={(e) => !bgImg && pick(o, e)}
                  onDoubleClick={() => !bgImg && setRenaming(o)}
                  title={bgImg ? 'Image de fond' : undefined}
                  className={`group flex cursor-pointer items-center gap-1.5 rounded-lg border-2 py-1 pr-1 select-none ${clip.clipped ? 'pl-5' : 'pl-1'} ${selected.has(o) ? 'border-violet bg-lavande/60' : 'border-transparent hover:bg-gris-clair'} ${drag?.items.includes(o) ? 'opacity-50' : ''}`}
                >
                  {group ? (
                    <button
                      type="button"
                      className="grid h-6 w-4 shrink-0 place-items-center border-0 bg-transparent p-0 text-texte"
                      aria-label={expanded ? 'Replier le groupe' : 'Déplier le groupe'}
                      aria-expanded={expanded}
                      onClick={(e) => {
                        e.stopPropagation();
                        setOpen((s) => {
                          const n = new Set(s);
                          if (n.has(o)) n.delete(o);
                          else n.add(o);
                          return n;
                        });
                      }}
                    >
                      <Icon name="chevronRight" className={`h-3.5 w-3.5 transition-transform ${expanded ? 'rotate-90' : ''}`} />
                    </button>
                  ) : clip.clipped ? (
                    <span
                      className="w-4 shrink-0 text-center text-[13px] text-violet"
                      title={clip.base ? `Écrêté sur « ${layerLabel(clip.base)} »` : 'Écrêtage sans calque en dessous'}
                    >
                      ↳
                    </span>
                  ) : (
                    <span className="w-4 shrink-0" />
                  )}
                  <LayerThumb o={o} />
                  {renaming === o ? (
                    <input
                      className="field min-w-0 flex-1 py-0.5 text-[12px]"
                      autoFocus
                      defaultValue={layerLabel(o)}
                      onClick={(e) => e.stopPropagation()}
                      onBlur={(e) => {
                        engine.rename(o, e.target.value);
                        setRenaming(null);
                      }}
                      onKeyDown={(e) => e.key === 'Enter' && e.currentTarget.blur()}
                    />
                  ) : (
                    <span
                      className={`min-w-0 flex-1 truncate text-[12px] font-bold ${o.visible ? 'text-noir' : 'text-gris-moyen line-through'}`}
                    >
                      {bgImg ? 'Image de fond' : layerLabel(o)}
                    </span>
                  )}
                  {!bgImg && (
                    <>
                      <MiniBtn icon={locked ? 'lock' : 'unlock'} label={locked ? 'Déverrouiller' : 'Verrouiller'} active={locked} onClick={() => engine.toggleLock([o])} />
                      <MiniBtn
                        icon={o.visible ? 'eye' : 'eyeOff'}
                        label={o.visible ? 'Masquer' : 'Afficher'}
                        active={o.visible}
                        onClick={() => engine.toggleVisible(o)}
                      />
                    </>
                  )}
                </div>
                {group && expanded && <GroupChildren engine={engine} group={o} />}
              </li>
            );
          })}

          {drag?.gap === layers.length && <DropLine />}

          {/* Fond de la page : toujours en bas ; cliquer affiche sa couleur à droite */}
          {bg && (
            <li>
              <div
                onClick={() => engine.select(bg)}
                className={`flex cursor-pointer items-center gap-1.5 rounded-lg border-2 py-1 pr-1 pl-1 select-none ${engine.backgroundSelected ? 'border-violet bg-lavande/60' : 'border-transparent hover:bg-gris-clair'}`}
              >
                <span className="w-4 shrink-0" />
                <span
                  className="block h-7 w-7 shrink-0 rounded-md border border-gris"
                  style={{ background: paintCss(fromFabric(bg.fill) ?? '#ffffff') }}
                />
                <span className="min-w-0 flex-1 truncate text-[12px] font-bold text-noir">Fond</span>
                <Icon name="lock" className="mr-1.5 h-3.5 w-3.5 shrink-0 text-gris-moyen" aria-label="Toujours en arrière-plan" />
              </div>
            </li>
          )}
        </ul>
      </div>

      {/* Calque(s) sélectionné(s) : actions courantes, juste au-dessus du pied du panneau */}
      {sel.length > 0 && (
        <div className="flex items-center gap-0.5 border-t border-gris px-2 py-1">
          <FootBtn
            icon="copy"
            label="Dupliquer (Ctrl+D)"
            onClick={() => {
              engine.selectMany(sel);
              void engine.duplicate();
            }}
          />
          <FootBtn
            icon="arrowUp"
            label="Avancer d’un calque"
            onClick={() => {
              engine.selectMany(sel);
              engine.order('forward');
            }}
          />
          <FootBtn
            icon="arrowDown"
            label="Reculer d’un calque"
            onClick={() => {
              engine.selectMany(sel);
              engine.order('backward');
            }}
          />
          <FootBtn
            icon="clip"
            label={allClipped ? 'Retirer le masque d’écrêtage' : 'Masque d’écrêtage : n’afficher que dans le calque du dessous'}
            active={allClipped}
            onClick={() => engine.toggleClip(sel)}
          />
          <span className="flex-1" />
          <FootBtn icon="trash" label="Supprimer (Suppr)" danger onClick={() => engine.remove(sel)} />
        </div>
      )}

      {/* Pied du panneau, comme dans Photoshop */}
      <div className="flex items-center justify-between gap-1 border-t border-gris px-2 py-1.5">
        <div className="flex items-center gap-0.5">
          <FootBtn
            icon="folder"
            label="Nouveau groupe avec la sélection (Ctrl+G)"
            disabled={sel.length < 2}
            onClick={() => engine.group()}
          />
          <FootBtn
            icon="ungroup"
            label="Dissocier le groupe (Ctrl+Maj+G)"
            disabled={!single || !isGroup(single)}
            onClick={() => engine.ungroup()}
          />
        </div>
        <NewLayer engine={engine} onFiles={onFiles} />
      </div>
    </div>
  );
}

/** « + » : nouveau calque de dessin, de réglages ou de couleur unie. */
/** Emplacement visé pendant un glisser. */
function DropLine() {
  return <span aria-hidden="true" className="my-0.5 block h-[3px] rounded-full bg-violet-vif" />;
}

function NewLayer({ engine, onFiles }: { engine: Engine; onFiles: (files: File[]) => void }) {
  const input = useRef<HTMLInputElement>(null);
  return (
    <>
      <input
        ref={input}
        type="file"
        accept="image/*"
        multiple
        hidden
        onChange={(e) => {
          onFiles([...(e.target.files ?? [])]);
          e.target.value = '';
        }}
      />
      <Popover
        label="Nouveau calque"
        align="end"
        className="tool-btn h-8 min-w-8 px-1.5"
        panelClassName="w-[250px] p-1.5"
        button={<Icon name="plus" className="h-[18px] w-[18px]" />}
      >
        {(close) => (
          <div className="flex flex-col">
            <p className="m-0 px-2 pt-1 pb-1.5 text-[11px] font-extrabold tracking-[0.04em] text-texte uppercase">
              Nouveau calque
            </p>
            <MenuItem
              icon="draw"
              hint="Les traits du crayon s’y rangent"
              onClick={() => {
                close();
                engine.addLayer('draw');
              }}
            >
              Calque de dessin
            </MenuItem>
            <MenuItem
              icon="adjust"
              hint="Luminosité, contraste, saturation… des calques en dessous"
              onClick={() => {
                close();
                engine.addLayer('adjust');
              }}
            >
              Réglages
            </MenuItem>
            <MenuItem
              icon="image"
              hint="Importer une photo de votre appareil"
              onClick={() => {
                close();
                input.current?.click();
              }}
            >
              Photo
            </MenuItem>
            <div className="mt-1 rounded-lg px-2 py-1.5">
              <span className="flex items-center gap-2.5 text-[13px] font-bold text-noir">
                <Icon name="background" className="h-4 w-4 text-texte" />
                Couleur unie
              </span>
              <span className="mt-0.5 mb-2 block pl-[26px] text-[11px] text-texte">Toute la page, de la couleur choisie</span>
              <div className="flex flex-wrap gap-1.5 pl-[26px]">
                {BRAND_COLORS.map((c) => (
                  <Swatch
                    key={c.hex}
                    size="h-6 w-6"
                    paint={c.hex}
                    title={c.name}
                    onClick={() => {
                      close();
                      engine.addLayer('solid', c.hex);
                    }}
                  />
                ))}
              </div>
            </div>
          </div>
        )}
      </Popover>
    </>
  );
}

function MenuItem({
  icon,
  children,
  hint,
  onClick,
  danger,
}: {
  icon: IconName;
  children: ReactNode;
  hint?: string;
  onClick: () => void;
  danger?: boolean;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      className={`flex items-start gap-2.5 rounded-lg border-0 bg-transparent px-2 py-1.5 text-left text-[13px] font-bold ${danger ? 'text-rouge hover:bg-rose' : 'text-noir hover:bg-gris-clair'}`}
    >
      <Icon name={icon} className={`mt-px h-4 w-4 shrink-0 ${danger ? '' : 'text-texte'}`} />
      <span>
        {children}
        {hint && <span className="block text-[11px] font-normal text-texte">{hint}</span>}
      </span>
    </button>
  );
}

/** Calques d'un groupe déplié (cliquer sélectionne le groupe). */
function GroupChildren({ engine, group }: { engine: Engine; group: Group }) {
  const children = [...group.getObjects()].reverse();
  return (
    <ul className="m-0 mb-1 ml-6 list-none space-y-0.5 border-l-2 border-gris p-0 pl-2">
      {children.map((c, i) => (
        <li
          key={uidOf(c) ?? i}
          className="flex cursor-pointer items-center gap-1.5 rounded-md py-0.5 pr-1 hover:bg-gris-clair"
          onClick={() => engine.select(group)}
        >
          <LayerThumb o={c} small />
          <span className={`min-w-0 flex-1 truncate text-[12px] ${c.visible ? 'text-noir' : 'text-gris-moyen line-through'}`}>
            {layerLabel(c)}
          </span>
          <MiniBtn
            icon={c.visible ? 'eye' : 'eyeOff'}
            label={c.visible ? 'Masquer' : 'Afficher'}
            active={c.visible}
            onClick={() => {
              c.set({ visible: !c.visible });
              group.set({ dirty: true });
              engine.commit();
            }}
          />
        </li>
      ))}
    </ul>
  );
}

function MiniBtn({ icon, label, active, onClick }: { icon: IconName; label: string; active: boolean; onClick: () => void }) {
  return (
    <button
      type="button"
      className="tool-btn h-6 min-w-6 px-0.5"
      aria-label={label}
      title={label}
      onClick={(e) => {
        e.stopPropagation();
        onClick();
      }}
    >
      <Icon name={icon} className={`h-3.5 w-3.5 ${active ? 'text-noir' : 'text-gris-moyen'}`} />
    </button>
  );
}

function FootBtn({
  icon,
  label,
  onClick,
  disabled,
  active,
  danger,
}: {
  icon: IconName;
  label: string;
  onClick: () => void;
  disabled?: boolean;
  active?: boolean;
  danger?: boolean;
}) {
  return (
    <button
      type="button"
      className={`tool-btn h-8 min-w-8 px-1.5 disabled:opacity-35 ${active ? 'bg-lavande text-violet' : ''} ${danger ? 'hover:bg-rose hover:text-rouge' : ''}`}
      aria-label={label}
      title={label}
      aria-pressed={active}
      disabled={disabled}
      onClick={onClick}
    >
      <Icon name={icon} className="h-[18px] w-[18px]" />
    </button>
  );
}

function LayerThumb({ o, small }: { o: FabricObject; small?: boolean }) {
  const size = small ? 'h-6 w-6' : 'h-7 w-7';
  const base = `grid ${size} shrink-0 place-items-center overflow-hidden rounded-md border border-gris bg-white text-[11px] font-bold text-texte`;
  const layer = getProp(o, 'layer');
  if (layer === 'adjust')
    return (
      <span className={base}>
        <Icon name="adjust" className="h-4 w-4 text-violet" />
      </span>
    );
  if (layer === 'solid')
    return <span className={`${base} border-gris`} style={{ background: paintCss(fromFabric(o.fill) ?? BRAND.violet) }} />;
  if (layer === 'draw')
    return (
      <span className={base}>
        <Icon name="draw" className="h-4 w-4 text-violet" />
      </span>
    );
  if (isImage(o)) return <img src={o.getSrc()} alt="" className={`${base} object-cover`} />;
  if (o.type === 'textbox') return <span className={base}>T</span>;
  if (isGroup(o))
    return (
      <span className={base}>
        <Icon name="folder" className="h-4 w-4 text-violet" />
      </span>
    );
  const fill = typeof o.fill === 'string' && o.fill ? o.fill : null;
  return (
    <span className={base}>
      <span
        className="block h-4 w-4 rounded-sm"
        style={{
          background: fill && fill !== 'transparent' ? fill : 'none',
          border: o.stroke ? `2px solid ${String(o.stroke)}` : fill ? undefined : `2px solid ${BRAND.violet}`,
        }}
      />
    </span>
  );
}
