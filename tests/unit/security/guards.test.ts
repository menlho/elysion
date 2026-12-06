import { readdirSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

/**
 * Vérification statique des contrôles d'accès : une nouvelle action serveur, page
 * d'administration ou route d'API sans contrôle de rôle fait échouer la CI.
 */
function walk(dir: string): string[] {
  return readdirSync(dir).flatMap((name) => {
    const path = join(dir, name);
    return statSync(path).isDirectory() ? walk(path) : [path];
  });
}

const app = walk("src/app");
const GUARD = /require(ActionRole|RealAdminAction)\(/;

/** Découpe un module en fonctions exportées (nom → corps jusqu'à l'export suivant). */
function exportedFunctions(source: string): Map<string, string> {
  const parts = source.split(/^export (?:async )?function /m).slice(1);
  return new Map(parts.map((p) => [p.slice(0, p.indexOf("(")), p]));
}

/** Fonctions qui n'ont volontairement besoin d'aucun rôle. */
const PUBLIC_ACTIONS = new Set([
  // Supprimer son propre cookie d'aperçu ne donne aucun droit.
  "src/app/[lang]/admin/apercu/actions.ts#exitViewAsAction",
]);

describe("actions serveur", () => {
  const files = app.filter((f) => f.endsWith("actions.ts"));

  it("existent (sinon ce test ne protège plus rien)", () => {
    expect(files.length).toBeGreaterThanOrEqual(8);
  });

  it.each(files)("%s : chaque action exportée vérifie le rôle côté serveur", (file) => {
    const source = readFileSync(file, "utf8");
    expect(source.startsWith('"use server";')).toBe(true);
    for (const [name, body] of exportedFunctions(source)) {
      if (PUBLIC_ACTIONS.has(`${file}#${name}`)) continue;
      expect(body, `${name} sans contrôle de rôle`).toMatch(GUARD);
    }
  });

  it.each(files)("%s : chaque action avec saisie la valide avec Zod", (file) => {
    const source = readFileSync(file, "utf8");
    for (const [name, body] of exportedFunctions(source)) {
      if (PUBLIC_ACTIONS.has(`${file}#${name}`)) continue;
      if (!/formData\.get|input: unknown/.test(body)) continue;
      expect(body, `${name} sans validation`).toMatch(/safeParse|parse[A-Z]\w*\(/);
    }
  });

  it("les actions d'administration exigent au moins un officier", () => {
    for (const file of files.filter((f) => f.includes("/admin/"))) {
      const source = readFileSync(file, "utf8");
      expect(source, file).not.toMatch(/requireActionRole\("(pending|member)"\)/);
    }
  });
});

describe("pages", () => {
  it("chaque page d'administration exige un officier ou l'admin réel", () => {
    const pages = app.filter((f) => f.includes("/admin/") && f.endsWith("page.tsx"));
    expect(pages.length).toBeGreaterThan(0);
    for (const page of pages) {
      expect(readFileSync(page, "utf8"), page).toMatch(
        /requirePageRole\(lang, "(officer|admin)"\)|requireRealAdminPage\(/,
      );
    }
  });

  it("l'aperçu « voir en tant que » est réservé à l'admin réel", () => {
    const page = readFileSync("src/app/[lang]/admin/apercu/page.tsx", "utf8");
    expect(page).toMatch(/requireRealAdminPage\(/);
  });

  it("les pages de la guilde (membres, calendrier, ressources) exigent un membre", () => {
    for (const page of [
      "src/app/[lang]/membres/page.tsx",
      "src/app/[lang]/membres/[id]/page.tsx",
      "src/app/[lang]/calendrier/page.tsx",
      "src/app/[lang]/ressources/page.tsx",
    ]) {
      expect(readFileSync(page, "utf8"), page).toMatch(/requirePageRole\(lang, "member"\)/);
    }
  });
});

describe("routes d'API", () => {
  const routes = app.filter((f) => f.includes("/api/") && f.endsWith("route.ts"));
  const PUBLIC_ROUTES = new Set([
    "src/app/api/auth/[...all]/route.ts", // gérée par Better Auth
    "src/app/api/health/route.ts", // sonde sans donnée
  ]);

  it.each(routes)("%s est protégée ou explicitement publique", (route) => {
    if (PUBLIC_ROUTES.has(route)) return;
    expect(readFileSync(route, "utf8")).toMatch(GUARD);
  });

  it("la sonde de santé ne renvoie aucun détail d'erreur", () => {
    const source = readFileSync("src/app/api/health/route.ts", "utf8");
    expect(source).not.toMatch(/error\.(message|stack)|String\(error\)/);
  });
});

describe("code applicatif", () => {
  const src = walk("src").filter((f) => /\.(ts|tsx)$/.test(f));

  it("n'injecte jamais de HTML brut ni de code dynamique", () => {
    for (const file of src) {
      const text = readFileSync(file, "utf8");
      expect(text, file).not.toMatch(
        /dangerouslySetInnerHTML|\.innerHTML\s*=|\beval\(|new Function\(/,
      );
    }
  });

  it("n'écrit jamais de SQL brut construit à la main", () => {
    for (const file of src) {
      expect(readFileSync(file, "utf8"), file).not.toMatch(/sql\.raw\(|\.unsafe\(/);
    }
  });

  it("ne relit jamais le rôle depuis la session seule", () => {
    for (const file of src) {
      expect(readFileSync(file, "utf8"), file).not.toMatch(/session\.user\.role/);
    }
  });
});
