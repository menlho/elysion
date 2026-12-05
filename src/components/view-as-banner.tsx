import type { Locale } from "@/lib/i18n/config";
import type { Dictionary } from "@/lib/i18n/dictionaries";

/** Bandeau toujours visible pendant un aperçu, avec un bouton pour en sortir. */
export function ViewAsBanner({
  lang,
  dict,
  targetName,
  readOnly,
  exitAction,
}: {
  lang: Locale;
  dict: Dictionary;
  /** null : aperçu visiteur. */
  targetName: string | null;
  readOnly: boolean;
  exitAction: (formData: FormData) => Promise<void>;
}) {
  const t = dict.preview;
  const text =
    targetName === null
      ? t.bannerVisitor
      : (readOnly ? t.bannerReadOnly : t.bannerPilot).replace("{name}", targetName);
  return (
    <aside
      aria-label={t.title}
      className="border-b border-warn bg-bg px-4 py-2 text-sm text-warn sm:px-6"
    >
      <div className="mx-auto flex max-w-7xl flex-wrap items-center justify-between gap-2">
        <p className="font-mono text-xs uppercase tracking-widest">{text}</p>
        <form action={exitAction}>
          <input type="hidden" name="lang" value={lang} />
          <button
            type="submit"
            className="border border-warn px-3 py-1 font-mono text-xs uppercase tracking-widest hover:bg-warn hover:text-bg"
          >
            {t.exit}
          </button>
        </form>
      </div>
    </aside>
  );
}
