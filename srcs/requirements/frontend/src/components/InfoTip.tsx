import { useId } from 'react';

/**
 * Petit « i » à droite d'un libellé : au survol (ou au clavier, ou au toucher), une bulle donne l'explication du champ.
 * La bulle prend toute la largeur de la ligne du libellé : celle-ci doit être en `position: relative`.
 */
export function InfoTip({ text }: { text: string }) {
  const id = useId();
  return (
    <span className="group/tip inline-flex align-middle">
      <button
        type="button"
        aria-describedby={id}
        aria-label="Plus d’infos"
        className="grid h-[18px] w-[18px] cursor-help place-items-center rounded-full border-0 bg-gris p-0 font-texte text-[11px] font-extrabold text-texte italic hover:bg-violet hover:text-creme focus-visible:bg-violet focus-visible:text-creme"
      >
        i
      </button>
      <span
        role="tooltip"
        id={id}
        className="pointer-events-none invisible absolute top-[calc(100%+6px)] right-0 left-0 z-20 rounded-lg bg-noir px-3 py-2 text-[13px] leading-snug font-normal text-creme opacity-0 shadow-site transition-opacity group-focus-within/tip:visible group-focus-within/tip:opacity-100 group-hover/tip:visible group-hover/tip:opacity-100"
      >
        {text}
      </span>
    </span>
  );
}
