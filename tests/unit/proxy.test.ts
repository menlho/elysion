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
