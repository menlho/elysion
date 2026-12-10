import { dangerButtonClass } from "@/components/ui";

export type DeleteRaidLabels = { delete: string; deleteConfirm: string; deleteHelp: string };

/**
 * Icône poubelle rouge d'un raid annulé : ouvre une confirmation, par-dessus la liste,
 * avant la suppression définitive.
 */
export function DeleteRaidButton({
  id,
  lang,
  subject,
  labels,
  action,
}: {
  id: string;
  lang: string;
  /** Ex. « Barrow Deeps, jeudi 10 décembre à 21:00 » : précise le bouton pour les lecteurs d'écran. */
  subject: string;
  labels: DeleteRaidLabels;
  action: (formData: FormData) => Promise<void>;
}) {
  return (
    <details className="relative">
      <summary
        aria-label={`${labels.delete} : ${subject}`}
        title={labels.delete}
        className="inline-flex h-8 w-8 cursor-pointer list-none items-center justify-center border border-warn text-warn transition-colors duration-200 hover:bg-warn hover:text-bg [&::-webkit-details-marker]:hidden"
      >
        <svg
          aria-hidden="true"
          viewBox="0 0 24 24"
          className="h-4 w-4"
          fill="none"
          stroke="currentColor"
          strokeWidth="1.5"
          strokeLinecap="square"
        >
          <path d="M4 7h16" />
          <path d="M9 7V4h6v3" />
          <path d="M6 7l1 13h10l1-13" />
          <path d="M10 11v6M14 11v6" />
        </svg>
      </summary>
      <form
        action={action}
        className="absolute right-0 top-full z-20 mt-2 w-64 space-y-2 border border-warn bg-bg p-3"
      >
        <input type="hidden" name="lang" value={lang} />
        <input type="hidden" name="id" value={id} />
        <p className="text-xs text-muted">{labels.deleteHelp}</p>
        <button
          type="submit"
          className={dangerButtonClass}
          aria-label={`${labels.deleteConfirm} : ${subject}`}
        >
          {labels.deleteConfirm}
        </button>
      </form>
    </details>
  );
}
