import { createHmac, timingSafeEqual } from "node:crypto";
import { z } from "zod";

/** Cookie du mode aperçu (« voir en tant que »). */
export const VIEW_AS_COOKIE = "elysion_view_as";
/** Durée de vie d'un aperçu : 2 heures. */
export const VIEW_AS_TTL_SECONDS = 2 * 60 * 60;
/** Cible spéciale : le site tel qu'un visiteur non connecté le voit. */
export const VISITOR_TARGET = "visitor";

const payloadSchema = z.object({
  /** Admin réel qui a lancé l'aperçu. */
  admin: z.string().min(1).max(64),
  /** Joueur affiché, ou `visitor`. */
  target: z.string().min(1).max(64),
  /** Expiration, en secondes depuis l'époque Unix. */
  exp: z.number().int().positive(),
});
export type ViewAsPayload = z.infer<typeof payloadSchema>;

function sign(data: string, secret: string): string {
  return createHmac("sha256", `view-as:${secret}`).update(data).digest("base64url");
}

export function createViewAsToken(
  admin: string,
  target: string,
  secret: string,
  now = Date.now(),
): string {
  const payload: ViewAsPayload = {
    admin,
    target,
    exp: Math.floor(now / 1000) + VIEW_AS_TTL_SECONDS,
  };
  const data = Buffer.from(JSON.stringify(payload)).toString("base64url");
  return `${data}.${sign(data, secret)}`;
}

/** Vérifie signature et expiration ; null au moindre doute. */
export function readViewAsToken(
  token: string | undefined,
  secret: string,
  now = Date.now(),
): ViewAsPayload | null {
  if (!token || token.length > 1024) return null;
  const [data, signature, extra] = token.split(".");
  if (!data || !signature || extra !== undefined) return null;
  const expected = Buffer.from(sign(data, secret));
  const received = Buffer.from(signature);
  if (expected.length !== received.length || !timingSafeEqual(expected, received)) return null;
  let json: unknown;
  try {
    json = JSON.parse(Buffer.from(data, "base64url").toString("utf8"));
  } catch {
    return null;
  }
  const parsed = payloadSchema.safeParse(json);
  if (!parsed.success || parsed.data.exp * 1000 <= now) return null;
  return parsed.data;
}
