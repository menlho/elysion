import { describe, expect, it } from "vitest";
import {
  DELETE_CONFIRMATION,
  parseDeleteAccountForm,
  parseUnlinkBattlenetForm,
} from "@/lib/account/schema";

function form(entries: Record<string, string>) {
  const data = new FormData();
  for (const [k, v] of Object.entries(entries)) data.set(k, v);
  return data;
}

describe("parseDeleteAccountForm", () => {
  it("accepte le mot de confirmation de la langue de la page", () => {
    expect(parseDeleteAccountForm(form({ confirm: "SUPPRIMER" }), "fr").success).toBe(true);
    expect(parseDeleteAccountForm(form({ confirm: " DELETE " }), "en").success).toBe(true);
    expect(DELETE_CONFIRMATION).toEqual({ fr: "SUPPRIMER", en: "DELETE" });
  });

  it("refuse un mot absent, mal recopié ou d'une autre langue", () => {
    expect(parseDeleteAccountForm(form({}), "fr").success).toBe(false);
    expect(parseDeleteAccountForm(form({ confirm: "" }), "fr").success).toBe(false);
    expect(parseDeleteAccountForm(form({ confirm: "supprimer" }), "fr").success).toBe(false);
    expect(parseDeleteAccountForm(form({ confirm: "DELETE" }), "fr").success).toBe(false);
    expect(parseDeleteAccountForm(form({ confirm: "SUPPRIMER".repeat(5) }), "fr").success).toBe(
      false,
    );
  });
});

describe("parseUnlinkBattlenetForm", () => {
  it("exige la case cochée", () => {
    expect(parseUnlinkBattlenetForm(form({ confirm: "on" })).success).toBe(true);
    expect(parseUnlinkBattlenetForm(form({})).success).toBe(false);
    expect(parseUnlinkBattlenetForm(form({ confirm: "yes" })).success).toBe(false);
  });
});
