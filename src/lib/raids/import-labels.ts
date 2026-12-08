import type { GroupGridLabels } from "@/components/raid-group-grid";
import type { RaidGroupsLabels } from "@/components/raid-groups";
import type { EditorLabels } from "@/components/raid-groups-editor";
import { WOW_CLASSES } from "@/lib/game/classes";
import type { Locale } from "@/lib/i18n/config";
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

/** Libellés des groupes de la page du raid (lecture). */
export function groupGridLabels(dict: Dictionary): GroupGridLabels {
  const t = dict.raidGroups;
  return {
    group: t.group,
    open: t.open,
    guest: t.guest,
    guestTitle: t.guestTitle,
    combatRoles: dict.combatRoles,
  };
}

/** Libellés de l'organisation des groupes (page du raid, mode Modifier). */
export function groupEditorLabels(dict: Dictionary, lang: Locale): EditorLabels {
  const t = dict.raidGroups;
  return {
    ...groupGridLabels(dict),
    zones: {
      bench: dict.statuses.bench,
      absent: dict.statuses.absent,
      none: dict.calendar.notSigned,
      overflow: t.overflow,
    },
    moveTo: t.moveTo,
    toGroup: t.toGroup,
    remove: t.remove,
    roleOf: t.roleOf,
    dragHint: t.dragHint,
    empty: t.nobody,
    withoutCharacter: dict.calendar.withoutCharacter,
    guestNoStatus: t.guestNoStatus,
    groupFull: t.groupFull,
    saved: t.saved,
    add: t.add,
    classNames: Object.fromEntries(WOW_CLASSES.map((c) => [c.slug, c.name[lang]])),
    errors: dict.errors,
  };
}
