import { describe, expect, it } from "vitest";
import {
  BLIZZARD_RENDER_ORIGIN,
  buildCsp,
  generateNonce,
  WOWHEAD_ORIGINS,
} from "@/lib/security/csp";

const nonce = "YWJjZGVmZ2hpamtsbW5vcA==";

function directive(csp: string, name: string): string[] {
  const part = csp.split("; ").find((d) => d.startsWith(`${name} `));
  return part ? part.split(" ").slice(1) : [];
}

describe("buildCsp", () => {
  it("n'autorise jamais unsafe-inline", () => {
    for (const isDev of [true, false]) {
      expect(buildCsp(nonce, { isDev, upgradeInsecure: false })).not.toContain("unsafe-inline");
    }
  });

  it("n'autorise unsafe-eval qu'en développement", () => {
    expect(buildCsp(nonce, { isDev: false, upgradeInsecure: true })).not.toContain("unsafe-eval");
    expect(
      directive(buildCsp(nonce, { isDev: true, upgradeInsecure: false }), "script-src"),
    ).toContain("'unsafe-eval'");
  });

  it("place le nonce sur les scripts et les styles", () => {
    const csp = buildCsp(nonce, { isDev: false, upgradeInsecure: true });
    expect(directive(csp, "script-src")).toContain(`'nonce-${nonce}'`);
    expect(directive(csp, "style-src")).toContain(`'nonce-${nonce}'`);
  });

  it("interdit l'intégration en iframe, les objets et les formulaires externes", () => {
    const csp = buildCsp(nonce, { isDev: false, upgradeInsecure: true });
    expect(directive(csp, "frame-ancestors")).toEqual(["'none'"]);
    expect(directive(csp, "object-src")).toEqual(["'none'"]);
    expect(directive(csp, "form-action")).toEqual(["'self'"]);
    expect(directive(csp, "base-uri")).toEqual(["'self'"]);
  });

  it("n'ouvre que les origines Wowhead et les avatars Blizzard vers l'extérieur", () => {
    const csp = buildCsp(nonce, { isDev: false, upgradeInsecure: true });
    const external = csp.match(/https:\/\/[^\s;]+/g) ?? [];
    const allowed = new Set<string>([...Object.values(WOWHEAD_ORIGINS), BLIZZARD_RENDER_ORIGIN]);
    expect(external.every((origin) => allowed.has(origin))).toBe(true);
  });

  it("n'autorise les avatars Blizzard qu'en image", () => {
    const csp = buildCsp(nonce, { isDev: false, upgradeInsecure: true });
    expect(directive(csp, "img-src")).toContain(BLIZZARD_RENDER_ORIGIN);
    for (const name of ["script-src", "style-src", "connect-src", "font-src", "default-src"]) {
      expect(directive(csp, name)).not.toContain(BLIZZARD_RENDER_ORIGIN);
    }
  });

  it("ajoute upgrade-insecure-requests seulement en HTTPS", () => {
    expect(buildCsp(nonce, { isDev: false, upgradeInsecure: true })).toContain(
      "upgrade-insecure-requests",
    );
    expect(buildCsp(nonce, { isDev: false, upgradeInsecure: false })).not.toContain(
      "upgrade-insecure-requests",
    );
  });

  it("refuse un nonce invalide (injection de directive)", () => {
    expect(() => buildCsp("abc'; script-src *", { isDev: false, upgradeInsecure: true })).toThrow();
    expect(() => buildCsp("", { isDev: false, upgradeInsecure: true })).toThrow();
  });
});

describe("generateNonce", () => {
  it("produit un nonce base64 d'au moins 128 bits, différent à chaque appel", () => {
    const a = generateNonce();
    const b = generateNonce();
    expect(a).toMatch(/^[A-Za-z0-9+/]{22}==$/);
    expect(a).not.toEqual(b);
    expect(() => buildCsp(a, { isDev: false, upgradeInsecure: true })).not.toThrow();
  });
});
