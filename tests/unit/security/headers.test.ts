import { afterEach, describe, expect, it, vi } from "vitest";

async function headersFor(nodeEnv: string) {
  vi.stubEnv("NODE_ENV", nodeEnv);
  vi.resetModules();
  const { default: config } = await import("../../../next.config");
  const rules = await config.headers!();
  const all = rules.find((r) => r.source === "/:path*");
  return { config, headers: new Map(all!.headers.map((h) => [h.key, h.value])) };
}

afterEach(() => vi.unstubAllEnvs());

describe("en-têtes de sécurité (next.config)", () => {
  it("interdit l'intégration en iframe, le reniflage MIME et masque la techno", async () => {
    const { config, headers } = await headersFor("production");
    expect(config.poweredByHeader).toBe(false);
    expect(headers.get("X-Frame-Options")).toBe("DENY");
    expect(headers.get("X-Content-Type-Options")).toBe("nosniff");
    expect(headers.get("Referrer-Policy")).toBe("strict-origin-when-cross-origin");
    expect(headers.get("Cross-Origin-Opener-Policy")).toBe("same-origin");
    expect(headers.get("Permissions-Policy")).toMatch(
      /camera=\(\).*microphone=\(\).*geolocation=\(\)/,
    );
  });

  it("impose HTTPS pendant au moins un an en production", async () => {
    const { headers } = await headersFor("production");
    const hsts = headers.get("Strict-Transport-Security") ?? "";
    const maxAge = Number(/max-age=(\d+)/.exec(hsts)?.[1]);
    expect(maxAge).toBeGreaterThanOrEqual(31_536_000);
    expect(hsts).toContain("includeSubDomains");
  });

  it("n'impose pas HTTPS en développement local", async () => {
    const { headers } = await headersFor("development");
    expect(headers.has("Strict-Transport-Security")).toBe(false);
  });
});
