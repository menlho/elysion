import { describe, expect, it } from "vitest";
import {
  adler32,
  parseRaidImport,
  playerKey,
  unescapeField,
  type RaidImportErrorCode,
} from "@/lib/raids/import-string";
import { EXAMPLE_A, EXAMPLE_B, encodeLines, encodeText, HEADER } from "../support/ely1";

function errorOf(raw: string): { code: RaidImportErrorCode; line?: number } | null {
  const result = parseRaidImport(raw);
  return result.ok ? null : result.error;
}

describe("norme ELY1 : exemples de référence", () => {
  it("lit l'exemple A à l'identique", () => {
    const result = parseRaidImport(EXAMPLE_A);
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.value).toEqual({
      addon: { name: "ForeverElysion", version: "0.11.0" },
      instanceSlug: "onyxias-lair",
      // 21:00 à Paris en hiver = 20:00 UTC.
      startsAt: new Date("2026-12-09T20:00:00.000Z"),
      size: 40,
      needs: { tank: 2, heal: 8, dps: 30 },
      explicitNeeds: true,
      notes: "Pull à 21h15 ; rendez-vous devant l'entrée\nVocal ouvert dès 20h45",
      slots: [
        { position: 1, group: 1, classSlug: "warrior", role: "tank", player: "Karaba-Lasorcière" },
        { position: 2, group: 1, classSlug: "priest", role: "heal", player: "Lumen-Doré" },
        { position: 3, group: 1, classSlug: "mage", role: "dps", player: null },
        { position: 6, group: 2, classSlug: "druid", role: "heal", player: "Feuille-Dumatin" },
      ],
    });
  });

  it("lit l'exemple B (minimum) et compte les besoins sur les cases", () => {
    const result = parseRaidImport(EXAMPLE_B);
    expect(result.ok && result.value).toMatchObject({
      instanceSlug: "barrow-deeps",
      size: 10,
      needs: { tank: 0, heal: 0, dps: 0 },
      explicitNeeds: false,
      notes: null,
      slots: [],
    });
  });

  it("tolère les blancs et sauts de ligne ajoutés par un copier-coller", () => {
    const cut = `  ${EXAMPLE_A.slice(0, 50)}\n${EXAMPLE_A.slice(50, 120)} \r\n\t${EXAMPLE_A.slice(120)}\n`;
    expect(parseRaidImport(cut).ok).toBe(true);
  });

  it("compte les rôles des cases quand la ligne need est absente", () => {
    const raw = encodeLines([
      ...HEADER,
      "s;1;WARRIOR;T;A-B",
      "s;2;PRIEST;H;",
      "s;3;MAGE;D;",
      "s;4;ROGUE;D;",
    ]);
    const result = parseRaidImport(raw);
    expect(result.ok && result.value.needs).toEqual({ tank: 1, heal: 1, dps: 2 });
  });
});

describe("norme ELY1 : enveloppe", () => {
  it.each<[string, string, RaidImportErrorCode]>([
    ["vide", "   ", "empty"],
    ["trop longue", `ELY1:${"A".repeat(12_000)}`, "too_long"],
    ["autre version", "ELY2:AAAA", "unknown_version"],
    ["autre préfixe", "!WA:2!abc", "not_elysion"],
    ["base64 vide", "ELY1:", "invalid_base64"],
    ["base64 invalide", "ELY1:abc$", "invalid_base64"],
    ["longueur base64", "ELY1:abcde", "invalid_base64"],
    ["base64 URL", "ELY1:ab-_", "invalid_base64"],
    [
      "UTF-8 invalide",
      `ELY1:${Buffer.from([0xff, 0xfe, 0x0a]).toString("base64")}`,
      "invalid_utf8",
    ],
    ["décodé trop long", encodeText("a".repeat(8_193)), "too_long"],
    ["sans saut final", encodeText("addon;ForeverElysion;0.11.0"), "missing_newline"],
    ["ligne vide", encodeText("addon;ForeverElysion;0.11.0\n\nsum;00000000\n"), "empty_line"],
  ])("refuse une chaîne %s", (_, raw, code) => {
    expect(errorOf(raw)?.code).toBe(code);
  });

  it("refuse une somme de contrôle fausse ou absente", () => {
    expect(errorOf(encodeLines(HEADER, { checksum: "00000000" }))).toEqual({
      code: "bad_checksum",
      line: 3,
    });
    expect(errorOf(encodeText(`${HEADER.join("\n")}\nsum;XYZ\n`))?.code).toBe("bad_checksum");
    expect(errorOf(encodeText(`${HEADER.join("\n")}\n`))?.code).toBe("missing_record");
  });
});

describe("norme ELY1 : enregistrements", () => {
  it.each<[string, string[], RaidImportErrorCode, number?]>([
    ["type inconnu", [...HEADER, "foo;1"], "unknown_record", 3],
    ["sum au milieu", [...HEADER, "sum;00000000"], "bad_order", 3],
    ["raid avant addon", [HEADER[1], HEADER[0]], "bad_order", 1],
    ["need après une case", [...HEADER, "s;1;MAGE;D;", "need;1;1;1"], "bad_order", 4],
    ["raid manquant", [HEADER[0], "need;1;1;1"], "bad_order", 2],
    ["addon seul", [HEADER[0]], "missing_record"],
    ["raid en double", [...HEADER, HEADER[1]], "duplicate_record", 3],
    ["champ en trop", ["addon;ForeverElysion;0.11.0;x", HEADER[1]], "bad_field_count", 1],
    ["autre addon", ["addon;Autre;0.11.0", HEADER[1]], "bad_addon", 1],
    ["version invalide", ["addon;ForeverElysion;v1", HEADER[1]], "bad_addon", 1],
    [
      "instance inconnue",
      [HEADER[0], "raid;molten-core;2030-01-15T21:00;40"],
      "unknown_instance",
      2,
    ],
    ["date invalide", [HEADER[0], "raid;onyxias-lair;15/01/2030 21h;40"], "bad_date", 2],
    ["date impossible", [HEADER[0], "raid;onyxias-lair;2030-02-31T21:00;40"], "bad_date", 2],
    [
      "taille incohérente",
      [HEADER[0], "raid;onyxias-lair;2030-01-15T21:00;20"],
      "size_mismatch",
      2,
    ],
    ["raid incomplet", [HEADER[0], "raid;onyxias-lair;2030-01-15T21:00"], "bad_field_count", 2],
    ["besoins non entiers", [...HEADER, "need;1;x;3"], "bad_need", 3],
    ["besoins trop nombreux", [...HEADER, "need;10;10;30"], "bad_need", 3],
    ["besoin négatif", [...HEADER, "need;-1;1;1"], "bad_need", 3],
    ["note vide", [...HEADER, "note; "], "bad_note", 3],
    ["note trop longue", [...HEADER, `note;${"é".repeat(501)}`], "bad_note", 3],
    ["échappement inconnu", [...HEADER, "note;100%"], "bad_escape", 3],
    ["case hors raid", [...HEADER, "s;41;MAGE;D;"], "bad_slot", 3],
    ["case zéro", [...HEADER, "s;0;MAGE;D;"], "bad_slot", 3],
    ["case en double", [...HEADER, "s;2;MAGE;D;", "s;2;MAGE;D;"], "duplicate_slot", 4],
    ["cases en désordre", [...HEADER, "s;3;MAGE;D;", "s;2;MAGE;D;"], "bad_order", 4],
    ["classe inconnue", [...HEADER, "s;1;DEATHKNIGHT;D;"], "unknown_class", 3],
    ["classe en minuscules", [...HEADER, "s;1;mage;D;"], "unknown_class", 3],
    ["rôle interdit", [...HEADER, "s;1;MAGE;T;"], "role_not_allowed", 3],
    ["rôle inconnu", [...HEADER, "s;1;MAGE;X;"], "role_not_allowed", 3],
    ["joueur trop long", [...HEADER, `s;1;MAGE;D;${"a".repeat(41)}`], "bad_player", 3],
    ["joueur blanc", [...HEADER, "s;1;MAGE;D; "], "bad_player", 3],
    ["joueur avec |", [...HEADER, "s;1;MAGE;D;A%7CB"], "bad_player", 3],
    ["joueur mal échappé", [...HEADER, "s;1;MAGE;D;A%zz"], "bad_escape", 3],
    ["case incomplète", [...HEADER, "s;1;MAGE;D"], "bad_field_count", 3],
    [
      "joueur en double",
      [...HEADER, "s;1;MAGE;D;Karaba-Lasorcière", "s;2;MAGE;D;karaba-lasorcière"],
      "duplicate_player",
      4,
    ],
  ])("refuse : %s", (_, lines, code, line) => {
    const error = errorOf(encodeLines(lines));
    expect(error?.code).toBe(code);
    if (line !== undefined) expect(error?.line).toBe(line);
  });

  it("accepte une note avec ; et sauts de ligne échappés", () => {
    const result = parseRaidImport(encodeLines([...HEADER, "note;a%3Bb%0Ac%25d"]));
    expect(result.ok && result.value.notes).toBe("a;b\nc%d");
  });
});

describe("outils de la norme", () => {
  it("calcule Adler-32 comme la référence", () => {
    expect(adler32(new TextEncoder().encode("Wikipedia"))).toBe("11e60398");
    expect(adler32(new Uint8Array())).toBe("00000001");
  });

  it("déséchappe dans le bon ordre", () => {
    expect(unescapeField("%253B")).toBe("%3B");
    expect(unescapeField("%7C%0A")).toBe("|\n");
    expect(unescapeField("%3b")).toBeNull();
    expect(unescapeField("fin%")).toBeNull();
  });

  it("compare les noms sans tenir compte de la casse ni des espaces", () => {
    expect(playerKey("Karaba-La Sorcière")).toBe(playerKey("karaba-la-sorcière"));
    expect(playerKey("Lumen-Doré")).not.toBe(playerKey("Lumen-Dore"));
  });
});
