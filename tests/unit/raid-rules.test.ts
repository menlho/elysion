import { describe, expect, it } from "vitest";
import {
  sortByRole,
  endedBefore,
  isRaidEnded,
  isSignupOpen,
  notSignedUp,
  RAID_ENDED_AFTER_MS,
  summarize,
} from "@/server/raids/rules";

describe("isSignupOpen", () => {
  const startsAt = new Date("2026-12-09T19:00:00Z");
  it("reste ouvert jusqu'à l'heure du raid", () => {
    expect(isSignupOpen({ startsAt, status: "scheduled" }, new Date("2026-12-09T18:59:59Z"))).toBe(
      true,
    );
    expect(isSignupOpen({ startsAt, status: "scheduled" }, startsAt)).toBe(false);
  });
  it("est fermé pour un raid annulé", () => {
    expect(isSignupOpen({ startsAt, status: "cancelled" }, new Date("2026-12-01T00:00:00Z"))).toBe(
      false,
    );
  });
});

describe("summarize", () => {
  it("compte les statuts et les présents par rôle", () => {
    expect(
      summarize([
        { status: "present", role: "tank" },
        { status: "present", role: "dps" },
        { status: "bench", role: "heal" },
        { status: "absent", role: "dps" },
      ]),
    ).toEqual({ present: 2, bench: 1, absent: 1, presentByRole: { tank: 1, heal: 0, dps: 1 } });
  });
});

describe("notSignedUp", () => {
  it("liste les membres sans inscription", () => {
    const members = [{ id: "a" }, { id: "b" }, { id: "c" }];
    expect(notSignedUp(members, ["b"])).toEqual([{ id: "a" }, { id: "c" }]);
  });
});

describe("isRaidEnded", () => {
  const startsAt = new Date("2026-12-09T19:00:00Z");
  it("considère un raid terminé 6 h après son début", () => {
    expect(RAID_ENDED_AFTER_MS).toBe(6 * 3600 * 1000);
    expect(isRaidEnded({ startsAt }, new Date("2026-12-10T00:59:59Z"))).toBe(false);
    expect(isRaidEnded({ startsAt }, new Date("2026-12-10T01:00:00Z"))).toBe(false);
    expect(isRaidEnded({ startsAt }, new Date("2026-12-10T01:00:01Z"))).toBe(true);
  });
  it("calcule la limite de début des raids terminés", () => {
    expect(endedBefore(new Date("2026-12-10T01:00:00Z"))).toEqual(startsAt);
  });
});

describe("sortByRole", () => {
  it("range les tanks, puis les heals, puis les DPS, en gardant l'ordre des noms", () => {
    const lines = [
      { name: "Aldren", role: "dps" as const },
      { name: "Brune", role: "heal" as const },
      { name: "Cael", role: "tank" as const },
      { name: "Dora", role: "dps" as const },
      { name: "Eryn", role: "tank" as const },
    ];
    expect(sortByRole(lines).map((l) => l.name)).toEqual([
      "Cael",
      "Eryn",
      "Brune",
      "Aldren",
      "Dora",
    ]);
    expect(lines[0].name).toBe("Aldren");
  });
});
