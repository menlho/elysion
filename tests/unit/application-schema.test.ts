import { describe, expect, it } from "vitest";
import { applicationInputSchema, parseApplicationForm } from "@/lib/applications/schema";

const valid = {
  characterName: "Thalren",
  battletag: "Thalren#2187",
  age: "27",
  availability: "Mercredi et dimanche soir",
  message: "Prêtre soigneur.",
};

function form(values: Record<string, string>) {
  const data = new FormData();
  for (const [k, v] of Object.entries(values)) data.set(k, v);
  return data;
}

describe("candidature : validation", () => {
  it("accepte une saisie complète et convertit l'âge", () => {
    expect(parseApplicationForm(form(valid))).toEqual({ ...valid, age: 27 });
  });

  it("accepte les noms accentués et nettoie les espaces", () => {
    const parsed = parseApplicationForm(
      form({ ...valid, characterName: "  Élùne ", battletag: " Élùne #12345 " }),
    );
    expect(parsed?.characterName).toBe("Élùne");
    expect(parsed?.battletag).toBe("Élùne#12345");
  });

  it.each([
    ["characterName", "A"],
    ["characterName", "Thalren2"],
    ["characterName", "Treizelettres"],
    ["battletag", "Thalren"],
    ["battletag", "Th#1234"],
    ["battletag", "Thalren#12"],
    ["battletag", "Thal ren#1234x"],
    ["age", "12"],
    ["age", "100"],
    ["age", "27.5"],
    ["age", ""],
    ["availability", "   "],
    ["message", ""],
    ["message", "x".repeat(2001)],
    ["availability", "x".repeat(501)],
  ])("refuse %s = %j", (field, value) => {
    expect(parseApplicationForm(form({ ...valid, [field]: value }))).toBeNull();
  });

  it("refuse un champ manquant ou non textuel", () => {
    const data = form(valid);
    data.delete("message");
    expect(parseApplicationForm(data)).toBeNull();
    const withFile = form(valid);
    withFile.set("message", new Blob(["x"]));
    expect(parseApplicationForm(withFile)).toBeNull();
  });

  it("retire les caractères de contrôle mais garde les retours à la ligne", () => {
    const parsed = applicationInputSchema.parse({
      ...valid,
      message: "Ligne 1\u0000\nLigne 2\u0007",
    });
    expect(parsed.message).toBe("Ligne 1\nLigne 2");
  });
});
