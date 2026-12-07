import { adler32 } from "@/lib/raids/import-string";

/**
 * Exemples de référence de la norme ELY1 (`docs/norme-import-raid.md`, §5).
 * L'encodeur Lua de l'addon doit produire exactement ces chaînes.
 */
export const EXAMPLE_A =
  "ELY1:YWRkb247Rm9yZXZlckVseXNpb247MC4xMS4wCnJhaWQ7b255eGlhcy1sYWlyOzIwMjYtMTItMDlUMjE6MDA7NDAKbmVlZDsyOzg7MzAKbm90ZTtQdWxsIMOgIDIxaDE1ICUzQiByZW5kZXotdm91cyBkZXZhbnQgbCdlbnRyw6llJTBBVm9jYWwgb3V2ZXJ0IGTDqHMgMjBoNDUKczsxO1dBUlJJT1I7VDtLYXJhYmEtTGFzb3JjacOocmUKczsyO1BSSUVTVDtIO0x1bWVuLURvcsOpCnM7MztNQUdFO0Q7CnM7NjtEUlVJRDtIO0ZldWlsbGUtRHVtYXRpbgpzdW07M2I0ZDUzM2EK";

export const EXAMPLE_B =
  "ELY1:YWRkb247Rm9yZXZlckVseXNpb247MC4xMS4wCnJhaWQ7YmFycm93LWRlZXBzOzIwMjYtMTItMTJUMjA6MzA7MTAKc3VtO2YyYzkxNDI1Cg==";

/** Encode des lignes (sans `sum`) comme l'addon : somme Adler-32, UTF-8, base64, préfixe. */
export function encodeLines(lines: string[], { checksum }: { checksum?: string } = {}): string {
  const body = lines.map((l) => `${l}\n`).join("");
  const sum = checksum ?? adler32(new TextEncoder().encode(body));
  return encodeText(`${body}sum;${sum}\n`);
}

/** Encode un texte déjà complet (pour fabriquer des chaînes volontairement fausses). */
export function encodeText(text: string): string {
  return `ELY1:${Buffer.from(text, "utf-8").toString("base64")}`;
}

export const HEADER = ["addon;ForeverElysion;0.11.0", "raid;onyxias-lair;2030-01-15T21:00;40"];
