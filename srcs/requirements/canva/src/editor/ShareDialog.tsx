import { useEffect, useRef, useState } from 'react';
import { Icon, Modal, Spinner } from '../components/ui';
import { apiErrorMessage } from '../lib/api';
import { sharing } from '../lib/designs';
import type { DesignRole, LinkAccess, Sharing } from '../lib/designs';

const LINK_OPTIONS: { value: LinkAccess; label: string }[] = [
  { value: 'none', label: 'Seulement les personnes invitées' },
  { value: 'view', label: 'Toute personne connectée avec le lien : lecture' },
  { value: 'edit', label: 'Toute personne connectée avec le lien : modification' },
];

const ROLE_OPTIONS = [
  { value: 'view', label: 'Lecture' },
  { value: 'edit', label: 'Modification' },
] as const;

/**
 * Partage d'un design : son lien, l'accès par le lien et les personnes invitées (lecture ou modification).
 * Chaque changement est enregistré tout de suite. Seul le compte propriétaire règle le partage ; les autres voient le
 * lien. Un design gardé dans le navigateur doit d'abord rejoindre un compte.
 */
export function ShareDialog({
  designId,
  role,
  ownerName,
  local,
  loggedIn,
  onSaveToAccount,
  onLogin,
  onClose,
}: {
  designId: string;
  role: DesignRole;
  ownerName?: string | null;
  local: boolean;
  loggedIn: boolean;
  onSaveToAccount: () => void;
  onLogin: () => void;
  onClose: () => void;
}) {
  const owner = role === 'owner' && !local;
  const [state, setState] = useState<Sharing | null>(null);
  const [error, setError] = useState('');
  const [saving, setSaving] = useState(false);
  const [copied, setCopied] = useState(false);
  const url = `${window.location.origin}/design/${designId}`;

  useEffect(() => {
    if (!owner) return;
    sharing
      .get(designId)
      .then(setState)
      .catch((err) => setError(apiErrorMessage(err)));
  }, [designId, owner]);

  const update = async (next: Sharing) => {
    const before = state;
    setState(next);
    setSaving(true);
    setError('');
    try {
      setState(await sharing.save(designId, next));
    } catch (err) {
      setState(before);
      setError(apiErrorMessage(err));
    } finally {
      setSaving(false);
    }
  };

  const copy = () => {
    void navigator.clipboard.writeText(url).then(() => {
      setCopied(true);
      window.setTimeout(() => setCopied(false), 2500);
    });
  };

  if (local) {
    return (
      <Modal title="Partager" onClose={onClose}>
        <p className="mt-0 mb-5 text-[14px] leading-[1.5] text-texte">
          Ce design est gardé dans ce navigateur. Pour le partager, il doit d’abord être enregistré sur votre compte.
        </p>
        <button
          type="button"
          className="btn w-full"
          onClick={() => {
            onClose();
            if (loggedIn) onSaveToAccount();
            else onLogin();
          }}
        >
          <Icon name="cloud" className="h-4 w-4" />
          {loggedIn ? 'Enregistrer sur mon compte' : 'Se connecter'}
        </button>
      </Modal>
    );
  }

  return (
    <Modal title="Partager" onClose={onClose} width="max-w-[520px]">
      <div className="space-y-5">
        {/* Lien */}
        <div>
          <span className="label">Lien du design</span>
          <div className="flex gap-2">
            <input
              className="field min-w-0 flex-1 text-[13px]"
              readOnly
              value={url}
              onFocus={(e) => e.target.select()}
              aria-label="Lien du design"
            />
            <button type="button" className={`btn btn-sm shrink-0 ${copied ? 'bg-vert' : ''}`} onClick={copy}>
              <Icon name={copied ? 'check' : 'link'} className="h-4 w-4" />
              {copied ? 'Copié' : 'Copier'}
            </button>
          </div>
        </div>

        {!owner ? (
          <p className="m-0 rounded-lg bg-gris-clair px-3 py-2.5 text-[13px] text-texte">
            Vous avez accès à ce design en <strong>{role === 'edit' ? 'modification' : 'lecture'}</strong>
            {ownerName ? <> ; seul·e {ownerName} peut changer qui y a accès.</> : '.'}
          </p>
        ) : !state ? (
          error ? (
            <p className="m-0 text-[13px] text-rouge">{error}</p>
          ) : (
            <p className="m-0 flex items-center gap-2 text-[14px] text-texte">
              <Spinner className="h-4 w-4" /> Chargement…
            </p>
          )
        ) : (
          <>
            {/* Accès général */}
            <label className="block">
              <span className="label">Accès par le lien</span>
              <select
                className="field"
                value={state.link_access}
                disabled={saving}
                onChange={(e) => void update({ ...state, link_access: e.target.value as LinkAccess })}
              >
                {LINK_OPTIONS.map((o) => (
                  <option key={o.value} value={o.value}>
                    {o.label}
                  </option>
                ))}
              </select>
              <span className="mt-1 block text-[12px] text-texte">Il faut un compte du site pour ouvrir le lien.</span>
            </label>

            {/* Personnes invitées */}
            <div>
              <span className="label">Personnes invitées</span>
              <PersonSearch
                exclude={state.people.map((p) => p.id)}
                disabled={saving}
                onPick={(p) => void update({ ...state, people: [...state.people, { ...p, role: 'edit' }] })}
              />
              {state.people.length ? (
                <ul className="m-0 mt-3 list-none space-y-1.5 p-0">
                  {state.people.map((p) => (
                    <li key={p.id} className="flex items-center gap-2 rounded-lg bg-gris-clair px-3 py-1.5">
                      <span className="grid h-7 w-7 shrink-0 place-items-center rounded-full bg-jaune text-[12px] font-extrabold">
                        {p.name.slice(0, 1).toUpperCase()}
                      </span>
                      <span className="min-w-0 flex-1 truncate text-[14px] font-bold">{p.name}</span>
                      <select
                        className="rounded-md border border-gris bg-white px-2 py-1 text-[13px]"
                        aria-label={`Droits de ${p.name}`}
                        value={p.role}
                        disabled={saving}
                        onChange={(e) =>
                          void update({
                            ...state,
                            people: state.people.map((x) =>
                              x.id === p.id ? { ...x, role: e.target.value as 'view' | 'edit' } : x,
                            ),
                          })
                        }
                      >
                        {ROLE_OPTIONS.map((o) => (
                          <option key={o.value} value={o.value}>
                            {o.label}
                          </option>
                        ))}
                      </select>
                      <button
                        type="button"
                        className="tool-btn h-8 min-w-8 text-texte hover:text-rouge"
                        aria-label={`Retirer l’accès de ${p.name}`}
                        title="Retirer l’accès"
                        disabled={saving}
                        onClick={() => void update({ ...state, people: state.people.filter((x) => x.id !== p.id) })}
                      >
                        <Icon name="close" className="h-4 w-4" />
                      </button>
                    </li>
                  ))}
                </ul>
              ) : (
                <p className="mt-2 mb-0 text-[13px] text-texte">Personne n’est encore invité·e.</p>
              )}
            </div>
            <p className="m-0 text-[12px] text-texte">
              Lecture : voir le design, le télécharger et le dupliquer. Modification : le modifier aussi. Seul·e vous pouvez le
              supprimer et régler le partage.
            </p>
            {error && <p className="m-0 rounded-lg bg-rose px-3 py-2 text-[13px] text-rouge-dark">{error}</p>}
          </>
        )}
      </div>
    </Modal>
  );
}

/** Recherche d'un compte du site par son nom. */
function PersonSearch({
  exclude,
  disabled,
  onPick,
}: {
  exclude: number[];
  disabled: boolean;
  onPick: (p: { id: number; name: string }) => void;
}) {
  const [q, setQ] = useState('');
  const [results, setResults] = useState<{ id: number; name: string }[]>([]);
  const [loading, setLoading] = useState(false);
  const timer = useRef(0);

  useEffect(() => {
    window.clearTimeout(timer.current);
    if (q.trim().length < 2) {
      setResults([]);
      return;
    }
    let alive = true;
    timer.current = window.setTimeout(() => {
      setLoading(true);
      sharing
        .people(q.trim())
        .then((r) => alive && setResults(r))
        .catch(() => alive && setResults([]))
        .finally(() => alive && setLoading(false));
    }, 250);
    return () => {
      alive = false;
    };
  }, [q]);

  const shown = results.filter((r) => !exclude.includes(r.id));
  return (
    <div className="relative">
      <Icon name="user" className="pointer-events-none absolute top-1/2 left-3 h-4 w-4 -translate-y-1/2 text-texte" />
      <input
        className="field pl-9"
        placeholder="Ajouter une personne (nom)…"
        value={q}
        disabled={disabled}
        onChange={(e) => setQ(e.target.value)}
        aria-label="Rechercher une personne à inviter"
      />
      {loading && <Spinner className="absolute top-1/2 right-3 h-4 w-4 -translate-y-1/2" />}
      {q.trim().length >= 2 && !loading && (
        <ul className="absolute inset-x-0 top-full z-10 m-0 mt-1 max-h-[220px] list-none overflow-y-auto rounded-lg border border-gris bg-white p-1 shadow-lg">
          {shown.length ? (
            shown.map((p) => (
              <li key={p.id}>
                <button
                  type="button"
                  className="w-full rounded-md border-0 bg-transparent px-3 py-2 text-left text-[14px] font-medium hover:bg-lavande"
                  onClick={() => {
                    onPick(p);
                    setQ('');
                  }}
                >
                  {p.name}
                </button>
              </li>
            ))
          ) : (
            <li className="px-3 py-2 text-[13px] text-texte">Aucun compte trouvé.</li>
          )}
        </ul>
      )}
    </div>
  );
}
