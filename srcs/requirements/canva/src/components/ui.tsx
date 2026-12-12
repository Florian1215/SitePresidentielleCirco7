import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import type { ReactNode, RefObject } from 'react';
import { createPortal } from 'react-dom';

/** Pictogrammes (traits, 24 × 24). */
const ICONS = {
  back: 'M15 5l-7 7 7 7',
  home: 'M3 11l9-8 9 8M5 10v10h5v-6h4v6h5V10',
  undo: 'M9 14L4 9l5-5M4 9h10.5a5.5 5.5 0 010 11H11',
  redo: 'M15 14l5-5-5-5M20 9H9.5a5.5 5.5 0 000 11H13',
  download: 'M12 4v11M7 10l5 5 5-5M5 20h14',
  templates: 'M4 4h7v7H4zM13 4h7v7h-7zM4 13h7v7H4zM13 13h7v7h-7z',
  elements: 'M7 3l4 7H3zM17.5 14a3.5 3.5 0 110 7 3.5 3.5 0 010-7zM3 14h7v7H3zM14 3h7v7h-7z',
  text: 'M5 6V4h14v2M12 4v16M9 20h6',
  brand: 'M12 3a9 9 0 100 18c1.1 0 1.5-.8 1.5-1.5 0-1.2-1-1.4-1-2.5 0-.8.7-1.5 1.5-1.5H16a5 5 0 005-5c0-4.1-4-7.5-9-7.5zM7.5 12a1 1 0 100-2 1 1 0 000 2zM10 8a1 1 0 100-2 1 1 0 000 2zM15 8a1 1 0 100-2 1 1 0 000 2z',
  upload: 'M12 16V4M7 9l5-5 5 5M4 16v3a1 1 0 001 1h14a1 1 0 001-1v-3',
  photos: 'M3 5h18v14H3zM3 16l5-5 4 4 3-3 6 6M15.5 9.5a1.5 1.5 0 100-3 1.5 1.5 0 000 3z',
  background: 'M12 3s6 6.5 6 11a6 6 0 01-12 0c0-4.5 6-11 6-11z',
  layers: 'M12 3l9 5-9 5-9-5 9-5zM3 13l9 5 9-5M3 17l9 5 9-5',
  play: 'M7 4.5v15a.5.5 0 00.77.42l11.5-7.5a.5.5 0 000-.84L7.77 4.08A.5.5 0 007 4.5z',
  chevronLeft: 'M15 5l-7 7 7 7',
  draw: 'M4 20l4-1L19 8a2.1 2.1 0 00-3-3L5 16l-1 4zM14 7l3 3',
  marquee: 'M4 7V5a1 1 0 011-1h2M11 4h2M17 4h2a1 1 0 011 1v2M20 11v2M20 17v2a1 1 0 01-1 1h-2M13 20h-2M7 20H5a1 1 0 01-1-1v-2M4 13v-2',
  marqueeEllipse: 'M12 4a8 8 0 00-2.5.4M5.2 7a8 8 0 00-1 3M4.2 14a8 8 0 001 3M7.5 19.3a8 8 0 002.5.6M14 19.9a8 8 0 002.5-.6M18.8 17a8 8 0 001-3M19.8 10a8 8 0 00-1-3M16.5 4.7A8 8 0 0014 4',
  lasso: 'M7 16.5C4.6 15.3 3 13.3 3 11c0-3.9 4-7 9-7s9 3.1 9 7-4 7-9 7c-1 0-2-.1-2.9-.4M7 16.5a2 2 0 100 .01M7 18.5c0 1.5-1 2.5-2 2.5',
  eraser: 'M8 20h12M4.6 14.6l8.8-8.8a2 2 0 012.8 0l2 2a2 2 0 010 2.8L11 18H7.4l-2.8-2.8a1 1 0 010-.6zM9 10l5 5',
  pencil: 'M4 20l4-1L19 8a2.1 2.1 0 00-3-3L5 16l-1 4z',
  pen: 'M12 19l7-7 3 3-7 7-3-3zM18 13l-1.5-7.5L2 2l3.5 14.5L13 18l5-5zM2 2l7.586 7.586M11 11a2 2 0 100 4 2 2 0 000-4z',
  // Masque d'écrêtage : le calque du dessus (cadre en pointillés) ne se voit que dans la forme du dessous (rond)
  clip: 'M3 6V3h3M10 3h4M18 3h3v3M21 10v4M21 18v3h-3M14 21h-4M6 21H3v-3M3 14v-4M18 12a6 6 0 11-12 0 6 6 0 0112 0zM7.8 15.2l3-3.4 2.4 2.4 1.4-1.4 2.6 2.4',
  folder: 'M3 6a1 1 0 011-1h5l2 2h9a1 1 0 011 1v10a1 1 0 01-1 1H4a1 1 0 01-1-1z',
  chevronRight: 'M9 5l7 7-7 7',
  plus: 'M12 5v14M5 12h14',
  minus: 'M5 12h14',
  close: 'M6 6l12 12M18 6L6 18',
  trash: 'M4 7h16M9 7V4h6v3M6 7l1 13h10l1-13',
  copy: 'M8 8h12v12H8zM4 16V4h12',
  lock: 'M6 11h12v9H6zM8 11V8a4 4 0 018 0v3',
  unlock: 'M6 11h12v9H6zM8 11V8a4 4 0 017.5-2',
  eye: 'M2 12s3.6-7 10-7 10 7 10 7-3.6 7-10 7S2 12 2 12zM12 15a3 3 0 100-6 3 3 0 000 6z',
  eyeOff: 'M2 12s3.6-7 10-7 10 7 10 7-3.6 7-10 7S2 12 2 12zM12 15a3 3 0 100-6 3 3 0 000 6zM4 4l16 16',
  bold: 'M7 5h6a3.5 3.5 0 010 7H7zM7 12h7a3.5 3.5 0 010 7H7z',
  italic: 'M10 5h8M6 19h8M14 5l-4 14',
  underline: 'M7 4v7a5 5 0 0010 0V4M5 20h14',
  strike: 'M5 12h14M16 6.5A4 3 0 0012 5c-2.5 0-4 1.3-4 3 0 3 8 2.5 8 6.5 0 2-1.8 3.5-4 3.5a4.5 4 0 01-4.5-2',
  alignLeft: 'M4 6h16M4 10h10M4 14h16M4 18h10',
  alignCenter: 'M4 6h16M7 10h10M4 14h16M7 18h10',
  alignRight: 'M4 6h16M10 10h10M4 14h16M10 18h10',
  alignJustify: 'M4 6h16M4 10h16M4 14h16M4 18h16',
  caseUpper: 'M3 18l4-11 4 11M4.5 14h5M14 18V7h4a2.5 2.5 0 010 5h-4M14 12h4.5a3 3 0 010 6H14',
  spacing: 'M4 8h16M4 16h16M8 4l-4 4 4 4M16 12l4 4-4 4',
  effects: 'M12 3v3M12 18v3M3 12h3M18 12h3M5.6 5.6l2.1 2.1M16.3 16.3l2.1 2.1M5.6 18.4l2.1-2.1M16.3 7.7l2.1-2.1',
  opacity: 'M12 3a9 9 0 100 18V3zM12 3a9 9 0 010 18',
  position: 'M4 4h6v6H4zM14 14h6v6h-6zM10 7h4a3 3 0 013 3v4',
  flip: 'M12 3v18M8 7L3 12l5 5V7zM16 7l5 5-5 5V7z',
  crop: 'M6 2v14a2 2 0 002 2h14M2 6h14a2 2 0 012 2v14',
  adjust: 'M4 6h10M18 6h2M4 12h4M12 12h8M4 18h12M20 18h0M14 4v4M8 10v4M16 16v4',
  mask: 'M12 21s-8-5.2-8-11.5A4.5 4.5 0 0112 7a4.5 4.5 0 018 2.5C20 15.8 12 21 12 21z',
  group: 'M3 3h7v7H3zM14 14h7v7h-7zM5 14v5h5M19 10V5h-5',
  ungroup: 'M3 3h7v7H3zM14 14h7v7h-7z',
  alignObjects: 'M4 3v18M8 7h12v4H8zM8 14h7v4H8z',
  front: 'M8 8h12v12H8zM4 4h12v4M4 4v12h4',
  toBack: 'M4 4h12v12H4zM20 8v12H8',
  zoomIn: 'M11 18a7 7 0 100-14 7 7 0 000 14zM21 21l-5-5M8 11h6M11 8v6',
  zoomOut: 'M11 18a7 7 0 100-14 7 7 0 000 14zM21 21l-5-5M8 11h6',
  fit: 'M4 9V4h5M15 4h5v5M20 15v5h-5M9 20H4v-5',
  pages: 'M7 3h10v18H7zM3 7v10M21 7v10',
  qr: 'M3 3h7v7H3zM14 3h7v7h-7zM3 14h7v7H3zM14 14h3v3h-3zM18 18h3v3h-3zM14 20h2M20 14v2',
  resize: 'M15 3h6v6M9 21H3v-6M21 3l-7 7M3 21l7-7',
  user: 'M12 12a4 4 0 100-8 4 4 0 000 8zM4 21a8 8 0 0116 0',
  more: 'M5 12h.01M12 12h.01M19 12h.01',
  check: 'M5 12l5 5 9-10',
  cloud: 'M7 18a4.5 4.5 0 01-.5-9A6 6 0 0118 8.5a4.5 4.5 0 01-1 9.5z',
  cloudOk: 'M7 18a4.5 4.5 0 01-.5-9A6 6 0 0118 8.5a4.5 4.5 0 01-1 9.5zM9.5 13l2 2 3.5-4',
  device: 'M5 4h14v11H5zM2 19h20',
  share: 'M12 15V3M7 8l5-5 5 5M5 12v8h14v-8',
  link: 'M10 14a4 4 0 005.7 0l3-3a4 4 0 00-5.7-5.7l-1 1M14 10a4 4 0 00-5.7 0l-3 3a4 4 0 005.7 5.7l1-1',
  shadow: 'M4 4h12v12H4zM8 20h12V8',
  outline: 'M5 19L12 5l7 14M8 14h8',
  highlight: 'M4 20h16M7 16l7-12 4 2-7 12H7v-2z',
  stroke: 'M4 6h16M4 12h16M4 18h16',
  radius: 'M4 20v-8a8 8 0 018-8h8',
  arrowUp: 'M12 19V5M6 11l6-6 6 6',
  arrowDown: 'M12 5v14M6 13l6 6 6-6',
  arrowLeft: 'M19 12H5M11 6l-6 6 6 6',
  arrowRight: 'M5 12h14M13 6l6 6-6 6',
  search: 'M11 18a7 7 0 100-14 7 7 0 000 14zM21 21l-5-5',
  file: 'M6 3h9l5 5v13H6zM14 3v6h6',
  logout: 'M15 4h4v16h-4M10 8l-4 4 4 4M6 12h10',
  image: 'M3 5h18v14H3zM3 16l5-5 4 4 3-3 6 6',
  edit: 'M4 20h4L19 9l-4-4L4 16v4z',
  replace: 'M4 7h13l-3-3M20 17H7l3 3',
  emoji: 'M12 21a9 9 0 100-18 9 9 0 000 18zM8.5 14.5s1.2 2 3.5 2 3.5-2 3.5-2M9 9.5h.01M15 9.5h.01',
} as const;

export type IconName = keyof typeof ICONS;

export function Icon({ name, className = 'h-5 w-5', strokeWidth = 2 }: { name: IconName; className?: string; strokeWidth?: number }) {
  return (
    <svg
      viewBox="0 0 24 24"
      className={className}
      fill="none"
      stroke="currentColor"
      strokeWidth={strokeWidth}
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      <path d={ICONS[name]} />
    </svg>
  );
}

/** Ferme au clic ailleurs ou sur Échap. */
export function useDismiss(open: boolean, refs: RefObject<HTMLElement | null>[], onClose: () => void) {
  useEffect(() => {
    if (!open) return;
    const onDown = (e: MouseEvent | TouchEvent) => {
      if (refs.some((r) => r.current?.contains(e.target as Node))) return;
      onClose();
    };
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && onClose();
    document.addEventListener('mousedown', onDown);
    document.addEventListener('touchstart', onDown);
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('mousedown', onDown);
      document.removeEventListener('touchstart', onDown);
      document.removeEventListener('keydown', onKey);
    };
  }, [open, refs, onClose]);
}

/**
 * Bouton qui ouvre un panneau flottant (au-dessus de tout, placé sous le bouton et gardé dans l'écran).
 * `children` : contenu, ou fonction recevant `close`.
 */
export function Popover({
  button,
  label,
  children,
  className = 'tool-btn',
  panelClassName = 'w-[280px]',
  align = 'start',
  title,
  disabled,
}: {
  button: ReactNode;
  label: string;
  children: ReactNode | ((close: () => void) => ReactNode);
  className?: string;
  panelClassName?: string;
  align?: 'start' | 'end';
  title?: string;
  disabled?: boolean;
}) {
  const [open, setOpen] = useState(false);
  const btn = useRef<HTMLButtonElement>(null);
  const panel = useRef<HTMLDivElement>(null);
  const [pos, setPos] = useState({ left: 0, top: 0 });
  const close = () => setOpen(false);
  useDismiss(open, [btn, panel], close);

  useLayoutEffect(() => {
    if (!open || !btn.current || !panel.current) return;
    const r = btn.current.getBoundingClientRect();
    const p = panel.current.getBoundingClientRect();
    let left = align === 'end' ? r.right - p.width : r.left;
    left = Math.max(8, Math.min(window.innerWidth - p.width - 8, left));
    let top = r.bottom + 6;
    if (top + p.height > window.innerHeight - 8) top = Math.max(8, r.top - p.height - 6);
    setPos({ left, top });
  }, [open, align]);

  return (
    <>
      <button
        ref={btn}
        type="button"
        className={className}
        aria-expanded={open}
        aria-label={label}
        title={title ?? label}
        disabled={disabled}
        onClick={() => setOpen((o) => !o)}
      >
        {button}
      </button>
      {open &&
        createPortal(
          <div
            ref={panel}
            role="dialog"
            aria-label={label}
            className={`scroll-thin fixed z-[1000] max-h-[calc(100dvh-16px)] overflow-y-auto rounded-xl border border-gris bg-white p-3 text-noir shadow-[0_12px_40px_rgba(33,35,32,.2)] ${panelClassName}`}
            style={{ left: pos.left, top: pos.top }}
          >
            {typeof children === 'function' ? children(close) : children}
          </div>,
          document.body,
        )}
    </>
  );
}

export function Modal({ title, onClose, children, width = 'max-w-[460px]' }: { title: string; onClose: () => void; children: ReactNode; width?: string }) {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && onClose();
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [onClose]);
  return createPortal(
    <div
      className="fixed inset-0 z-[1100] grid place-items-center bg-noir/45 p-4"
      onMouseDown={(e) => {
        if (!ref.current?.contains(e.target as Node)) onClose();
      }}
    >
      <div ref={ref} role="dialog" aria-modal="true" aria-label={title} className={`w-full ${width} max-h-[calc(100dvh-32px)] overflow-y-auto rounded-2xl bg-white p-6 shadow-2xl`}>
        <div className="mb-4 flex items-start justify-between gap-4">
          <h2 className="m-0 text-[20px] font-extrabold text-violet">{title}</h2>
          <button type="button" onClick={onClose} className="tool-btn -mt-1 -mr-2" aria-label="Fermer">
            <Icon name="close" />
          </button>
        </div>
        {children}
      </div>
    </div>,
    document.body,
  );
}

/** Curseur avec son libellé et sa valeur. */
export function Slider({
  label,
  value,
  min,
  max,
  step = 1,
  unit = '',
  onChange,
  onCommit,
}: {
  label: string;
  value: number;
  min: number;
  max: number;
  step?: number;
  unit?: string;
  /** Pendant le glissement (aperçu). */
  onChange: (v: number) => void;
  /** Au relâchement (enregistrement). */
  onCommit?: (v: number) => void;
}) {
  return (
    <label className="block">
      <span className="mb-1 flex items-center justify-between text-[12px] font-bold text-texte">
        {label}
        <span className="rounded bg-gris-clair px-1.5 py-0.5 text-[11px] text-noir tabular-nums">
          {Math.round(value * 100) / 100}
          {unit}
        </span>
      </span>
      <input
        type="range"
        className="w-full"
        min={min}
        max={max}
        step={step}
        value={value}
        onChange={(e) => onChange(Number(e.target.value))}
        onPointerUp={(e) => onCommit?.(Number((e.target as HTMLInputElement).value))}
        onKeyUp={(e) => onCommit?.(Number((e.target as HTMLInputElement).value))}
      />
    </label>
  );
}

export function Spinner({ className = 'h-5 w-5' }: { className?: string }) {
  return (
    <svg viewBox="0 0 24 24" className={`${className} animate-spin`} aria-hidden="true">
      <circle cx="12" cy="12" r="9" fill="none" stroke="currentColor" strokeOpacity=".25" strokeWidth="3" />
      <path d="M21 12a9 9 0 00-9-9" fill="none" stroke="currentColor" strokeWidth="3" strokeLinecap="round" />
    </svg>
  );
}

/** Groupe de boutons à choix unique. */
export function Segmented<T extends string>({
  value,
  options,
  onChange,
  label,
}: {
  value: T;
  options: { value: T; label: ReactNode; title?: string }[];
  onChange: (v: T) => void;
  label: string;
}) {
  return (
    <div role="radiogroup" aria-label={label} className="inline-flex flex-wrap rounded-xl bg-gris-clair p-1">
      {options.map((o) => (
        <button
          key={o.value}
          type="button"
          role="radio"
          aria-checked={value === o.value}
          title={o.title}
          onClick={() => onChange(o.value)}
          className={`flex items-center gap-1.5 rounded-lg border-0 px-3 py-1.5 text-[13px] font-bold ${value === o.value ? 'bg-white text-violet shadow-sm' : 'bg-transparent text-texte hover:text-violet'}`}
        >
          {o.label}
        </button>
      ))}
    </div>
  );
}
