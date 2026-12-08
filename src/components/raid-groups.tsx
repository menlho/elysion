import Link from "next/link";
import type { CombatRole } from "@/lib/game/classes";
import { classBySlug } from "@/lib/game/classes";
import type { Locale } from "@/lib/i18n/config";
import { classTextColor } from "./ui";
import { RoleIcon } from "./role-icon";

export type GroupSlotView = {
  position: number;
  classSlug: string;
  role: CombatRole;
  /** Nom du joueur ; null pour une place à pourvoir. */
  name: string | null;
  /** Lien vers le profil du joueur sur le site. */
  href?: string | null;
  /** Précision sous le nom (statut d'import, « pas de compte sur le site »…). */
  hint?: string | null;
  hintTone?: "ok" | "warn" | "muted";
};

export type RaidGroupsLabels = {
  group: string;
  open: string;
  empty: string;
  combatRoles: Record<CombatRole, string>;
};

const HINT_TONE = { ok: "text-accent", warn: "text-warn", muted: "text-muted" } as const;

/** Composition en groupes de 5 (case i = groupe ceil(i / 5)), deux à quatre groupes par ligne. */
export function RaidGroups({
  size,
  slots,
  lang,
  labels,
}: {
  size: number;
  slots: readonly GroupSlotView[];
  lang: Locale;
  labels: RaidGroupsLabels;
}) {
  const byPosition = new Map(slots.map((s) => [s.position, s]));
  const groups = Array.from({ length: Math.ceil(size / 5) }, (_, g) => g + 1);
  return (
    // Requêtes de conteneur : le nombre de colonnes suit la largeur réelle (panneau étroit ou page).
    <div className="@container">
      <div
        className={`grid gap-px border border-line bg-line @md:grid-cols-2 ${groups.length >= 4 ? "@4xl:grid-cols-4" : ""}`}
      >
        {groups.map((group) => {
          const label = labels.group.replace("{n}", String(group));
          return (
            <section key={group} aria-label={label} className="bg-surface">
              <h3 className="border-b border-line px-3 py-2 font-mono text-xs uppercase tracking-widest text-muted">
                {label}
              </h3>
              <ol className="divide-y divide-line">
                {[1, 2, 3, 4, 5].map((i) => {
                  const position = (group - 1) * 5 + i;
                  const slot = byPosition.get(position);
                  return (
                    <li
                      key={position}
                      className="flex min-h-11 items-center justify-between gap-2 px-3 py-1.5 text-sm"
                    >
                      {slot ? (
                        <SlotContent slot={slot} lang={lang} labels={labels} />
                      ) : (
                        <span className="text-muted">{labels.empty}</span>
                      )}
                    </li>
                  );
                })}
              </ol>
            </section>
          );
        })}
      </div>
    </div>
  );
}

function SlotContent({
  slot,
  lang,
  labels,
}: {
  slot: GroupSlotView;
  lang: Locale;
  labels: RaidGroupsLabels;
}) {
  const className = classBySlug(slot.classSlug)?.name[lang] ?? slot.classSlug;
  const color = classTextColor(slot.classSlug);
  return (
    <>
      <span className="min-w-0">
        {slot.name === null ? (
          <span className="text-muted">
            {labels.open} · <span className={color}>{className}</span>
          </span>
        ) : slot.href ? (
          <Link
            href={slot.href}
            className={`${color} underline-offset-4 hover:underline`}
            title={className}
          >
            {slot.name}
          </Link>
        ) : (
          <span className={color} title={className}>
            {slot.name}
          </span>
        )}
        {slot.hint && (
          <span className={`block font-mono text-xs ${HINT_TONE[slot.hintTone ?? "muted"]}`}>
            {slot.hint}
          </span>
        )}
      </span>
      <span className="shrink-0 self-center text-muted">
        <RoleIcon role={slot.role} label={labels.combatRoles[slot.role]} />
      </span>
    </>
  );
}
