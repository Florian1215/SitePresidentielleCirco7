import { useState } from 'react';
import type { ReactNode } from 'react';
import { BRAND_COLORS, BRAND_GRADIENTS } from '../lib/brand';
import type { GradientSpec } from '../lib/brand';
import { firstColor, paintCss, samePaint } from '../editor/paint';
import type { Paint } from '../editor/paint';
import { Popover } from './ui';

const RECENT_KEY = 'lfi7.canva.recent-colors';

function readRecent(): string[] {
  try {
    return JSON.parse(localStorage.getItem(RECENT_KEY) ?? '[]') as string[];
  } catch {
    return [];
  }
}

function pushRecent(color: string) {
  const list = [color, ...readRecent().filter((c) => c !== color)].slice(0, 8);
  try {
    localStorage.setItem(RECENT_KEY, JSON.stringify(list));
  } catch {
    /* ignore */
  }
}

/** Pastille ronde (couleur ou dégradé), avec damier pour « aucune ». */
export function Swatch({ paint, size = 'h-8 w-8', selected, title, onClick }: { paint: Paint; size?: string; selected?: boolean; title: string; onClick: () => void }) {
  return (
    <button
      type="button"
      title={title}
      aria-label={title}
      aria-pressed={selected}
      onClick={onClick}
      className={`${size} relative shrink-0 overflow-hidden rounded-full border border-black/15 p-0 ring-offset-2 transition-transform hover:scale-110 ${selected ? 'ring-2 ring-violet-vif' : ''}`}
      style={{ background: paint === null ? '#fff' : paintCss(paint) }}
    >
      {paint === null && <span className="absolute top-1/2 left-[-10%] h-[2px] w-[120%] -rotate-45 bg-rouge" />}
    </button>
  );
}

/**
 * Choix d'une couleur : couleurs de la charte en premier (présélectionnées), couleurs du document, dégradés de la
 * charte, couleur précise (sélecteur du navigateur ou code hexadécimal) et dernières couleurs précises utilisées.
 */
export function ColorPanel({
  value,
  onChange,
  documentColors = [],
  gradients = false,
  none = false,
}: {
  value: Paint;
  onChange: (p: Paint) => void;
  documentColors?: string[];
  gradients?: boolean;
  none?: boolean;
}) {
  const [hex, setHex] = useState(typeof value === 'string' ? value : firstColor(value));
  const [recent, setRecent] = useState(readRecent);
  const brandHex = new Set(BRAND_COLORS.map((c) => c.hex));
  const custom = (c: string) => {
    onChange(c);
    if (!brandHex.has(c.toLowerCase())) {
      pushRecent(c);
      setRecent(readRecent());
    }
  };
  const grad = typeof value === 'object' && value !== null ? value : null;

  return (
    <div className="space-y-4">
      <Section title="Couleurs de la charte">
        {none && <Swatch paint={null} title="Aucune" selected={value === null} onClick={() => onChange(null)} />}
        {BRAND_COLORS.map((c) => (
          <Swatch key={c.hex} paint={c.hex} title={c.name} selected={samePaint(value, c.hex)} onClick={() => onChange(c.hex)} />
        ))}
      </Section>

      {documentColors.filter((c) => !brandHex.has(c)).length > 0 && (
        <Section title="Couleurs du document">
          {documentColors
            .filter((c) => !brandHex.has(c))
            .map((c) => (
              <Swatch key={c} paint={c} title={c.toUpperCase()} selected={samePaint(value, c)} onClick={() => onChange(c)} />
            ))}
        </Section>
      )}

      {gradients && (
        <Section title="Dégradés de la charte">
          {BRAND_GRADIENTS.map((g) => (
            <Swatch key={g.name} paint={g.gradient} title={g.name} selected={samePaint(value, g.gradient)} onClick={() => onChange(g.gradient)} />
          ))}
        </Section>
      )}

      {grad && <GradientEditor value={grad} onChange={onChange} />}

      <div>
        <span className="label">Couleur précise</span>
        <div className="flex items-center gap-2">
          <label
            className="relative h-9 w-9 shrink-0 cursor-pointer rounded-full border border-black/15"
            style={{ background: 'conic-gradient(#f00, #ff0, #0f0, #0ff, #00f, #f0f, #f00)' }}
            title="Roue des couleurs"
          >
            <input
              type="color"
              aria-label="Roue des couleurs"
              className="absolute inset-0 h-full w-full cursor-pointer opacity-0"
              value={firstColor(hex)}
              onChange={(e) => {
                setHex(e.target.value);
                onChange(e.target.value);
              }}
              onBlur={(e) => custom(e.target.value)}
            />
          </label>
          <input
            className="field font-mono uppercase"
            value={hex}
            maxLength={7}
            aria-label="Code hexadécimal"
            onChange={(e) => {
              const v = e.target.value.startsWith('#') ? e.target.value : `#${e.target.value}`;
              setHex(v);
              if (/^#[\da-f]{6}$/i.test(v)) custom(v.toLowerCase());
            }}
          />
        </div>
        {recent.length > 0 && (
          <div className="mt-2 flex flex-wrap gap-1.5">
            {recent.map((c) => (
              <Swatch key={c} size="h-6 w-6" paint={c} title={c.toUpperCase()} selected={samePaint(value, c)} onClick={() => onChange(c)} />
            ))}
          </div>
        )}
      </div>
    </div>
  );
}

function Section({ title, children }: { title: string; children: ReactNode }) {
  return (
    <div>
      <span className="label">{title}</span>
      <div className="flex flex-wrap gap-2">{children}</div>
    </div>
  );
}

/** Réglage d'un dégradé : ses deux couleurs (charte) et son angle. */
function GradientEditor({ value, onChange }: { value: GradientSpec; onChange: (p: Paint) => void }) {
  const set = (i: number, color: string) => onChange({ ...value, stops: value.stops.map((s, j) => (j === i ? { ...s, color } : s)) });
  return (
    <div className="rounded-xl bg-gris-clair p-3">
      <span className="label">Dégradé</span>
      <div className="mb-2 h-6 rounded-md" style={{ background: paintCss(value) }} />
      {value.stops.slice(0, 2).map((s, i) => (
        <div key={i} className="mb-2 flex flex-wrap items-center gap-1.5">
          <span className="w-12 text-[11px] font-bold text-texte">{i === 0 ? 'Début' : 'Fin'}</span>
          {BRAND_COLORS.slice(0, 11).map((c) => (
            <Swatch key={c.hex} size="h-5 w-5" paint={c.hex} title={c.name} selected={s.color === c.hex} onClick={() => set(i, c.hex)} />
          ))}
        </div>
      ))}
      <label className="flex items-center gap-2 text-[12px] font-bold text-texte">
        Angle
        <input type="range" min={0} max={360} step={15} value={value.angle} onChange={(e) => onChange({ ...value, angle: Number(e.target.value) })} className="flex-1" />
        <span className="w-9 text-right tabular-nums">{value.angle}°</span>
      </label>
    </div>
  );
}

/** Bouton pastille qui ouvre le choix de couleur. */
export function ColorButton({
  value,
  onChange,
  label,
  documentColors,
  gradients,
  none,
  icon,
}: {
  value: Paint;
  onChange: (p: Paint) => void;
  label: string;
  documentColors?: string[];
  gradients?: boolean;
  none?: boolean;
  /** Texte : un « A » souligné de la couleur, comme dans Canva. */
  icon?: 'text' | 'highlight';
}) {
  return (
    <Popover
      label={label}
      panelClassName="w-[300px]"
      button={
        icon === 'text' ? (
          <span className="flex flex-col items-center leading-none">
            <span className="font-titre text-[17px]">A</span>
            <span className="mt-0.5 h-[4px] w-5 rounded-sm border border-black/10" style={{ background: value === null ? '#fff' : paintCss(value) }} />
          </span>
        ) : (
          <span
            className="relative block h-6 w-6 overflow-hidden rounded-full border border-black/20"
            style={{ background: value === null ? '#fff' : paintCss(value) }}
          >
            {value === null && <span className="absolute top-1/2 left-[-10%] h-[2px] w-[120%] -rotate-45 bg-rouge" />}
          </span>
        )
      }
    >
      <ColorPanel value={value} onChange={onChange} documentColors={documentColors} gradients={gradients} none={none} />
    </Popover>
  );
}
