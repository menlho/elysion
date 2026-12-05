import { describe, expect, it } from "vitest";
import { getDictionary } from "@/lib/i18n/dictionaries";

describe("getDictionary", () => {
  it("charge le dictionnaire de chaque langue", async () => {
    expect((await getDictionary("fr")).nav.calendar).toBe("Calendrier");
    expect((await getDictionary("en")).nav.calendar).toBe("Calendar");
  });
});
