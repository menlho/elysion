"use client";
import { useMemo, useOptimistic, useState, useTransition, type DragEvent } from "react";
import type { Locale } from "@/lib/i18n/config";
import type { CombatRole } from "@/lib/game/classes";
import { classTextColor, inputClass } from "./ui";

export type BoardStatus = "present" | "bench" | "absent" | "none";
export const BOARD_COLUMNS: readonly BoardStatus[] = ["present", "bench", "absent", "none"];

export type BoardCharacter = { id: string; name: string; classSlug: string; role: CombatRole };
export type BoardPlayer = {
  userId: string;
  userName: string;
  status: BoardStatus;
  character: BoardCharacter | null;
  characters: BoardCharacter[];
  comment: string | null;
};

export type BoardLabels = {
  columns: Record<BoardStatus, string>;
  combatRoles: Record<CombatRole, string>;
  moveTo: string;
  remove: string;
  character: string;
  search: string;
  empty: string;
  noCharacter: string;
  moved: string;
  needs: string;
  dragHint: string;
  errors: Record<string, string>;
};

type MoveInput = {
  lang: Locale;
  eventId: string;
  userId: string;
  status: BoardStatus;
  characterId?: string;
};
type MoveResult = { ok: true } | { ok: false; error: string };

const DRAG_TYPE = "application/x-elysion-player";

export function RaidBoard({
  lang,
  eventId,
  players,
  needs,
  labels,
  moveAction,
}: {
  lang: Locale;
  eventId: string;
  players: BoardPlayer[];
  needs: Record<CombatRole, number>;
  labels: BoardLabels;
  moveAction: (input: MoveInput) => Promise<MoveResult>;
}) {
  const [optimistic, applyMove] = useOptimistic(
    players,
    (state, move: { userId: string; status: BoardStatus; characterId?: string }) =>
      state.map((p) =>
        p.userId === move.userId
          ? {
              ...p,
              status: move.status,
              character: p.characters.find((c) => c.id === move.characterId) ?? p.character,
            }
          : p,
      ),
  );
  const [, startTransition] = useTransition();
  const [over, setOver] = useState<BoardStatus | null>(null);
  const [message, setMessage] = useState<{ tone: "ok" | "error"; text: string } | null>(null);
  const [search, setSearch] = useState("");
  const [chosen, setChosen] = useState<Record<string, string>>({});

  const columns = useMemo(() => {
    const map = new Map<BoardStatus, BoardPlayer[]>(BOARD_COLUMNS.map((c) => [c, []]));
    for (const p of optimistic) map.get(p.status)?.push(p);
    return map;
  }, [optimistic]);

  const presentByRole = useMemo(() => {
    const counts: Record<CombatRole, number> = { tank: 0, heal: 0, dps: 0 };
    for (const p of columns.get("present") ?? []) if (p.character) counts[p.character.role] += 1;
    return counts;
  }, [columns]);

  function move(player: BoardPlayer, status: BoardStatus) {
    if (player.status === status) return;
    if (status !== "none" && player.status === "none" && !player.character) {
      setMessage({ tone: "error", text: labels.noCharacter });
      return;
    }
    const characterId = player.status === "none" ? chosen[player.userId] : undefined;
    startTransition(async () => {
      applyMove({ userId: player.userId, status, characterId });
      const result = await moveAction({
        lang,
        eventId,
        userId: player.userId,
        status,
        characterId,
      });
      const shown = player.characters.find((c) => c.id === characterId) ?? player.character;
      const name = shown?.name ?? player.userName;
      setMessage(
        result.ok
          ? {
              tone: "ok",
              text: labels.moved
                .replace("{name}", name)
                .replace("{column}", labels.columns[status]),
            }
          : { tone: "error", text: labels.errors[result.error] ?? labels.errors.invalid_input },
      );
    });
  }

  function onDrop(event: DragEvent<HTMLElement>, status: BoardStatus) {
    event.preventDefault();
    setOver(null);
    const userId = event.dataTransfer.getData(DRAG_TYPE);
    const player = optimistic.find((p) => p.userId === userId);
    if (player) move(player, status);
  }

  const query = search.trim().toLowerCase();

  function renderColumn(status: BoardStatus, layout: "wide" | "column" | "row") {
    const all = columns.get(status) ?? [];
    const list =
      status === "none" && query
        ? all.filter((p) =>
            `${p.userName} ${p.character?.name ?? ""}`.toLowerCase().includes(query),
          )
        : all;
    const row = layout === "row";
    return (
      <section
        aria-labelledby={`col-${status}`}
        onDragOver={(e) => {
          e.preventDefault();
          e.dataTransfer.dropEffect = "move";
          if (over !== status) setOver(status);
        }}
        onDragLeave={(e) => {
          if (!e.currentTarget.contains(e.relatedTarget as Node | null)) setOver(null);
        }}
        onDrop={(e) => onDrop(e, status)}
        data-layout={layout}
        className={`bg-surface p-3 ${row ? "sm:flex sm:items-start sm:gap-4" : "md:min-h-48"} ${over === status ? "ring-1 ring-inset ring-accent" : ""}`}
      >
        <h2
          id={`col-${status}`}
          className={`flex items-baseline justify-between gap-3 font-display text-xs uppercase tracking-[0.25em] ${row ? "mb-2 shrink-0 sm:mb-0 sm:w-40 sm:pt-2" : "mb-3"}`}
        >
          {labels.columns[status]}
          <span className="font-mono text-muted">{all.length}</span>
        </h2>
        {status === "none" && (
          <input
            type="search"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder={labels.search}
            aria-label={labels.search}
            className={`${inputClass} mb-3`}
          />
        )}
        {list.length === 0 ? (
          <p className={`text-xs text-muted ${row ? "sm:pt-2" : ""}`}>{labels.empty}</p>
        ) : (
          <ul
            className={
              row
                ? "flex flex-1 flex-wrap gap-2"
                : layout === "wide"
                  ? "grid gap-2 xl:grid-cols-2"
                  : "space-y-2"
            }
          >
            {list.map((p) => (
              <PlayerCard
                key={p.userId}
                player={p}
                labels={labels}
                chosenCharacter={chosen[p.userId]}
                onChooseCharacter={(id) => setChosen((c) => ({ ...c, [p.userId]: id }))}
                onMove={(target) => move(p, target)}
                className={row ? "w-full sm:w-56" : ""}
              />
            ))}
          </ul>
        )}
      </section>
    );
  }

  return (
    <div className="space-y-4">
      <p className="text-xs text-muted">{labels.dragHint}</p>
      <p className="font-mono text-xs text-muted">
        {labels.needs} :{" "}
        {(["tank", "heal", "dps"] as const).map((r, i) => (
          <span key={r} className={presentByRole[r] >= needs[r] ? "text-accent" : undefined}>
            {i > 0 && " · "}
            {labels.combatRoles[r]} {presentByRole[r]}/{needs[r]}
          </span>
        ))}
      </p>
      <p
        role={message?.tone === "error" ? "alert" : "status"}
        aria-live="polite"
        className={
          message
            ? `border px-4 py-2 text-sm ${message.tone === "ok" ? "border-accent text-accent" : "border-warn text-warn"}`
            : "sr-only"
        }
      >
        {message?.text}
      </p>

      {/* Même disposition que la page du raid : Présent large, Non inscrit en colonne,
          Bench et Absent en lignes dessous (peu de noms, même en raid 40). */}
      <div className="grid gap-px border border-line bg-line">
        <div className="grid gap-px bg-line md:grid-cols-[2fr_1fr]">
          {renderColumn("present", "wide")}
          {renderColumn("none", "column")}
        </div>
        {renderColumn("bench", "row")}
        {renderColumn("absent", "row")}
      </div>
    </div>
  );
}

function PlayerCard({
  player,
  labels,
  chosenCharacter,
  onChooseCharacter,
  onMove,
  className = "",
}: {
  className?: string;
  player: BoardPlayer;
  labels: BoardLabels;
  chosenCharacter: string | undefined;
  onChooseCharacter: (id: string) => void;
  onMove: (status: BoardStatus) => void;
}) {
  const shown =
    player.status === "none"
      ? (player.characters.find((c) => c.id === chosenCharacter) ?? player.character)
      : player.character;
  const name = shown?.name ?? player.userName;
  return (
    <li
      draggable
      onDragStart={(e) => {
        e.dataTransfer.setData(DRAG_TYPE, player.userId);
        e.dataTransfer.effectAllowed = "move";
      }}
      data-player={player.userId}
      className={`cursor-grab border border-line bg-bg p-2 text-sm active:cursor-grabbing ${className}`}
    >
      <div className="flex items-baseline justify-between gap-2">
        <span className={shown ? classTextColor(shown.classSlug) : "text-muted"}>{name}</span>
        {shown && (
          <span className="font-mono text-xs text-muted">{labels.combatRoles[shown.role]}</span>
        )}
      </div>
      {player.comment && <p className="mt-1 text-xs italic text-muted">{player.comment}</p>}
      <div className="mt-2 flex flex-wrap gap-1">
        {player.status === "none" && player.characters.length > 1 && (
          <select
            aria-label={`${labels.character} ${player.userName}`}
            value={shown?.id}
            onChange={(e) => onChooseCharacter(e.target.value)}
            className="border border-line bg-bg px-1 py-0.5 text-xs"
          >
            {player.characters.map((c) => (
              <option key={c.id} value={c.id}>
                {c.name} · {labels.combatRoles[c.role]}
              </option>
            ))}
          </select>
        )}
        {player.status === "none" && !shown ? (
          <p className="text-xs text-muted">{labels.noCharacter}</p>
        ) : (
          <select
            aria-label={labels.moveTo.replace("{name}", name)}
            value=""
            onChange={(e) => {
              if (e.target.value) onMove(e.target.value as BoardStatus);
            }}
            className="border border-line bg-bg px-1 py-0.5 text-xs text-muted"
          >
            <option value="">{labels.moveTo.replace("{name}", "").trim()}…</option>
            {BOARD_COLUMNS.filter((c) => c !== player.status && c !== "none").map((c) => (
              <option key={c} value={c}>
                {labels.columns[c]}
              </option>
            ))}
          </select>
        )}
        {player.status !== "none" && (
          <button
            type="button"
            onClick={() => onMove("none")}
            aria-label={`${labels.remove} : ${name}`}
            className="border border-line px-2 py-0.5 text-xs text-muted hover:border-warn hover:text-warn"
          >
            {labels.remove}
          </button>
        )}
      </div>
    </li>
  );
}
