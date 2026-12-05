import { describe, expect, it } from "vitest";
import {
  parseProfessionsForm,
  professionById,
  professionBySlug,
  PROFESSIONS,
  sortProfessions,
} from "@/lib/game/professions";

function form(entries: Record<string, string | string[]>) {
  const data = new FormData();
  for (const [key, value] of Object.entries(entries)) {
    for (const v of Array.isArray(value) ? value : [value]) data.append(key, v);
  }
  return data;
}

describe("professions", () => {
  it("a des slugs et des identifiants Blizzard uniques", () => {
    expect(new Set(PROFESSIONS.map((p) => p.slug)).size).toBe(PROFESSIONS.length);
    expect(new Set(PROFESSIONS.map((p) => p.id)).size).toBe(PROFESSIONS.length);
    expect(professionById(171)?.slug).toBe("alchemy");
    expect(professionBySlug("first-aid")?.kind).toBe("secondary");
    expect(professionBySlug("inconnu")).toBeUndefined();
  });

  it("lit les métiers cochés et leur niveau facultatif", () => {
    const parsed = parseProfessionsForm(
      form({
        profession: ["alchemy", "cooking"],
        "skill-alchemy": "275",
        "skill-cooking": "",
        "skill-mining": "300", // non coché : ignoré
      }),
    );
    expect(parsed.success && parsed.data).toEqual([
      { slug: "alchemy", skill: 275 },
      { slug: "cooking", skill: null },
    ]);
  });

  it("refuse plus de deux métiers principaux", () => {
    const parsed = parseProfessionsForm(form({ profession: ["alchemy", "mining", "tailoring"] }));
    expect(parsed.success).toBe(false);
  });

  it("accepte deux principaux et tous les secondaires", () => {
    const parsed = parseProfessionsForm(
      form({ profession: ["alchemy", "mining", "cooking", "fishing", "first-aid"] }),
    );
    expect(parsed.success).toBe(true);
  });

  it("refuse un métier inconnu, un doublon ou un niveau hors limites", () => {
    expect(parseProfessionsForm(form({ profession: ["jewelcrafting"] })).success).toBe(false);
    expect(parseProfessionsForm(form({ profession: ["alchemy", "alchemy"] })).success).toBe(false);
    expect(
      parseProfessionsForm(form({ profession: "alchemy", "skill-alchemy": "301" })).success,
    ).toBe(false);
    expect(
      parseProfessionsForm(form({ profession: "alchemy", "skill-alchemy": "0" })).success,
    ).toBe(false);
    expect(
      parseProfessionsForm(form({ profession: "alchemy", "skill-alchemy": "1e2" })).success,
    ).toBe(false);
  });

  it("trie les principaux avant les secondaires", () => {
    expect(
      sortProfessions([{ slug: "cooking" }, { slug: "tailoring" }, { slug: "alchemy" }]).map(
        (p) => p.slug,
      ),
    ).toEqual(["alchemy", "tailoring", "cooking"]);
  });
});
