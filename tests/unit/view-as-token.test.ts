import { describe, expect, it } from "vitest";
import { createViewAsToken, readViewAsToken, VIEW_AS_TTL_SECONDS } from "@/server/view-as/token";

const secret = "s".repeat(32);
const now = Date.UTC(2026, 11, 5, 10, 0, 0);

describe("jeton d'aperçu", () => {
  it("se relit avec le même secret avant expiration", () => {
    const token = createViewAsToken("admin-1", "user-2", secret, now);
    expect(readViewAsToken(token, secret, now + 1000)).toEqual({
      admin: "admin-1",
      target: "user-2",
      exp: now / 1000 + VIEW_AS_TTL_SECONDS,
    });
  });

  it("expire au bout de deux heures", () => {
    const token = createViewAsToken("admin-1", "visitor", secret, now);
    expect(readViewAsToken(token, secret, now + VIEW_AS_TTL_SECONDS * 1000)).toBeNull();
  });

  it("refuse un autre secret, une signature altérée ou une charge modifiée", () => {
    const token = createViewAsToken("admin-1", "user-2", secret, now);
    expect(readViewAsToken(token, "t".repeat(32), now)).toBeNull();
    const [data, sig] = token.split(".");
    expect(readViewAsToken(`${data}.${sig.slice(0, -2)}xx`, secret, now)).toBeNull();
    const forged = Buffer.from(
      JSON.stringify({ admin: "intrus", target: "user-2", exp: now / 1000 + 60 }),
    ).toString("base64url");
    expect(readViewAsToken(`${forged}.${sig}`, secret, now)).toBeNull();
  });

  it("refuse les formes invalides", () => {
    for (const bad of [undefined, "", "abc", "a.b.c", "x".repeat(2000)]) {
      expect(readViewAsToken(bad, secret, now)).toBeNull();
    }
  });

  it("refuse une charge signée mais mal formée", async () => {
    const { createHmac } = await import("node:crypto");
    const sign = (data: string) =>
      createHmac("sha256", `view-as:${secret}`).update(data).digest("base64url");
    const notJson = Buffer.from("pas du json").toString("base64url");
    expect(readViewAsToken(`${notJson}.${sign(notJson)}`, secret, now)).toBeNull();
    const wrongShape = Buffer.from(JSON.stringify({ admin: "" })).toString("base64url");
    expect(readViewAsToken(`${wrongShape}.${sign(wrongShape)}`, secret, now)).toBeNull();
  });
});
