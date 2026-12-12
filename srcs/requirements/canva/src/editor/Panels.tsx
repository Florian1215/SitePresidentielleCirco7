/** Panneaux de l'éditeur : outils à gauche (comme dans Canva), calques à droite (comme dans Photoshop). */
import { useEffect, useRef, useState } from 'react';
import type { ReactNode } from 'react';
import { Swatch } from '../components/ColorPicker';
import { Icon, Slider, Spinner } from '../components/ui';
import type { IconName } from '../components/ui';
import { apiErrorMessage } from '../lib/api';
import { BRAND, BRAND_COLORS, FONTS, LOGOS, PHOTOS } from '../lib/brand';
import { uploads } from '../lib/designs';
import { uploadsChanged, useGroupLogos, useSharedPhotos, useUploads } from '../lib/queries';
import { useTemplatePreview } from '../lib/template-previews';
import { getProp, layerLabel } from './engine';
import type { Engine, MarqueeKind } from './engine';
import { LINES, SHAPES, linePreview, shapePreview } from './shapes';
import { TEMPLATES } from './templates';
import { BRAND_TEXT_STYLES, TEXT_PRESETS, presetProps } from './text-presets';
import type { TextPreset } from './text-presets';
import { DRAG_TYPE, useEngine } from './useEngine';
import type { DragPayload } from './useEngine';

export type Tool = 'templates' | 'text' | 'shapes' | 'media' | 'select' | 'draw';

/** Colonne d'outils de gauche. */
export const RAIL: { key: Tool; label: string; icon: IconName }[] = [
  { key: 'templates', label: 'Modèles', icon: 'templates' },
  { key: 'text', label: 'Texte', icon: 'text' },
  { key: 'shapes', label: 'Formes', icon: 'elements' },
  { key: 'media', label: 'Médias', icon: 'photos' },
  { key: 'select', label: 'Sélection', icon: 'marquee' },
  { key: 'draw', label: 'Dessin', icon: 'draw' },
];

export function Panel({ tool, onFiles }: { tool: Tool; onFiles: (files: File[]) => void }) {
  const engine = useEngine();
  switch (tool) {
    case 'templates':
      return <TemplatesPanel engine={engine} />;
    case 'text':
      return <TextPanel engine={engine} />;
    case 'shapes':
      return <ShapesPanel engine={engine} />;
    case 'media':
      return <MediaPanel engine={engine} onFiles={onFiles} />;
    case 'select':
      return <SelectPanel engine={engine} />;
    case 'draw':
      return <DrawPanel engine={engine} />;
  }
}

function Title({ children, hint }: { children: ReactNode; hint?: string }) {
  return (
    <div className="mb-4">
      <h2 className="panel-title mb-0">{children}</h2>
      {hint && <p className="m-0 mt-1 text-[12px] text-texte">{hint}</p>}
    </div>
  );
}

function Section({ title, children, action }: { title: string; children: ReactNode; action?: ReactNode }) {
  return (
    <section className="mb-6">
      <div className="mb-2.5 flex items-center justify-between gap-2">
        <h3 className="m-0 text-[13px] font-extrabold text-noir">{title}</h3>
        {action}
      </div>
      {children}
    </section>
  );
}

const dragProps = (payload: DragPayload) => ({
  draggable: true,
  onDragStart: (e: React.DragEvent) => {
    e.dataTransfer.setData(DRAG_TYPE, JSON.stringify(payload));
    e.dataTransfer.effectAllowed = 'copy';
  },
});

// ---------- Modèles ----------

function TemplatesPanel({ engine }: { engine: Engine }) {
  const [busy, setBusy] = useState<string | null>(null);
  return (
    <>
      <Title hint="Aux couleurs de la charte, adaptés au format du design. Sur une page déjà remplie, le modèle s’ajoute sur une nouvelle page.">Modèles</Title>
      <div className="grid grid-cols-2 gap-3">
        {TEMPLATES.map((t) => (
          <TemplateThumb
            key={t.id}
            id={t.id}
            name={t.name}
            width={engine.width}
            height={engine.height}
            busy={busy === t.id}
            onClick={async () => {
              setBusy(t.id);
              try {
                await engine.applyTemplate(t.build(engine.width, engine.height));
              } finally {
                setBusy(null);
              }
            }}
          />
        ))}
      </div>
    </>
  );
}

function TemplateThumb({ id, name, width, height, busy, onClick }: { id: string; name: string; width: number; height: number; busy: boolean; onClick: () => void }) {
  const url = useTemplatePreview(id, width, height);
  return (
    <button type="button" onClick={onClick} className="group flex flex-col gap-1.5 border-0 bg-transparent p-0 text-left">
      <span className="relative flex h-[150px] items-center justify-center overflow-hidden rounded-xl bg-gris-clair p-2 transition-colors group-hover:bg-lavande">
        {url ? (
          <img src={url} alt="" className="block h-auto max-h-full w-auto max-w-full rounded-[3px] object-contain shadow-[0_4px_14px_rgba(33,35,32,.15)]" />
        ) : (
          <span className="h-full w-full animate-pulse rounded-lg bg-gris" />
        )}
        {busy && (
          <span className="absolute inset-0 grid place-items-center rounded-xl bg-white/60">
            <Spinner className="h-6 w-6 text-violet" />
          </span>
        )}
      </span>
      <span className="text-[12px] font-bold text-noir group-hover:text-violet">{name}</span>
    </button>
  );
}

// ---------- Formes ----------


function ShapesPanel({ engine }: { engine: Engine }) {
  const [qr, setQr] = useState('https://');
  const [busy, setBusy] = useState(false);
  const color = BRAND.violet;
  const pen = !!engine.pen;
  return (
    <>
      <Title hint="Cliquez pour ajouter, ou glissez sur la page.">Formes</Title>
      <Section title="Stylo plume">
        <button type="button" className={`btn w-full ${pen ? 'btn-rouge' : ''}`} onClick={() => engine.setPen(!pen)}>
          <Icon name="pen" className="h-4 w-4" />
          {pen ? 'Arrêter le tracé' : 'Tracer une forme'}
        </button>
        <p className="mt-2 mb-0 text-[11px] leading-[1.45] text-texte">
          Cliquez pour poser des points, cliquez-glissez pour faire une courbe. Cliquez sur le premier point pour fermer la
          forme ; double-clic ou Entrée pour finir un tracé ouvert, Échap pour annuler.
        </p>
      </Section>
      <Section title="Formes simples">
        <div className="grid grid-cols-4 gap-2">
          {SHAPES.map((s) => (
            <button
              key={s.kind}
              type="button"
              title={s.label}
              aria-label={s.label}
              onClick={() => engine.addShape(s.kind, color)}
              {...dragProps({ type: 'shape', shape: s.kind })}
              className="grid aspect-square place-items-center rounded-lg border-0 bg-gris-clair p-2.5 text-violet transition-colors hover:bg-lavande"
            >
              <svg viewBox="0 0 100 100" className="h-full w-full fill-current" aria-hidden="true" dangerouslySetInnerHTML={{ __html: shapePreview(s.kind) }} />
            </button>
          ))}
        </div>
      </Section>
      <Section title="Lignes et flèches">
        <div className="grid grid-cols-3 gap-2">
          {LINES.map((l) => (
            <button
              key={l.kind}
              type="button"
              title={l.label}
              aria-label={l.label}
              onClick={() => engine.addLine(l.kind, BRAND.noir)}
              className="grid h-12 place-items-center rounded-lg border-0 bg-gris-clair px-2 text-noir hover:bg-lavande hover:text-violet"
            >
              <svg viewBox="0 0 100 100" className="h-10 w-full" aria-hidden="true" dangerouslySetInnerHTML={{ __html: linePreview(l.kind) }} />
            </button>
          ))}
        </div>
      </Section>
      <Section title="QR code">
        <form
          className="flex gap-2"
          onSubmit={async (e) => {
            e.preventDefault();
            if (qr.trim().length < 4) return;
            setBusy(true);
            try {
              await engine.addQr({ url: qr.trim(), color: BRAND.noir, bg: '#ffffff' });
            } finally {
              setBusy(false);
            }
          }}
        >
          <input className="field" value={qr} onChange={(e) => setQr(e.target.value)} aria-label="Adresse du QR code" placeholder="https://…" />
          <button type="submit" className="btn btn-sm shrink-0" disabled={busy}>
            <Icon name="qr" className="h-4 w-4" />
            Ajouter
          </button>
        </form>
        <p className="mt-1.5 mb-0 text-[11px] text-texte">Lien vers une page d’inscription, un événement, le site…</p>
      </Section>
    </>
  );
}

// ---------- Texte ----------

function PresetButton({ id, preset, engine, big }: { id: string; preset: TextPreset; engine: Engine; big?: boolean }) {
  const p = preset.preview;
  return (
    <button
      type="button"
      onClick={() => void engine.addText(presetProps(preset))}
      {...dragProps({ type: 'text', preset: id })}
      className={`flex w-full items-center rounded-xl border border-gris px-4 text-left transition-colors hover:border-violet ${big ? 'py-3' : 'py-2.5'}`}
      style={{ background: p.bg && !preset.textBackgroundColor ? p.bg : '#fff' }}
    >
      <span
        className="truncate"
        style={{
          fontFamily: `"${p.font}"`,
          fontSize: p.size,
          fontWeight: p.weight ?? 400,
          color: p.color,
          background: preset.textBackgroundColor ?? undefined,
          textTransform: p.upper ? 'uppercase' : undefined,
          letterSpacing: preset.charSpacing ? `${preset.charSpacing / 1000}em` : undefined,
          fontStyle: preset.fontStyle === 'italic' ? 'italic' : undefined,
          lineHeight: 1.15,
          padding: preset.textBackgroundColor ? '0.1em 0.2em' : undefined,
        }}
      >
        {preset.label}
      </span>
    </button>
  );
}

function TextPanel({ engine }: { engine: Engine }) {
  return (
    <>
      <Title hint="Double-cliquez sur un texte de la page pour le modifier. Raccourci : T.">Texte</Title>
      <button type="button" className="btn mb-5 w-full" onClick={() => void engine.addText(presetProps(TEXT_PRESETS.body))}>
        <Icon name="text" className="h-4 w-4" />
        Ajouter une zone de texte
      </button>
      <Section title="Styles par défaut">
        <div className="space-y-2">
          {Object.entries(TEXT_PRESETS).map(([id, p]) => (
            <PresetButton key={id} id={id} preset={p} engine={engine} big />
          ))}
        </div>
      </Section>
      <Section title="Styles de la charte">
        <div className="space-y-2">
          {Object.entries(BRAND_TEXT_STYLES).map(([id, p]) => (
            <PresetButton key={id} id={id} preset={p} engine={engine} />
          ))}
        </div>
      </Section>
      <Section title="Polices">
        <div className="grid grid-cols-2 gap-2">
          {FONTS.map((f) => (
            <button
              key={f.family}
              type="button"
              onClick={() => void engine.addText({ text: f.label.replace(' (charte)', ''), fontFamily: f.family, fontWeight: f.weights[0], fontSize: 72, width: 800, fill: BRAND.noir })}
              className="truncate rounded-lg border border-gris bg-white px-2 py-2 text-left text-[16px] hover:border-violet hover:text-violet"
              style={{ fontFamily: `"${f.family}"` }}
            >
              {f.label.replace(' (charte)', '')}
            </button>
          ))}
        </div>
      </Section>
    </>
  );
}

// ---------- Charte ----------

function AssetGrid({ engine, assets, contain, columns = 'grid-cols-2' }: { engine: Engine; assets: { src: string; thumb: string; name: string }[]; contain?: boolean; columns?: string }) {
  const [busy, setBusy] = useState<string | null>(null);
  const add = async (src: string) => {
    setBusy(src);
    try {
      await engine.addImage(src);
    } finally {
      setBusy(null);
    }
  };
  return (
    <div className={`grid ${columns} gap-2`}>
      {assets.map((a) => (
        <div key={a.src} className="group relative">
          <button
            type="button"
            title={a.name}
            onClick={() => void add(a.src)}
            {...dragProps({ type: 'image', src: a.src })}
            className={`relative block aspect-[4/3] w-full overflow-hidden rounded-lg border-0 p-0 ${contain ? 'bg-gris-clair p-2' : 'bg-gris'}`}
          >
            <img src={a.thumb} alt={a.name} loading="lazy" className={`h-full w-full ${contain ? 'object-contain' : 'object-cover'} transition-transform group-hover:scale-105`} />
            {busy === a.src && (
              <span className="absolute inset-0 grid place-items-center bg-white/60">
                <Spinner className="h-5 w-5 text-violet" />
              </span>
            )}
          </button>
          {!contain && (
            <button
              type="button"
              title="Utiliser comme fond de page"
              aria-label={`Utiliser ${a.name} comme fond de page`}
              onClick={() => void engine.setBackgroundImageFromUrl(a.src)}
              className="absolute right-1.5 bottom-1.5 hidden rounded-md border-0 bg-white/90 px-1.5 py-1 text-[10px] font-bold text-violet shadow group-hover:block hover:bg-white"
            >
              En fond
            </button>
          )}
        </div>
      ))}
    </div>
  );
}

// ---------- Médias ----------

/** Médias : images importées (gardées pour tous les designs), logos et photos du site. */
/** Logos montrés avant « Voir tout ». */
const LOGOS_FOLDED = 4;

function MediaPanel({ engine, onFiles }: { engine: Engine; onFiles: (files: File[]) => void }) {
  const list = useUploads();
  const groups = useGroupLogos();
  const photos = useSharedPhotos();
  const [moreLogos, setMoreLogos] = useState(false);
  const allLogos = [...LOGOS, ...(groups.data ?? [])];
  const shared = (photos.data ?? []).map((p) => ({ src: p.url, thumb: p.url, name: 'Photo' }));
  const input = useRef<HTMLInputElement>(null);
  const [error, setError] = useState('');
  return (
    <>
      <Title>Médias</Title>
      <button type="button" className="btn mb-2 w-full" onClick={() => input.current?.click()}>
        <Icon name="upload" className="h-4 w-4" />
        Importer des images
      </button>
      <p className="mt-0 mb-5 text-center text-[11px] text-texte">ou glissez-les sur la page · ou collez-les (Ctrl+V)</p>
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
      {error && <p className="text-[13px] text-rouge">{error}</p>}
      {list.isLoading ? (
        <p className="flex items-center gap-2 text-[13px] text-texte">
          <Spinner className="h-4 w-4" /> Chargement…
        </p>
      ) : (
        !!list.data?.length && (
          <Section title="Mes images">
            <div className="grid grid-cols-2 gap-2">
              {list.data.map((u) => (
                <div key={u.id} className="group relative">
                  <button
                    type="button"
                    onClick={() => void engine.addImage(u.url)}
                    {...dragProps({ type: 'image', src: u.url })}
                    className="block aspect-[4/3] w-full overflow-hidden rounded-lg border-0 bg-gris-clair p-0"
                  >
                    <img src={u.url} alt="" loading="lazy" className="h-full w-full object-cover" />
                  </button>
                  <div className="absolute right-1 bottom-1 hidden gap-1 group-hover:flex">
                    <button
                      type="button"
                      onClick={() => void engine.setBackgroundImageFromUrl(u.url)}
                      className="rounded-md border-0 bg-white/90 px-1.5 py-1 text-[10px] font-bold text-violet shadow hover:bg-white"
                    >
                      En fond
                    </button>
                    <button
                      type="button"
                      aria-label="Supprimer l’image"
                      title="Supprimer de mes images"
                      onClick={async () => {
                        try {
                          await uploads.remove(u.id);
                          await uploadsChanged();
                        } catch (err) {
                          setError(apiErrorMessage(err));
                        }
                      }}
                      className="grid h-6 w-6 place-items-center rounded-md border-0 bg-white/90 text-rouge shadow hover:bg-rose"
                    >
                      <Icon name="trash" className="h-3.5 w-3.5" />
                    </button>
                  </div>
                </div>
              ))}
            </div>
          </Section>
        )
      )}
      <Section
        title="Logos"
        action={
          allLogos.length > LOGOS_FOLDED && (
            <button type="button" className="border-0 bg-transparent p-0 text-[12px] font-bold text-violet underline" onClick={() => setMoreLogos((v) => !v)}>
              {moreLogos ? 'Voir moins' : `Voir tout (${allLogos.length})`}
            </button>
          )
        }
      >
        <AssetGrid engine={engine} assets={moreLogos ? allLogos : allLogos.slice(0, LOGOS_FOLDED)} contain />
      </Section>
      <Section title="Photos">
        <AssetGrid engine={engine} assets={[...shared, ...PHOTOS]} />
      </Section>
    </>
  );
}

// ---------- Sélection (zone) ----------

const MARQUEES: { kind: MarqueeKind; label: string; icon: IconName }[] = [
  { kind: 'rect', label: 'Rectangle', icon: 'marquee' },
  { kind: 'ellipse', label: 'Ellipse', icon: 'marqueeEllipse' },
  { kind: 'lasso', label: 'Lasso', icon: 'lasso' },
];

function SelectPanel({ engine }: { engine: Engine }) {
  const kind = engine.marquee?.kind ?? 'rect';
  const [color, setColor] = useState<string>(BRAND.violet);
  const [error, setError] = useState('');
  const has = engine.hasMarquee();
  const layer = engine.marqueeLayer();
  // L'outil reste actif tant que son panneau est ouvert
  useEffect(() => {
    if (!engine.marquee) engine.setMarquee('rect');
    return () => engine.setMarquee(null);
  }, [engine]);
  const erase = (outside: boolean) => setError(engine.eraseMarquee(outside) ? '' : 'Ce calque ne peut pas être effacé (fond, calque verrouillé, écrêté ou avec une forme d’image).');
  return (
    <>
      <Title hint="Tracez une zone sur la page, puis choisissez quoi en faire. Le calque modifié se choisit dans les calques, à droite.">Sélection</Title>
      <div className="mb-5 grid grid-cols-3 gap-2">
        {MARQUEES.map((m) => (
          <button
            key={m.kind}
            type="button"
            aria-pressed={kind === m.kind}
            onClick={() => engine.setMarquee(m.kind)}
            className={`flex flex-col items-center gap-1 rounded-lg border-2 px-1 py-2 text-[11px] font-bold ${kind === m.kind ? 'border-violet bg-lavande text-violet' : 'border-gris bg-white text-texte hover:border-gris-moyen'}`}
          >
            <Icon name={m.icon} className="h-6 w-6" />
            {m.label}
          </button>
        ))}
      </div>
      <Section title="Calque modifié">
        <p className="m-0 rounded-lg bg-gris-clair px-3 py-2 text-[13px] font-bold text-noir">
          {layer ? layerLabel(layer) : <span className="font-normal text-texte">Aucun : tracez une zone sur un élément</span>}
        </p>
      </Section>
      <Section title="Avec la zone">
        <div className="grid gap-2">
          <button type="button" className="btn btn-ghost btn-sm justify-start" disabled={!has || !layer} onClick={() => erase(false)}>
            <Icon name="eraser" className="h-4 w-4" /> Effacer la zone
          </button>
          <button type="button" className="btn btn-ghost btn-sm justify-start" disabled={!has || !layer} onClick={() => erase(true)}>
            <Icon name="crop" className="h-4 w-4" /> Ne garder que la zone
          </button>
          <button type="button" className="btn btn-ghost btn-sm justify-start" disabled={!has} onClick={() => engine.selectInMarquee()}>
            <Icon name="elements" className="h-4 w-4" /> Sélectionner les calques de la zone
          </button>
          <button type="button" className="btn btn-ghost btn-sm justify-start" disabled={!has} onClick={() => engine.clearMarquee()}>
            <Icon name="close" className="h-4 w-4" /> Désélectionner (Échap)
          </button>
        </div>
        {error && <p className="mt-2 mb-0 text-[12px] text-rouge">{error}</p>}
      </Section>
      <Section title="Remplir la zone (nouveau calque)">
        <div className="mb-2.5 flex flex-wrap gap-2">
          {BRAND_COLORS.map((c) => (
            <Swatch key={c.hex} paint={c.hex} title={c.name} selected={color === c.hex} onClick={() => setColor(c.hex)} />
          ))}
        </div>
        <button type="button" className="btn btn-sm w-full" disabled={!has} onClick={() => engine.fillMarquee(color)}>
          Remplir
        </button>
      </Section>
      {layer && engine.canErase(layer) && getProp(layer, 'erase') && (
        <button type="button" className="border-0 bg-transparent p-0 text-[12px] font-bold text-violet underline" onClick={() => engine.restoreErased(layer)}>
          Rétablir tout ce qui a été effacé sur « {layerLabel(layer)} »
        </button>
      )}
    </>
  );
}

// ---------- Dessin ----------

function DrawPanel({ engine }: { engine: Engine }) {
  const [color, setColor] = useState<string>(BRAND.violet);
  const [width, setWidth] = useState(12);
  const [eraser, setEraser] = useState(false);
  const on = engine.drawing;
  const apply = (next: { color?: string; width?: number; eraser?: boolean; on?: boolean }) => {
    const c = next.color ?? color;
    const w = next.width ?? width;
    const e = next.eraser ?? eraser;
    if (next.on ?? on) engine.setDrawing(true, c, w, e);
    else engine.setDrawing(false);
  };
  return (
    <>
      <Title hint="Dessinez à main levée sur la page (souris, doigt ou stylet). Chaque trait devient un calque ; la gomme efface les calques qu’elle touche.">Dessin</Title>
      <div className="mb-4 grid grid-cols-2 gap-2">
        {(
          [
            [false, 'Crayon', 'pencil'],
            [true, 'Gomme', 'eraser'],
          ] as const
        ).map(([isEraser, label, icon]) => (
          <button
            key={label}
            type="button"
            aria-pressed={eraser === isEraser}
            onClick={() => {
              setEraser(isEraser);
              apply({ eraser: isEraser, on: true });
            }}
            className={`flex items-center justify-center gap-2 rounded-lg border-2 px-2 py-2 text-[13px] font-bold ${eraser === isEraser ? 'border-violet bg-lavande text-violet' : 'border-gris bg-white text-texte hover:border-gris-moyen'}`}
          >
            <Icon name={icon} className="h-5 w-5" />
            {label}
          </button>
        ))}
      </div>
      <button type="button" className={`btn mb-5 w-full ${on ? 'btn-rouge' : ''}`} onClick={() => apply({ on: !on })}>
        <Icon name={eraser ? 'eraser' : 'draw'} className="h-4 w-4" />
        {on ? 'Arrêter' : eraser ? 'Commencer à gommer' : 'Commencer à dessiner'}
      </button>
      {!eraser && (
        <Section title="Couleur du crayon">
          <div className="flex flex-wrap gap-2">
            {BRAND_COLORS.map((c) => (
              <Swatch
                key={c.hex}
                paint={c.hex}
                title={c.name}
                selected={color === c.hex}
                onClick={() => {
                  setColor(c.hex);
                  apply({ color: c.hex });
                }}
              />
            ))}
          </div>
        </Section>
      )}
      <Slider
        label={eraser ? 'Taille de la gomme' : 'Épaisseur'}
        value={width}
        min={2}
        max={eraser ? 200 : 80}
        onChange={(w) => {
          setWidth(w);
          apply({ width: w });
        }}
      />
    </>
  );
}
