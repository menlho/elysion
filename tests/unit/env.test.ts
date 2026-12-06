import { randomBytes } from "node:crypto";
import { describe, expect, it } from "vitest";
import { parseServerEnv } from "@/env";

describe("parseServerEnv", () => {
  it("accepte une configuration valide", () => {
    const env = parseServerEnv({
      DATABASE_URL: "postgres://u:p@localhost:5432/db",
    });
    expect(env.NODE_ENV).toBe("development");
  });

  it("refuse une URL de base absente ou non PostgreSQL, sans divulguer sa valeur", () => {
    expect(() => parseServerEnv({})).toThrow(/DATABASE_URL/);
    try {
      parseServerEnv({ DATABASE_URL: "mysql://secret-password@host/db" });
      expect.unreachable();
    } catch (error) {
      expect(String(error)).toContain("DATABASE_URL");
      expect(String(error)).not.toContain("secret-password");
    }
  });
});

describe("serverEnv", () => {
  it("lit process.env une seule fois", async () => {
    const original = process.env.DATABASE_URL;
    process.env.DATABASE_URL = "postgres://u:p@localhost:5432/db";
    const { serverEnv } = await import("@/env");
    const first = serverEnv();
    process.env.DATABASE_URL = "postgres://autre@localhost/db";
    expect(serverEnv()).toBe(first);
    process.env.DATABASE_URL = original;
  });
});

describe("variables d'authentification", () => {
  it("exige un secret de 32 caractères en production", async () => {
    const { parseServerEnv } = await import("@/env");
    const url = "postgres://u:p@localhost/db";
    expect(() => parseServerEnv({ NODE_ENV: "production", DATABASE_URL: url })).toThrow(
      /BETTER_AUTH_SECRET/,
    );
    expect(() =>
      parseServerEnv({
        NODE_ENV: "production",
        DATABASE_URL: url,
        BETTER_AUTH_SECRET: "x".repeat(32),
      }),
    ).not.toThrow();
  });

  it("ne garde que des identifiants Discord numériques pour les admins", async () => {
    const { adminDiscordIds } = await import("@/env");
    expect([...adminDiscordIds({ ADMIN_DISCORD_IDS: " 208354996285079552, abc,,12 " })]).toEqual([
      "208354996285079552",
    ]);
    expect(adminDiscordIds({ ADMIN_DISCORD_IDS: undefined }).size).toBe(0);
  });
});

describe("secrets d'exemple", () => {
  const base = { NODE_ENV: "production", DATABASE_URL: "postgres://u:p@localhost/db" };

  it.each([
    "local-only-change-me-local-only-change-me",
    "ci-only-secret-not-used-anywhere-else-0123",
  ])("refuse le secret public %s sur un site en HTTPS", (secret) => {
    expect(() =>
      parseServerEnv({
        ...base,
        BETTER_AUTH_SECRET: secret,
        BETTER_AUTH_URL: "https://elysion.eu",
      }),
    ).toThrow(/BETTER_AUTH_SECRET/);
  });

  it("le tolère en local (docker compose sur http://localhost)", () => {
    expect(() =>
      parseServerEnv({
        ...base,
        BETTER_AUTH_SECRET: "local-only-change-me-local-only-change-me",
        BETTER_AUTH_URL: "http://localhost:3000",
      }),
    ).not.toThrow();
  });

  it("accepte un vrai secret aléatoire en HTTPS", () => {
    // Généré à l'exécution : aucune valeur ressemblant à un secret n'est commitée.
    const random = randomBytes(32).toString("base64");
    expect(() =>
      parseServerEnv({
        ...base,
        BETTER_AUTH_SECRET: random,
        BETTER_AUTH_URL: "https://elysion.eu",
      }),
    ).not.toThrow();
  });
});
