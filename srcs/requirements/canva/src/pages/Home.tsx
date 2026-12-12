import { useEffect, useRef, useState } from 'react';
import { Link, useNavigate } from 'react-router';
import { AccountButton, LoginDialog } from '../components/Account';
import { Icon, Modal, Popover, Spinner } from '../components/ui';
import { apiErrorMessage } from '../lib/api';
import { useAuth } from '../lib/auth';
import { designs, sharedPhotos } from '../lib/designs';
import type { DesignData, DesignSummary } from '../lib/designs';
import { FORMATS, formatName } from '../lib/formats';
import { designsChanged, sharedPhotosChanged, useDesigns, useLocalDesigns, useSharedPhotos } from '../lib/queries';
import { useTemplatePreview } from '../lib/template-previews';

/** Nouveau design (page blanche ou modèle), puis ouverture dans l'éditeur. */
async function createDesign(width: number, height: number, templateId?: string, title = 'Design sans titre') {
  const [engine, { TEMPLATES }] = await Promise.all([import('../editor/engine'), import('../editor/templates')]);
  let data: DesignData = { version: 1, pages: [engine.blankPage(width, height)] };
  let thumbnail: string | undefined;
  const t = TEMPLATES.find((x) => x.id === templateId);
  if (t) {
    const layout = t.build(width, height);
    const objs = await engine.buildTemplate(layout, width, height);
    data = { version: 1, pages: [{ id: crypto.randomUUID?.() ?? String(Date.now()), objects: objs.map((o) => o.toObject() as Record<string, unknown>) }] };
    thumbnail = await engine.templatePreview(layout, width, height, 480);
    title = t.name;
  }
  const created = await designs.create({ title, width, height, data, thumbnail });
  await designsChanged();
  return created.id;
}

const ago = new Intl.RelativeTimeFormat('fr', { numeric: 'auto' });
function relative(iso: string) {
  const s = (new Date(iso).getTime() - Date.now()) / 1000;
  const units: [Intl.RelativeTimeFormatUnit, number][] = [
    ['year', 31536000],
    ['month', 2592000],
    ['week', 604800],
    ['day', 86400],
    ['hour', 3600],
    ['minute', 60],
  ];
  for (const [u, sec] of units) if (Math.abs(s) >= sec) return ago.format(Math.round(s / sec), u);
  return 'à l’instant';
}

export default function Home() {
  const auth = useAuth();
  const navigate = useNavigate();
  const list = useDesigns();
  const local = useLocalDesigns(auth.isLoggedIn);
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState('');
  const [login, setLogin] = useState(false);
  const [custom, setCustom] = useState(false);
  const [search, setSearch] = useState('');

  useEffect(() => {
    document.title = 'Créateur de visuels — Insoumis·es de la 7e circo';
  }, []);

  const start = async (key: string, width: number, height: number, template?: string) => {
    setBusy(key);
    setError('');
    try {
      navigate(`/design/${await createDesign(width, height, template)}`);
    } catch (err) {
      setError(apiErrorMessage(err));
      setBusy(null);
    }
  };

  const shown = (list.data ?? []).filter((d) => d.title.toLowerCase().includes(search.trim().toLowerCase()));

  return (
    <div className="min-h-full bg-creme">
      <header className="sticky top-0 z-20 bg-[linear-gradient(90deg,var(--color-violet),var(--color-violet-vif))] text-white shadow-md">
        <div className="mx-auto flex h-16 max-w-[1240px] items-center gap-3 px-4 sm:px-6">
          <img src="/site/brand/circo7-rounded-192.webp" alt="" className="h-10 w-10 rounded-full" />
          <div className="min-w-0 flex-1 leading-tight">
            <strong className="block truncate font-titre text-[20px] tracking-wide uppercase">Créateur de visuels</strong>
            <span className="block truncate text-[12px] text-white/80">Insoumis·es de la 7e circonscription</span>
          </div>
          <AccountButton />
        </div>
      </header>

      <main className="mx-auto max-w-[1240px] px-4 pb-20 sm:px-6">
        <section className="py-10 text-center">
          <h1 className="m-0 font-titre text-[clamp(34px,5vw,56px)] leading-[1.05] text-violet uppercase">Créez vos visuels de campagne</h1>
        </section>

        {error && (
          <p role="alert" className="mx-auto mb-6 max-w-[620px] rounded-lg bg-rose px-4 py-3 text-center text-[14px] font-medium text-rouge-dark">
            {error}
          </p>
        )}

        {!auth.isLoggedIn && (
          <div className="mb-8 flex flex-col items-center justify-between gap-3 rounded-2xl bg-lavande px-5 py-4 text-[14px] text-violet-dark sm:flex-row">
            <span className="flex items-center gap-2.5">
              <Icon name="device" className="h-5 w-5 shrink-0" />
              Sans connexion, vos designs sont gardés dans ce navigateur. Connectez-vous pour les retrouver partout.
            </span>
            <button type="button" className="btn btn-sm shrink-0" onClick={() => setLogin(true)}>
              Se connecter
            </button>
          </div>
        )}
        {auth.isLoggedIn && !!local.data?.length && <ImportLocal count={local.data.length} ids={local.data.map((d) => d.id)} />}

        {/* Formats */}
        <section aria-labelledby="formats" className="mb-12">
          <h2 id="formats" className="mb-4 text-[20px] font-extrabold text-noir">
            Commencer avec un format
          </h2>
          <div className="scroll-thin -mx-4 flex gap-3 overflow-x-auto px-4 pb-3 sm:mx-0 sm:grid sm:grid-cols-[repeat(auto-fill,minmax(150px,1fr))] sm:overflow-visible sm:px-0">
            {FORMATS.map((f) => (
              <button
                key={f.id}
                type="button"
                disabled={!!busy}
                onClick={() => start(f.id, f.width, f.height)}
                className="group flex w-[150px] shrink-0 flex-col items-center gap-2 rounded-2xl border-2 border-transparent bg-white px-3 pt-5 pb-3 text-center shadow-[0_4px_18px_rgba(33,35,32,.06)] transition hover:-translate-y-0.5 hover:border-violet sm:w-auto"
              >
                <span className="grid h-[72px] place-items-center">
                  <span
                    className="block rounded-[4px] border-2 border-violet bg-lavande/60 transition-colors group-hover:bg-violet"
                    style={{ width: 64 * Math.min(1, f.width / f.height), height: 64 * Math.min(1, f.height / f.width) }}
                  />
                </span>
                <span className="text-[13px] font-bold text-noir">{busy === f.id ? <Spinner className="mx-auto h-4 w-4" /> : f.name}</span>
                <span className="-mt-1.5 text-[11px] text-texte">
                  {f.width} × {f.height} px
                </span>
              </button>
            ))}
            <button
              type="button"
              onClick={() => setCustom(true)}
              className="flex w-[150px] shrink-0 flex-col items-center justify-center gap-2 rounded-2xl border-2 border-dashed border-gris-moyen bg-transparent px-3 py-4 text-center text-texte hover:border-violet hover:text-violet sm:w-auto"
            >
              <Icon name="resize" className="h-8 w-8" />
              <span className="text-[13px] font-bold">Taille personnalisée</span>
            </button>
          </div>
        </section>

        {/* Designs */}
        <section aria-labelledby="recents" className="mb-12">
          <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
            <h2 id="recents" className="m-0 text-[20px] font-extrabold text-noir">
              {auth.isLoggedIn ? 'Mes designs' : 'Designs de ce navigateur'}
            </h2>
            {(list.data?.length ?? 0) > 4 && (
              <label className="relative">
                <Icon name="search" className="pointer-events-none absolute top-1/2 left-3 h-4 w-4 -translate-y-1/2 text-texte" />
                <input className="field w-[240px] pl-9" placeholder="Rechercher…" value={search} onChange={(e) => setSearch(e.target.value)} aria-label="Rechercher un design" />
              </label>
            )}
          </div>
          {list.isLoading ? (
            <p className="flex items-center gap-2 text-texte">
              <Spinner /> Chargement…
            </p>
          ) : list.isError ? (
            <p className="text-rouge">{apiErrorMessage(list.error)}</p>
          ) : !shown.length ? (
            <div className="rounded-2xl border-2 border-dashed border-gris px-6 py-12 text-center text-texte">
              {search ? 'Aucun design ne correspond.' : 'Vos designs apparaîtront ici. Choisissez un format ou un modèle pour commencer !'}
            </div>
          ) : (
            <div className="grid grid-cols-[repeat(auto-fill,minmax(200px,1fr))] gap-5">
              {shown.map((d) => (
                <DesignCard key={d.id} design={d} />
              ))}
            </div>
          )}
        </section>

        {/* Modèles, chacun dans son format */}
        <TemplatesRow busy={busy} onPick={(t) => start(`t-${t.id}`, t.width, t.height, t.id)} />

        {/* Photos pour tout le monde (onglet « Médias » de l'éditeur), importées par les admins */}
        {auth.user?.is_admin && <SharedPhotosAdmin />}
      </main>

      {login && <LoginDialog onClose={() => setLogin(false)} />}
      {custom && <CustomSize onClose={() => setCustom(false)} onCreate={(w, h) => start('custom', w, h)} />}
    </div>
  );
}

interface TemplateEntry {
  id: string;
  name: string;
  format: string;
  width: number;
  height: number;
}

function TemplatesRow({ busy, onPick }: { busy: string | null; onPick: (t: TemplateEntry) => void }) {
  const [list, setList] = useState<TemplateEntry[]>([]);
  useEffect(() => {
    void import('../editor/templates').then((m) =>
      setList(
        m.TEMPLATES.map((t) => {
          const f = FORMATS.find((x) => x.id === t.format) ?? FORMATS[0];
          return { id: t.id, name: t.name, format: f.name, width: f.width, height: f.height };
        }),
      ),
    );
  }, []);
  return (
    <section aria-labelledby="modeles" className="mb-12">
      <h2 id="modeles" className="mb-1 text-[20px] font-extrabold text-noir">
        Partir d’un modèle
      </h2>
      <p className="mt-0 mb-4 text-[14px] text-texte">Chaque modèle s’adapte aussi aux autres formats dans l’éditeur.</p>
      <div className="scroll-thin -mx-4 flex items-end gap-4 overflow-x-auto px-4 pb-3">
        {list.map((t) => (
          <TemplateCard key={t.id} template={t} busy={busy === `t-${t.id}`} disabled={!!busy} onClick={() => onPick(t)} />
        ))}
      </div>
    </section>
  );
}

/** Vignettes à la même hauteur, largeur selon le format (story étroite, paysage large). */
const CARD_H = 200;

function TemplateCard({ template: t, busy, disabled, onClick }: { template: TemplateEntry; busy: boolean; disabled: boolean; onClick: () => void }) {
  const url = useTemplatePreview(t.id, t.width, t.height);
  const width = Math.round(CARD_H * (t.width / t.height));
  return (
    <button type="button" disabled={disabled} onClick={onClick} className="group flex shrink-0 flex-col gap-2 border-0 bg-transparent p-0 text-left" style={{ width }}>
      <span
        className="relative block w-full overflow-hidden rounded-xl bg-gris shadow-[0_4px_18px_rgba(33,35,32,.1)] transition group-hover:-translate-y-0.5 group-hover:shadow-[0_10px_28px_rgba(76,2,151,.25)]"
        style={{ height: CARD_H }}
      >
        {url ? <img src={url} alt="" className="h-full w-full object-cover" /> : <span className="absolute inset-0 animate-pulse bg-gris" />}
        {busy && (
          <span className="absolute inset-0 grid place-items-center bg-white/60">
            <Spinner className="h-7 w-7 text-violet" />
          </span>
        )}
      </span>
      <span className="min-w-0 leading-tight">
        <span className="block truncate text-[13px] font-bold text-noir group-hover:text-violet">{t.name}</span>
        <span className="block truncate text-[12px] text-texte">{t.format}</span>
      </span>
    </button>
  );
}

function DesignCard({ design }: { design: DesignSummary }) {
  const role = design.role ?? 'owner';
  const [renaming, setRenaming] = useState(false);
  const [title, setTitle] = useState(design.title);
  const [confirm, setConfirm] = useState(false);
  const act = async (fn: () => Promise<unknown>) => {
    try {
      await fn();
    } finally {
      await designsChanged();
    }
  };
  return (
    <article className="group relative">
      <Link to={`/design/${design.id}`} className="block no-underline">
        <span className="flex aspect-[4/3] items-center justify-center overflow-hidden rounded-xl bg-gris-clair p-3 transition group-hover:bg-lavande">
          {design.thumbnail ? (
            <img src={design.thumbnail} alt="" className="block h-auto max-h-full w-auto max-w-full rounded-[3px] object-contain shadow-[0_4px_14px_rgba(33,35,32,.15)]" />
          ) : (
            <Icon name="file" className="h-10 w-10 text-gris-moyen" />
          )}
        </span>
      </Link>
      <div className="mt-2 flex items-start gap-2">
        <div className="min-w-0 flex-1">
          {renaming ? (
            <input
              className="field py-1 text-[14px]"
              autoFocus
              value={title}
              aria-label="Titre du design"
              onChange={(e) => setTitle(e.target.value)}
              onBlur={() => {
                setRenaming(false);
                if (title.trim() && title !== design.title) void act(() => designs.save(design.id, { title: title.trim() }));
              }}
              onKeyDown={(e) => e.key === 'Enter' && e.currentTarget.blur()}
            />
          ) : (
            <Link to={`/design/${design.id}`} className="block truncate text-[14px] font-bold text-noir no-underline hover:text-violet">
              {design.title}
            </Link>
          )}
          <span className="block truncate text-[12px] text-texte">
            {role !== 'owner' && design.owner_name ? (
              <>
                Partagé par {design.owner_name} · {role === 'edit' ? 'modification' : 'lecture'}
              </>
            ) : (
              <>
                {formatName(design.width, design.height)} · {relative(design.updated_at)}
              </>
            )}
          </span>
        </div>
        <Popover label={`Actions pour ${design.title}`} align="end" className="tool-btn h-8 min-w-8 opacity-70 group-hover:opacity-100" panelClassName="w-[200px] p-1.5" button={<Icon name="more" />}>
          {(close) => (
            <div className="flex flex-col text-[14px]">
              {[
                ...(role !== 'view' ? [{ icon: 'edit' as const, label: 'Renommer', run: () => setRenaming(true) }] : []),
                { icon: 'copy' as const, label: 'Dupliquer', run: () => act(() => designs.duplicate(design.id)) },
                ...(role === 'owner' ? [{ icon: 'trash' as const, label: 'Supprimer', run: () => setConfirm(true), danger: true }] : []),
              ].map((a) => (
                <button
                  key={a.label}
                  type="button"
                  className={`flex items-center gap-2 rounded-lg border-0 bg-transparent px-2.5 py-2 text-left font-medium ${a.danger ? 'text-rouge hover:bg-rose' : 'text-noir hover:bg-gris-clair'}`}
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
      {confirm && (
        <Modal title="Supprimer ce design ?" onClose={() => setConfirm(false)}>
          <p className="mt-0 text-[14px] text-texte">« {design.title} » sera définitivement supprimé.</p>
          <div className="flex justify-end gap-2">
            <button type="button" className="btn btn-ghost" onClick={() => setConfirm(false)}>
              Annuler
            </button>
            <button
              type="button"
              className="btn btn-rouge"
              onClick={() => {
                setConfirm(false);
                void act(() => designs.remove(design.id));
              }}
            >
              Supprimer
            </button>
          </div>
        </Modal>
      )}
    </article>
  );
}

/** Une fois connecté·e : les designs faits sans compte peuvent rejoindre le compte. */
function ImportLocal({ count, ids }: { count: number; ids: string[] }) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  return (
    <div className="mb-8 flex flex-col items-center justify-between gap-3 rounded-2xl bg-jaune/30 px-5 py-4 text-[14px] text-noir sm:flex-row">
      <span className="flex items-center gap-2.5">
        <Icon name="cloud" className="h-5 w-5 shrink-0 text-violet" />
        {count === 1 ? '1 design fait sans connexion est' : `${count} designs faits sans connexion sont`} encore dans ce navigateur.
        {error && <span className="font-bold text-rouge"> {error}</span>}
      </span>
      <button
        type="button"
        className="btn btn-sm shrink-0"
        disabled={busy}
        onClick={async () => {
          setBusy(true);
          setError('');
          try {
            for (const id of ids) await designs.moveToAccount(id);
          } catch (err) {
            setError(apiErrorMessage(err));
          } finally {
            setBusy(false);
            await designsChanged();
          }
        }}
      >
        {busy && <Spinner className="h-4 w-4" />}
        Les ajouter à mon compte
      </button>
    </div>
  );
}

function CustomSize({ onClose, onCreate }: { onClose: () => void; onCreate: (w: number, h: number) => void }) {
  const [w, setW] = useState(1080);
  const [h, setH] = useState(1080);
  const ok = w >= 50 && h >= 50 && w <= 5000 && h <= 5000;
  return (
    <Modal title="Taille personnalisée" onClose={onClose}>
      <form
        onSubmit={(e) => {
          e.preventDefault();
          if (!ok) return;
          onClose();
          onCreate(Math.round(w), Math.round(h));
        }}
      >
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
        {!ok && <p className="mt-0 text-[13px] text-rouge">Entre 50 et 5 000 px de côté.</p>}
        <button type="submit" className="btn w-full" disabled={!ok}>
          Créer le design
        </button>
      </form>
    </Modal>
  );
}

function SharedPhotosAdmin() {
  const list = useSharedPhotos();
  const input = useRef<HTMLInputElement>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const add = async (files: File[]) => {
    const images = files.filter((f) => f.type.startsWith('image/'));
    if (!images.length) return;
    setBusy(true);
    setError('');
    try {
      for (const f of images) await sharedPhotos.add(f, f.name);
    } catch (err) {
      setError(apiErrorMessage(err));
    } finally {
      setBusy(false);
      void sharedPhotosChanged();
    }
  };
  return (
    <section aria-labelledby="photos-partagees" className="mb-12">
      <div className="mb-4 flex flex-wrap items-end justify-between gap-3">
        <div>
          <h2 id="photos-partagees" className="m-0 mb-1 text-[20px] font-extrabold text-noir">
            Photos pour tout le monde
          </h2>
          <p className="m-0 text-[14px] text-texte">Réservé aux admins : ces photos apparaissent dans l’onglet « Médias » de l’éditeur, pour tous les comptes.</p>
        </div>
        <button type="button" className="btn" disabled={busy} onClick={() => input.current?.click()}>
          {busy ? <Spinner className="h-4 w-4" /> : <Icon name="upload" className="h-4 w-4" />}
          Importer des photos
        </button>
        <input
          ref={input}
          type="file"
          accept="image/*"
          multiple
          hidden
          onChange={(e) => {
            void add([...(e.target.files ?? [])]);
            e.target.value = '';
          }}
        />
      </div>
      {error && <p className="text-[13px] text-rouge">{error}</p>}
      {list.data?.length ? (
        <div className="grid grid-cols-[repeat(auto-fill,minmax(140px,1fr))] gap-3">
          {list.data.map((p) => (
            <div key={p.id} className="group relative aspect-[4/3] overflow-hidden rounded-xl bg-gris">
              <img src={p.url} alt="" loading="lazy" className="h-full w-full object-cover" />
              <button
                type="button"
                aria-label="Retirer cette photo"
                title="Retirer cette photo (elle reste dans les designs qui l’utilisent)"
                onClick={async () => {
                  if (!window.confirm('Retirer cette photo pour tout le monde ?')) return;
                  try {
                    await sharedPhotos.remove(p.id);
                    await sharedPhotosChanged();
                  } catch (err) {
                    setError(apiErrorMessage(err));
                  }
                }}
                className="absolute top-1.5 right-1.5 hidden h-7 w-7 place-items-center rounded-lg border-0 bg-white/90 text-rouge shadow group-hover:grid hover:bg-rose"
              >
                <Icon name="trash" className="h-4 w-4" />
              </button>
            </div>
          ))}
        </div>
      ) : (
        !list.isLoading && (
          <p className="m-0 rounded-xl border-2 border-dashed border-gris px-4 py-6 text-center text-[13px] text-texte">Aucune photo pour l’instant.</p>
        )
      )}
    </section>
  );
}
