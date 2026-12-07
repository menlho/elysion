import { classBySlug, isRoleAllowed, type CombatRole } from "@/lib/game/classes";
import { getRaidInstance, type RaidSize } from "@/lib/game/raids";
import { parseGuildDateTime, toGuildDateTimeInput } from "@/lib/time";

/**
 * Décodage de la chaîne d'import de raid générée par l'addon (norme ELY1).
 * Fonction pure : rien n'est exécuté, rien n'est écrit. Voir `docs/norme-import-raid.md`.
 */

export const IMPORT_PREFIX = "ELY1:";
export const MAX_RAW_LENGTH = 12_000;
export const MAX_DECODED_BYTES = 8_192;
export const MAX_NOTE_LENGTH = 500;
export const MAX_PLAYER_LENGTH = 40;

export type RaidImportErrorCode =
  | "empty"
  | "too_long"
  | "unknown_version"
  | "not_elysion"
  | "invalid_base64"
  | "invalid_utf8"
  | "missing_newline"
  | "empty_line"
  | "bad_checksum"
  | "bad_order"
  | "missing_record"
  | "duplicate_record"
  | "unknown_record"
  | "bad_field_count"
  | "bad_addon"
  | "unknown_instance"
  | "bad_date"
  | "size_mismatch"
  | "bad_need"
  | "bad_note"
  | "bad_slot"
  | "duplicate_slot"
  | "unknown_class"
  | "role_not_allowed"
  | "bad_player"
  | "duplicate_player"
  | "bad_escape";

export type RaidImportError = { code: RaidImportErrorCode; line?: number };

export type RaidImportSlot = {
  /** Case 1 à la taille du raid. */
  position: number;
  /** Groupe de 5 : `ceil(case / 5)`. */
  group: number;
  classSlug: string;
  role: CombatRole;
  /** `Nom-Surnom` tel qu'envoyé par l'addon ; null pour une place à pourvoir. */
  player: string | null;
};

export type RaidImport = {
  addon: { name: "ForeverElysion"; version: string };
  instanceSlug: string;
  startsAt: Date;
  size: RaidSize;
  /** Besoins de la ligne `need`, sinon comptés sur les cases. */
  needs: Record<CombatRole, number>;
  /** true si les besoins viennent de la ligne `need`. */
  explicitNeeds: boolean;
  notes: string | null;
  slots: RaidImportSlot[];
};

export type RaidImportResult =
  { ok: true; value: RaidImport } | { ok: false; error: RaidImportError };

const CLASS_FILES: Record<string, string> = {
  WARRIOR: "warrior",
  PALADIN: "paladin",
  HUNTER: "hunter",
  ROGUE: "rogue",
  PRIEST: "priest",
  SHAMAN: "shaman",
  MAGE: "mage",
  WARLOCK: "warlock",
  DRUID: "druid",
};

const ROLE_LETTERS: Record<string, CombatRole> = { T: "tank", H: "heal", D: "dps" };

/** Somme Adler-32 d'une suite d'octets, en 8 caractères hexadécimaux minuscules. */
export function adler32(bytes: Uint8Array): string {
  let a = 1;
  let b = 0;
  for (const x of bytes) {
    a = (a + x) % 65521;
    b = (b + a) % 65521;
  }
  return ((b * 65536 + a) >>> 0).toString(16).padStart(8, "0");
}

/** Inverse de l'échappement de la norme (§3.3) ; null si une séquence `%` est inconnue. */
export function unescapeField(value: string): string | null {
  let invalid = false;
  const out = value.replace(/%(..)?/g, (_, code: string | undefined) => {
    switch (code) {
      case "3B":
        return ";";
      case "0A":
        return "\n";
      case "7C":
        return "|";
      case "25":
        return "%";
      default:
        invalid = true;
        return "";
    }
  });
  return invalid ? null : out;
}

/** Nombre de caractères (points de code), comme l'addon les compte. */
function charLength(value: string): number {
  return [...value].length;
}

/** Clé de comparaison d'un nom de joueur : NFC, minuscules, espaces et tirets réduits à « - ». */
export function playerKey(value: string): string {
  return value
    .normalize("NFC")
    .toLocaleLowerCase("fr")
    .trim()
    .replace(/[\s-]+/g, "-");
}

const BASE64 = /^(?:[A-Za-z0-9+/]{4})*(?:[A-Za-z0-9+/]{2}==|[A-Za-z0-9+/]{3}=)?$/;
const INTEGER = /^(?:0|[1-9]\d{0,2})$/;
const VERSION = /^\d{1,3}\.\d{1,3}\.\d{1,3}$/;
const DATE = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/;

function fail(code: RaidImportErrorCode, line?: number): RaidImportResult {
  return { ok: false, error: line === undefined ? { code } : { code, line } };
}

function decodeEnvelope(raw: string): { ok: true; text: string } | RaidImportResult {
  // Un copier-coller peut couper la chaîne : on retire tout blanc.
  const compact = raw.replace(/\s+/g, "");
  if (compact === "") return fail("empty");
  if (compact.length > MAX_RAW_LENGTH) return fail("too_long");
  if (!compact.startsWith(IMPORT_PREFIX)) {
    return /^ELY\d+:/.test(compact) ? fail("unknown_version") : fail("not_elysion");
  }
  const payload = compact.slice(IMPORT_PREFIX.length);
  if (payload === "" || payload.length % 4 !== 0 || !BASE64.test(payload)) {
    return fail("invalid_base64");
  }
  const bytes = Uint8Array.from(Buffer.from(payload, "base64"));
  if (bytes.length > MAX_DECODED_BYTES) return fail("too_long");
  let text: string;
  try {
    text = new TextDecoder("utf-8", { fatal: true, ignoreBOM: true }).decode(bytes);
  } catch {
    return fail("invalid_utf8");
  }
  return { ok: true, text };
}

/** Décode et valide une chaîne ELY1. La première erreur arrête la lecture. */
export function parseRaidImport(raw: string): RaidImportResult {
  const envelope = decodeEnvelope(raw);
  if (!("text" in envelope)) return envelope;
  const { text } = envelope;

  if (!text.endsWith("\n")) return fail("missing_newline");
  const lines = text.slice(0, -1).split("\n");
  const emptyAt = lines.findIndex((l) => l === "");
  if (emptyAt !== -1) return fail("empty_line", emptyAt + 1);

  // Somme de contrôle : dernière ligne, sur tout ce qui la précède.
  const last = lines[lines.length - 1];
  const sumMatch = /^sum;([0-9a-f]{8})$/.exec(last);
  if (!sumMatch)
    return fail(last.startsWith("sum;") ? "bad_checksum" : "missing_record", lines.length);
  const body = lines
    .slice(0, -1)
    .map((l) => `${l}\n`)
    .join("");
  if (adler32(new TextEncoder().encode(body)) !== sumMatch[1]) {
    return fail("bad_checksum", lines.length);
  }

  // Ordre imposé : addon, raid, need?, note?, s*, sum.
  const ORDER: Record<string, number> = { addon: 1, raid: 2, need: 3, note: 4, s: 5 };
  const SINGLE = new Set(["addon", "raid", "need", "note"]);
  const seen = new Set<string>();
  let rank = 0;

  let addonVersion: string | null = null;
  let instanceSlug: string | null = null;
  let startsAt: Date | null = null;
  let size: RaidSize | null = null;
  let needs: Record<CombatRole, number> | null = null;
  let notes: string | null = null;
  const slots: RaidImportSlot[] = [];
  const players = new Set<string>();

  for (let i = 0; i < lines.length - 1; i++) {
    const lineNo = i + 1;
    const fields = lines[i].split(";");
    const type = fields[0];
    const order = ORDER[type];
    if (order === undefined) return fail(type === "sum" ? "bad_order" : "unknown_record", lineNo);
    if (order < rank) return fail("bad_order", lineNo);
    if (SINGLE.has(type) && seen.has(type)) return fail("duplicate_record", lineNo);
    if (type !== "addon" && !seen.has("addon")) return fail("bad_order", lineNo);
    if (order > 2 && !seen.has("raid")) return fail("bad_order", lineNo);
    rank = order;
    seen.add(type);

    switch (type) {
      case "addon": {
        if (fields.length !== 3) return fail("bad_field_count", lineNo);
        if (fields[1] !== "ForeverElysion" || !VERSION.test(fields[2])) {
          return fail("bad_addon", lineNo);
        }
        addonVersion = fields[2];
        break;
      }
      case "raid": {
        if (fields.length !== 4) return fail("bad_field_count", lineNo);
        const instance = getRaidInstance(fields[1]);
        if (!instance) return fail("unknown_instance", lineNo);
        const date = DATE.test(fields[2]) ? parseGuildDateTime(fields[2]) : null;
        // Refuse les dates qui « débordent » (31 février) : la relecture doit redonner la saisie.
        if (!date || toGuildDateTimeInput(date) !== fields[2]) return fail("bad_date", lineNo);
        if (fields[3] !== String(instance.size)) return fail("size_mismatch", lineNo);
        instanceSlug = instance.slug;
        startsAt = date;
        size = instance.size;
        break;
      }
      case "need": {
        if (fields.length !== 4) return fail("bad_field_count", lineNo);
        if (!fields.slice(1).every((f) => INTEGER.test(f))) return fail("bad_need", lineNo);
        const [tank, heal, dps] = fields.slice(1).map(Number);
        if ([tank, heal, dps].some((n) => n > 40) || tank + heal + dps > (size ?? 0)) {
          return fail("bad_need", lineNo);
        }
        needs = { tank, heal, dps };
        break;
      }
      case "note": {
        if (fields.length !== 2) return fail("bad_field_count", lineNo);
        const value = unescapeField(fields[1]);
        if (value === null) return fail("bad_escape", lineNo);
        if (value.trim() === "" || charLength(value) > MAX_NOTE_LENGTH) {
          return fail("bad_note", lineNo);
        }
        notes = value.trim();
        break;
      }
      case "s": {
        if (fields.length !== 5) return fail("bad_field_count", lineNo);
        const [, posText, classFile, roleLetter, rawPlayer] = fields;
        if (!INTEGER.test(posText)) return fail("bad_slot", lineNo);
        const position = Number(posText);
        if (position < 1 || position > (size ?? 0)) return fail("bad_slot", lineNo);
        const previous = slots[slots.length - 1];
        if (previous && position <= previous.position) {
          return fail(position === previous.position ? "duplicate_slot" : "bad_order", lineNo);
        }
        const classSlug = CLASS_FILES[classFile];
        if (!classSlug || !classBySlug(classSlug)) return fail("unknown_class", lineNo);
        const role = ROLE_LETTERS[roleLetter];
        if (!role || !isRoleAllowed(classSlug, role)) return fail("role_not_allowed", lineNo);
        let player: string | null = null;
        if (rawPlayer !== "") {
          const value = unescapeField(rawPlayer);
          if (value === null) return fail("bad_escape", lineNo);
          const trimmed = value.trim();
          if (trimmed === "" || charLength(trimmed) > MAX_PLAYER_LENGTH || /[\n|]/.test(trimmed)) {
            return fail("bad_player", lineNo);
          }
          const key = playerKey(trimmed);
          if (players.has(key)) return fail("duplicate_player", lineNo);
          players.add(key);
          player = trimmed;
        }
        slots.push({ position, group: Math.ceil(position / 5), classSlug, role, player });
        break;
      }
    }
  }

  if (!addonVersion || !instanceSlug || !startsAt || !size) {
    return fail("missing_record");
  }

  const counted: Record<CombatRole, number> = { tank: 0, heal: 0, dps: 0 };
  for (const slot of slots) counted[slot.role] += 1;

  return {
    ok: true,
    value: {
      addon: { name: "ForeverElysion", version: addonVersion },
      instanceSlug,
      startsAt,
      size,
      needs: needs ?? counted,
      explicitNeeds: needs !== null,
      notes,
      slots,
    },
  };
}
