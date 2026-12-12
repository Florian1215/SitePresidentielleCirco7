/**
 * Barre d'outils au-dessus de la page : elle change avec la sélection (texte, image, forme, ligne, groupe, plusieurs
 * objets, ou rien : la page), comme dans Canva.
 */
import { useEffect, useState } from 'react';
import type { ReactNode } from 'react';
import { Rect } from 'fabric';
import type { FabricImage, FabricObject, Textbox } from 'fabric';
import { ColorButton, ColorPanel } from '../components/ColorPicker';
import { Icon, Popover, Segmented, Slider } from '../components/ui';
import type { IconName } from '../components/ui';
import { BRAND, BRAND_COLORS, FONTS } from '../lib/brand';
import { loadFont } from '../lib/fonts';
import { NO_ADJUST, getProp, isText, layerLabel, selectionType } from './engine';
import type { Adjust, AlignEdge, Crop, Engine, FilterPreset, QrSpec } from './engine';
import { fromFabric } from './paint';
import { MASKS } from './shapes';
import type { MaskKind } from './shapes';
import { useEngine } from './useEngine';

export function Toolbar({ onResize }: { onResize: () => void }) {
  const engine = useEngine();
  const objs = engine.selected();
  const type = selectionType(objs);
  const first = objs[0];
  const docColors = engine.documentColors();

  return (
    <div className="scroll-thin relative z-10 flex h-12 shrink-0 items-center gap-1 overflow-x-auto border-b border-gris bg-white px-2">
      {type === 'none' && <PageTools engine={engine} docColors={docColors} onResize={onResize} />}
      {type === 'text' && <TextTools engine={engine} text={first as Textbox} docColors={docColors} />}
      {(type === 'image' || type === 'qr') && <ImageTools engine={engine} img={first as FabricImage} qr={type === 'qr'} />}
      {type === 'shape' && <ShapeTools engine={engine} obj={first} docColors={docColors} />}
      {type === 'line' && <LineTools engine={engine} obj={first} docColors={docColors} />}
      {type === 'adjust' && (
        <span className="px-2 text-[13px] font-bold text-texte">Calque de réglages : réglez-le dans la colonne de droite</span>
      )}
      {type === 'group' && (
        <>
          <ColorButton
            label="Couleur du groupe"
            value={null}
            onChange={(p) => engine.setFill(p)}
            documentColors={docColors}
            gradients
          />
          <Btn icon="ungroup" label="Dissocier" text="Dissocier" onClick={() => engine.ungroup()} />
        </>
      )}
      {type === 'multi' && (
        <>
          <ColorButton label="Couleur" value={null} onChange={(p) => engine.setFill(p)} documentColors={docColors} gradients />
          <Btn icon="group" label="Grouper (Ctrl+G)" text="Grouper" onClick={() => engine.group()} />
          <AlignPopover engine={engine} multi />
        </>
      )}

      {type !== 'none' && type !== 'adjust' && (
        <>
          <div className="min-w-2 flex-1" />
          <PositionPopover engine={engine} obj={first} multi={type === 'multi'} />
          <OpacityPopover engine={engine} />
          {type !== 'text' && <EffectsPopover engine={engine} text={false} />}
          <span className="sep" />
          <Btn
            icon={objs.every((o) => getProp(o, 'locked')) ? 'lock' : 'unlock'}
            label={objs.every((o) => getProp(o, 'locked')) ? 'Déverrouiller' : 'Verrouiller'}
            pressed={objs.every((o) => getProp(o, 'locked'))}
            onClick={() => engine.toggleLock()}
          />
          <Btn icon="copy" label="Dupliquer (Ctrl+D)" onClick={() => void engine.duplicate()} />
          <Btn icon="trash" label="Supprimer (Suppr)" onClick={() => engine.remove()} danger />
        </>
      )}
    </div>
  );
}

function Btn({
  icon,
  label,
  text,
  onClick,
  pressed,
  danger,
  disabled,
}: {
  icon: IconName;
  label: string;
  text?: string;
  onClick: () => void;
  pressed?: boolean;
  danger?: boolean;
  disabled?: boolean;
}) {
  return (
    <button
      type="button"
      className={`tool-btn ${danger ? 'hover:bg-rose hover:text-rouge' : ''}`}
      aria-label={label}
      title={label}
      aria-pressed={pressed}
      disabled={disabled}
      onClick={onClick}
    >
      <Icon name={icon} className="h-[18px] w-[18px]" />
      {text && <span className="hidden xl:inline">{text}</span>}
    </button>
  );
}

// ---------- Page (rien de sélectionné) ----------

function PageTools({ engine, docColors, onResize }: { engine: Engine; docColors: string[]; onResize: () => void }) {
  const bg = engine.background();
  const bgImg = engine.backgroundImage();
  return (
    <>
      <span className="px-2 text-[13px] font-bold text-texte">Page {engine.current + 1}</span>
      <ColorButton
        label="Couleur de fond"
        value={fromFabric(bg?.fill) ?? '#ffffff'}
        onChange={(p) => engine.setPageBackground(p)}
        documentColors={docColors}
      />
      <span className="text-[13px] text-texte">Fond</span>
      {bgImg && (
        <>
          <span className="sep" />
          <Btn
            icon="image"
            label="Rendre l’image de fond modifiable"
            text="Détacher l’image de fond"
            onClick={() => engine.detachBackground()}
          />
          <Btn icon="trash" label="Retirer l’image de fond" onClick={() => engine.removeBackgroundImage()} danger />
        </>
      )}
      <span className="sep" />
      <Btn icon="resize" label="Redimensionner" text="Redimensionner" onClick={onResize} />
      <div className="flex-1" />
      <span className="hidden px-2 text-[12px] text-texte lg:inline">
        Astuce : glissez une image depuis votre ordinateur sur la page.
      </span>
    </>
  );
}

// ---------- Texte ----------

function TextTools({ engine, text, docColors }: { engine: Engine; text: Textbox; docColors: string[] }) {
  // En cours de frappe avec une partie sélectionnée : on montre le style de cette partie
  const sel =
    text.isEditing && text.selectionStart !== text.selectionEnd
      ? text.getSelectionStyles(text.selectionStart, text.selectionEnd, true)[0]
      : undefined;
  const v = <K extends keyof Textbox>(k: K): Textbox[K] => ((sel as Partial<Textbox> | undefined)?.[k] ?? text[k]) as Textbox[K];
  const weight = Number(v('fontWeight')) || 400;
  const font = FONTS.find((f) => f.family === v('fontFamily'));
  const bold = weight >= 700;
  const boldWeight = font?.weights.filter((w) => w >= 700)[0] ?? 700;
  const aligns = ['left', 'center', 'right', 'justify'] as const;
  const align = (text.textAlign as (typeof aligns)[number]) ?? 'left';
  const alignIcon: Record<string, IconName> = {
    left: 'alignLeft',
    center: 'alignCenter',
    right: 'alignRight',
    justify: 'alignJustify',
  };

  return (
    <>
      <FontPicker
        value={String(v('fontFamily'))}
        onChange={(family) =>
          void engine.setTextProps({ fontFamily: family, fontWeight: FONTS.find((f) => f.family === family)?.weights[0] ?? 400 })
        }
      />
      <FontSize value={Number(v('fontSize'))} onChange={(fontSize) => void engine.setTextProps({ fontSize })} />
      <span className="sep" />
      <ColorButton
        label="Couleur du texte"
        icon="text"
        value={fromFabric(v('fill'))}
        onChange={(p) => engine.setFill(p)}
        documentColors={docColors}
        gradients={!sel}
      />
      <Btn
        icon="bold"
        label="Gras"
        pressed={bold}
        disabled={!!font && font.weights.length < 2}
        onClick={() => void engine.setTextProps({ fontWeight: bold ? (font?.weights.find((w) => w < 700) ?? 400) : boldWeight })}
      />
      <Btn
        icon="italic"
        label="Italique"
        pressed={v('fontStyle') === 'italic'}
        onClick={() => void engine.setTextProps({ fontStyle: v('fontStyle') === 'italic' ? 'normal' : 'italic' })}
      />
      <Btn
        icon="underline"
        label="Souligné"
        pressed={!!v('underline')}
        onClick={() => void engine.setTextProps({ underline: !v('underline') })}
      />
      <Btn
        icon="strike"
        label="Barré"
        pressed={!!v('linethrough')}
        onClick={() => void engine.setTextProps({ linethrough: !v('linethrough') })}
      />
      <Btn
        icon={alignIcon[align] ?? 'alignLeft'}
        label="Alignement"
        onClick={() => void engine.setTextProps({ textAlign: aligns[(aligns.indexOf(align) + 1) % aligns.length] })}
      />
      <Btn
        icon="caseUpper"
        label="Majuscules"
        pressed={text.text === text.text.toUpperCase() && /[A-ZÀ-Ý]/.test(text.text)}
        onClick={() => engine.toggleUppercase()}
      />
      <SpacingPopover engine={engine} text={text} />
      <span className="sep" />
      <Popover
        label="Surlignage du texte"
        className="tool-btn"
        panelClassName="w-[300px]"
        button={
          <>
            <Icon name="highlight" className="h-[18px] w-[18px]" />
            <span className="hidden xl:inline">Surligner</span>
          </>
        }
      >
        <p className="mt-0 mb-3 text-[12px] text-texte">Fond derrière le texte, comme les titres surlignés du site.</p>
        <ColorPanel
          value={(v('textBackgroundColor') as string) || null}
          none
          onChange={(p) => void engine.setTextProps({ textBackgroundColor: (p as string) ?? '' })}
          documentColors={docColors}
        />
      </Popover>
      <EffectsPopover engine={engine} text />
    </>
  );
}

function FontPicker({ value, onChange }: { value: string; onChange: (family: string) => void }) {
  const [q, setQ] = useState('');
  useEffect(() => {
    FONTS.forEach((f) => void loadFont(f.family, f.weights[0]));
  }, []);
  const groups: [string, string][] = [
    ['charte', 'Polices de la charte'],
    ['titre', 'Titres'],
    ['texte', 'Texte'],
    ['manuscrit', 'Manuscrites'],
  ];
  return (
    <Popover
      label="Police"
      className="tool-btn w-[150px] justify-between border border-gris px-2.5"
      panelClassName="w-[280px] p-2"
      button={
        <>
          <span className="truncate" style={{ fontFamily: `"${value}"` }}>
            {value}
          </span>
          <Icon name="arrowDown" className="h-3.5 w-3.5 shrink-0" />
        </>
      }
    >
      {(close) => (
        <>
          <input
            className="field mb-2"
            placeholder="Rechercher une police"
            value={q}
            onChange={(e) => setQ(e.target.value)}
            autoFocus
          />
          {groups.map(([cat, title]) => {
            const fonts = FONTS.filter((f) => f.category === cat && f.label.toLowerCase().includes(q.toLowerCase()));
            if (!fonts.length) return null;
            return (
              <div key={cat} className="mb-2">
                <span className="label px-2 pt-1">{title}</span>
                {fonts.map((f) => (
                  <button
                    key={f.family}
                    type="button"
                    onClick={() => {
                      onChange(f.family);
                      close();
                    }}
                    className={`flex w-full items-center justify-between rounded-lg border-0 px-2.5 py-2 text-left text-[18px] ${f.family === value ? 'bg-lavande text-violet' : 'bg-transparent text-noir hover:bg-gris-clair'}`}
                    style={{ fontFamily: `"${f.family}"` }}
                  >
                    {f.label}
                    {f.family === value && <Icon name="check" className="h-4 w-4" />}
                  </button>
                ))}
              </div>
            );
          })}
        </>
      )}
    </Popover>
  );
}

function FontSize({ value, onChange }: { value: number; onChange: (v: number) => void }) {
  const [draft, setDraft] = useState<string | null>(null);
  const shown = Math.round(value * 10) / 10;
  const step = (d: number) => onChange(Math.max(4, Math.round(value + d * Math.max(1, value * 0.08))));
  return (
    <div className="flex h-9 shrink-0 items-center rounded-lg border border-gris">
      <button
        type="button"
        className="tool-btn h-[34px] min-w-7 rounded-r-none px-1"
        aria-label="Plus petit"
        onClick={() => step(-1)}
      >
        <Icon name="minus" className="h-4 w-4" />
      </button>
      <input
        className="h-full w-12 border-x border-gris text-center text-[13px] font-bold outline-none"
        aria-label="Taille du texte"
        value={draft ?? String(shown)}
        onChange={(e) => setDraft(e.target.value)}
        onBlur={() => {
          const n = Number(draft?.replace(',', '.'));
          if (draft !== null && n > 0) onChange(Math.min(2000, n));
          setDraft(null);
        }}
        onKeyDown={(e) => e.key === 'Enter' && e.currentTarget.blur()}
      />
      <button
        type="button"
        className="tool-btn h-[34px] min-w-7 rounded-l-none px-1"
        aria-label="Plus grand"
        onClick={() => step(1)}
      >
        <Icon name="plus" className="h-4 w-4" />
      </button>
    </div>
  );
}

function SpacingPopover({ engine, text }: { engine: Engine; text: Textbox }) {
  return (
    <Popover
      label="Espacement"
      className="tool-btn"
      panelClassName="w-[260px] space-y-4"
      button={<Icon name="spacing" className="h-[18px] w-[18px]" />}
    >
      <Slider
        label="Espacement des lettres"
        value={text.charSpacing}
        min={-200}
        max={800}
        step={10}
        onChange={(charSpacing) => engine.live((o) => isText(o) && (o.set({ charSpacing }), o.initDimensions()))}
        onCommit={() => engine.commit()}
      />
      <Slider
        label="Interligne"
        value={text.lineHeight}
        min={0.5}
        max={2.5}
        step={0.02}
        onChange={(lineHeight) => engine.live((o) => isText(o) && (o.set({ lineHeight }), o.initDimensions()))}
        onCommit={() => engine.commit()}
      />
    </Popover>
  );
}

// ---------- Effets (ombre ; contour pour le texte) ----------

function EffectsPopover({ engine, text }: { engine: Engine; text: boolean }) {
  const o = engine.selected()[0];
  const [shadowColor, setShadowColor] = useState<string>(BRAND.noir);
  const presets: { key: 'none' | 'soft' | 'lift' | 'hard' | 'glow'; label: string }[] = [
    { key: 'none', label: 'Aucune' },
    { key: 'soft', label: 'Douce' },
    { key: 'lift', label: 'Relief' },
    { key: 'hard', label: 'Décalée' },
    { key: 'glow', label: 'Halo' },
  ];
  const stroke = text && o && isText(o) && o.stroke ? String(o.stroke) : null;
  return (
    <Popover
      label="Effets"
      className="tool-btn"
      panelClassName="w-[300px] space-y-4"
      button={
        <>
          <Icon name="effects" className="h-[18px] w-[18px]" />
          <span className="hidden xl:inline">Effets</span>
        </>
      }
    >
      <div>
        <span className="label">Ombre</span>
        <div className="grid grid-cols-5 gap-1.5">
          {presets.map((p) => (
            <button
              key={p.key}
              type="button"
              onClick={() => engine.setShadow(p.key, shadowColor)}
              className="flex flex-col items-center gap-1 rounded-lg border border-gris bg-white p-1.5 text-[10px] font-bold text-texte hover:border-violet hover:text-violet"
            >
              <span
                className="block h-6 w-6 rounded bg-violet"
                style={{
                  boxShadow:
                    p.key === 'soft'
                      ? '0 4px 8px rgba(0,0,0,.35)'
                      : p.key === 'lift'
                        ? '0 2px 4px rgba(0,0,0,.5)'
                        : p.key === 'hard'
                          ? '3px 3px 0 #212320'
                          : p.key === 'glow'
                            ? '0 0 8px 2px rgba(249,201,0,.9)'
                            : 'none',
                }}
              />
              {p.label}
            </button>
          ))}
        </div>
        <div className="mt-2 flex flex-wrap items-center gap-1.5">
          <span className="text-[11px] font-bold text-texte">Couleur</span>
          {BRAND_COLORS.slice(0, 10).map((c) => (
            <button
              key={c.hex}
              type="button"
              title={c.name}
              aria-label={c.name}
              aria-pressed={shadowColor === c.hex}
              onClick={() => setShadowColor(c.hex)}
              className={`h-5 w-5 rounded-full border border-black/15 ${shadowColor === c.hex ? 'ring-2 ring-violet-vif ring-offset-1' : ''}`}
              style={{ background: c.hex }}
            />
          ))}
        </div>
      </div>
      {text && o && isText(o) && (
        <div>
          <span className="label">Contour des lettres</span>
          <div className="mb-2 flex flex-wrap gap-1.5">
            <button
              type="button"
              aria-label="Aucun"
              title="Aucun"
              onClick={() => engine.setStroke(null)}
              className={`relative h-6 w-6 overflow-hidden rounded-full border border-black/15 bg-white ${!stroke ? 'ring-2 ring-violet-vif ring-offset-1' : ''}`}
            >
              <span className="absolute top-1/2 left-[-10%] h-[2px] w-[120%] -rotate-45 bg-rouge" />
            </button>
            {BRAND_COLORS.slice(0, 13).map((c) => (
              <button
                key={c.hex}
                type="button"
                title={c.name}
                aria-label={c.name}
                // Changer de couleur garde l'épaisseur ; premier contour : épaisseur selon la taille du texte
                onClick={() => engine.setStroke(c.hex, stroke ? o.strokeWidth : Math.max(2, o.fontSize / 18))}
                className={`h-6 w-6 rounded-full border border-black/15 ${stroke === c.hex ? 'ring-2 ring-violet-vif ring-offset-1' : ''}`}
                style={{ background: c.hex }}
              />
            ))}
          </div>
          {stroke && (
            <Slider
              label="Épaisseur"
              value={o.strokeWidth}
              min={0.5}
              max={Math.max(20, Math.round(o.fontSize / 2))}
              step={0.5}
              onChange={(strokeWidth) => engine.live((x) => isText(x) && (x.set({ strokeWidth }), x.initDimensions()))}
              onCommit={() => engine.commit()}
            />
          )}
        </div>
      )}
    </Popover>
  );
}

// ---------- Images ----------

const FILTER_PRESETS: { key: FilterPreset; label: string; css: string }[] = [
  { key: 'none', label: 'Original', css: 'none' },
  { key: 'grayscale', label: 'Noir et blanc', css: 'grayscale(1)' },
  { key: 'violet', label: 'Duo violet', css: 'grayscale(1) sepia(1) hue-rotate(230deg) saturate(3)' },
  { key: 'rouge', label: 'Duo rouge', css: 'grayscale(1) sepia(1) hue-rotate(320deg) saturate(4)' },
  { key: 'sepia', label: 'Sépia', css: 'sepia(1)' },
  { key: 'vintage', label: 'Vintage', css: 'sepia(.5) contrast(1.1) saturate(.8)' },
  { key: 'kodachrome', label: 'Kodachrome', css: 'contrast(1.2) saturate(1.3)' },
  { key: 'polaroid', label: 'Polaroïd', css: 'contrast(1.1) brightness(1.1) saturate(.9)' },
  { key: 'invert', label: 'Négatif', css: 'invert(1)' },
];

function ImageTools({ engine, img, qr }: { engine: Engine; img: FabricImage; qr: boolean }) {
  const adjust = { ...NO_ADJUST, ...(getProp<Adjust>(img, 'adjust') ?? {}) };
  const crop = getProp<Crop>(img, 'crop') ?? { l: 0, t: 0, r: 0, b: 0 };
  const mask = getProp<MaskKind>(img, 'mask') ?? 'none';
  const radius = getProp<number>(img, 'radius') ?? 0;
  const src = img.getSrc();
  const set = (patch: Partial<Adjust>, commit = true) => engine.setAdjust(img, { ...adjust, ...patch }, commit);
  const setCrop = (patch: Partial<Crop>, commit = false) => engine.setCrop(img, { ...crop, ...patch }, commit);

  if (qr) return <QrTools engine={engine} img={img} />;
  return (
    <>
      <Popover
        label="Modifier l’image"
        className="tool-btn"
        panelClassName="w-[320px] space-y-4"
        button={
          <>
            <Icon name="adjust" className="h-[18px] w-[18px]" />
            <span>Modifier</span>
          </>
        }
      >
        <div>
          <span className="label">Filtres</span>
          <div className="grid grid-cols-3 gap-2">
            {FILTER_PRESETS.map((f) => (
              <button
                key={f.key}
                type="button"
                onClick={() => set({ preset: f.key })}
                className={`flex flex-col gap-1 rounded-lg border-2 bg-white p-1 text-[11px] font-bold ${adjust.preset === f.key ? 'border-violet text-violet' : 'border-transparent text-texte hover:border-gris'}`}
              >
                <img src={src} alt="" className="h-14 w-full rounded object-cover" style={{ filter: f.css }} />
                {f.label}
              </button>
            ))}
          </div>
        </div>
        <div className="space-y-3">
          <span className="label">Réglages</span>
          {(
            [
              ['brightness', 'Luminosité', -100, 100],
              ['contrast', 'Contraste', -100, 100],
              ['saturation', 'Saturation', -100, 100],
              ['hue', 'Teinte', -180, 180],
              ['blur', 'Flou', 0, 100],
            ] as const
          ).map(([k, label, min, max]) => (
            <Slider
              key={k}
              label={label}
              value={adjust[k]}
              min={min}
              max={max}
              onChange={(val) => set({ [k]: val }, false)}
              onCommit={(val) => set({ [k]: val })}
            />
          ))}
          <button type="button" className="btn btn-ghost btn-sm w-full" onClick={() => engine.setAdjust(img, NO_ADJUST)}>
            Réinitialiser
          </button>
        </div>
      </Popover>

      <Popover
        label="Recadrer"
        className="tool-btn"
        panelClassName="w-[280px] space-y-3"
        button={
          <>
            <Icon name="crop" className="h-[18px] w-[18px]" />
            <span className="hidden lg:inline">Recadrer</span>
          </>
        }
      >
        <p className="m-0 text-[12px] text-texte">Retirez une partie de l’image de chaque côté.</p>
        {(
          [
            ['l', 'Gauche'],
            ['r', 'Droite'],
            ['t', 'Haut'],
            ['b', 'Bas'],
          ] as const
        ).map(([k, label]) => (
          <Slider
            key={k}
            label={label}
            unit=" %"
            value={Math.round(crop[k] * 100)}
            min={0}
            max={90}
            onChange={(v) => setCrop({ [k]: v / 100 })}
            onCommit={(v) => setCrop({ [k]: v / 100 }, true)}
          />
        ))}
        <button
          type="button"
          className="btn btn-ghost btn-sm w-full"
          onClick={() => engine.setCrop(img, { l: 0, t: 0, r: 0, b: 0 })}
        >
          Image entière
        </button>
      </Popover>

      <Popover
        label="Forme de l’image"
        className="tool-btn"
        panelClassName="w-[300px] space-y-3"
        button={
          <>
            <Icon name="mask" className="h-[18px] w-[18px]" />
            <span className="hidden lg:inline">Forme</span>
          </>
        }
      >
        <div className="grid grid-cols-3 gap-2">
          {MASKS.map((m) => (
            <button
              key={m.kind}
              type="button"
              title={m.label}
              onClick={() => engine.setMask(img, m.kind)}
              className={`flex flex-col items-center gap-1 rounded-lg border-2 bg-white p-2 text-[11px] font-bold ${mask === m.kind ? 'border-violet text-violet' : 'border-gris text-texte hover:border-gris-moyen'}`}
            >
              <svg
                viewBox="0 0 100 100"
                className="h-9 w-9 fill-current"
                aria-hidden="true"
                dangerouslySetInnerHTML={{ __html: m.preview }}
              />
              {m.label}
            </button>
          ))}
        </div>
        {(mask === 'none' || mask === 'rounded') && (
          <Slider
            label="Arrondi des coins"
            value={radius}
            min={0}
            max={Math.round(Math.min(img.getScaledWidth(), img.getScaledHeight()) / 2)}
            onChange={(r) => engine.setRadius(r, false)}
            onCommit={(r) => engine.setRadius(r)}
          />
        )}
      </Popover>

      <FlipPopover engine={engine} />
      <Btn icon="background" label="Utiliser comme fond de page" text="En fond" onClick={() => engine.setAsBackground(img)} />
    </>
  );
}

function QrTools({ engine, img }: { engine: Engine; img: FabricImage }) {
  const spec = getProp<QrSpec>(img, 'qr') ?? { url: '', color: BRAND.noir, bg: '#ffffff' };
  const [url, setUrl] = useState(spec.url);
  return (
    <Popover
      label="Modifier le QR code"
      className="tool-btn"
      panelClassName="w-[300px] space-y-3"
      button={
        <>
          <Icon name="qr" className="h-[18px] w-[18px]" />
          <span>Modifier le QR code</span>
        </>
      }
    >
      <label className="block">
        <span className="label">Adresse (lien)</span>
        <input
          className="field"
          value={url}
          onChange={(e) => setUrl(e.target.value)}
          onBlur={() => url !== spec.url && void engine.updateQr(img, { ...spec, url })}
        />
      </label>
      <div>
        <span className="label">Couleur</span>
        <div className="flex flex-wrap gap-1.5">
          {[BRAND.noir, BRAND.violet, BRAND.rouge, BRAND.violetDark, BRAND.creme, BRAND.blanc].map((c) => (
            <button
              key={c}
              type="button"
              aria-label={c}
              onClick={() => void engine.updateQr(img, { ...spec, url, color: c })}
              className={`h-7 w-7 rounded-full border border-black/15 ${spec.color === c ? 'ring-2 ring-violet-vif ring-offset-1' : ''}`}
              style={{ background: c }}
            />
          ))}
        </div>
      </div>
      <div>
        <span className="label">Fond</span>
        <div className="flex flex-wrap gap-1.5">
          {['transparent', BRAND.blanc, BRAND.creme, BRAND.jaune, BRAND.lavande, BRAND.violet].map((c) => (
            <button
              key={c}
              type="button"
              aria-label={c === 'transparent' ? 'Transparent' : c}
              onClick={() => void engine.updateQr(img, { ...spec, url, bg: c })}
              className={`relative h-7 w-7 overflow-hidden rounded-full border border-black/15 ${spec.bg === c ? 'ring-2 ring-violet-vif ring-offset-1' : ''}`}
              style={{ background: c === 'transparent' ? 'repeating-conic-gradient(#ddd 0 25%, #fff 0 50%) 0 0/10px 10px' : c }}
            />
          ))}
        </div>
      </div>
    </Popover>
  );
}

function FlipPopover({ engine }: { engine: Engine }) {
  return (
    <Popover
      label="Retourner"
      className="tool-btn"
      panelClassName="w-[200px] p-1.5"
      button={<Icon name="flip" className="h-[18px] w-[18px]" />}
    >
      {(close) => (
        <div className="flex flex-col text-[14px]">
          {(
            [
              ['x', 'Retourner horizontalement'],
              ['y', 'Retourner verticalement'],
            ] as const
          ).map(([axis, label]) => (
            <button
              key={axis}
              type="button"
              className="rounded-lg border-0 bg-transparent px-2.5 py-2 text-left font-medium hover:bg-gris-clair"
              onClick={() => {
                engine.flip(axis);
                close();
              }}
            >
              {label}
            </button>
          ))}
        </div>
      )}
    </Popover>
  );
}

// ---------- Formes et lignes ----------

function StrokePopover({ engine, obj, line }: { engine: Engine; obj: FabricObject; line?: boolean }) {
  const dash = !obj.strokeDashArray?.length ? 'solid' : obj.strokeDashArray[0] < 0.1 ? 'dotted' : 'dashed';
  return (
    <Popover
      label={line ? 'Style de la ligne' : 'Bordure'}
      className="tool-btn"
      panelClassName="w-[300px] space-y-4"
      button={
        <>
          <Icon name="stroke" className="h-[18px] w-[18px]" />
          <span className="hidden lg:inline">{line ? 'Style' : 'Bordure'}</span>
        </>
      }
    >
      {!line && (
        <div>
          <span className="label">Couleur de la bordure</span>
          <ColorPanel
            value={fromFabric(obj.stroke)}
            none
            onChange={(p) =>
              engine.setStroke(
                typeof p === 'string' ? p : null,
                Math.max(2, Math.min(obj.getScaledWidth(), obj.getScaledHeight()) / 40),
              )
            }
          />
        </div>
      )}
      <Slider
        label="Épaisseur"
        value={obj.strokeWidth}
        min={0}
        max={Math.max(40, Math.round(Math.min(engine.width, engine.height) / 25))}
        onChange={(strokeWidth) => engine.live((o) => o.set({ strokeWidth, ...(o.stroke ? {} : { stroke: BRAND.noir }) }))}
        onCommit={() => engine.commit()}
      />
      <Segmented
        label="Type de trait"
        value={dash}
        onChange={(d) => engine.setDash(d)}
        options={[
          { value: 'solid', label: 'Plein' },
          { value: 'dashed', label: 'Tirets' },
          { value: 'dotted', label: 'Points' },
        ]}
      />
    </Popover>
  );
}

function ShapeTools({ engine, obj, docColors }: { engine: Engine; obj: FabricObject; docColors: string[] }) {
  const isRect = obj instanceof Rect;
  return (
    <>
      <ColorButton
        label="Couleur"
        value={fromFabric(obj.fill)}
        none
        onChange={(p) => engine.setFill(p)}
        documentColors={docColors}
        gradients
      />
      <StrokePopover engine={engine} obj={obj} />
      {isRect && (
        <Popover
          label="Arrondi des coins"
          className="tool-btn"
          panelClassName="w-[260px]"
          button={<Icon name="radius" className="h-[18px] w-[18px]" />}
        >
          <Slider
            label="Arrondi des coins"
            value={(obj as Rect).rx}
            min={0}
            max={Math.round(Math.min(obj.width, obj.height) / 2)}
            onChange={(r) => engine.setRadius(r, false)}
            onCommit={(r) => engine.setRadius(r)}
          />
        </Popover>
      )}
      <FlipPopover engine={engine} />
    </>
  );
}

function LineTools({ engine, obj, docColors }: { engine: Engine; obj: FabricObject; docColors: string[] }) {
  return (
    <>
      <ColorButton
        label="Couleur de la ligne"
        value={fromFabric(obj.stroke)}
        onChange={(p) => engine.setFill(p)}
        documentColors={docColors}
      />
      <StrokePopover engine={engine} obj={obj} line />
      <FlipPopover engine={engine} />
    </>
  );
}

// ---------- Position, transparence, alignement ----------

function AlignButtons({ engine, compact }: { engine: Engine; compact?: boolean }) {
  const items: [AlignEdge, string, string][] = [
    ['left', 'À gauche', 'M4 3v18M8 7h12v4H8zM8 14h7v4H8z'],
    ['center', 'Centrer', 'M12 3v18M6 7h12v4H6zM8 14h8v4H8z'],
    ['right', 'À droite', 'M20 3v18M4 7h12v4H4zM9 14h7v4H9z'],
    ['top', 'En haut', 'M3 4h18M7 8h4v12H7zM14 8h4v7h-4z'],
    ['middle', 'Au milieu', 'M3 12h18M7 6h4v12H7zM14 8h4v8h-4z'],
    ['bottom', 'En bas', 'M3 20h18M7 4h4v12H7zM14 9h4v7h-4z'],
  ];
  return (
    <div className={`grid gap-1.5 ${compact ? 'grid-cols-6' : 'grid-cols-3'}`}>
      {items.map(([edge, label, d]) => (
        <button
          key={edge}
          type="button"
          title={label}
          aria-label={label}
          onClick={() => engine.align(edge)}
          className={`flex items-center gap-1.5 rounded-lg border border-gris bg-white text-[12px] font-bold text-noir hover:border-violet hover:text-violet ${compact ? 'h-8 justify-center' : 'px-2 py-1.5'}`}
        >
          <svg
            viewBox="0 0 24 24"
            className="h-4 w-4 shrink-0"
            fill="none"
            stroke="currentColor"
            strokeWidth="2"
            strokeLinecap="round"
            strokeLinejoin="round"
            aria-hidden="true"
          >
            <path d={d} />
          </svg>
          {!compact && label}
        </button>
      ))}
    </div>
  );
}

function AlignPopover({ engine, multi }: { engine: Engine; multi?: boolean }) {
  return (
    <Popover
      label="Aligner"
      className="tool-btn"
      panelClassName="w-[300px] space-y-3"
      button={
        <>
          <Icon name="alignObjects" className="h-[18px] w-[18px]" />
          <span className="hidden lg:inline">Aligner</span>
        </>
      }
    >
      <AlignButtons engine={engine} />
      {multi && (
        <div>
          <span className="label">Espacer régulièrement</span>
          <div className="flex gap-2">
            <button type="button" className="btn btn-ghost btn-sm flex-1" onClick={() => engine.distribute('x')}>
              Horizontalement
            </button>
            <button type="button" className="btn btn-ghost btn-sm flex-1" onClick={() => engine.distribute('y')}>
              Verticalement
            </button>
          </div>
        </div>
      )}
    </Popover>
  );
}

function NumberField({
  label,
  value,
  onChange,
  suffix,
}: {
  label: string;
  value: number;
  onChange: (v: number) => void;
  suffix?: string;
}) {
  const [draft, setDraft] = useState<string | null>(null);
  return (
    <label className="block">
      <span className="mb-1 block text-[11px] font-bold text-texte">{label}</span>
      <span className="flex items-center rounded-lg border border-gris-moyen bg-white pr-2 focus-within:border-violet">
        <input
          className="w-full min-w-0 rounded-lg bg-transparent px-2 py-1.5 text-[13px] outline-none"
          value={draft ?? String(Math.round(value))}
          onChange={(e) => setDraft(e.target.value)}
          onBlur={() => {
            const n = Number(draft?.replace(',', '.'));
            if (draft !== null && Number.isFinite(n)) onChange(n);
            setDraft(null);
          }}
          onKeyDown={(e) => e.key === 'Enter' && e.currentTarget.blur()}
        />
        {suffix && <span className="text-[11px] text-texte">{suffix}</span>}
      </span>
    </label>
  );
}

function PositionPopover({ engine, obj, multi }: { engine: Engine; obj: FabricObject; multi: boolean }) {
  const b = obj.getBoundingRect();
  const order: [Parameters<Engine['order']>[0], string, IconName][] = [
    ['front', 'Premier plan', 'front'],
    ['forward', 'Avancer', 'arrowUp'],
    ['backward', 'Reculer', 'arrowDown'],
    ['back', 'Arrière-plan', 'toBack'],
  ];
  return (
    <Popover
      label="Position"
      className="tool-btn"
      align="end"
      panelClassName="w-[320px] space-y-4"
      button={
        <>
          <Icon name="position" className="h-[18px] w-[18px]" />
          <span className="hidden xl:inline">Position</span>
        </>
      }
    >
      <div>
        <span className="label">Ordre</span>
        <div className="grid grid-cols-2 gap-1.5">
          {order.map(([where, label, icon]) => (
            <button
              key={where}
              type="button"
              onClick={() => engine.order(where)}
              className="flex items-center gap-1.5 rounded-lg border border-gris bg-white px-2 py-1.5 text-[12px] font-bold text-noir hover:border-violet hover:text-violet"
            >
              <Icon name={icon} className="h-4 w-4" />
              {label}
            </button>
          ))}
        </div>
      </div>
      <div>
        <span className="label">{multi ? 'Aligner les éléments' : 'Aligner sur la page'}</span>
        <AlignButtons engine={engine} />
      </div>
      {!multi && (
        <div>
          <span className="label">Dimensions exactes</span>
          <div className="grid grid-cols-2 gap-2">
            <NumberField label="X" value={b.left} onChange={(x) => engine.setGeometry({ x })} suffix="px" />
            <NumberField label="Y" value={b.top} onChange={(y) => engine.setGeometry({ y })} suffix="px" />
            <NumberField label="Largeur" value={obj.getScaledWidth()} onChange={(w) => engine.setGeometry({ w })} suffix="px" />
            {!isText(obj) && (
              <NumberField
                label="Hauteur"
                value={obj.getScaledHeight()}
                onChange={(h) => engine.setGeometry({ h })}
                suffix="px"
              />
            )}
            <NumberField label="Rotation" value={obj.angle} onChange={(angle) => engine.setGeometry({ angle })} suffix="°" />
          </div>
        </div>
      )}
    </Popover>
  );
}

function OpacityPopover({ engine }: { engine: Engine }) {
  const o = engine.selected()[0];
  return (
    <Popover
      label="Transparence"
      className="tool-btn"
      panelClassName="w-[260px]"
      button={<Icon name="opacity" className="h-[18px] w-[18px]" />}
    >
      <Slider
        label="Transparence"
        unit=" %"
        value={Math.round((o?.opacity ?? 1) * 100)}
        min={0}
        max={100}
        onChange={(v) => engine.live((x) => x.set({ opacity: v / 100 }), engine.selected())}
        onCommit={() => engine.commit()}
      />
    </Popover>
  );
}

export function PanelSection({ title, children, action }: { title: string; children: ReactNode; action?: ReactNode }) {
  return (
    <section className="mb-6">
      <div className="mb-2.5 flex items-center justify-between">
        <h3 className="m-0 text-[13px] font-extrabold text-noir">{title}</h3>
        {action}
      </div>
      {children}
    </section>
  );
}

// ---------- Propriétés (colonne de droite, au-dessus des calques) ----------

const TYPE_LABEL: Record<string, string> = {
  text: 'Texte',
  image: 'Image',
  qr: 'QR code',
  shape: 'Forme',
  line: 'Ligne / tracé',
  group: 'Groupe',
  multi: 'Plusieurs calques',
  adjust: 'Réglages',
};

function Prop({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section className="border-b border-gris px-3 py-3 last:border-b-0">
      <h3 className="m-0 mb-2 text-[11px] font-extrabold tracking-[0.04em] text-texte uppercase">{title}</h3>
      {children}
    </section>
  );
}

/** Réglages du calque sélectionné ; sans sélection, ceux de la page (fond, format). */
export function PropertiesPanel({ onResize }: { onResize: () => void }) {
  const engine = useEngine();
  const objs = engine.selected();
  const type = selectionType(objs);
  const first = objs[0];
  const docColors = engine.documentColors();

  if (engine.backgroundSelected && type === 'none') return <BackgroundProperties engine={engine} docColors={docColors} />;
  if (type === 'none') return <PageProperties engine={engine} onResize={onResize} />;
  if (type === 'adjust') return <AdjustProperties engine={engine} layer={first} />;

  const multi = type === 'multi';
  const b = first.getBoundingRect();
  const clipped = objs.every((o) => getProp(o, 'clip'));
  const order: [Parameters<Engine['order']>[0], string, IconName][] = [
    ['front', 'Premier plan', 'front'],
    ['forward', 'Avancer', 'arrowUp'],
    ['backward', 'Reculer', 'arrowDown'],
    ['back', 'Arrière-plan', 'toBack'],
  ];
  return (
    <div className="scroll-thin min-h-0 flex-1 overflow-y-auto">
      <div className="flex items-baseline gap-2 border-b border-gris px-3 py-2">
        <h2 className="m-0 text-[13px] font-extrabold text-noir">{TYPE_LABEL[type]}</h2>
        {!multi && <span className="min-w-0 truncate text-[12px] text-texte">{layerLabel(first)}</span>}
        {multi && <span className="text-[12px] text-texte">{objs.length} sélectionnés</span>}
      </div>

      <Prop title="Style">
        <div className="flex flex-wrap items-center gap-1 [&_.sep]:hidden">
          {type === 'text' && <TextTools engine={engine} text={first as Textbox} docColors={docColors} />}
          {(type === 'image' || type === 'qr') && <ImageTools engine={engine} img={first as FabricImage} qr={type === 'qr'} />}
          {type === 'shape' && <ShapeTools engine={engine} obj={first} docColors={docColors} />}
          {type === 'line' && <LineTools engine={engine} obj={first} docColors={docColors} />}
          {(type === 'group' || multi) && (
            <ColorButton
              label={multi ? 'Couleur' : 'Couleur du groupe'}
              value={null}
              onChange={(p) => engine.setFill(p)}
              documentColors={docColors}
              gradients
            />
          )}
          {type === 'group' && <Btn icon="ungroup" label="Dissocier" text="Dissocier" onClick={() => engine.ungroup()} />}
          {multi && <Btn icon="group" label="Grouper (Ctrl+G)" text="Grouper" onClick={() => engine.group()} />}
        </div>
      </Prop>

      {!multi && (
        <Prop title="Position et taille">
          <div className="grid grid-cols-2 gap-2">
            <NumberField label="X" value={b.left} onChange={(x) => engine.setGeometry({ x })} suffix="px" />
            <NumberField label="Y" value={b.top} onChange={(y) => engine.setGeometry({ y })} suffix="px" />
            <NumberField label="Largeur" value={first.getScaledWidth()} onChange={(w) => engine.setGeometry({ w })} suffix="px" />
            {!isText(first) && (
              <NumberField
                label="Hauteur"
                value={first.getScaledHeight()}
                onChange={(h) => engine.setGeometry({ h })}
                suffix="px"
              />
            )}
            <NumberField label="Rotation" value={first.angle} onChange={(angle) => engine.setGeometry({ angle })} suffix="°" />
          </div>
        </Prop>
      )}

      <Prop title={multi ? 'Aligner les calques' : 'Aligner sur la page'}>
        <AlignButtons engine={engine} compact />
        {multi && (
          <div className="mt-2 flex gap-2">
            <button type="button" className="btn btn-ghost btn-sm flex-1" onClick={() => engine.distribute('x')}>
              Espacer ↔
            </button>
            <button type="button" className="btn btn-ghost btn-sm flex-1" onClick={() => engine.distribute('y')}>
              Espacer ↕
            </button>
          </div>
        )}
      </Prop>

      <Prop title="Ordre">
        <div className="grid grid-cols-4 gap-1.5">
          {order.map(([where, label, icon]) => (
            <button
              key={where}
              type="button"
              title={label}
              aria-label={label}
              onClick={() => engine.order(where)}
              className="grid h-8 place-items-center rounded-lg border border-gris bg-white text-noir hover:border-violet hover:text-violet"
            >
              <Icon name={icon} className="h-4 w-4" />
            </button>
          ))}
        </div>
      </Prop>

      <Prop title="Apparence">
        <Slider
          label="Opacité"
          unit=" %"
          value={Math.round((first.opacity ?? 1) * 100)}
          min={0}
          max={100}
          onChange={(v) => engine.live((x) => x.set({ opacity: v / 100 }), engine.selected())}
          onCommit={() => engine.commit()}
        />
        <div className="mt-2 flex flex-wrap items-center gap-1">
          {type !== 'text' && <EffectsPopover engine={engine} text={false} />}
          <button
            type="button"
            className={`tool-btn ${clipped ? 'bg-lavande text-violet' : ''}`}
            aria-pressed={clipped}
            title="Le calque ne s’affiche qu’à l’intérieur du calque juste en dessous"
            onClick={() => engine.toggleClip()}
          >
            <Icon name="clip" className="h-[18px] w-[18px]" />
            <span>Masque d’écrêtage</span>
          </button>
        </div>
      </Prop>
    </div>
  );
}

function PropHeader({ title, sub }: { title: string; sub?: string }) {
  return (
    <div className="flex items-baseline gap-2 border-b border-gris px-3 py-2">
      <h2 className="m-0 text-[13px] font-extrabold text-noir">{title}</h2>
      {sub && <span className="min-w-0 truncate text-[12px] text-texte">{sub}</span>}
    </div>
  );
}

function PageProperties({ engine, onResize }: { engine: Engine; onResize: () => void }) {
  return (
    <div className="scroll-thin min-h-0 flex-1 overflow-y-auto">
      <PropHeader title={`Page ${engine.current + 1}`} sub="Aucun calque sélectionné" />
      <Prop title="Format">
        <div className="flex items-center justify-between gap-2">
          <span className="text-[13px] text-noir">
            {engine.width} × {engine.height} px
          </span>
          <button type="button" className="btn btn-ghost btn-sm" onClick={onResize}>
            <Icon name="resize" className="h-4 w-4" />
            Redimensionner
          </button>
        </div>
      </Prop>
      <p className="m-0 px-3 py-3 text-[12px] text-texte">
        Couleur de la page : cliquez sur le calque « Fond », tout en bas des calques.
      </p>
    </div>
  );
}

/** Calque « Fond » choisi : sa couleur (couleurs de la charte, couleur précise), son image. */
function BackgroundProperties({ engine, docColors }: { engine: Engine; docColors: string[] }) {
  const bg = engine.background();
  const bgImg = engine.backgroundImage();
  return (
    <div className="scroll-thin min-h-0 flex-1 overflow-y-auto">
      <PropHeader title="Fond" sub={`Page ${engine.current + 1}`} />
      <Prop title="Couleur">
        <ColorPanel
          value={fromFabric(bg?.fill) ?? '#ffffff'}
          onChange={(p) => engine.setPageBackground(p)}
          documentColors={docColors}
        />
      </Prop>
      <Prop title="Image de fond">
        {bgImg ? (
          <div className="flex flex-wrap gap-1.5">
            <button type="button" className="btn btn-ghost btn-sm" onClick={() => engine.detachBackground()}>
              Détacher l’image de fond
            </button>
            <button type="button" className="btn btn-ghost btn-sm text-rouge" onClick={() => engine.removeBackgroundImage()}>
              Retirer
            </button>
          </div>
        ) : (
          <p className="m-0 text-[12px] text-texte">Onglet Médias, bouton « En fond » sur une image.</p>
        )}
      </Prop>
    </div>
  );
}

/** Calque de réglages : modifie l'aspect de tous les calques en dessous. */
function AdjustProperties({ engine, layer }: { engine: Engine; layer: FabricObject }) {
  const a = { ...NO_ADJUST, ...(getProp<Adjust>(layer, 'adjust') ?? {}) };
  const set = (patch: Partial<Adjust>, commit: boolean) => engine.setLayerAdjust(layer, { ...a, ...patch }, commit);
  return (
    <div className="scroll-thin min-h-0 flex-1 overflow-y-auto">
      <PropHeader title="Réglages" sub="S’applique aux calques en dessous" />
      <Prop title="Réglages">
        <div className="space-y-3">
          {(
            [
              ['brightness', 'Luminosité', -100, 100],
              ['contrast', 'Contraste', -100, 100],
              ['saturation', 'Saturation', -100, 100],
              ['hue', 'Teinte', -180, 180],
            ] as const
          ).map(([k, label, min, max]) => (
            <Slider
              key={k}
              label={label}
              value={a[k]}
              min={min}
              max={max}
              onChange={(v) => set({ [k]: v }, false)}
              onCommit={(v) => set({ [k]: v }, true)}
            />
          ))}
          <button
            type="button"
            className="btn btn-ghost btn-sm w-full"
            onClick={() => engine.setLayerAdjust(layer, { ...NO_ADJUST })}
          >
            Réinitialiser
          </button>
        </div>
      </Prop>
      <Prop title="Intensité">
        <Slider
          label="Opacité"
          unit=" %"
          value={Math.round((layer.opacity ?? 1) * 100)}
          min={0}
          max={100}
          onChange={(v) => engine.live((x) => x.set({ opacity: v / 100 }), [layer])}
          onCommit={() => engine.commit()}
        />
      </Prop>
    </div>
  );
}
