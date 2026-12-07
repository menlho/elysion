import Link from "next/link";
import { dangerButtonClass, inputClass, subtleButtonClass } from "@/components/ui";

/** Route d'export des données du joueur connecté (JSON). */
export const EXPORT_PATH = "/api/account/export";
import type { Locale } from "@/lib/i18n/config";

type Action = (formData: FormData) => Promise<void>;

export type AccountDataLabels = {
  title: string;
  privacyIntro: string;
  privacyLink: string;
  exportTitle: string;
  exportBody: string;
  exportButton: string;
  unlinkTitle: string;
  unlinkBody: string;
  unlinkConfirm: string;
  unlinkButton: string;
  bnetRevokeHint: string;
  deleteTitle: string;
  deleteBody: string;
  deleteBackups: string;
  /** Contient `{word}`, remplacé par le mot à recopier. */
  deleteLabel: string;
  deleteButton: string;
};

type Props = {
  lang: Locale;
  /** Battle.net est relié : la déliaison est proposée. */
  bnetLinked: boolean;
  /** Mot à recopier pour supprimer le compte (ex. « SUPPRIMER »). */
  confirmWord: string;
  unlinkAction: Action;
  deleteAction: Action;
  labels: AccountDataLabels;
};

/**
 * « Mes données » : politique de confidentialité, export JSON, déliaison de Battle.net
 * et suppression du compte. Chaque action destructive demande une confirmation explicite,
 * revérifiée côté serveur.
 */
export function AccountDataControls({
  lang,
  bnetLinked,
  confirmWord,
  unlinkAction,
  deleteAction,
  labels,
}: Props) {
  const [before, after] = labels.deleteLabel.split("{word}");
  return (
    <div className="space-y-6 text-sm">
      <p className="text-muted">
        {labels.privacyIntro}{" "}
        <Link
          href={`/${lang}/confidentialite`}
          className="text-accent underline underline-offset-4"
        >
          {labels.privacyLink}
        </Link>
      </p>

      <div className="space-y-3 border-t border-line pt-6">
        <h3 className="font-display text-xs uppercase tracking-[0.25em]">{labels.exportTitle}</h3>
        <p className="text-muted">{labels.exportBody}</p>
        <a href={EXPORT_PATH} download className={subtleButtonClass}>
          {labels.exportButton}
        </a>
      </div>

      {bnetLinked && (
        <form action={unlinkAction} className="space-y-3 border-t border-line pt-6">
          <input type="hidden" name="lang" value={lang} />
          <h3 className="font-display text-xs uppercase tracking-[0.25em]">{labels.unlinkTitle}</h3>
          <p className="text-muted">{labels.unlinkBody}</p>
          <p className="text-muted">{labels.bnetRevokeHint}</p>
          <label className="flex items-start gap-2">
            <input
              type="checkbox"
              name="confirm"
              required
              className="mt-0.5 size-4 shrink-0 accent-warn"
            />
            <span>{labels.unlinkConfirm}</span>
          </label>
          <button type="submit" className={dangerButtonClass}>
            {labels.unlinkButton}
          </button>
        </form>
      )}

      <form action={deleteAction} className="space-y-3 border-t border-line pt-6">
        <input type="hidden" name="lang" value={lang} />
        <h3 className="font-display text-xs uppercase tracking-[0.25em] text-warn">
          {labels.deleteTitle}
        </h3>
        <p className="text-muted">{labels.deleteBody}</p>
        <p className="text-muted">{labels.deleteBackups}</p>
        <label className="block space-y-1">
          <span>
            {before}
            <strong className="font-mono">{confirmWord}</strong>
            {after}
          </span>
          <input
            type="text"
            name="confirm"
            required
            autoComplete="off"
            spellCheck={false}
            pattern={confirmWord}
            className={inputClass}
          />
        </label>
        <button type="submit" className={dangerButtonClass}>
          {labels.deleteButton}
        </button>
      </form>
    </div>
  );
}
