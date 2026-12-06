import { describe, expect, it } from "vitest";
import {
  countSignedUp,
  isInCalendar,
  generateShareCode,
  isShareCode,
  shareDescription,
  sharePath,
  shareUrl,
  SHARE_CODE_LENGTH,
} from "@/lib/raids/share";
import fr from "@/dictionaries/fr.json";
import en from "@/dictionaries/en.json";

describe("code de partage", () => {
  it("génère des codes courts, valides et différents", () => {
    const codes = new Set(Array.from({ length: 200 }, () => generateShareCode()));
    expect(codes.size).toBe(200);
    for (const code of codes) {
      expect(code).toHaveLength(SHARE_CODE_LENGTH);
      expect(isShareCode(code)).toBe(true);
    }
  });

  it("rejette les octets qui biaiseraient la répartition", () => {
    // 252 à 255 sont écartés ; 0 → "0", 35 → "z", 36 → "0".
    const batches = [new Uint8Array([255, 252, 0, 35, 36, 253, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10])];
    const code = generateShareCode(() => batches.shift() ?? new Uint8Array(16));
    expect(code).toBe("0z012345");
  });

  it("redemande de l'aléa tant que le code n'est pas complet", () => {
    let calls = 0;
    const code = generateShareCode((size) => {
      calls += 1;
      return calls === 1 ? new Uint8Array(size).fill(255) : new Uint8Array(size).fill(10);
    });
    expect(code).toBe("aaaaaaaa");
    expect(calls).toBe(2);
  });

  it.each([
    ["abc12345", true],
    ["ABC12345", false],
    ["abc1234", false],
    ["abc123456", false],
    ["abc-1234", false],
    ["../admin", false],
    [undefined, false],
    [12345678, false],
  ])("isShareCode(%j) = %s", (value, expected) => {
    expect(isShareCode(value)).toBe(expected);
  });

  it("construit un lien court sans langue", () => {
    expect(sharePath("abc12345")).toBe("/r/abc12345");
    expect(shareUrl("https://elysion.example", "abc12345")).toBe(
      "https://elysion.example/r/abc12345",
    );
  });
});

describe("aperçu Discord", () => {
  it("compte présents et bench, pas les absents", () => {
    expect(countSignedUp(["present", "bench", "absent", "present"])).toBe(3);
    expect(countSignedUp([])).toBe(0);
  });

  it("décrit la date, le fuseau et les inscrits", () => {
    expect(
      shareDescription(
        { date: "mardi 8 décembre à 20:00", signedUp: 12, size: 40, cancelled: false },
        fr.share,
      ),
    ).toBe("Mardi 8 décembre à 20:00 (heure de Paris) · 12 inscrits / 40");
  });

  it("signale un raid annulé et une taille inconnue", () => {
    expect(
      shareDescription(
        { date: "Tuesday 8 December at 20:00", signedUp: 0, size: undefined, cancelled: true },
        en.share,
      ),
    ).toBe("Cancelled · Tuesday 8 December at 20:00 (Paris time) · 0 signed up / ?");
  });
});

describe("fenêtre du calendrier", () => {
  const now = new Date("2026-12-10T20:00:00Z");
  const at = (h: number) => new Date(now.getTime() + h * 3600 * 1000);

  it("garde un raid à venir ou commencé depuis moins de 6 h", () => {
    expect(isInCalendar({ startsAt: at(24), status: "scheduled" }, now)).toBe(true);
    expect(isInCalendar({ startsAt: at(-6), status: "scheduled" }, now)).toBe(true);
  });

  it("écarte un raid passé ou annulé", () => {
    expect(isInCalendar({ startsAt: at(-7), status: "scheduled" }, now)).toBe(false);
    expect(isInCalendar({ startsAt: at(24), status: "cancelled" }, now)).toBe(false);
  });
});
