import { describe, expect, it } from "vitest";
import {
  formatRaidDate,
  formatShortDate,
  parseGuildDateTime,
  toGuildDateTimeInput,
} from "@/lib/time";

describe("heure de Paris", () => {
  it("convertit une saisie d'hiver (UTC+1)", () => {
    expect(parseGuildDateTime("2026-12-09T21:00")?.toISOString()).toBe("2026-12-09T20:00:00.000Z");
  });

  it("convertit une saisie d'été (UTC+2)", () => {
    expect(parseGuildDateTime("2027-07-01T21:00")?.toISOString()).toBe("2027-07-01T19:00:00.000Z");
  });

  it("refuse une saisie invalide", () => {
    for (const bad of ["", "2026-13-01T10:00", "2026-12-09 21:00", "2026-12-09T25:00", "abc"]) {
      expect(parseGuildDateTime(bad)).toBeNull();
    }
  });

  it("fait l'aller-retour vers le champ datetime-local", () => {
    const date = parseGuildDateTime("2026-12-09T21:00")!;
    expect(toGuildDateTimeInput(date)).toBe("2026-12-09T21:00");
  });

  it("affiche la date en français et en anglais", () => {
    const date = new Date("2026-12-09T20:00:00Z");
    expect(formatRaidDate(date, "fr")).toMatch(/mercredi 9 décembre.*21:00/);
    expect(formatRaidDate(date, "en")).toMatch(/Wednesday.*9 December.*21:00/);
  });
});

describe("formatShortDate", () => {
  it("affiche la date à l'heure de Paris", () => {
    // 23 h 30 UTC le 31 décembre : déjà le 1er janvier à Paris.
    const date = new Date("2026-12-31T23:30:00Z");
    expect(formatShortDate(date, "fr")).toBe("1 janvier 2027");
    expect(formatShortDate(date, "en")).toBe("1 January 2027");
  });
});
