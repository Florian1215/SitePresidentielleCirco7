import { useRef } from 'react';
import { Icon, useDismiss } from '../components/ui';
import type { IconName } from '../components/ui';
import { getProp } from './engine';
import { useEngine } from './useEngine';

/** Menu du clic droit sur la page. */
export function ContextMenu({ at, onClose }: { at: { x: number; y: number }; onClose: () => void }) {
  const engine = useEngine();
  const ref = useRef<HTMLDivElement>(null);
  useDismiss(true, [ref], onClose);
  const sel = engine.selected();
  const has = sel.length > 0;
  const locked = has && sel.every((o) => getProp(o, 'locked'));
  const items: ({ label: string; icon: IconName; run: () => unknown; keys?: string; off?: boolean; danger?: boolean } | 'sep')[] = [
    { label: 'Copier', icon: 'copy', run: () => engine.copy(), keys: 'Ctrl+C', off: !has },
    { label: 'Coller', icon: 'copy', run: () => engine.paste(), keys: 'Ctrl+V', off: !engine.hasClipboard() },
    { label: 'Dupliquer', icon: 'copy', run: () => engine.duplicate(), keys: 'Ctrl+D', off: !has },
    { label: 'Supprimer', icon: 'trash', run: () => engine.remove(), keys: 'Suppr', off: !has, danger: true },
    'sep',
    { label: 'Premier plan', icon: 'front', run: () => engine.order('front'), off: !has },
    { label: 'Arrière-plan', icon: 'toBack', run: () => engine.order('back'), off: !has },
    { label: sel.length > 1 ? 'Grouper' : 'Dissocier', icon: sel.length > 1 ? 'group' : 'ungroup', run: () => (sel.length > 1 ? engine.group() : engine.ungroup()), keys: 'Ctrl+G', off: !has || (sel.length === 1 && sel[0].type !== 'group') },
    { label: locked ? 'Déverrouiller' : 'Verrouiller', icon: locked ? 'unlock' : 'lock', run: () => engine.toggleLock(), off: !has },
    'sep',
    { label: 'Tout sélectionner', icon: 'templates', run: () => engine.selectAll(), keys: 'Ctrl+A' },
  ];
  return (
    <div
      ref={ref}
      role="menu"
      className="absolute z-30 w-[230px] rounded-xl border border-gris bg-white p-1.5 text-[13px] shadow-[0_12px_40px_rgba(33,35,32,.2)]"
      style={{ left: Math.min(at.x, (ref.current?.parentElement?.clientWidth ?? 9999) - 240), top: at.y }}
    >
      {items.map((it, i) =>
        it === 'sep' ? (
          <hr key={i} className="my-1 border-gris" />
        ) : (
          <button
            key={it.label}
            type="button"
            role="menuitem"
            disabled={it.off}
            onClick={() => {
              onClose();
              void it.run();
            }}
            className={`flex w-full items-center gap-2 rounded-lg border-0 bg-transparent px-2.5 py-1.5 text-left font-medium disabled:opacity-35 ${it.danger ? 'text-rouge hover:bg-rose' : 'text-noir hover:bg-gris-clair'}`}
          >
            <Icon name={it.icon} className="h-4 w-4" />
            <span className="flex-1">{it.label}</span>
            {it.keys && <span className="text-[11px] text-texte">{it.keys}</span>}
          </button>
        ),
      )}
    </div>
  );
}
