import Link from "next/link";
import { classBySlug, type CombatRole } from "@/lib/game/classes";
import type { Locale } from "@/lib/i18n/config";
import { GROUP_SIZE } from "@/lib/raids/groups";
import type { GroupEntryView } from "@/server/raids/groups";
import { classTextColor } from "./ui";
import { RoleIcon } from "./role-icon";

export type GroupGridLabels = {
  group: string;
  open: string;
  /** Mention des joueurs sans compte sur le site (« NI »). */
  guest: string;
  guestTitle: string;
  combatRoles: Record<CombatRole, string>;
};

/** Mention discrète d'un joueur non inscrit sur le site, après son nom. */
export function GuestMark({ label, title }: { label: string; title: string }) {
  return (
    <abbr title={title} className="ml-1.5 font-mono text-[10px] text-muted no-underline">
      {label}
    </abbr>
  );
}

/** Nom d'une case : prénom coloré par classe, lien vers le profil d'un joueur du site. */
export function SlotName({
  slot,
  lang,
  labels,
}: {
  slot: GroupEntryView;
  lang: Locale;
  labels: Pick<GroupGridLabels, "open" | "guest" | "guestTitle">;
}) {
  const className = classBySlug(slot.classSlug)?.name[lang] ?? slot.classSlug;
  const color = classTextColor(slot.classSlug);
  if (slot.kind === "open" || slot.name === null) {
    return (
      <span className="truncate text-muted" title={className}>
        {labels.open} · <span className={color}>{className}</span>
      </span>
    );
  }
  return (
    <span className="flex min-w-0 items-baseline">
      {slot.kind === "player" && slot.userId ? (
        <Link
          href={`/${lang}/membres/${slot.userId}`}
          className={`truncate ${color} underline-offset-4 hover:underline`}
          title={className}
        >
          {slot.name}
        </Link>
      ) : (
        <span className={`truncate ${color}`} title={className}>
          {slot.name}
        </span>
      )}
      {slot.kind === "guest" && <GuestMark label={labels.guest} title={labels.guestTitle} />}
    </span>
  );
}

/**
 * Groupes du raid en lecture (page du raid) : 8 groupes de 5 pour un raid 40, chaque joueur
 * avec son prénom coloré par classe et son rôle dans le groupe.
 */
export function RaidGroupGrid({
  groups,
  slots,
  lang,
  labels,
}: {
  groups: number;
  slots: readonly GroupEntryView[];
  lang: Locale;
  labels: GroupGridLabels;
}) {
  const byPosition = new Map(slots.map((s) => [s.position, s]));
  return (
    <div className="@container">
      <div
        className={`grid grid-cols-2 gap-x-4 gap-y-5 @md:gap-x-8 ${groups >= 4 ? "@3xl:grid-cols-4" : ""}`}
      >
        {Array.from({ length: groups }, (_, g) => g + 1).map((group) => {
          const label = labels.group.replace("{n}", String(group));
          return (
            <section key={group} aria-label={label}>
              <h3 className="mb-1.5 font-mono text-xs uppercase tracking-widest text-muted">
                {label}
              </h3>
              <ol className="text-sm">
                {Array.from({ length: GROUP_SIZE }, (_, i) => (group - 1) * GROUP_SIZE + i + 1).map(
                  (position) => {
                    const slot = byPosition.get(position);
                    return (
                      <li
                        key={position}
                        data-position={position}
                        className="mb-1 flex min-h-5 items-baseline justify-between gap-2"
                      >
                        {slot ? (
                          <>
                            <SlotName slot={slot} lang={lang} labels={labels} />
                            <span className="shrink-0 self-center text-muted">
                              <RoleIcon role={slot.role} label={labels.combatRoles[slot.role]} />
                            </span>
                          </>
                        ) : (
                          <span aria-hidden="true" className="text-line-strong">
                            ·
                          </span>
                        )}
                      </li>
                    );
                  },
                )}
              </ol>
            </section>
          );
        })}
      </div>
    </div>
  );
}
