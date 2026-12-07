"use client";
import { useState, useTransition } from "react";
import type { CombatRole } from "@/lib/game/classes";
import { getRaidInstance } from "@/lib/game/raids";
import type { Locale } from "@/lib/i18n/config";
import type { RaidImportErrorCode } from "@/lib/raids/import-string";
import { formatRaidDate } from "@/lib/time";
import type { DomainErrorCode } from "@/server/errors";
import type { RaidImportPreview, SlotMatchStatus } from "@/server/raids/import";
import { RaidGroups, type GroupSlotView, type RaidGroupsLabels } from "./raid-groups";
import { buttonClass, inputClass, Notice, subtleButtonClass } from "./ui";

export type RaidImportLabels = {
  help: string;
  field: string;
  placeholder: string;
  analyse: string;
  analysing: string;
  previewTitle: string;
  addonVersion: string;
  instance: string;
  startsAt: string;
  needs: string;
  needsCounted: string;
  notes: string;
  notesKept: string;
  current: string;
  keepSchedule: string;
  keepScheduleHelp: string;
  replaceSlots: string;
  noSlots: string;
  summary: string;
  presentNote: string;
  statuses: Record<SlotMatchStatus, string>;
  submit: string;
  reset: string;
  error: string;
  errorLine: string;
  errors: Record<RaidImportErrorCode, string>;
  domainErrors: Record<string, string>;
  groups: RaidGroupsLabels;
};

type PreviewOutcome =
  | { ok: true; preview: RaidImportPreview }
  | { ok: false; error: { code: RaidImportErrorCode; line?: number } }
  | { ok: false; domainError: DomainErrorCode };

const STATUS_TONE: Record<SlotMatchStatus, GroupSlotView["hintTone"]> = {
  recognized: "ok",
  not_in_roster: "warn",
  class_mismatch: "warn",
  ambiguous: "warn",
  unknown: "muted",
  open: "muted",
};

/**
 * Import d'une composition depuis la chaîne de l'addon : coller, analyser (aperçu sans
 * écriture), puis valider. L'action serveur relit et revalide la chaîne à la validation.
 */
export function RaidImport({
  lang,
  eventId,
  from,
  labels,
  previewAction,
  applyAction,
}: {
  lang: Locale;
  /** Raid à modifier ; absent pour créer un raid. */
  eventId?: string;
  /** Page d'origine, pour y revenir en cas d'erreur. */
  from: "raids" | "composition";
  labels: RaidImportLabels;
  previewAction: (input: {
    lang: Locale;
    raw: string;
    eventId?: string;
  }) => Promise<PreviewOutcome>;
  applyAction: (formData: FormData) => Promise<void>;
}) {
  const [raw, setRaw] = useState("");
  const [outcome, setOutcome] = useState<PreviewOutcome | null>(null);
  const [pending, startTransition] = useTransition();

  function analyse() {
    startTransition(async () => {
      setOutcome(await previewAction({ lang, raw, eventId }));
    });
  }

  function reset() {
    setRaw("");
    setOutcome(null);
  }

  const preview = outcome?.ok ? outcome.preview : null;

  return (
    <div className="space-y-4">
      <p className="text-sm text-muted">{labels.help}</p>
      <label className="block text-xs uppercase tracking-widest text-muted">
        {labels.field}
        <textarea
          value={raw}
          onChange={(e) => {
            setRaw(e.target.value);
            setOutcome(null);
          }}
          rows={4}
          spellCheck={false}
          autoComplete="off"
          placeholder={labels.placeholder}
          className={`${inputClass} mt-1 break-all font-mono text-xs normal-case tracking-normal`}
        />
      </label>
      <div className="flex flex-wrap gap-2">
        <button
          type="button"
          onClick={analyse}
          disabled={pending || raw.trim() === ""}
          className={subtleButtonClass}
        >
          {pending ? labels.analysing : labels.analyse}
        </button>
        {outcome && (
          <button type="button" onClick={reset} className={subtleButtonClass}>
            {labels.reset}
          </button>
        )}
      </div>

      <div aria-live="polite">
        {outcome && !outcome.ok && <Notice tone="error">{errorText(outcome, labels)}</Notice>}
      </div>

      {preview && (
        <ImportPreview
          preview={preview}
          raw={raw}
          lang={lang}
          from={from}
          labels={labels}
          applyAction={applyAction}
        />
      )}
    </div>
  );
}

function errorText(
  outcome: Extract<PreviewOutcome, { ok: false }>,
  labels: RaidImportLabels,
): string {
  if ("domainError" in outcome) {
    return labels.domainErrors[outcome.domainError] ?? labels.domainErrors.invalid_input;
  }
  const message = labels.errors[outcome.error.code];
  return outcome.error.line === undefined
    ? labels.error.replace("{message}", message)
    : labels.errorLine.replace("{line}", String(outcome.error.line)).replace("{message}", message);
}

function needsText(needs: Record<CombatRole, number>, roles: Record<CombatRole, string>) {
  return `${needs.tank} ${roles.tank} · ${needs.heal} ${roles.heal} · ${needs.dps} ${roles.dps}`;
}

function ImportPreview({
  preview,
  raw,
  lang,
  from,
  labels,
  applyAction,
}: {
  preview: RaidImportPreview;
  raw: string;
  lang: Locale;
  from: "raids" | "composition";
  labels: RaidImportLabels;
  applyAction: (formData: FormData) => Promise<void>;
}) {
  const { raid, slots, current } = preview;
  const roles = labels.groups.combatRoles;
  const instance = getRaidInstance(raid.instanceSlug);
  const currentInstance = current ? getRaidInstance(current.instanceSlug) : null;
  const scheduleChanged =
    current !== null &&
    (current.instanceSlug !== raid.instanceSlug ||
      new Date(current.startsAt).getTime() !== new Date(raid.startsAt).getTime());

  const recognized = slots.filter((s) => s.status === "recognized").length;
  const open = slots.filter((s) => s.status === "open").length;
  const other = slots.length - recognized - open;

  const views: GroupSlotView[] = slots.map((s) => ({
    position: s.position,
    classSlug: s.classSlug,
    role: s.role,
    name: s.player,
    hint: s.status === "open" ? null : labels.statuses[s.status],
    hintTone: STATUS_TONE[s.status],
  }));

  const rows: { label: string; value: string; before?: string }[] = [
    {
      label: labels.instance,
      value: `${instance?.name ?? raid.instanceSlug} (${raid.size})`,
      before:
        current && current.instanceSlug !== raid.instanceSlug
          ? (currentInstance?.name ?? current.instanceSlug)
          : undefined,
    },
    {
      label: labels.startsAt,
      value: formatRaidDate(new Date(raid.startsAt), lang),
      before:
        current && new Date(current.startsAt).getTime() !== new Date(raid.startsAt).getTime()
          ? formatRaidDate(new Date(current.startsAt), lang)
          : undefined,
    },
    {
      label: labels.needs,
      value: `${needsText(raid.needs, roles)}${raid.explicitNeeds ? "" : ` (${labels.needsCounted})`}`,
      before:
        current &&
        (["tank", "heal", "dps"] as const).some((r) => current.needs[r] !== raid.needs[r])
          ? needsText(current.needs, roles)
          : undefined,
    },
  ];
  if (raid.notes !== null || current?.notes) {
    rows.push({
      label: labels.notes,
      value: raid.notes ?? labels.notesKept,
      before:
        current?.notes && raid.notes !== null && current.notes !== raid.notes
          ? current.notes
          : undefined,
    });
  }

  return (
    <section aria-labelledby="import-preview" className="space-y-4 border border-accent bg-bg p-4">
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <h3
          id="import-preview"
          className="font-mono text-xs uppercase tracking-[0.3em] text-accent"
        >
          {labels.previewTitle}
        </h3>
        <span className="font-mono text-xs text-muted">
          {labels.addonVersion.replace("{version}", raid.addon.version)}
        </span>
      </div>

      <dl className="grid grid-cols-[auto_1fr] gap-x-4 gap-y-2 text-sm">
        {rows.map((row) => (
          <div key={row.label} className="contents">
            <dt className="font-mono text-xs uppercase tracking-widest text-muted">{row.label}</dt>
            <dd className="whitespace-pre-line first-letter:uppercase">
              {row.value}
              {row.before && (
                <span className="block font-mono text-xs text-warn">
                  {labels.current} : {row.before}
                </span>
              )}
            </dd>
          </div>
        ))}
      </dl>

      {slots.length === 0 ? (
        <p className="text-sm text-muted">{labels.noSlots}</p>
      ) : (
        <>
          <p className="font-mono text-xs text-muted">
            {labels.summary
              .replace("{recognized}", String(recognized))
              .replace("{other}", String(other))
              .replace("{open}", String(open))}
          </p>
          <RaidGroups size={raid.size} slots={views} lang={lang} labels={labels.groups} />
        </>
      )}

      <form action={applyAction} className="space-y-3">
        <input type="hidden" name="lang" value={lang} />
        <input type="hidden" name="raw" value={raw} />
        <input type="hidden" name="from" value={from} />
        {current && <input type="hidden" name="eventId" value={current.id} />}
        {scheduleChanged && (
          <label className="flex items-start gap-2 text-sm">
            <input type="checkbox" name="keepSchedule" className="mt-1 accent-accent" />
            <span>
              {labels.keepSchedule}
              <span className="block text-xs text-muted">{labels.keepScheduleHelp}</span>
            </span>
          </label>
        )}
        <p className="text-xs text-muted">{labels.presentNote}</p>
        {current && current.slotCount > 0 && (
          <p className="text-xs text-warn">
            {labels.replaceSlots.replace("{count}", String(current.slotCount))}
          </p>
        )}
        <button type="submit" className={buttonClass}>
          {labels.submit}
        </button>
      </form>
    </section>
  );
}
