import { describe, expect, it } from "vitest";
import {
  ACCOUNT_POLICY,
  BATTLENET_PROVIDER,
  RATE_LIMIT_POLICY,
  SESSION_POLICY,
  secureCookiesFor,
} from "@/server/auth/policy";

describe("politique d'authentification", () => {
  it("ne rattache jamais un compte par simple correspondance d'e-mail", () => {
    // Prise de contrôle classique : un compte Discord portant l'e-mail (non vérifié) d'un
    // joueur existant ne doit pas ouvrir la session de ce joueur.
    expect(ACCOUNT_POLICY.accountLinking.disableImplicitLinking).toBe(true);
  });

  it("ne fait confiance qu'à Battle.net, jamais à Discord, pour la liaison", () => {
    expect(ACCOUNT_POLICY.accountLinking.trustedProviders).toEqual([BATTLENET_PROVIDER]);
    expect(ACCOUNT_POLICY.accountLinking.trustedProviders).not.toContain("discord");
  });

  it("chiffre les jetons OAuth en base", () => {
    expect(ACCOUNT_POLICY.encryptOAuthTokens).toBe(true);
  });

  it("limite la durée des sessions et le débit des appels d'authentification", () => {
    expect(SESSION_POLICY.expiresIn).toBeLessThanOrEqual(60 * 60 * 24 * 30);
    expect(SESSION_POLICY.updateAge).toBeLessThan(SESSION_POLICY.expiresIn);
    expect(RATE_LIMIT_POLICY.enabled).toBe(true);
    expect(RATE_LIMIT_POLICY.storage).toBe("database");
    expect(RATE_LIMIT_POLICY.max / RATE_LIMIT_POLICY.window).toBeLessThanOrEqual(1);
  });

  it("pose des cookies sécurisés dès que le site est en HTTPS", () => {
    expect(
      secureCookiesFor({ BETTER_AUTH_URL: "https://elysion.eu", NODE_ENV: "development" }),
    ).toBe(true);
    expect(secureCookiesFor({ BETTER_AUTH_URL: undefined, NODE_ENV: "production" })).toBe(true);
    expect(
      secureCookiesFor({ BETTER_AUTH_URL: "http://localhost:3000", NODE_ENV: "production" }),
    ).toBe(false);
  });
});

describe("configuration Better Auth réellement appliquée", async () => {
  const { readFileSync } = await import("node:fs");
  const source = readFileSync("src/server/auth/index.ts", "utf8");

  it("applique la politique de comptes, de session et de débit", () => {
    expect(source).toMatch(/account:\s*ACCOUNT_POLICY/);
    expect(source).toMatch(/session:\s*SESSION_POLICY/);
    expect(source).toMatch(/rateLimit:\s*RATE_LIMIT_POLICY/);
    expect(source).toMatch(/useSecureCookies:\s*secureCookiesFor\(env\)/);
  });

  it("désactive le mot de passe et empêche de choisir son rôle à l'inscription", () => {
    expect(source).toMatch(/emailAndPassword:\s*\{\s*enabled:\s*false\s*\}/);
    expect(source).toMatch(/role:\s*\{[^}]*defaultValue:\s*"pending"[^}]*input:\s*false/);
    expect(source).toMatch(/status:\s*\{[^}]*input:\s*false/);
  });

  it("n'ouvre jamais de compte avec Battle.net, qui sert seulement à lier", () => {
    expect(source).toMatch(/disableSignUp:\s*true/);
    expect(source).toMatch(/disableImplicitSignUp:\s*true/);
  });

  it("ne demande à Discord que l'identité et l'e-mail", () => {
    expect(source).toMatch(/scope:\s*\["identify",\s*"email"\]/);
  });
});
