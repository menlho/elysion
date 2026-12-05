import { describe, expect, it } from "vitest";
import { isSignupOpen, notSignedUp, summarize } from "@/server/raids/rules";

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
