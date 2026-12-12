import { useState } from 'react';
import { Icon, Modal, Segmented, Spinner } from '../components/ui';
import { FORMATS } from '../lib/formats';
import { exportDesign, sharePage } from './export';
import type { ExportType } from './export';
import { useEngine } from './useEngine';

const TYPES: { value: ExportType; label: string }[] = [
  { value: 'png', label: 'PNG' },
  { value: 'jpg', label: 'JPEG' },
  { value: 'pdf', label: 'PDF' },
  { value: 'svg', label: 'SVG' },
];

export function ExportDialog({ title, onClose }: { title: string; onClose: () => void }) {
  const engine = useEngine();
  const print = FORMATS.find((f) => f.width === engine.width && f.height === engine.height)?.printScale;
  const [type, setType] = useState<ExportType>(print ? 'pdf' : 'png');
  const [scale, setScale] = useState(print ?? 1);
  const [which, setWhich] = useState<'all' | 'current'>(engine.pages.length > 1 ? 'all' : 'current');
  const [quality, setQuality] = useState(0.9);
  const [busy, setBusy] = useState<'download' | 'share' | null>(null);
  const [error, setError] = useState('');
  const canShare = typeof navigator !== 'undefined' && !!navigator.canShare?.({ files: [new File([''], 'a.png', { type: 'image/png' })] });

  const run = async () => {
    setBusy('download');
    setError('');
    try {
      const pages = which === 'all' ? engine.pages.map((_, i) => i) : [engine.current];
      // Le fond est exporté tel quel : transparent seulement si le design a un fond transparent
      await exportDesign(engine, { type, scale, pages, quality, title });
      onClose();
    } catch {
      setError('Le fichier n’a pas pu être créé. Une image du design est peut-être inaccessible.');
    } finally {
      setBusy(null);
    }
  };

  return (
    <Modal title="Télécharger" onClose={onClose}>
      <div className="space-y-5">
        <div>
          <span className="label">Type de fichier</span>
          <Segmented label="Type de fichier" value={type} onChange={setType} options={TYPES.map((t) => ({ value: t.value, label: t.label }))} />
        </div>
        {type !== 'svg' && (
          <div>
            <span className="label">Taille</span>
            <Segmented
              label="Taille"
              value={String(scale)}
              onChange={(v) => setScale(Number(v))}
              options={[1, 2, 3].map((s) => ({ value: String(s), label: `×${s}`, title: `${engine.width * s} × ${engine.height * s} px` }))}
            />
            <p className="mt-1.5 mb-0 text-[12px] text-texte">
              {engine.width * scale} × {engine.height * scale} px{print && scale >= print ? ' · qualité impression (300 dpi)' : ''}
            </p>
          </div>
        )}
        {engine.pages.length > 1 && (
          <div>
            <span className="label">Pages</span>
            <Segmented
              label="Pages"
              value={which}
              onChange={setWhich}
              options={[
                { value: 'all', label: `Toutes (${engine.pages.length})` },
                { value: 'current', label: `Page ${engine.current + 1}` },
              ]}
            />
          </div>
        )}
        {type === 'jpg' && (
          <label className="block text-[13px] font-bold text-texte">
            Qualité : {Math.round(quality * 100)} %
            <input type="range" className="w-full" min={0.5} max={1} step={0.05} value={quality} onChange={(e) => setQuality(Number(e.target.value))} />
          </label>
        )}
        {error && <p className="m-0 rounded-lg bg-rose px-3 py-2 text-[13px] text-rouge-dark">{error}</p>}
        <div className="flex gap-2">
          {canShare && (
            <button
              type="button"
              className="btn btn-ghost flex-1"
              disabled={!!busy}
              onClick={async () => {
                setBusy('share');
                try {
                  await sharePage(engine, title);
                } catch (err) {
                  if ((err as Error).name !== 'AbortError') setError('Le partage n’a pas marché : téléchargez le fichier.');
                } finally {
                  setBusy(null);
                }
              }}
            >
              {busy === 'share' ? <Spinner className="h-4 w-4" /> : <Icon name="share" className="h-4 w-4" />}
              Partager
            </button>
          )}
          <button type="button" className="btn flex-1" disabled={!!busy} onClick={() => void run()}>
            {busy === 'download' ? <Spinner className="h-4 w-4" /> : <Icon name="download" className="h-4 w-4" />}
            Télécharger
          </button>
        </div>
      </div>
    </Modal>
  );
}
