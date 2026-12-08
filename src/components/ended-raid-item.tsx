import Link from "next/link";
import type { Locale } from "@/lib/i18n/config";
import { raidPath } from "@/lib/raids/links";
import { dangerButtonClass, inputClass, subtleButtonClass } from "@/components/ui";

export type EndedRaidLabels = {
  open: string;
  archive: string;
  unarchive: string;
  delete: string;
  deleteConfirm: string;
  deleteHelp: string;
  note: string;
  notePlaceholder: string;
  saveNote: string;
  cancelled: string;
  archivedOn: string;
};

export type EndedRaid = {
  id: string;
  name: string;
  date: string;
  /** Ex. « 32/40 présents ». */
  attendance: string;
  cancelled: boolean;
  reviewNote: string | null;
  /** Date d'archivage déjà formatée (archives uniquement). */
  archivedOn?: string;
};

type FormAction = (formData: FormData) => Promise<void>;

/**
 * Raid terminé ou archivé dans le Raid Planner : commentaire de bilan,
 * archivage (ou retour) et suppression définitive après confirmation.
 */
export function EndedRaidItem({
  raid,
  lang,
  from,
  labels,
  actions,
}: {
  raid: EndedRaid;
  lang: Locale;
  from: "raids" | "archives";
  labels: EndedRaidLabels;
  actions: { note: FormAction; archive: FormAction; remove: FormAction };
}) {
  const archived = from === "archives";
  const subject = `${raid.name}, ${raid.date}`;
  const hidden = (
    <>
      <input type="hidden" name="lang" value={lang} />
      <input type="hidden" name="from" value={from} />
      <input type="hidden" name="id" value={raid.id} />
    </>
  );

  return (
    <li className="space-y-3 py-4">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className={raid.cancelled ? "text-muted" : undefined}>
          <p className="font-display text-sm uppercase tracking-[0.2em]">
            {raid.name}
            {raid.cancelled && (
              <span className="ml-2 font-mono text-xs text-warn">{labels.cancelled}</span>
            )}
          </p>
          <p className="font-mono text-xs text-muted first-letter:uppercase">
            {raid.date} · {raid.attendance}
          </p>
          {raid.archivedOn && (
            <p className="font-mono text-xs text-muted">
              {labels.archivedOn} {raid.archivedOn}
            </p>
          )}
        </div>
        <div className="flex flex-wrap items-start gap-2">
          <Link
            href={`${raidPath(lang, raid.id)}?edit=1`}
            className={subtleButtonClass}
            aria-label={`${labels.open} : ${subject}`}
          >
            {labels.open}
          </Link>
          <form action={actions.archive}>
            {hidden}
            <input type="hidden" name="archived" value={String(!archived)} />
            <button
              type="submit"
              className={subtleButtonClass}
              aria-label={`${archived ? labels.unarchive : labels.archive} : ${subject}`}
            >
              {archived ? labels.unarchive : labels.archive}
            </button>
          </form>
          <details className="group">
            <summary
              className={`${dangerButtonClass} cursor-pointer list-none`}
              aria-label={`${labels.delete} : ${subject}`}
            >
              {labels.delete}
            </summary>
            <form
              action={actions.remove}
              className="mt-2 max-w-64 space-y-2 border border-warn p-3"
            >
              {hidden}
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
        </div>
      </div>
      <form action={actions.note} className="flex flex-col gap-2 sm:flex-row sm:items-end">
        {hidden}
        <label className="flex-1 text-xs uppercase tracking-widest text-muted">
          {labels.note}
          <textarea
            name="note"
            maxLength={1000}
            rows={2}
            defaultValue={raid.reviewNote ?? ""}
            placeholder={labels.notePlaceholder}
            className={`${inputClass} mt-1 normal-case tracking-normal`}
          />
        </label>
        <button
          type="submit"
          className={subtleButtonClass}
          aria-label={`${labels.saveNote} : ${subject}`}
        >
          {labels.saveNote}
        </button>
      </form>
    </li>
  );
}
