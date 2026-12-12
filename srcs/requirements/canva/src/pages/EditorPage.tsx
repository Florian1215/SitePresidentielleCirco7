import { useCallback, useEffect, useRef, useState, useSyncExternalStore } from 'react';
import { Link, useNavigate, useParams } from 'react-router';
import { LoginDialog } from '../components/Account';
import { Icon, Spinner } from '../components/ui';
import { Engine } from '../editor/engine';
import { ContextMenu } from '../editor/ContextMenu';
import { ExportDialog } from '../editor/ExportDialog';
import { PagesBar } from '../editor/PagesBar';
import { Panel, RAIL } from '../editor/Panels';
import type { Tool } from '../editor/Panels';
import { ResizeDialog } from '../editor/ResizeDialog';
import { ShareDialog } from '../editor/ShareDialog';
import { ALL_TEXT_PRESETS, presetProps } from '../editor/text-presets';
import { LayersPanel } from '../editor/LayersPanel';
import { PropertiesPanel, Toolbar } from '../editor/Toolbar';
import { TopBar } from '../editor/TopBar';
import type { SaveState } from '../editor/TopBar';
import { DRAG_TYPE, EngineContext } from '../editor/useEngine';
import type { DragPayload } from '../editor/useEngine';
import type { ShapeKind } from '../editor/shapes';
import { apiErrorMessage } from '../lib/api';
import { useAuth } from '../lib/auth';
import { designs, isLocalId, uploads } from '../lib/designs';
import type { Design } from '../lib/designs';
import { designsChanged, uploadsChanged } from '../lib/queries';

export default function EditorPage() {
  const { id = '' } = useParams();
  const auth = useAuth();
  const [design, setDesign] = useState<Design | null>(null);
  const [error, setError] = useState<{ status?: number; message: string } | null>(null);
  const [login, setLogin] = useState(false);

  useEffect(() => {
    let alive = true;
    setDesign(null);
    setError(null);
    designs
      .get(id)
      .then((d) => alive && setDesign(d))
      .catch((err) => alive && setError({ status: (err as { status?: number }).status, message: apiErrorMessage(err) }));
    return () => {
      alive = false;
    };
  }, [id, auth.user?.id]);

  if (design) return <Editor key={design.id} design={design} />;
  return (
    <div className="grid h-full place-items-center bg-espace p-6 text-center">
      {error ? (
        <div className="max-w-[420px] rounded-2xl bg-white p-8 shadow-lg">
          <h1 className="mt-0 text-[22px] font-extrabold text-violet">
            {error.status === 401 || error.status === 403
              ? 'Connexion nécessaire'
              : error.status === 404
                ? 'Design introuvable'
                : 'Oups…'}
          </h1>
          <p className="text-[14px] text-texte">
            {error.status === 401 || error.status === 403
              ? 'Ce design est enregistré sur un compte : connectez-vous pour l’ouvrir.'
              : error.status === 404
                ? 'Il a peut-être été supprimé, ou il appartient à un autre compte.'
                : error.message}
          </p>
          <div className="flex justify-center gap-2">
            <Link to="/" className="btn btn-ghost no-underline">
              Accueil
            </Link>
            {(error.status === 401 || error.status === 403) && (
              <button type="button" className="btn" onClick={() => setLogin(true)}>
                Se connecter
              </button>
            )}
          </div>
          {login && <LoginDialog onClose={() => setLogin(false)} />}
        </div>
      ) : (
        <p className="flex items-center gap-2 text-texte">
          <Spinner /> Ouverture du design…
        </p>
      )}
    </div>
  );
}

const typing = (el: EventTarget | null) =>
  el instanceof HTMLElement && (el.isContentEditable || ['INPUT', 'TEXTAREA', 'SELECT'].includes(el.tagName));

function Editor({ design }: { design: Design }) {
  const navigate = useNavigate();
  const auth = useAuth();
  const host = useRef<HTMLDivElement>(null);
  const mount = useRef<HTMLDivElement>(null);
  const [engine, setEngine] = useState<Engine | null>(null);
  const [title, setTitle] = useState(design.title);
  const [save, setSave] = useState<SaveState>('saved');
  const [tool, setTool] = useState<Tool | null>('templates');
  const [dialog, setDialog] = useState<'export' | 'resize' | 'share' | null>(null);
  const [login, setLogin] = useState(false);
  /** Design partagé en lecture : rien n'est enregistré, on peut le dupliquer pour le modifier. */
  const role = design.role ?? 'owner';
  const readOnly = role === 'view';
  const [menu, setMenu] = useState<{ x: number; y: number } | null>(null);
  const [panning, setPanning] = useState(false);
  const [dropping, setDropping] = useState(false);
  const [notice, setNotice] = useState('');

  // ----- Moteur -----
  useEffect(() => {
    // Canevas créé ici plutôt que par React : Fabric l'enveloppe dans ses propres éléments
    const el = document.createElement('canvas');
    const box = mount.current!;
    box.appendChild(el);
    const e = new Engine(el, host.current!, design);
    let alive = true;
    void e.init().then(() => alive && setEngine(e));
    return () => {
      alive = false;
      // Quitter l'éditeur : on enregistre ce qui ne l'est pas encore, avant de défaire le canevas
      if (timer.current) flush.current();
      e.dispose();
      box.replaceChildren();
    };
  }, [design]);

  useEffect(() => {
    document.title = `${title} — Créateur de visuels`;
  }, [title]);

  // Sur petit écran, le panneau ne s'ouvre pas tout seul (il cacherait la page)
  useEffect(() => {
    if (window.innerWidth < 1024) setTool(null);
  }, []);

  // ----- Enregistrement automatique -----
  /** Enregistrement prévu (0 : rien en attente). */
  const timer = useRef(0);
  const titleRef = useRef(title);
  titleRef.current = title;
  const saving = useRef<Promise<void> | null>(null);
  const pending = useRef(false);

  const saveNow = useCallback(async () => {
    if (!engine || readOnly || engine.isDisposed) return;
    window.clearTimeout(timer.current);
    timer.current = 0;
    if (saving.current) {
      pending.current = true;
      return;
    }
    setSave('saving');
    // Contenu lu tout de suite (le canevas peut être défait pendant l'enregistrement, en quittant l'éditeur)
    const content = { title: titleRef.current.trim() || 'Design sans titre', width: engine.width, height: engine.height, data: engine.getData() };
    const run = (async () => {
      try {
        const thumbnail = await engine.designThumbnail(content.data);
        await designs.save(design.id, { ...content, thumbnail });
        setSave('saved');
        void designsChanged();
      } catch (err) {
        setSave('error');
        setNotice(apiErrorMessage(err));
      }
    })();
    saving.current = run;
    await run;
    saving.current = null;
    if (pending.current) {
      pending.current = false;
      void saveNow();
    }
  }, [engine, design.id, readOnly]);

  const scheduleSave = useCallback(() => {
    if (readOnly) return;
    setSave('dirty');
    window.clearTimeout(timer.current);
    timer.current = window.setTimeout(() => void saveNow(), 1500);
  }, [saveNow, readOnly]);

  useEffect(() => engine?.onChange(scheduleSave), [engine, scheduleSave]);

  useEffect(() => {
    const warn = (e: BeforeUnloadEvent) => {
      if (save === 'dirty' || save === 'saving') e.preventDefault();
    };
    window.addEventListener('beforeunload', warn);
    return () => window.removeEventListener('beforeunload', warn);
  }, [save]);

  const flush = useRef<() => void>(() => {});
  flush.current = () => void saveNow();

  useEffect(() => {
    if (!notice) return;
    const t = window.setTimeout(() => setNotice(''), 4000);
    return () => window.clearTimeout(t);
  }, [notice]);

  // ----- Images envoyées (glisser-déposer, coller, bouton) -----
  const addFiles = useCallback(
    async (files: File[], at?: { x: number; y: number }) => {
      if (!engine) return;
      const images = files.filter((f) => f.type.startsWith('image/'));
      if (!images.length) return;
      setNotice('Import de l’image…');
      try {
        for (const [i, f] of images.entries()) {
          const up = await uploads.add(f, f.name);
          const p = at ? engine.toScene(at.x + i * 20, at.y + i * 20) : undefined;
          await engine.addImage(up.url, p);
        }
        void uploadsChanged();
        setNotice('');
      } catch (err) {
        setNotice(apiErrorMessage(err));
      }
    },
    [engine],
  );

  // ----- Raccourcis clavier -----
  useEffect(() => {
    if (!engine || readOnly) return;
    const onKey = (e: KeyboardEvent) => {
      if (typing(e.target)) return;
      const mod = e.metaKey || e.ctrlKey;
      const k = e.key.toLowerCase();
      if (engine.marquee && !mod) {
        if (e.key === 'Escape') {
          if (engine.hasMarquee()) engine.clearMarquee();
          else setTool(null);
          e.preventDefault();
          return;
        }
        if ((e.key === 'Delete' || e.key === 'Backspace') && engine.hasMarquee()) {
          engine.eraseMarquee(false);
          e.preventDefault();
          return;
        }
      }
      if (engine.pen) {
        if (e.key === 'Escape') engine.setPen(false);
        else if (e.key === 'Enter') engine.finishPen(false);
        else if (e.key === 'Backspace' || e.key === 'Delete') {
          engine.pen.pts.pop();
          engine.canvas.requestRenderAll();
        }
        e.preventDefault();
        return;
      }
      if (e.key === ' ' && !e.repeat) {
        setPanning(true);
        e.preventDefault();
        return;
      }
      if (mod && k === 'z') {
        e.preventDefault();
        void (e.shiftKey ? engine.redo() : engine.undo());
      } else if (mod && k === 'y') {
        e.preventDefault();
        void engine.redo();
      } else if (mod && k === 'd') {
        e.preventDefault();
        void engine.duplicate();
      } else if (mod && k === 'a') {
        e.preventDefault();
        engine.selectAll();
      } else if (mod && k === 'g') {
        e.preventDefault();
        if (e.shiftKey) engine.ungroup();
        else engine.group();
      } else if (mod && k === 's') {
        e.preventDefault();
        void saveNow();
      } else if (mod && (k === '=' || k === '+')) {
        e.preventDefault();
        engine.setZoom(engine.zoom * 1.2);
      } else if (mod && k === '-') {
        e.preventDefault();
        engine.setZoom(engine.zoom / 1.2);
      } else if (mod && k === '0') {
        e.preventDefault();
        engine.fit();
      } else if (mod && k === ']') {
        e.preventDefault();
        engine.order(e.altKey ? 'front' : 'forward');
      } else if (mod && k === '[') {
        e.preventDefault();
        engine.order(e.altKey ? 'back' : 'backward');
      } else if (mod && k === 'l') {
        e.preventDefault();
        engine.toggleLock();
      } else if (e.key === 'Delete' || e.key === 'Backspace') {
        if (engine.selected().length) {
          e.preventDefault();
          engine.remove();
        }
      } else if (e.key === 'Escape') {
        if (engine.drawing) engine.setDrawing(false);
        engine.deselect();
        setMenu(null);
      } else if (e.key.startsWith('Arrow') && engine.selected().length) {
        e.preventDefault();
        const step = e.shiftKey ? 10 : 1;
        engine.nudge(
          k === 'arrowleft' ? -step : k === 'arrowright' ? step : 0,
          k === 'arrowup' ? -step : k === 'arrowdown' ? step : 0,
        );
      } else if (!mod && k === 'p' && !e.altKey) {
        engine.setPen(true);
      } else if (!mod && k === 't' && !e.altKey) {
        void engine.addText(presetProps(ALL_TEXT_PRESETS.body));
      }
    };
    const onKeyUp = (e: KeyboardEvent) => e.key === ' ' && setPanning(false);
    // Copier / couper / coller : le presse-papiers de l'éditeur, ou une image / un texte venant d'ailleurs
    const MARK = '⁣lfi-canva';
    const onCopy = (e: ClipboardEvent) => {
      if (typing(e.target) || !engine.selected().length) return;
      e.preventDefault();
      if (e.type === 'cut') engine.cut();
      else engine.copy();
      e.clipboardData?.setData('text/plain', MARK);
    };
    const onPaste = (e: ClipboardEvent) => {
      if (typing(e.target)) return;
      const files = [...(e.clipboardData?.files ?? [])];
      const text = e.clipboardData?.getData('text/plain') ?? '';
      e.preventDefault();
      if (files.length) void addFiles(files);
      else if (text && text !== MARK) void engine.addText({ ...presetProps(ALL_TEXT_PRESETS.body), text });
      else void engine.paste();
    };
    window.addEventListener('keydown', onKey);
    window.addEventListener('keyup', onKeyUp);
    document.addEventListener('copy', onCopy);
    document.addEventListener('cut', onCopy);
    document.addEventListener('paste', onPaste);
    return () => {
      window.removeEventListener('keydown', onKey);
      window.removeEventListener('keyup', onKeyUp);
      document.removeEventListener('copy', onCopy);
      document.removeEventListener('cut', onCopy);
      document.removeEventListener('paste', onPaste);
    };
  }, [engine, saveNow, addFiles, readOnly]);

  // ----- Glisser-déposer (fichiers, éléments des panneaux) -----
  const onDrop = async (e: React.DragEvent) => {
    e.preventDefault();
    setDropping(false);
    if (!engine) return;
    const at = engine.toScene(e.clientX, e.clientY);
    const raw = e.dataTransfer.getData(DRAG_TYPE);
    if (raw) {
      const p = JSON.parse(raw) as DragPayload;
      if (p.type === 'image') await engine.addImage(p.src, at);
      else if (p.type === 'shape') engine.addShape(p.shape as ShapeKind, undefined, at);
      else if (p.type === 'text') await engine.addText(presetProps(ALL_TEXT_PRESETS[p.preset]), at);
      return;
    }
    await addFiles([...e.dataTransfer.files], { x: e.clientX, y: e.clientY });
  };

  // ----- Déplacement de la vue à la souris (barre d'espace + glisser) -----
  const drag = useRef<{ x: number; y: number } | null>(null);

  const moveToAccount = async () => {
    try {
      await saveNow();
      const created = await designs.moveToAccount(design.id);
      await designsChanged();
      navigate(`/design/${created.id}`, { replace: true });
    } catch (err) {
      setNotice(apiErrorMessage(err));
    }
  };

  const duplicate = async () => {
    try {
      const copy = await designs.duplicate(design.id);
      await designsChanged();
      navigate(`/design/${copy}`);
    } catch (err) {
      setNotice(apiErrorMessage(err));
    }
  };

  // Redessin à chaque changement du moteur (position de l'ombre de la page, mode dessin…)
  useSyncExternalStore(
    useCallback((fn: () => void) => engine?.subscribe(fn) ?? (() => {}), [engine]),
    () => engine?.version ?? 0,
  );
  const page = engine?.pageRect();

  return (
    <div className="flex h-dvh flex-col overflow-hidden bg-espace text-noir">
      <EngineContext.Provider value={engine}>
        {engine && (
          <TopBar
            title={title}
            onTitle={(t) => {
              setTitle(t);
              scheduleSave();
            }}
            save={save}
            local={isLocalId(design.id)}
            readOnly={readOnly}
            onSaveToAccount={auth.isLoggedIn && isLocalId(design.id) ? moveToAccount : undefined}
            onDuplicate={() => void duplicate()}
            onShare={() => setDialog('share')}
            onExport={() => setDialog('export')}
          />
        )}
        <div className="relative flex min-h-0 flex-1 flex-col-reverse lg:flex-row">
          {/* Outils (colonne d'icônes ; en bas sur téléphone) ; pas en lecture seule */}
          {!readOnly && (
            <nav
              aria-label="Outils"
              className="scroll-thin z-30 flex shrink-0 gap-0.5 overflow-x-auto border-t border-gris bg-white p-1 lg:w-[76px] lg:flex-col lg:overflow-y-auto lg:border-t-0 lg:border-r lg:p-1.5"
            >
              {RAIL.map((t) => (
                <button
                  key={t.key}
                  type="button"
                  onClick={() => setTool((cur) => (cur === t.key ? null : t.key))}
                  aria-pressed={tool === t.key}
                  className={`flex min-w-[62px] flex-1 flex-col items-center gap-1 rounded-xl border-0 px-1 py-2 text-center text-[10.5px] leading-tight font-bold transition-colors lg:flex-none ${tool === t.key ? 'bg-lavande text-violet' : 'bg-transparent text-texte hover:bg-gris-clair hover:text-violet'}`}
                >
                  <Icon name={t.icon} className="h-[22px] w-[22px]" />
                  {t.label}
                </button>
              ))}
            </nav>
          )}

          {/* Panneau de l'outil */}
          {tool && engine && !readOnly && (
            <aside
              aria-label={RAIL.find((t) => t.key === tool)?.label}
              className="scroll-thin absolute inset-x-0 bottom-[60px] z-20 max-h-[55%] overflow-y-auto rounded-t-2xl border-t border-gris bg-white p-4 shadow-[0_-10px_30px_rgba(0,0,0,.12)] lg:static lg:max-h-none lg:w-[300px] lg:shrink-0 lg:rounded-none lg:border-t-0 lg:border-r lg:shadow-none"
            >
              <div className="mb-1 flex justify-end lg:hidden">
                <button type="button" className="tool-btn" aria-label="Fermer le panneau" onClick={() => setTool(null)}>
                  <Icon name="close" />
                </button>
              </div>
              <Panel tool={tool} onFiles={(f) => void addFiles(f)} />
            </aside>
          )}

          <div className="flex min-h-0 min-w-0 flex-1 flex-col">
            {engine && !readOnly && <Toolbar onResize={() => setDialog('resize')} />}

            {/* Espace de travail */}
            <div
              ref={host}
              className={`relative min-h-0 flex-1 overflow-hidden ${dropping ? 'outline-3 outline-offset-[-6px] outline-violet-vif outline-dashed' : ''}`}
              onDragOver={(e) => {
                e.preventDefault();
                setDropping(true);
              }}
              onDragLeave={() => setDropping(false)}
              onDrop={(e) => void onDrop(e)}
              onContextMenu={(e) => {
                e.preventDefault();
                const r = host.current!.getBoundingClientRect();
                setMenu({ x: e.clientX - r.left, y: e.clientY - r.top });
              }}
              onPointerDown={() => setMenu(null)}
            >
              {/* Ombre de la page, derrière le canevas (transparent autour de la page) */}
              {page && (
                <div
                  aria-hidden="true"
                  className="pointer-events-none absolute bg-white shadow-[0_8px_40px_rgba(33,35,32,.18)]"
                  style={{ left: page.left, top: page.top, width: page.width, height: page.height }}
                />
              )}
              <div ref={mount} className="absolute inset-0" />
              {/* Lecture seule : la page se regarde, elle ne se modifie pas */}
              {readOnly && <div className="absolute inset-0 z-10" aria-hidden="true" />}
              {!engine && (
                <div className="absolute inset-0 grid place-items-center text-texte">
                  <Spinner className="h-7 w-7" />
                </div>
              )}
              {panning && (
                <div
                  className="absolute inset-0 z-10 cursor-grab active:cursor-grabbing"
                  onPointerDown={(e) => {
                    drag.current = { x: e.clientX, y: e.clientY };
                    e.currentTarget.setPointerCapture(e.pointerId);
                  }}
                  onPointerMove={(e) => {
                    if (!drag.current || !engine) return;
                    engine.panBy(drag.current.x - e.clientX, drag.current.y - e.clientY);
                    drag.current = { x: e.clientX, y: e.clientY };
                  }}
                  onPointerUp={() => {
                    drag.current = null;
                  }}
                />
              )}
              {menu && engine && <ContextMenu at={menu} onClose={() => setMenu(null)} />}
              {notice && (
                <p
                  role="status"
                  className="absolute top-3 left-1/2 z-20 m-0 -translate-x-1/2 rounded-full bg-noir px-4 py-2 text-[13px] font-medium text-white shadow-lg"
                >
                  {notice}
                </p>
              )}
              {engine?.pen && (
                <p className="absolute top-3 left-3 z-20 m-0 rounded-full bg-violet px-4 py-2 text-[13px] font-bold text-white shadow-lg">
                  Stylo plume — cliquez le 1er point pour fermer · Entrée pour finir · Échap pour annuler
                </p>
              )}
              {engine?.drawing && (
                <p className="absolute top-3 left-3 z-20 m-0 rounded-full bg-violet px-4 py-2 text-[13px] font-bold text-white shadow-lg">
                  {engine.erasing ? 'Gomme' : 'Mode dessin'} — Échap pour arrêter
                </p>
              )}
            </div>

            {engine && <PagesBar />}
          </div>

          {/* Colonne de droite (comme dans Photoshop) : propriétés du calque, puis les calques */}
          {engine && !readOnly && (
            <aside aria-label="Propriétés et calques" className="hidden w-[288px] shrink-0 flex-col border-l border-gris bg-white lg:flex">
              <div className="flex min-h-0 flex-[1.25] flex-col">
                <PropertiesPanel onResize={() => setDialog('resize')} />
              </div>
              <div className="flex min-h-[200px] flex-1 flex-col border-t-2 border-gris">
                <LayersPanel onFiles={(f) => void addFiles(f)} />
              </div>
            </aside>
          )}
        </div>

        {engine && dialog === 'export' && <ExportDialog title={title} onClose={() => setDialog(null)} />}
        {engine && dialog === 'resize' && <ResizeDialog onClose={() => setDialog(null)} />}
        {dialog === 'share' && (
          <ShareDialog
            designId={design.id}
            role={role}
            ownerName={design.owner_name}
            local={isLocalId(design.id)}
            loggedIn={auth.isLoggedIn}
            onSaveToAccount={() => void moveToAccount()}
            onLogin={() => setLogin(true)}
            onClose={() => setDialog(null)}
          />
        )}
        {login && <LoginDialog onClose={() => setLogin(false)} />}
      </EngineContext.Provider>
    </div>
  );
}
