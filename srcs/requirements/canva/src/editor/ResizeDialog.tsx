import { useState } from 'react';
import { Modal, Spinner } from '../components/ui';
import { FORMATS } from '../lib/formats';
import { useEngine } from './useEngine';

/** Changer le format du design (toutes les pages), en adaptant ou non le contenu. */
export function ResizeDialog({ onClose }: { onClose: () => void }) {
  const engine = useEngine();
  const [w, setW] = useState(engine.width);
  const [h, setH] = useState(engine.height);
  const [scale, setScale] = useState(true);
  const [busy, setBusy] = useState(false);
  const ok = w >= 50 && h >= 50 && w <= 5000 && h <= 5000;
  return (
    <Modal title="Redimensionner" onClose={onClose} width="max-w-[560px]">
      <div className="mb-4 grid grid-cols-2 gap-2 sm:grid-cols-3">
        {FORMATS.map((f) => {
          const on = f.width === w && f.height === h;
          return (
            <button
              key={f.id}
              type="button"
              onClick={() => {
                setW(f.width);
                setH(f.height);
              }}
              className={`flex items-center gap-2 rounded-xl border-2 bg-white px-2.5 py-2 text-left ${on ? 'border-violet text-violet' : 'border-gris text-noir hover:border-gris-moyen'}`}
            >
              <span className="grid h-8 w-8 shrink-0 place-items-center">
                <span className={`block rounded-[2px] border-2 ${on ? 'border-violet bg-lavande' : 'border-gris-moyen'}`} style={{ width: 28 * Math.min(1, f.width / f.height), height: 28 * Math.min(1, f.height / f.width) }} />
              </span>
              <span className="min-w-0">
                <span className="block truncate text-[12px] font-bold">{f.name}</span>
                <span className="block text-[11px] text-texte">
                  {f.width} × {f.height}
                </span>
              </span>
            </button>
          );
        })}
      </div>
      <div className="mb-4 flex items-end gap-3">
        <label className="flex-1">
          <span className="label">Largeur (px)</span>
          <input className="field" type="number" min={50} max={5000} value={w} onChange={(e) => setW(Number(e.target.value))} />
        </label>
        <span className="pb-2.5 text-texte">×</span>
        <label className="flex-1">
          <span className="label">Hauteur (px)</span>
          <input className="field" type="number" min={50} max={5000} value={h} onChange={(e) => setH(Number(e.target.value))} />
        </label>
      </div>
      <label className="mb-5 flex items-center gap-2 text-[14px]">
        <input type="checkbox" checked={scale} onChange={(e) => setScale(e.target.checked)} className="h-4 w-4 accent-violet" />
        Adapter le contenu au nouveau format
      </label>
      <button
        type="button"
        className="btn w-full"
        disabled={!ok || busy}
        onClick={async () => {
          setBusy(true);
          await engine.resize(Math.round(w), Math.round(h), scale);
          setBusy(false);
          onClose();
        }}
      >
        {busy && <Spinner className="h-4 w-4" />}
        Redimensionner
      </button>
    </Modal>
  );
}
