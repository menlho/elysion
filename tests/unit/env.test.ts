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
