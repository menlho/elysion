import { EndedRaidItem, type EndedRaidLabels } from "@/components/ended-raid-item";
import { getRaidInstance } from "@/lib/game/raids";
import type { Locale } from "@/lib/i18n/config";
import { formatRaidDate } from "@/lib/time";
import type { Dictionary } from "@/lib/i18n/dictionaries";
import type { RaidWithRoster } from "@/server/raids/repository";
import { summarize } from "@/server/raids/rules";
import { deleteRaidAction, saveReviewNoteAction, toggleRaidArchivedAction } from "./actions";

/** Liste des raids terminés (Raid Planner) ou archivés (page Archives). */
export function EndedRaidList({
  raids,
  lang,
  dict,
  from,
  empty,
}: {
  raids: RaidWithRoster[];
  lang: Locale;
  dict: Dictionary;
  from: "raids" | "archives";
  empty: string;
}) {
  if (raids.length === 0) return <p className="text-sm text-muted">{empty}</p>;
  const t = dict.raidsAdmin;
  const labels: EndedRaidLabels = {
    open: dict.composition.open,
    archive: t.archive,
    unarchive: t.unarchive,
    delete: t.delete,
    deleteConfirm: t.deleteConfirm,
    deleteHelp: t.deleteHelp,
    note: t.note,
    notePlaceholder: t.notePlaceholder,
    saveNote: t.saveNote,
    cancelled: dict.calendar.cancelled,
    archivedOn: t.archivedOn,
  };
  return (
    <ul className="divide-y divide-line">
      {raids.map((raid) => {
        const instance = getRaidInstance(raid.instanceSlug);
        const summary = summarize(raid.roster);
        return (
          <EndedRaidItem
            key={raid.id}
            lang={lang}
            from={from}
            labels={labels}
            actions={{
              note: saveReviewNoteAction,
              archive: toggleRaidArchivedAction,
              remove: deleteRaidAction,
            }}
            raid={{
              id: raid.id,
              name: instance?.name ?? raid.instanceSlug,
              date: formatRaidDate(raid.startsAt, lang),
              attendance: `${summary.present}/${instance?.size ?? "?"} ${dict.statuses.present.toLowerCase()}`,
              cancelled: raid.status === "cancelled",
              reviewNote: raid.reviewNote,
              archivedOn: raid.archivedAt ? formatRaidDate(raid.archivedAt, lang) : undefined,
            }}
          />
        );
      })}
    </ul>
  );
}
