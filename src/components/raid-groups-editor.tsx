"use client";
import { useOptimistic, useState, useTransition, type DragEvent, type FormEvent } from "react";
import { rolesFor, WOW_CLASSES, type CombatRole } from "@/lib/game/classes";
import type { Locale } from "@/lib/i18n/config";
import { firstFreeInGroup, GROUP_SIZE } from "@/lib/raids/groups";
import type { GroupEntryView } from "@/server/raids/groups";
import { GuestMark, SlotName, type GroupGridLabels } from "./raid-group-grid";
import { RoleIcon } from "./role-icon";
import { classTextColor, inputClass, subtleButtonClass } from "./ui";

export type ZoneStatus = "bench" | "absent" | "none";
const ZONES: readonly ZoneStatus[] = ["bench", "absent", "none"];

/** Joueur du site hors des groupes : bench, absent, non inscrit, ou présent sans place. */
export type EditorPlayer = {
  userId: string;
  /** Prénom seul. */
  name: string;
  classSlug: string;
  role: CombatRole;
  status: ZoneStatus | "present";
};

export type EditorLabels = GroupGridLabels & {
  zones: Record<ZoneStatus | "overflow", string>;
  moveTo: string;
  toGroup: string;
  remove: string;
  roleOf: string;
  dragHint: string;
  empty: string;
  withoutCharacter: string;
  guestNoStatus: string;
  groupFull: string;
  saved: string;
  add: {
    title: string;
    name: string;
    className: string;
    role: string;
    group: string;
    auto: string;
    submit: string;
    added: string;
  };
  classNames: Record<string, string>;
  errors: Record<string, string>;
};

export type EditorOperation =
  | { op: "move"; from: number; to: number }
  | { op: "role"; position: number; role: CombatRole }
  | { op: "remove"; position: number }
  | {
      op: "place";
      userId: string;
      status: "present" | "bench" | "absent" | "none";
      position?: number;
    }
  | { op: "guest"; name: string; classSlug: string; role: CombatRole; group?: number };

type ActionResult = { ok: true } | { ok: false; error: string };

type State = { slots: GroupEntryView[]; players: EditorPlayer[] };

const DRAG_TYPE = "application/x-elysion-group";
type DragHandlers = { draggable: boolean; onDragStart: (e: DragEvent<HTMLElement>) => void };
type DragPayload = { kind: "slot"; position: number } | { kind: "player"; userId: string };

/** Cases affichées → cases du calcul de place (une place à pourvoir n'a ni nom ni joueur). */
function asSlots(slots: readonly GroupEntryView[]) {
  return slots.map((s) => ({
    position: s.position,
    playerName: s.kind === "open" ? null : s.name,
    characterId: s.kind === "player" ? (s.userId ?? "") : null,
  }));
}

function freeInGroup(slots: readonly GroupEntryView[], group: number): number | null {
  return firstFreeInGroup(asSlots(slots), group);
}

function firstFree(slots: readonly GroupEntryView[], groups: number): number | null {
  for (let g = 1; g <= groups; g += 1) {
    const p = freeInGroup(slots, g);
    if (p !== null) return p;
  }
  return null;
}

/** Applique une opération à l'état affiché, en attendant la réponse du serveur. */
export function applyOperation(state: State, op: EditorOperation, groups: number): State {
  switch (op.op) {
    case "move": {
      const slots = state.slots.map((s) =>
        s.position === op.from
          ? { ...s, position: op.to }
          : s.position === op.to
            ? { ...s, position: op.from }
            : s,
      );
      return { ...state, slots };
    }
    case "role":
      return {
        ...state,
        slots: state.slots.map((s) =>
          s.position === op.position ? { ...s, role: op.role, roleLocked: true } : s,
        ),
      };
    case "remove": {
      const slot = state.slots.find((s) => s.position === op.position);
      const players =
        slot?.kind === "player" && slot.userId && slot.name
          ? [
              ...state.players,
              {
                userId: slot.userId,
                name: slot.name,
                classSlug: slot.classSlug,
                role: slot.role,
                status: "none" as const,
              },
            ]
          : state.players;
      return { slots: state.slots.filter((s) => s.position !== op.position), players };
    }
    case "place": {
      const fromSlot = state.slots.find((s) => s.kind === "player" && s.userId === op.userId);
      const fromList = state.players.find((p) => p.userId === op.userId);
      const player: EditorPlayer | null = fromSlot
        ? {
            userId: op.userId,
            name: fromSlot.name ?? "",
            classSlug: fromSlot.classSlug,
            role: fromSlot.role,
            status: "present",
          }
        : (fromList ?? null);
      if (!player) return state;
      let slots = state.slots.filter((s) => s !== fromSlot);
      const players = state.players.filter((p) => p.userId !== op.userId);
      if (op.status !== "present") {
        return { slots, players: [...players, { ...player, status: op.status }] };
      }
      const target = op.position ?? fromSlot?.position ?? firstFree(slots, groups);
      if (target === null) return { slots, players: [...players, player] };
      const occupant = slots.find((s) => s.position === target);
      if (occupant && occupant.kind !== "open") {
        const elsewhere = fromSlot?.position ?? firstFree(slots, groups);
        slots = slots.filter((s) => s !== occupant);
        if (elsewhere !== null) slots.push({ ...occupant, position: elsewhere });
      } else if (occupant) {
        slots = slots.filter((s) => s !== occupant);
      }
      slots.push({
        position: target,
        kind: "player",
        userId: player.userId,
        name: player.name,
        classSlug: player.classSlug,
        role: player.role,
        roleLocked: false,
      });
      return { slots, players };
    }
    case "guest":
      return state;
  }
}

/**
 * Organisation des groupes par un officier (page du raid, mode Modifier) : glisser-déposer
 * entre les cases, les groupes et les catégories (bench, absents, non inscrits), menu
 * « Déplacer » pour le clavier et le mobile, rôle par case et ajout d'un joueur sans compte.
 */
export function RaidGroupsEditor({
  lang,
  eventId,
  groups,
  slots,
  players,
  withoutCharacter,
  labels,
  action,
}: {
  lang: Locale;
  eventId: string;
  groups: number;
  slots: GroupEntryView[];
  players: EditorPlayer[];
  /** Membres du roster sans personnage enregistré (non inscrits). */
  withoutCharacter: number;
  labels: EditorLabels;
  action: (input: EditorOperation & { lang: Locale; eventId: string }) => Promise<ActionResult>;
}) {
  const [state, apply] = useOptimistic({ slots, players }, (current: State, op: EditorOperation) =>
    applyOperation(current, op, groups),
  );
  const [pending, startTransition] = useTransition();
  const [over, setOver] = useState<string | null>(null);
  const [message, setMessage] = useState<{ tone: "ok" | "error"; text: string } | null>(null);

  function run(op: EditorOperation, success = labels.saved) {
    startTransition(async () => {
      apply(op);
      const result = await action({ ...op, lang, eventId });
      setMessage(
        result.ok
          ? { tone: "ok", text: success }
          : { tone: "error", text: labels.errors[result.error] ?? labels.errors.invalid_input },
      );
    });
  }

  function fail(text: string) {
    setMessage({ tone: "error", text });
  }

  const byPosition = new Map(state.slots.map((s) => [s.position, s]));

  /* Glisser-déposer --------------------------------------------------------- */

  function dragProps(payload: DragPayload): DragHandlers {
    return {
      draggable: true,
      onDragStart: (e: DragEvent<HTMLElement>) => {
        e.dataTransfer.setData(DRAG_TYPE, JSON.stringify(payload));
        e.dataTransfer.effectAllowed = "move";
      },
    };
  }

  function dropProps(key: string, onPayload: (payload: DragPayload) => void) {
    return {
      onDragOver: (e: DragEvent<HTMLElement>) => {
        e.preventDefault();
        e.dataTransfer.dropEffect = "move";
        if (over !== key) setOver(key);
      },
      onDragLeave: (e: DragEvent<HTMLElement>) => {
        if (!e.currentTarget.contains(e.relatedTarget as Node | null)) setOver(null);
      },
      onDrop: (e: DragEvent<HTMLElement>) => {
        e.preventDefault();
        e.stopPropagation();
        setOver(null);
        try {
          const payload = JSON.parse(e.dataTransfer.getData(DRAG_TYPE)) as DragPayload;
          onPayload(payload);
        } catch {
          // Glisser venu d'ailleurs : ignoré.
        }
      },
    };
  }

  function dropOnSlot(position: number, payload: DragPayload) {
    if (payload.kind === "slot") {
      if (payload.position !== position) run({ op: "move", from: payload.position, to: position });
      return;
    }
    run({ op: "place", userId: payload.userId, status: "present", position });
  }

  function sendToZone(slot: GroupEntryView, zone: ZoneStatus) {
    if (slot.kind === "player" && slot.userId) {
      run({ op: "place", userId: slot.userId, status: zone });
    } else if (zone === "none") {
      run({ op: "remove", position: slot.position });
    } else {
      fail(labels.guestNoStatus);
    }
  }

  function dropOnZone(zone: ZoneStatus, payload: DragPayload) {
    if (payload.kind === "slot") {
      const slot = byPosition.get(payload.position);
      if (slot) sendToZone(slot, zone);
      return;
    }
    const player = state.players.find((p) => p.userId === payload.userId);
    if (player && player.status !== zone) {
      run({ op: "place", userId: payload.userId, status: zone });
    }
  }

  /* Menus ------------------------------------------------------------------- */

  function moveSlotToGroup(slot: GroupEntryView, group: number) {
    const to = freeInGroup(state.slots, group);
    if (to === null) return fail(labels.groupFull);
    run({ op: "move", from: slot.position, to });
  }

  function placeInGroup(player: EditorPlayer, group: number) {
    const to = freeInGroup(state.slots, group);
    if (to === null) return fail(labels.groupFull);
    run({ op: "place", userId: player.userId, status: "present", position: to });
  }

  const groupNumbers = Array.from({ length: groups }, (_, g) => g + 1);
  const groupLabel = (n: number) => labels.toGroup.replace("{n}", String(n));

  return (
    <div className="space-y-4">
      <p className="text-xs text-muted">{labels.dragHint}</p>
      <p
        role={message?.tone === "error" ? "alert" : "status"}
        aria-live="polite"
        className={
          message
            ? `border px-3 py-2 text-sm ${message.tone === "ok" ? "border-accent text-accent" : "border-warn text-warn"}`
            : "sr-only"
        }
      >
        {message?.text}
      </p>

      <div className="@container">
        <div
          aria-busy={pending}
          className={`grid gap-px border border-line bg-line @xl:grid-cols-2 ${groups >= 4 ? "@4xl:grid-cols-4" : ""}`}
        >
          {groupNumbers.map((group) => {
            const label = labels.group.replace("{n}", String(group));
            return (
              <section key={group} aria-label={label} className="bg-surface">
                <h3 className="border-b border-line px-2 py-1.5 font-mono text-xs uppercase tracking-widest text-muted">
                  {label}
                </h3>
                <ol className="divide-y divide-line">
                  {Array.from(
                    { length: GROUP_SIZE },
                    (_, i) => (group - 1) * GROUP_SIZE + i + 1,
                  ).map((position) => {
                    const slot = byPosition.get(position);
                    const key = `slot-${position}`;
                    return (
                      <li
                        key={position}
                        data-position={position}
                        {...dropProps(key, (p) => dropOnSlot(position, p))}
                        {...(slot ? dragProps({ kind: "slot", position }) : {})}
                        className={`flex min-h-10 items-center gap-1.5 px-2 py-1 text-sm ${slot ? "cursor-grab active:cursor-grabbing" : ""} ${over === key ? "bg-bg ring-1 ring-inset ring-accent" : ""}`}
                      >
                        {slot ? (
                          <SlotEditor
                            slot={slot}
                            lang={lang}
                            labels={labels}
                            groups={groupNumbers}
                            groupLabel={groupLabel}
                            onRole={(role) => run({ op: "role", position, role })}
                            onGroup={(g) => moveSlotToGroup(slot, g)}
                            onZone={(zone) => sendToZone(slot, zone)}
                          />
                        ) : (
                          <span aria-hidden="true" className="text-line-strong">
                            ·
                          </span>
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

      <div className="divide-y divide-line border border-line">
        {state.players.some((p) => p.status === "present") && (
          <Zone
            id="overflow"
            label={labels.zones.overflow}
            players={state.players.filter((p) => p.status === "present")}
            over={over === "zone-overflow"}
            dropProps={{}}
            renderPlayer={(p) => (
              <PlayerChip
                key={p.userId}
                player={p}
                labels={labels}
                groups={groupNumbers}
                groupLabel={groupLabel}
                drag={dragProps({ kind: "player", userId: p.userId })}
                onGroup={(g) => placeInGroup(p, g)}
                onZone={(zone) => run({ op: "place", userId: p.userId, status: zone })}
              />
            )}
            empty={labels.empty}
          />
        )}
        {ZONES.map((zone) => {
          const list = state.players.filter((p) => p.status === zone);
          return (
            <Zone
              key={zone}
              id={zone}
              label={labels.zones[zone]}
              players={list}
              over={over === `zone-${zone}`}
              dropProps={dropProps(`zone-${zone}`, (p) => dropOnZone(zone, p))}
              empty={labels.empty}
              footer={
                zone === "none" && withoutCharacter > 0 ? (
                  <li className="w-full text-xs text-muted">
                    {labels.withoutCharacter.replace("{count}", String(withoutCharacter))}
                  </li>
                ) : null
              }
              renderPlayer={(p) => (
                <PlayerChip
                  key={p.userId}
                  player={p}
                  labels={labels}
                  groups={groupNumbers}
                  groupLabel={groupLabel}
                  drag={dragProps({ kind: "player", userId: p.userId })}
                  onGroup={(g) => placeInGroup(p, g)}
                  onZone={(target) => run({ op: "place", userId: p.userId, status: target })}
                />
              )}
            />
          );
        })}
      </div>

      <GuestForm
        groups={groupNumbers}
        labels={labels}
        groupLabel={groupLabel}
        onSubmit={(guest) => run({ op: "guest", ...guest }, labels.add.added)}
      />
    </div>
  );
}

function SlotEditor({
  slot,
  lang,
  labels,
  groups,
  groupLabel,
  onRole,
  onGroup,
  onZone,
}: {
  slot: GroupEntryView;
  lang: Locale;
  labels: EditorLabels;
  groups: number[];
  groupLabel: (n: number) => string;
  onRole: (role: CombatRole) => void;
  onGroup: (group: number) => void;
  onZone: (zone: ZoneStatus) => void;
}) {
  const roles = rolesFor(slot.classSlug);
  const name = slot.name ?? labels.open;
  const current = Math.ceil(slot.position / GROUP_SIZE);
  return (
    <>
      <span className="min-w-0 flex-1">
        <SlotName slot={slot} lang={lang} labels={labels} />
      </span>
      {roles.length > 1 ? (
        <select
          aria-label={labels.roleOf.replace("{name}", name)}
          value={slot.role}
          onChange={(e) => onRole(e.target.value as CombatRole)}
          className="shrink-0 border border-line bg-bg px-1 py-0.5 font-mono text-xs text-muted"
        >
          {roles.map((r) => (
            <option key={r} value={r}>
              {labels.combatRoles[r]}
            </option>
          ))}
        </select>
      ) : (
        <span className="shrink-0 text-muted">
          <RoleIcon role={slot.role} label={labels.combatRoles[slot.role]} />
        </span>
      )}
      <select
        aria-label={labels.moveTo.replace("{name}", name)}
        value=""
        onChange={(e) => {
          const value = e.target.value;
          if (value.startsWith("g")) onGroup(Number(value.slice(1)));
          else if (value) onZone(value as ZoneStatus);
        }}
        className="w-7 shrink-0 border border-line bg-bg px-0.5 py-0.5 text-xs text-muted"
      >
        <option value="">⋯</option>
        {groups
          .filter((g) => g !== current)
          .map((g) => (
            <option key={g} value={`g${g}`}>
              {groupLabel(g)}
            </option>
          ))}
        {slot.kind === "player" && (
          <>
            <option value="bench">{labels.zones.bench}</option>
            <option value="absent">{labels.zones.absent}</option>
          </>
        )}
        <option value="none">{labels.remove}</option>
      </select>
    </>
  );
}

function Zone({
  id,
  label,
  players,
  over,
  dropProps,
  renderPlayer,
  empty,
  footer,
}: {
  id: string;
  label: string;
  players: EditorPlayer[];
  over: boolean;
  dropProps: Record<string, unknown>;
  renderPlayer: (p: EditorPlayer) => React.ReactNode;
  empty: string;
  footer?: React.ReactNode;
}) {
  return (
    <section
      aria-labelledby={`zone-${id}`}
      {...dropProps}
      className={`flex flex-col gap-2 bg-surface px-3 py-2.5 sm:flex-row sm:items-start sm:gap-4 ${over ? "ring-1 ring-inset ring-accent" : ""}`}
    >
      <h3
        id={`zone-${id}`}
        className="flex shrink-0 justify-between gap-3 pt-1 font-mono text-xs uppercase tracking-widest text-muted sm:w-36"
      >
        <span>{label}</span>
        <span>{players.length}</span>
      </h3>
      <ul className="flex min-h-7 flex-1 flex-wrap gap-1.5 text-sm">
        {players.length === 0 && !footer ? (
          <li className="pt-1 text-xs text-muted">{empty}</li>
        ) : (
          players.map(renderPlayer)
        )}
        {footer}
      </ul>
    </section>
  );
}

function PlayerChip({
  player,
  labels,
  groups,
  groupLabel,
  drag,
  onGroup,
  onZone,
}: {
  player: EditorPlayer;
  labels: EditorLabels;
  groups: number[];
  groupLabel: (n: number) => string;
  drag: DragHandlers;
  onGroup: (group: number) => void;
  onZone: (zone: ZoneStatus) => void;
}) {
  return (
    <li
      {...drag}
      data-player={player.userId}
      className="flex cursor-grab items-center gap-1.5 border border-line bg-bg py-0.5 pl-2 pr-0.5 active:cursor-grabbing"
    >
      <span className={classTextColor(player.classSlug)}>{player.name}</span>
      <span className="text-muted">
        <RoleIcon role={player.role} label={labels.combatRoles[player.role]} />
      </span>
      <select
        aria-label={labels.moveTo.replace("{name}", player.name)}
        value=""
        onChange={(e) => {
          const value = e.target.value;
          if (value.startsWith("g")) onGroup(Number(value.slice(1)));
          else if (value) onZone(value as ZoneStatus);
        }}
        className="w-7 border border-line bg-bg px-0.5 py-0.5 text-xs text-muted"
      >
        <option value="">⋯</option>
        {groups.map((g) => (
          <option key={g} value={`g${g}`}>
            {groupLabel(g)}
          </option>
        ))}
        {ZONES.filter((z) => z !== player.status).map((z) => (
          <option key={z} value={z}>
            {z === "none" ? labels.remove : labels.zones[z]}
          </option>
        ))}
      </select>
    </li>
  );
}

function GuestForm({
  groups,
  labels,
  groupLabel,
  onSubmit,
}: {
  groups: number[];
  labels: EditorLabels;
  groupLabel: (n: number) => string;
  onSubmit: (guest: { name: string; classSlug: string; role: CombatRole; group?: number }) => void;
}) {
  const [classSlug, setClassSlug] = useState(WOW_CLASSES[0].slug);
  const roles = rolesFor(classSlug);
  const [role, setRole] = useState<CombatRole>(roles[0]);
  const shownRole = roles.includes(role) ? role : roles[0];

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = event.currentTarget;
    const data = new FormData(form);
    const name = String(data.get("name") ?? "").trim();
    if (!name) return;
    const group = Number(data.get("group"));
    onSubmit({ name, classSlug, role: shownRole, group: group > 0 ? group : undefined });
    form.reset();
  }

  const label = "block text-xs uppercase tracking-widest text-muted";
  return (
    <form
      onSubmit={submit}
      aria-label={labels.add.title}
      className="space-y-3 border border-line bg-surface p-3"
    >
      <p className="flex items-baseline gap-2 font-mono text-xs uppercase tracking-[0.25em] text-muted">
        {labels.add.title}
        <GuestMark label={labels.guest} title={labels.guestTitle} />
      </p>
      <div className="grid gap-3 sm:grid-cols-[2fr_1fr_1fr_1fr_auto] sm:items-end">
        <label className={label}>
          {labels.add.name}
          <input name="name" required maxLength={40} className={`${inputClass} mt-1`} />
        </label>
        <label className={label}>
          {labels.add.className}
          <select
            value={classSlug}
            onChange={(e) => setClassSlug(e.target.value)}
            className={`${inputClass} mt-1`}
          >
            {WOW_CLASSES.map((c) => (
              <option key={c.slug} value={c.slug}>
                {labels.classNames[c.slug] ?? c.slug}
              </option>
            ))}
          </select>
        </label>
        <label className={label}>
          {labels.add.role}
          <select
            value={shownRole}
            onChange={(e) => setRole(e.target.value as CombatRole)}
            className={`${inputClass} mt-1`}
          >
            {roles.map((r) => (
              <option key={r} value={r}>
                {labels.combatRoles[r]}
              </option>
            ))}
          </select>
        </label>
        <label className={label}>
          {labels.add.group}
          <select name="group" defaultValue="" className={`${inputClass} mt-1`}>
            <option value="">{labels.add.auto}</option>
            {groups.map((g) => (
              <option key={g} value={g}>
                {groupLabel(g)}
              </option>
            ))}
          </select>
        </label>
        <button type="submit" className={subtleButtonClass}>
          {labels.add.submit}
        </button>
      </div>
    </form>
  );
}
