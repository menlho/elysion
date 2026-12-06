import { describe, expect, it } from "vitest";
import { parseRaidForm, parseRaidId, parseReviewNoteForm } from "@/lib/raids/schema";

function form(values: Record<string, string>) {
  const data = new FormData();
  for (const [k, v] of Object.entries(values)) data.set(k, v);
  return data;
}

const valid = {
  instanceSlug: "onyxias-lair",
  startsAt: "2030-01-15T21:00",
  needTank: "2",
  needHeal: "8",
  needDps: "30",
  notes: "  Consommables conseillés  ",
};

describe("formulaire de raid", () => {
  it("convertit l'heure de Paris en UTC et nettoie les notes", () => {
    const input = parseRaidForm(form(valid));
    expect(input).toEqual({
      instanceSlug: "onyxias-lair",
      startsAt: new Date("2030-01-15T20:00:00.000Z"),
      needTank: 2,
      needHeal: 8,
      needDps: 30,
      notes: "Consommables conseillés",
    });
  });

  it("transforme des notes vides ou absentes en null", () => {
    expect(parseRaidForm(form({ ...valid, notes: "   " }))?.notes).toBeNull();
    const { notes, ...withoutNotes } = valid;
    void notes;
    expect(parseRaidForm(form(withoutNotes))?.notes).toBeNull();
  });

  it.each([
    ["raid inconnu", { instanceSlug: "naxxramas" }],
    ["date invalide", { startsAt: "15/01/2030 21:00" }],
    ["besoin négatif", { needTank: "-1" }],
    ["besoin décimal", { needHeal: "1.5" }],
    ["besoin trop grand", { needDps: "41" }],
    ["notes trop longues", { notes: "x".repeat(501) }],
  ])("refuse : %s", (_, patch) => {
    expect(parseRaidForm(form({ ...valid, ...patch }))).toBeNull();
  });

  it("n'accepte qu'un UUID comme identifiant", () => {
    const id = "6f1c2a7e-1b2c-4d3e-8f90-123456789abc";
    expect(parseRaidId(id)).toBe(id);
    expect(parseRaidId("1 or 1=1")).toBeNull();
    expect(parseRaidId(null)).toBeNull();
  });
});

describe("commentaire de bilan", () => {
  const id = "11111111-1111-4111-8111-111111111111";
  it("nettoie le texte et efface un commentaire vide", () => {
    expect(parseReviewNoteForm(form({ id, note: "  Bon raid  " }))).toEqual({
      id,
      note: "Bon raid",
    });
    expect(parseReviewNoteForm(form({ id, note: "   " }))).toEqual({ id, note: null });
    expect(parseReviewNoteForm(form({ id }))).toEqual({ id, note: null });
  });
  it("refuse un identifiant invalide ou un texte trop long", () => {
    expect(parseReviewNoteForm(form({ id: "x", note: "ok" }))).toBeNull();
    expect(parseReviewNoteForm(form({ id, note: "a".repeat(1001) }))).toBeNull();
  });
});
