import { describe, expect, it } from "vitest";
import {
  canJoinRaid,
  isRosterSize,
  rosterBadgeClass,
  rosterSizesSchema,
  ROSTER_SIZES,
} from "@/lib/rosters";

describe("rosters", () => {
  it("connaît les trois rosters 10, 20 et 40", () => {
    expect(ROSTER_SIZES).toEqual([10, 20, 40]);
    expect(isRosterSize(20)).toBe(true);
    expect(isRosterSize(25)).toBe(false);
    expect(isRosterSize("10")).toBe(false);
  });

  it("lit une sélection de formulaire, triée et sans doublon", () => {
    expect(rosterSizesSchema.parse(["40", "10", "10"])).toEqual([10, 40]);
    expect(rosterSizesSchema.parse([])).toEqual([]);
  });

  it("refuse une taille inconnue", () => {
    expect(rosterSizesSchema.safeParse(["25"]).success).toBe(false);
    expect(rosterSizesSchema.safeParse(["10", "20", "40", "10"]).success).toBe(false);
  });

  it("n'ouvre un raid qu'aux joueurs du roster de la même taille", () => {
    expect(canJoinRaid([10, 40], 40)).toBe(true);
    expect(canJoinRaid([10], 20)).toBe(false);
    expect(canJoinRaid([], 10)).toBe(false);
    expect(canJoinRaid([10, 20, 40], undefined)).toBe(false);
  });

  it("colore les badges selon la qualité : vert, bleu, violet", () => {
    expect(rosterBadgeClass(10)).toContain("#1eff00");
    expect(rosterBadgeClass(20)).toContain("#0070dd");
    expect(rosterBadgeClass(40)).toContain("#a335ee");
  });
});
