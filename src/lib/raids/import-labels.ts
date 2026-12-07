import type { RaidGroupsLabels } from "@/components/raid-groups";
import type { RaidImportLabels } from "@/components/raid-import";
import type { Dictionary } from "@/lib/i18n/dictionaries";

/** Libellés de la vue en groupes, tirés du dictionnaire. */
export function groupLabels(dict: Dictionary): RaidGroupsLabels {
  return {
    group: dict.raidGroups.group,
    open: dict.raidGroups.open,
    empty: dict.raidGroups.empty,
    combatRoles: dict.combatRoles,
  };
}

/** Libellés du panneau d'import ; `editing` : raid existant (sinon création). */
export function importLabels(dict: Dictionary, editing: boolean): RaidImportLabels {
  const t = dict.raidImport;
  return {
    help: editing ? t.helpEdit : t.help,
    field: t.field,
    placeholder: t.placeholder,
    analyse: t.analyse,
    analysing: t.analysing,
    previewTitle: t.previewTitle,
    addonVersion: t.addonVersion,
    instance: t.instance,
    startsAt: t.startsAt,
    needs: t.needs,
    needsCounted: t.needsCounted,
    notes: t.notes,
    notesKept: t.notesKept,
    current: t.current,
    keepSchedule: t.keepSchedule,
    keepScheduleHelp: t.keepScheduleHelp,
    replaceSlots: t.replaceSlots,
    noSlots: t.noSlots,
    summary: t.summary,
    presentNote: t.presentNote,
    statuses: t.statuses,
    submit: editing ? t.submitEdit : t.submitCreate,
    reset: t.reset,
    error: t.error,
    errorLine: t.errorLine,
    errors: t.errors,
    domainErrors: dict.errors,
    groups: groupLabels(dict),
  };
}
