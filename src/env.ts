import "server-only";
import { z } from "zod";
import { resolveDatabaseUrl } from "@/lib/database-url";

/**
 * Variables d'environnement serveur, validées au premier accès.
 * Aucune valeur secrète n'a de valeur par défaut.
 */
const optional = z
  .string()
  .optional()
  .transform((v) => (v && v.trim() !== "" ? v.trim() : undefined));

/** Fragments des secrets d'exemple publiés dans le dépôt. */
const PUBLIC_PLACEHOLDER_SECRETS = ["change-me", "ci-only-secret"];

const serverEnvSchema = z
  .object({
    NODE_ENV: z.enum(["development", "test", "production"]).default("development"),
    DATABASE_URL: z
      .string()
      .min(1)
      .refine((v) => v.startsWith("postgres://") || v.startsWith("postgresql://"), {
        message: "DATABASE_URL doit être une URL PostgreSQL",
      }),
    BETTER_AUTH_SECRET: optional,
    BETTER_AUTH_URL: optional,
    DISCORD_CLIENT_ID: optional,
    DISCORD_CLIENT_SECRET: optional,
    BATTLENET_CLIENT_ID: optional,
    BATTLENET_CLIENT_SECRET: optional,
    /**
     * Identifiants Discord (séparés par des virgules) des comptes protégés : admins dès leur
     * première connexion, intouchables, seuls à nommer ou retirer un admin.
     */
    ADMIN_DISCORD_IDS: optional,
  })
  .superRefine((env, ctx) => {
    // Le secret d'exemple de docker-compose.yml est public : jamais derrière un vrai HTTPS.
    if (
      env.BETTER_AUTH_URL?.startsWith("https://") &&
      env.BETTER_AUTH_SECRET &&
      PUBLIC_PLACEHOLDER_SECRETS.some((p) => env.BETTER_AUTH_SECRET?.includes(p))
    ) {
      ctx.addIssue({
        code: "custom",
        path: ["BETTER_AUTH_SECRET"],
        message: "secret d'exemple interdit sur un site public",
      });
    }
    if (
      env.NODE_ENV === "production" &&
      (!env.BETTER_AUTH_SECRET || env.BETTER_AUTH_SECRET.length < 32)
    ) {
      ctx.addIssue({
        code: "custom",
        path: ["BETTER_AUTH_SECRET"],
        message: "32 caractères minimum en production",
      });
    }
  });

export type ServerEnv = z.infer<typeof serverEnvSchema>;

let cached: ServerEnv | undefined;

export function parseServerEnv(source: Record<string, string | undefined>): ServerEnv {
  const result = serverEnvSchema.safeParse(source);
  if (!result.success) {
    const fields = result.error.issues.map((i) => i.path.join(".")).join(", ");
    throw new Error(`Configuration invalide : ${fields}`);
  }
  return result.data;
}

export function serverEnv(): ServerEnv {
  cached ??= parseServerEnv({ ...process.env, DATABASE_URL: resolveDatabaseUrl(process.env) });
  return cached;
}

export function adminDiscordIds(env: Pick<ServerEnv, "ADMIN_DISCORD_IDS">): Set<string> {
  return new Set(
    (env.ADMIN_DISCORD_IDS ?? "")
      .split(",")
      .map((id) => id.trim())
      .filter((id) => /^\d{5,25}$/.test(id)),
  );
}
