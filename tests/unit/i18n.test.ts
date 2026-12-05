import { describe, expect, it } from "vitest";
import fr from "@/dictionaries/fr.json";
import en from "@/dictionaries/en.json";
import { defaultLocale, isLocale, localeFromPathname, negotiateLocale } from "@/lib/i18n/config";

function keys(obj: object, prefix = ""): string[] {
  return Object.entries(obj).flatMap(([k, v]) =>
    v && typeof v === "object" ? keys(v, `${prefix}${k}.`) : [`${prefix}${k}`],
  );
}

describe("negotiateLocale", () => {
  it("renvoie le français par défaut", () => {
    expect(defaultLocale).toBe("fr");
    expect(negotiateLocale(null)).toBe("fr");
    expect(negotiateLocale("")).toBe("fr");
    expect(negotiateLocale("de-DE,de;q=0.9")).toBe("fr");
  });

  it("respecte la préférence du navigateur", () => {
    expect(negotiateLocale("en-US,en;q=0.9")).toBe("en");
    expect(negotiateLocale("fr-FR,fr;q=0.9,en;q=0.8")).toBe("fr");
    expect(negotiateLocale("de;q=1, en;q=0.5")).toBe("en");
  });

  it("résiste à un en-tête malformé", () => {
    expect(negotiateLocale(";;;q=abc,,,")).toBe("fr");
  });
});

describe("localeFromPathname", () => {
  it("détecte la langue en tête du chemin", () => {
    expect(localeFromPathname("/fr")).toBe("fr");
    expect(localeFromPathname("/en/calendar")).toBe("en");
    expect(localeFromPathname("/")).toBeNull();
    expect(localeFromPathname("/french")).toBeNull();
    expect(localeFromPathname("/de/x")).toBeNull();
  });

  it("isLocale ne reconnaît que fr et en", () => {
    expect(isLocale("fr")).toBe(true);
    expect(isLocale("en")).toBe(true);
    expect(isLocale("FR")).toBe(false);
    expect(isLocale("__proto__")).toBe(false);
  });
});

describe("dictionnaires", () => {
  it("le français et l'anglais ont exactement les mêmes clés", () => {
    expect(keys(en).sort()).toEqual(keys(fr).sort());
  });

  it("aucune traduction n'est vide", () => {
    for (const dict of [fr, en]) {
      const flat = JSON.stringify(dict);
      expect(flat).not.toMatch(/:""/);
    }
  });
});
