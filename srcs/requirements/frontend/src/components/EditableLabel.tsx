/**
 * Libellé d'un champ qui mène aussi à la gestion de ses choix (catégories, signatures collectives) : le texte devient
 * un lien, avec un petit crayon juste à côté au survol (toujours visible sur écran tactile). Il s'ouvre dans un nouvel
 * onglet : l'article en cours d'écriture n'est pas perdu. Sans `href` (pas le droit de gérer), simple libellé.
 *
 * `textId` est posé sur le texte seul : le champ s'en sert comme nom (aria-labelledby).
 */
export function EditableLabel({ text, textId, href, editLabel }: { text: string; textId: string; href?: string; editLabel: string }) {
  if (!href) {
    return (
      <span id={textId} className="text-[14px] font-bold">
        {text}
      </span>
    );
  }
  return (
    <a
      href={href}
      target="_blank"
      rel="noopener"
      title={editLabel}
      className="group/edit inline-flex items-center gap-1.5 text-[14px] font-bold text-noir no-underline hover:text-violet focus-visible:text-violet"
    >
      <span id={textId}>{text}</span>
      <svg
        viewBox="0 0 24 24"
        className="h-3.5 w-3.5 opacity-0 transition-opacity group-hover/edit:opacity-100 group-focus-visible/edit:opacity-100 [@media(hover:none)]:opacity-100"
        fill="none"
        stroke="currentColor"
        strokeWidth="2.2"
        strokeLinecap="round"
        strokeLinejoin="round"
        aria-hidden="true"
      >
        <path d="M12 20h9M16.5 3.5a2.1 2.1 0 013 3L7 19l-4 1 1-4z" />
      </svg>
      <span className="visually-hidden"> — {editLabel} (nouvel onglet)</span>
    </a>
  );
}
