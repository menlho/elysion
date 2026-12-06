import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { resolveDatabaseUrl } from "@/lib/database-url";

const PROD = "postgres://prod@ep-main-pooler.neon.tech/db";
const PREVIEW = "postgres://preview@ep-preview-pooler.neon.tech/db";

describe("resolveDatabaseUrl", () => {
  it("utilise DATABASE_URL en local, sous Docker et en production", () => {
    expect(resolveDatabaseUrl({ DATABASE_URL: PROD })).toBe(PROD);
    expect(resolveDatabaseUrl({ VERCEL_ENV: "production", DATABASE_URL: PROD })).toBe(PROD);
    expect(resolveDatabaseUrl({ DATABASE_URL: PROD, PREVIEW_DATABASE_URL: PREVIEW })).toBe(PROD);
  });

  it("donne à une preview sa propre branche Neon", () => {
    expect(
      resolveDatabaseUrl({
        VERCEL_ENV: "preview",
        DATABASE_URL: PROD,
        PREVIEW_DATABASE_URL: PREVIEW,
      }),
    ).toBe(PREVIEW);
  });

  it("ne retombe jamais sur la base de production dans une preview", () => {
    expect(resolveDatabaseUrl({ VERCEL_ENV: "preview", DATABASE_URL: PROD })).toBeUndefined();
    expect(
      resolveDatabaseUrl({ VERCEL_ENV: "preview", DATABASE_URL: PROD, PREVIEW_DATABASE_URL: " " }),
    ).toBeUndefined();
  });
});

describe("branchements", () => {
  it("l'application et les migrations passent par la même résolution", () => {
    expect(readFileSync("src/env.ts", "utf8")).toMatch(/resolveDatabaseUrl\(process\.env\)/);
    expect(readFileSync("drizzle.config.ts", "utf8")).toMatch(/resolveDatabaseUrl\(process\.env\)/);
  });

  it("aucune preview ne migre la base (seule la production le fait)", () => {
    const build = readFileSync("scripts/vercel-build.sh", "utf8");
    expect(build).toMatch(
      /if \[ "\$\{VERCEL_ENV:-\}" = "production" \]; then\s+echo[^\n]*\n\s+pnpm db:migrate/,
    );
  });
});

describe("image Docker de migration", () => {
  it("embarque tout ce que drizzle.config.ts importe", () => {
    const dockerfile = readFileSync("Dockerfile", "utf8");
    const config = readFileSync("drizzle.config.ts", "utf8");
    for (const [, path] of config.matchAll(/from "\.\/(src\/[^"]+)"/g)) {
      expect(dockerfile).toContain(`COPY ${path}.ts ./${path}.ts`);
    }
  });
});
