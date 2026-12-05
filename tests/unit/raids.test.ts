import { describe, expect, it } from "vitest";
import { getRaidInstance, RAID_INSTANCES, RAID_UNLOCK_DATE } from "@/lib/game/raids";

describe("référentiel des raids", () => {
  it("contient les trois raids de lancement avec leur taille", () => {
    expect(RAID_INSTANCES.map((r) => [r.slug, r.size])).toEqual([
      ["barrow-deeps", 10],
      ["hyjal-summit", 20],
      ["onyxias-lair", 40],
    ]);
  });

  it("a des identifiants uniques et des positions dans la carte", () => {
    const slugs = new Set(RAID_INSTANCES.map((r) => r.slug));
    expect(slugs.size).toBe(RAID_INSTANCES.length);
    for (const raid of RAID_INSTANCES) {
      expect(raid.map.x).toBeGreaterThan(0);
      expect(raid.map.x).toBeLessThan(1000);
      expect(raid.map.y).toBeGreaterThan(0);
      expect(raid.map.y).toBeLessThan(560);
    }
  });

  it("retrouve un raid par son identifiant", () => {
    expect(getRaidInstance("onyxias-lair")?.size).toBe(40);
    expect(getRaidInstance("inconnu")).toBeUndefined();
  });

  it("ouvre les raids le 9 décembre 2026", () => {
    expect(RAID_UNLOCK_DATE).toBe("2026-12-09");
  });
});
