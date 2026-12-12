import { useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import { Icon, Popover, Spinner } from '../components/ui';
import type { Engine } from './engine';
import { useEngine } from './useEngine';

/** Bas de l'éditeur : diaporama, pages (miniatures, ajout, copie, ordre, suppression) et zoom. */
export function PagesBar() {
  const engine = useEngine();
  const pct = Math.round(engine.zoom * 100);
  const [show, setShow] = useState<number | null>(null);
  return (
    <div className="flex h-[76px] shrink-0 items-center gap-2 border-t border-gris bg-white px-2">
      <button
        type="button"
        onClick={() => setShow(engine.current)}
        className="grid h-[52px] w-[52px] shrink-0 place-items-center rounded-md border-0 bg-violet text-white hover:bg-violet-vif"
        title="Diaporama (en grand)"
        aria-label="Lancer le diaporama"
      >
        <Icon name="play" className="h-6 w-6" />
      </button>
      {show !== null && <Slideshow engine={engine} start={show} onClose={() => setShow(null)} />}
      <div className="scroll-thin flex min-w-0 flex-1 items-center gap-2 overflow-x-auto py-2">
        {engine.pages.map((p, i) => {
          const thumb = engine.thumbs.get(p.id);
          const on = i === engine.current;
          const ratio = engine.width / engine.height;
          return (
            <div key={p.id} className="group relative shrink-0">
              <button
                type="button"
                onClick={() => void engine.goToPage(i)}
                aria-current={on ? 'page' : undefined}
                title={`Page ${i + 1}`}
                className={`relative block h-[52px] overflow-hidden rounded-md border-2 bg-gris-clair p-0 ${on ? 'border-violet-vif' : 'border-gris hover:border-gris-moyen'}`}
                style={{ width: Math.max(30, Math.min(110, 52 * ratio)) }}
              >
                {thumb && <img src={thumb} alt="" className="h-full w-full object-cover" />}
                <span className="absolute bottom-0.5 left-0.5 rounded bg-noir/70 px-1 text-[10px] font-bold text-white">{i + 1}</span>
              </button>
              <Popover
                label={`Actions de la page ${i + 1}`}
                className="absolute top-0.5 right-0.5 hidden h-5 w-5 place-items-center rounded bg-white/90 p-0 text-noir shadow group-hover:grid aria-expanded:grid"
                panelClassName="w-[210px] p-1.5"
                button={<Icon name="more" className="h-4 w-4" />}
              >
                {(close) => (
                  <div className="flex flex-col text-[14px]">
                    {[
                      { label: 'Dupliquer la page', icon: 'copy' as const, run: () => engine.duplicatePage(i) },
                      { label: 'Déplacer à gauche', icon: 'arrowLeft' as const, run: () => engine.movePage(i, i - 1), off: i === 0 },
                      { label: 'Déplacer à droite', icon: 'arrowRight' as const, run: () => engine.movePage(i, i + 1), off: i === engine.pages.length - 1 },
                      { label: 'Supprimer la page', icon: 'trash' as const, run: () => engine.deletePage(i), off: engine.pages.length < 2, danger: true },
                    ].map((a) => (
                      <button
                        key={a.label}
                        type="button"
                        disabled={a.off}
                        className={`flex items-center gap-2 rounded-lg border-0 bg-transparent px-2.5 py-2 text-left font-medium disabled:opacity-40 ${a.danger ? 'text-rouge hover:bg-rose' : 'text-noir hover:bg-gris-clair'}`}
                        onClick={() => {
                          close();
                          void a.run();
                        }}
                      >
                        <Icon name={a.icon} className="h-4 w-4" />
                        {a.label}
                      </button>
                    ))}
                  </div>
                )}
              </Popover>
            </div>
          );
        })}
        <button
          type="button"
          onClick={() => void engine.addPage()}
          className="grid h-[52px] w-[52px] shrink-0 place-items-center rounded-md border-2 border-dashed border-gris-moyen bg-transparent text-texte hover:border-violet hover:text-violet"
          title="Ajouter une page"
          aria-label="Ajouter une page"
        >
          <Icon name="plus" />
        </button>
      </div>

      <div className="flex shrink-0 items-center gap-1 border-l border-gris pl-2">
        <button type="button" className="tool-btn" onClick={() => engine.setZoom(engine.zoom / 1.25)} aria-label="Dézoomer" title="Dézoomer (Ctrl −)">
          <Icon name="zoomOut" className="h-[18px] w-[18px]" />
        </button>
        <input
          type="range"
          className="hidden w-24 md:block"
          min={5}
          max={400}
          value={Math.min(400, pct)}
          onChange={(e) => engine.setZoom(Number(e.target.value) / 100)}
          aria-label="Zoom"
        />
        <button type="button" className="tool-btn" onClick={() => engine.setZoom(engine.zoom * 1.25)} aria-label="Zoomer" title="Zoomer (Ctrl +)">
          <Icon name="zoomIn" className="h-[18px] w-[18px]" />
        </button>
        <span className="w-11 text-center text-[12px] font-bold text-texte tabular-nums">{pct} %</span>
        <button type="button" className="tool-btn" onClick={() => engine.fit()} aria-label="Ajuster à l’écran" title="Ajuster à l’écran (Ctrl 0)">
          <Icon name="fit" className="h-[18px] w-[18px]" />
        </button>
      </div>
    </div>
  );
}

/** Diaporama : les pages en grand, une à une (flèches ou clavier ← →, Échap pour quitter). */
function Slideshow({ engine, start, onClose }: { engine: Engine; start: number; onClose: () => void }) {
  const count = engine.pages.length;
  const [index, setIndex] = useState(start);
  const [slides, setSlides] = useState<Record<number, string>>({});
  const go = (d: number) => setIndex((i) => Math.min(count - 1, Math.max(0, i + d)));

  // Pages rendues à la taille de l'écran : la page affichée, puis ses voisines
  useEffect(() => {
    let alive = true;
    const side = Math.min(3000, Math.max(window.innerWidth, window.innerHeight) * (window.devicePixelRatio || 1));
    void (async () => {
      for (const i of [index, index + 1, index - 1]) {
        if (i < 0 || i >= count || slides[i]) continue;
        const url = await engine.slide(i, side);
        if (!alive) return;
        setSlides((s) => ({ ...s, [i]: url }));
      }
    })();
    return () => {
      alive = false;
    };
  }, [index, count, engine, slides]);

  // Clavier pris avant l'éditeur (les flèches ne déplacent pas la sélection)
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'ArrowRight' || e.key === ' ' || e.key === 'PageDown') go(1);
      else if (e.key === 'ArrowLeft' || e.key === 'PageUp') go(-1);
      else if (e.key === 'Escape') onClose();
      else return;
      e.preventDefault();
      e.stopPropagation();
    };
    window.addEventListener('keydown', onKey, true);
    document.documentElement.requestFullscreen?.().catch(() => {});
    return () => {
      window.removeEventListener('keydown', onKey, true);
      if (document.fullscreenElement) void document.exitFullscreen().catch(() => {});
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Sortie du plein écran (Échap du navigateur) : on quitte aussi le diaporama
  useEffect(() => {
    const onFs = () => !document.fullscreenElement && onClose();
    document.addEventListener('fullscreenchange', onFs);
    return () => document.removeEventListener('fullscreenchange', onFs);
  }, [onClose]);

  const arrow = 'absolute top-1/2 grid h-14 w-14 -translate-y-1/2 place-items-center rounded-full border-0 bg-white/10 text-white transition-colors hover:bg-white/25 disabled:opacity-0';
  return createPortal(
    <div role="dialog" aria-modal="true" aria-label="Diaporama" className="fixed inset-0 z-[2000] flex items-center justify-center bg-black select-none">
      {slides[index] ? (
        <img src={slides[index]} alt={`Page ${index + 1}`} className="max-h-[calc(100dvh-80px)] max-w-[calc(100vw-160px)] object-contain shadow-[0_20px_60px_rgba(0,0,0,.6)]" />
      ) : (
        <Spinner className="h-8 w-8 text-white" />
      )}
      <button type="button" className={`${arrow} left-5`} disabled={index === 0} onClick={() => go(-1)} aria-label="Page précédente">
        <Icon name="chevronLeft" className="h-7 w-7" />
      </button>
      <button type="button" className={`${arrow} right-5`} disabled={index === count - 1} onClick={() => go(1)} aria-label="Page suivante">
        <Icon name="chevronRight" className="h-7 w-7" />
      </button>
      <span className="absolute bottom-5 left-1/2 -translate-x-1/2 rounded-full bg-white/10 px-3 py-1 text-[13px] font-bold text-white tabular-nums">
        {index + 1} / {count}
      </span>
      <button type="button" className="absolute top-4 right-4 grid h-11 w-11 place-items-center rounded-full border-0 bg-white/10 text-white hover:bg-white/25" onClick={onClose} aria-label="Quitter le diaporama" title="Quitter (Échap)">
        <Icon name="close" className="h-6 w-6" />
      </button>
    </div>,
    document.body,
  );
}
