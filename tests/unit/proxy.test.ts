import { describe, expect, it } from "vitest";
import { NextRequest } from "next/server";
import { config, proxy } from "@/proxy";

function request(path: string, headers: Record<string, string> = {}) {
  return new NextRequest(new URL(path, "http://localhost:3000"), { headers });
}

describe("proxy", () => {
  it("redirige vers /fr par défaut", () => {
    const res = proxy(request("/"));
    expect(res.status).toBe(307);
    expect(res.headers.get("location")).toBe("http://localhost:3000/fr");
  });

  it("redirige vers /en selon Accept-Language, en conservant le chemin", () => {
    const res = proxy(request("/calendar", { "accept-language": "en-US,en;q=0.9" }));
    expect(res.headers.get("location")).toBe("http://localhost:3000/en/calendar");
  });

  it("préfère la langue mémorisée à celle du navigateur", () => {
    const res = proxy(
      request("/ressources", { "accept-language": "fr-FR,fr;q=0.9", cookie: "elysion-lang=en" }),
    );
    expect(res.headers.get("location")).toBe("http://localhost:3000/en/ressources");
  });

  it("ignore une langue mémorisée inconnue", () => {
    const res = proxy(request("/", { "accept-language": "en", cookie: "elysion-lang=de" }));
    expect(res.headers.get("location")).toBe("http://localhost:3000/en");
  });

  it("mémorise la langue de la page visitée", () => {
    const res = proxy(request("/en/ressources", { cookie: "elysion-lang=fr" }));
    const cookie = res.cookies.get("elysion-lang");
    expect(cookie?.value).toBe("en");
    expect(cookie).toMatchObject({ path: "/", sameSite: "lax", httpOnly: true });
    expect(cookie?.maxAge).toBeGreaterThan(30 * 24 * 3600);
  });

  it("ne réécrit pas le cookie s'il est déjà à jour, et le sécurise en HTTPS", () => {
    expect(proxy(request("/fr", { cookie: "elysion-lang=fr" })).cookies.get("elysion-lang")).toBe(
      undefined,
    );
    const secure = proxy(request("/fr", { "x-forwarded-proto": "https" }));
    expect(secure.cookies.get("elysion-lang")?.secure).toBe(true);
  });

  it("pose une CSP avec nonce sur les pages localisées", () => {
    const res = proxy(request("/fr"));
    const csp = res.headers.get("content-security-policy") ?? "";
    expect(csp).toMatch(/'nonce-[A-Za-z0-9+/=]+'/);
    expect(csp).not.toContain("upgrade-insecure-requests");
  });

  it("ajoute upgrade-insecure-requests derrière un proxy HTTPS", () => {
    const res = proxy(request("/fr", { "x-forwarded-proto": "https" }));
    expect(res.headers.get("content-security-policy")).toContain("upgrade-insecure-requests");
  });

  it("laisse passer les fichiers statiques publics sans redirection de langue", () => {
    const source = new RegExp(`^${config.matcher[0].source}$`);
    expect(source.test("/fr/ressources")).toBe(true);
    for (const path of [
      "/wowhead-config.js",
      "/avatars/default.svg",
      "/favicon.ico",
      "/api/health",
      "/_next/static/x.js",
    ]) {
      expect(source.test(path)).toBe(false);
    }
  });
});
