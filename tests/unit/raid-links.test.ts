import { describe, expect, it } from "vitest";
import { loginPath, raidPath, safeReturnPath } from "@/lib/raids/links";

const id = "0b7f2c1e-4d3a-4f5b-9c8d-1a2b3c4d5e6f";

describe("liens des raids", () => {
  it("donne la page détaillée d'un raid dans la langue demandée", () => {
    expect(raidPath("fr", id)).toBe(`/fr/calendrier/${id}`);
    expect(raidPath("en", id)).toBe(`/en/calendrier/${id}`);
  });

  it("accepte un chemin interne du site comme retour après connexion", () => {
    expect(safeReturnPath(`/fr/calendrier/${id}`)).toBe(`/fr/calendrier/${id}`);
    expect(safeReturnPath("/en/compte")).toBe("/en/compte");
    expect(safeReturnPath("/fr")).toBe("/fr");
  });

  it.each([
    undefined,
    null,
    42,
    ["/fr/compte"],
    "",
    "/",
    "https://exemple.invalid/fr",
    "//exemple.invalid/fr",
    "/\\exemple.invalid",
    "/de/calendrier",
    "/fr/../admin",
    "/fr/calendrier?edit=1",
    "/fr/calendrier#raid",
    "/fr//exemple.invalid",
    "/fr/Calendrier",
    `/fr/${"a".repeat(300)}`,
  ])("refuse le retour %j (aucune redirection ouverte)", (value) => {
    expect(safeReturnPath(value)).toBeNull();
  });

  it("invite à se connecter puis ramène sur le raid", () => {
    expect(loginPath("fr", raidPath("fr", id))).toBe(
      `/fr/connexion?suite=${encodeURIComponent(`/fr/calendrier/${id}`)}`,
    );
  });

  it("ignore un retour douteux et renvoie vers la connexion simple", () => {
    expect(loginPath("en", "//exemple.invalid")).toBe("/en/connexion");
  });
});
