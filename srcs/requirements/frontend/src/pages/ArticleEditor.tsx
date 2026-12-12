import { useEffect, useRef, useState } from 'react';
import type { ChangeEvent, FormEvent, ReactNode } from 'react';
import { Link, useNavigate, useParams } from 'react-router';
import { CoverCropper } from '../components/CoverCropper';
import { Flag } from '../components/Flag';
import { EditableLabel } from '../components/EditableLabel';
import { InfoTip } from '../components/InfoTip';
import { RichEditor } from '../components/RichEditor';
import { SignaturePicker } from '../components/SignaturePicker';
import { api, apiErrorMessage } from '../lib/api';
import { hasPerm, useAuth } from '../lib/auth';
import { maxLength, required, useForm } from '../lib/forms';
import { LANGS } from '../lib/i18n';
import type { Lang } from '../lib/i18n';
import type { ArticleStatus, Signer } from '../lib/models';
import { articleChanged, keys, queryClient, useActionGroups, useArticle, useCategories, useSigners } from '../lib/queries';
import { usePageTitle } from '../lib/title';

export default function ArticleEditor() {
  /** Présent uniquement en modification (route blog/:slug/modifier). */
  const { slug } = useParams();
  usePageTitle(slug ? "Modifier l'article" : 'Écrire un article');
  const navigate = useNavigate();
  const auth = useAuth();
  const me = auth.user;

  const { data: categories = [] } = useCategories();
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const [loadError, setLoadError] = useState('');
  const [currentCover, setCurrentCover] = useState<string | null>(null);
  const [coverPreview, setCoverPreview] = useState<string | null>(null);
  /** Statut de l'article à son ouverture (null : nouvel article). */
  const [initialStatus, setInitialStatus] = useState<ArticleStatus | null>(null);
  const wasPublished = initialStatus === 'published';
  /** Signature : comptes auteur·ices et signatures collectives (par défaut, le compte connecté). */
  const signers = useSigners().data ?? { authors: [], collectives: [] };

  // Retour sur l'onglet (après « Modifier » des catégories ou des signatures, ouvert dans un autre onglet) :
  // listes rechargées. Pas l'article lui-même : le texte en cours de rédaction serait écrasé.
  useEffect(() => {
    const refresh = () => {
      if (document.visibilityState !== 'visible') return;
      void queryClient.invalidateQueries({ queryKey: keys.categories });
      void queryClient.invalidateQueries({ queryKey: keys.signers });
    };
    document.addEventListener('visibilitychange', refresh);
    return () => document.removeEventListener('visibilitychange', refresh);
  }, []);
  const [authors, setAuthors] = useState<Signer[]>(() =>
    !slug && me ? [{ id: me.id, name: [me.first_name, me.last_name].filter(Boolean).join(' ') || me.username }] : [],
  );
  const [collectives, setCollectives] = useState<number[]>([]);
  /** Groupe d'action lié à l'article ; choix possibles : tous les groupes pour les admins, sinon le sien. */
  const [actionGroup, setActionGroup] = useState<number | null>(null);
  const [linkedGroup, setLinkedGroup] = useState<{ id: number; name: string } | null>(null);
  const anyGroup = !!me && (me.is_admin || hasPerm(me, 'blog.manage_all_articles'));
  const { data: allGroups = [] } = useActionGroups(anyGroup);
  const coverFile = useRef<File | null>(null);
  const coverInput = useRef<HTMLInputElement>(null);
  /** Image d'origine choisie (avant recadrage), pour pouvoir la recadrer à nouveau. */
  const [original, setOriginal] = useState<{ src: string; name: string } | null>(null);
  /** Fenêtre de recadrage ouverte sur cette image. */
  const [cropping, setCropping] = useState<{ src: string; name: string } | null>(null);

  const form = useForm(
    { title: '', excerpt: '', content: '', category: null as number | null, status: 'draft', language: 'fr' as Lang },
    { title: [required, maxLength(200)], excerpt: [maxLength(400)], content: [required] },
  );

  // Article à modifier (depuis le cache s'il vient d'être affiché) : le formulaire n'est rempli qu'une fois,
  // un rechargement en arrière-plan ne doit pas écraser ce qui est en cours de saisie.
  const articleQuery = useArticle(slug);
  const filledFor = useRef<string | null>(null);
  useEffect(() => {
    if (!slug) return;
    if (articleQuery.isError) {
      setLoadError('Article introuvable.');
      return;
    }
    const a = articleQuery.data;
    if (!a || filledFor.current === slug) return;
    filledFor.current = slug;
    if (!a.can_edit) {
      setLoadError("Vous n'avez pas le droit de modifier cet article.");
      return;
    }
    form.setValues({
      title: a.title,
      excerpt: a.excerpt,
      content: a.content ?? '',
      category: a.category,
      status: a.status,
      language: a.language,
    });
    setInitialStatus(a.status);
    setCurrentCover(a.cover_image);
    setAuthors(a.authors_detail);
    setCollectives(a.collectives_detail.map((c) => c.id));
    setActionGroup(a.action_group);
    setLinkedGroup(a.action_group_detail);
  }, [slug, articleQuery.data, articleQuery.isError]);

  /** Image choisie : on l'ouvre aussitôt dans la fenêtre de recadrage. */
  const onCover = (event: ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    event.target.value = ''; // pour pouvoir rechoisir le même fichier
    if (!file) return;
    if (!file.type.startsWith('image/')) {
      setError("Ce fichier n'est pas une image.");
      return;
    }
    setCropping({ src: URL.createObjectURL(file), name: file.name });
  };

  const onCropped = (file: File) => {
    // La nouvelle image d'origine remplace la précédente
    if (cropping && cropping.src !== original?.src) {
      if (original?.src.startsWith('blob:')) URL.revokeObjectURL(original.src);
      setOriginal(cropping);
    }
    coverFile.current = file;
    if (coverPreview) URL.revokeObjectURL(coverPreview);
    setCoverPreview(URL.createObjectURL(file));
    setCropping(null);
    setError('');
  };

  const onCropCancel = () => {
    if (cropping && cropping.src !== original?.src && cropping.src.startsWith('blob:')) URL.revokeObjectURL(cropping.src);
    setCropping(null);
  };

  /** Recadrer à nouveau : depuis l'image d'origine choisie, sinon depuis l'image déjà en ligne. */
  const recrop = () => {
    if (original) setCropping(original);
    else if (currentCover) setCropping({ src: currentCover, name: 'couverture.jpg' });
  };

  /** Retire l'image (obligatoire : il faudra en choisir une autre avant d'enregistrer). */
  const removeCover = () => {
    if (coverPreview) URL.revokeObjectURL(coverPreview);
    if (original?.src.startsWith('blob:')) URL.revokeObjectURL(original.src);
    coverFile.current = null;
    setCoverPreview(null);
    setCurrentCover(null);
    setOriginal(null);
  };

  const save = async (status?: ArticleStatus) => {
    const v = status ? { ...form.values, status } : form.values;
    if (status) form.set('status', status);
    setError('');
    if (form.invalid) {
      form.touchAll();
      setError('Le titre et le contenu sont obligatoires.');
      return;
    }
    if (!coverFile.current && !currentCover) {
      setError("L'image de couverture est obligatoire.");
      return;
    }
    if (!authors.length && !collectives.length) {
      setError('Choisissez au moins un·e auteur·ice ou une signature collective.');
      return;
    }
    setSaving(true);
    try {
      const a = await api.saveArticle(
        {
          ...v,
          category: v.category ? Number(v.category) : null,
          actionGroup,
          cover: coverFile.current,
          authors: authors.map((a) => a.id),
          collectives,
        },
        slug,
      );
      setSaving(false);
      void articleChanged(a);
      navigate(`/blog/${a.slug}`);
    } catch (err) {
      setSaving(false);
      setError(apiErrorMessage(err));
    }
  };

  const onSubmit = (e: FormEvent) => {
    e.preventDefault();
    save();
  };

  const coverSrc = coverPreview || currentCover;
  /** Groupes proposés : tous (admins), sinon celui du compte, plus celui déjà lié à l'article. */
  const groupChoices = (() => {
    const list: { id: number; name: string }[] = anyGroup
      ? [...allGroups].sort((a, b) => a.name.localeCompare(b.name, 'fr'))
      : me?.action_group
        ? [me.action_group]
        : [];
    if (linkedGroup && !list.some((g) => g.id === linkedGroup.id)) list.unshift(linkedGroup);
    return list;
  })();

  return (
    <section className="section-sm">
      <div className="site-container">
        <Link to="/blog" className="mb-4 inline-block font-bold no-underline">
          ← Retour aux actualités
        </Link>
        <h1 className="h2">{slug ? "Modifier l'article" : 'Écrire un article'}</h1>

        {loadError ? (
          <div className="alert alert-err">{loadError}</div>
        ) : (
          <>
            {!wasPublished && !auth.isSuperAdmin && (
              <div className="alert alert-info mb-6">
                Enregistrez votre article en brouillon, puis <strong>envoyez-le en validation</strong> : il sera publié dès que 2
                autres comptes l'auront validé (page « À valider »).
              </div>
            )}

            <form onSubmit={onSubmit} className="grid grid-cols-[1fr_300px] items-start gap-8 max-[900px]:grid-cols-1" noValidate>
              <div className="stack">
                <div className="field">
                  <label htmlFor="ed-title">Titre *</label>
                  <input id="ed-title" type="text" className="font-titre text-[28px] text-violet" {...form.text('title')} />
                </div>
                <div className="field">
                  <label htmlFor="ed-excerpt">
                    Chapô <span className="hint">(résumé affiché dans la liste, 400 caractères max.)</span>
                  </label>
                  <textarea id="ed-excerpt" rows={2} className="min-h-[70px]" {...form.text('excerpt')}></textarea>
                </div>

                <div className="field">
                  <span className="text-[14px] font-bold" id="ed-content-label">
                    Contenu *
                  </span>
                  <RichEditor
                    value={form.values.content}
                    onChange={(html) => form.set('content', html)}
                    onBlur={() => form.touch('content')}
                    aria-labelledby="ed-content-label"
                  />
                </div>
              </div>

              {/* Réglages de l'article, en une seule carte : image, catégorie, signature, puis les actions */}
              <aside className="card-flat stack">
                <div className="stack">
                  <div className="field">
                    <label htmlFor="ed-cover">Image de couverture *</label>
                    {coverSrc ? (
                      // Actions sur l'image au survol (toujours visibles sur écran tactile) : changer, recadrer, retirer
                      <div className="group relative">
                        <img
                          src={coverSrc}
                          alt="Aperçu de l'image de couverture"
                          className="block aspect-video w-full rounded-lg object-cover"
                        />
                        <div className="absolute top-2 right-2 flex gap-1.5 opacity-0 transition-opacity group-focus-within:opacity-100 group-hover:opacity-100 [@media(hover:none)]:opacity-100">
                          <CoverAction label="Changer l'image" onClick={() => coverInput.current?.click()}>
                            <path d="M4 16l4.6-4.6a2 2 0 012.8 0L16 16m-2-2l1.6-1.6a2 2 0 012.8 0L20 14M14 8h.01M6 20h12a2 2 0 002-2V6a2 2 0 00-2-2H6a2 2 0 00-2 2v12a2 2 0 002 2z" />
                          </CoverAction>
                          <CoverAction label="Recadrer" onClick={recrop}>
                            <path d="M6 2v14a2 2 0 002 2h14M18 22V8a2 2 0 00-2-2H2" />
                          </CoverAction>
                          <CoverAction label="Retirer l'image" onClick={removeCover} danger>
                            <path d="M3 6h18M8 6V4a2 2 0 012-2h4a2 2 0 012 2v2m3 0v14a2 2 0 01-2 2H7a2 2 0 01-2-2V6M10 11v6M14 11v6" />
                          </CoverAction>
                        </div>
                      </div>
                    ) : (
                      <button
                        type="button"
                        className="grid aspect-video w-full cursor-pointer place-items-center rounded-lg border-2 border-dashed border-violet bg-lavande [font-family:inherit] text-[15px] font-bold text-violet hover:bg-white"
                        onClick={() => coverInput.current?.click()}
                      >
                        + Choisir une image
                      </button>
                    )}
                    <input
                      ref={coverInput}
                      id="ed-cover"
                      type="file"
                      accept="image/*"
                      className="visually-hidden"
                      tabIndex={-1}
                      onChange={onCover}
                    />
                  </div>
                </div>
                <div className="stack border-t border-gris pt-5">
                  <fieldset className="field m-0 border-0 p-0">
                    <legend className="mb-1.5 p-0 text-[14px] font-bold">Langue de l’article</legend>
                    {/* Langues côte à côte, avec leur drapeau */}
                    <div className="grid grid-cols-3 gap-1.5">
                      {LANGS.map((l) => (
                        <label
                          key={l.code}
                          className={`flex cursor-pointer items-center justify-center gap-1.5 rounded-lg border-2 px-2 py-2 text-[13px] font-bold ${form.values.language === l.code ? 'border-violet bg-lavande text-violet' : 'border-gris bg-white text-noir hover:border-violet'}`}
                        >
                          <input
                            type="radio"
                            name="ed-language"
                            value={l.code}
                            checked={form.values.language === l.code}
                            onChange={() => form.set('language', l.code)}
                            className="visually-hidden"
                          />
                          <Flag lang={l.code} className="h-[11px] w-[16px]" />
                          {l.short}
                        </label>
                      ))}
                    </div>
                  </fieldset>
                  <div className="field">
                    <div>
                      <EditableLabel
                        text="Catégorie"
                        textId="ed-cat-label"
                        href={auth.hasPerm('blog.change_category') ? '/redaction/articles#categories' : undefined}
                        editLabel="Modifier les catégories"
                      />
                    </div>
                    <select
                      id="ed-cat"
                      aria-labelledby="ed-cat-label"
                      value={form.values.category ?? ''}
                      onChange={(e) => form.set('category', e.target.value ? Number(e.target.value) : null)}
                    >
                      <option value="">— Aucune —</option>
                      {categories.map((c) => (
                        <option key={c.id} value={c.id}>
                          {c.name}
                        </option>
                      ))}
                    </select>
                  </div>
                  {groupChoices.length > 0 && (
                    <div className="field">
                      <div className="relative flex items-center justify-between gap-2">
                        <label htmlFor="ed-group">Groupe d’action</label>
                        <InfoTip text="L’article est aussi affiché sur la page du groupe, avec un lien vers elle." />
                      </div>
                      <select
                        id="ed-group"
                        value={actionGroup ?? ''}
                        onChange={(e) => setActionGroup(e.target.value ? Number(e.target.value) : null)}
                      >
                        <option value="">— Aucun —</option>
                        {groupChoices.map((g) => (
                          <option key={g.id} value={g.id}>
                            {g.name}
                          </option>
                        ))}
                      </select>
                    </div>
                  )}
                </div>
                <div className="stack border-t border-gris pt-5">
                  <SignaturePicker
                    options={signers}
                    authors={authors}
                    collectives={collectives}
                    meId={me?.id}
                    editHref={auth.hasPerm('blog.change_collectiveauthor') ? '/redaction/articles#signatures-collectives' : undefined}
                    onChange={(a, c) => {
                      setAuthors(a);
                      setCollectives(c);
                    }}
                  />
                </div>
                <div className="stack border-t border-gris pt-5">
                  <div className="field">
                    <label htmlFor="ed-status">Statut</label>
                    <select id="ed-status" {...form.text('status')}>
                      <option value="draft">Brouillon</option>
                      <option value="pending">À valider</option>
                      {(wasPublished || auth.isSuperAdmin) && <option value="published">Publié</option>}
                    </select>
                  </div>
                  {error && (
                    <div className="alert alert-err" role="alert">
                      {error}
                    </div>
                  )}
                  <button type="submit" className="btn w-full" disabled={saving}>
                    {saving ? 'Enregistrement…' : 'Enregistrer'}
                  </button>
                  {form.values.status === 'draft' && (
                    <button type="button" className="btn btn-rouge w-full" disabled={saving} onClick={() => save('pending')}>
                      Envoyer en validation
                    </button>
                  )}
                  {auth.isSuperAdmin && !wasPublished && form.values.status !== 'published' && (
                    <button type="button" className="btn btn-outline w-full" disabled={saving} onClick={() => save('published')}>
                      🚀 Publier maintenant
                    </button>
                  )}
                  {initialStatus === 'pending' && (
                    <p className="hint m-0">Les validations déjà données sont conservées quand vous modifiez l'article.</p>
                  )}
                </div>
              </aside>
            </form>

            {cropping && <CoverCropper src={cropping.src} name={cropping.name} onDone={onCropped} onCancel={onCropCancel} />}
          </>
        )}
      </div>
    </section>
  );
}

/** Bouton rond à icône posé sur l'image de couverture (icône : tracés SVG en enfants). */
function CoverAction({
  label,
  onClick,
  danger = false,
  children,
}: {
  label: string;
  onClick: () => void;
  danger?: boolean;
  children: ReactNode;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      title={label}
      aria-label={label}
      className={`grid h-9 w-9 cursor-pointer place-items-center rounded-full border-0 bg-white/95 shadow-[0_2px_8px_rgba(0,0,0,.25)] transition-colors ${danger ? 'text-rouge hover:bg-rouge hover:text-white' : 'text-violet hover:bg-violet hover:text-white'}`}
    >
      <svg viewBox="0 0 24 24" className="h-[18px] w-[18px]" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
        {children}
      </svg>
    </button>
  );
}
