import { inputClass } from "@/components/ui";
import { RAID_INSTANCES } from "@/lib/game/raids";
import { toGuildDateTimeInput } from "@/lib/time";

const label = "block text-xs uppercase tracking-widest text-muted";

export type RaidFieldsLabels = {
  instance: string;
  startsAt: string;
  needTank: string;
  needHeal: string;
  needDps: string;
  notes: string;
};

export type RaidFieldsValues = {
  instanceSlug: string;
  startsAt: Date;
  needTank: number;
  needHeal: number;
  needDps: number;
  notes: string | null;
};

/** Champs d'un raid, partagés par le Raid Planner et l'édition depuis le calendrier. */
export function RaidFields({
  labels,
  raid,
}: {
  labels: RaidFieldsLabels;
  raid?: RaidFieldsValues;
}) {
  return (
    <>
      <label className={label}>
        {labels.instance}
        <select
          name="instanceSlug"
          required
          defaultValue={raid?.instanceSlug}
          className={`${inputClass} mt-1`}
        >
          {RAID_INSTANCES.map((r) => (
            <option key={r.slug} value={r.slug}>
              {r.name} ({r.size})
            </option>
          ))}
        </select>
      </label>
      <label className={label}>
        {labels.startsAt}
        <input
          type="datetime-local"
          name="startsAt"
          required
          defaultValue={raid ? toGuildDateTimeInput(raid.startsAt) : undefined}
          className={`${inputClass} mt-1`}
        />
      </label>
      <div className="grid grid-cols-3 gap-2">
        {(["needTank", "needHeal", "needDps"] as const).map((field) => (
          <label key={field} className={label}>
            {labels[field]}
            <input
              type="number"
              name={field}
              min={0}
              max={40}
              required
              defaultValue={raid ? raid[field] : 0}
              className={`${inputClass} mt-1`}
            />
          </label>
        ))}
      </div>
      <label className={label}>
        {labels.notes}
        <textarea
          name="notes"
          maxLength={500}
          rows={3}
          defaultValue={raid?.notes ?? ""}
          className={`${inputClass} mt-1`}
        />
      </label>
    </>
  );
}
