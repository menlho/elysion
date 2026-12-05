import "server-only";
import { betterAuth } from "better-auth";
import { drizzleAdapter } from "better-auth/adapters/drizzle";
import { genericOAuth } from "better-auth/plugins/generic-oauth";
import { eq } from "drizzle-orm";
import { adminDiscordIds, serverEnv } from "@/env";
import { db } from "@/server/db";
import * as schema from "@/server/db/schema";
import { writeAudit } from "@/server/audit";
import { ensureOwnerRank } from "@/server/members/owners";
import { isUserBanned } from "@/server/members/repository";

export const BATTLENET_PROVIDER = "battlenet";

function createAuth() {
  const env = serverEnv();
  const database = db();
  const admins = adminDiscordIds(env);

  return betterAuth({
    secret: env.BETTER_AUTH_SECRET,
    baseURL: env.BETTER_AUTH_URL,
    database: drizzleAdapter(database, {
      provider: "pg",
      schema: {
        user: schema.user,
        session: schema.session,
        account: schema.account,
        verification: schema.verification,
        rateLimit: schema.rateLimit,
      },
    }),
    emailAndPassword: { enabled: false },
    user: {
      additionalFields: {
        role: { type: "string", required: false, defaultValue: "pending", input: false },
        status: { type: "string", required: false, defaultValue: "active", input: false },
      },
    },
    session: {
      expiresIn: 60 * 60 * 24 * 14,
      updateAge: 60 * 60 * 24,
    },
    account: {
      encryptOAuthTokens: true,
      accountLinking: {
        enabled: true,
        trustedProviders: ["discord", BATTLENET_PROVIDER],
        // Battle.net ne fournit pas d'e-mail : la liaison se fait sur la session Discord.
        allowDifferentEmails: true,
      },
    },
    rateLimit: {
      enabled: true,
      storage: "database",
      window: 60,
      max: 60,
    },
    advanced: {
      // Cookies « __Secure- » dès que le site est servi en HTTPS.
      useSecureCookies:
        env.BETTER_AUTH_URL?.startsWith("https://") ?? env.NODE_ENV === "production",
      ipAddress: { ipAddressHeaders: ["x-forwarded-for", "x-real-ip"] },
    },
    socialProviders:
      env.DISCORD_CLIENT_ID && env.DISCORD_CLIENT_SECRET
        ? {
            discord: {
              clientId: env.DISCORD_CLIENT_ID,
              clientSecret: env.DISCORD_CLIENT_SECRET,
              scope: ["identify", "email"],
            },
          }
        : {},
    plugins:
      env.BATTLENET_CLIENT_ID && env.BATTLENET_CLIENT_SECRET
        ? [
            genericOAuth({
              config: [
                {
                  providerId: BATTLENET_PROVIDER,
                  name: "Battle.net",
                  clientId: env.BATTLENET_CLIENT_ID,
                  clientSecret: env.BATTLENET_CLIENT_SECRET,
                  authorizationUrl: "https://oauth.battle.net/authorize",
                  tokenUrl: "https://oauth.battle.net/token",
                  userInfoUrl: "https://oauth.battle.net/userinfo",
                  scopes: ["openid", "wow.profile"],
                  // Battle.net sert uniquement à lier un compte, jamais à en créer un.
                  disableSignUp: true,
                  disableImplicitSignUp: true,
                  accountSubject: ({ profile }) => String(profile.sub ?? profile.id),
                  mapProfileToUser: (profile) => ({
                    name: String(profile.battletag ?? "Battle.net"),
                    email: `${String(profile.sub ?? profile.id)}@battlenet.invalid`,
                    emailVerified: false,
                  }),
                },
              ],
            }),
          ]
        : [],
    databaseHooks: {
      session: {
        create: {
          // Un compte banni ne peut plus ouvrir de session.
          before: async (created) => {
            if (await isUserBanned(database, created.userId)) return false;
          },
          // Le compte protégé retrouve toujours son rang à la connexion.
          after: async (created) => {
            await ensureOwnerRank(database, created.userId, admins);
          },
        },
      },
      account: {
        create: {
          after: async (created) => {
            if (created.providerId === "discord" && admins.has(created.accountId)) {
              await database
                .update(schema.user)
                .set({ role: "admin" })
                .where(eq(schema.user.id, created.userId));
              await writeAudit(database, {
                actorId: null,
                action: "user.bootstrap_admin",
                targetType: "user",
                targetId: created.userId,
              });
            }
          },
        },
      },
    },
  });
}

type Auth = ReturnType<typeof createAuth>;
let instance: Auth | undefined;

/** Instance paresseuse : rien n'est initialisé pendant le build. */
export function auth(): Auth {
  instance ??= createAuth();
  return instance;
}
