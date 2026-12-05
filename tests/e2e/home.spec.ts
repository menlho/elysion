import { expect, test } from "@playwright/test";
import AxeBuilder from "@axe-core/playwright";

test.describe("page d'accueil", () => {
  test("redirige / vers la langue du navigateur", async ({ browser }) => {
    const fr = await browser.newContext({ locale: "fr-FR" });
    const pageFr = await fr.newPage();
    await pageFr.goto("/");
    await expect(pageFr).toHaveURL(/\/fr$/);
    await fr.close();

    const en = await browser.newContext({ locale: "en-US" });
    const pageEn = await en.newPage();
    await pageEn.goto("/");
    await expect(pageEn).toHaveURL(/\/en$/);
    await en.close();
  });

  test("garde en mémoire la langue choisie avec la bascule FR/EN", async ({ browser }) => {
    const context = await browser.newContext({ locale: "fr-FR" });
    const page = await context.newPage();
    await page.goto("/fr/ressources");
    await page.getByRole("link", { name: "Langue : EN" }).click();
    await expect(page).toHaveURL(/\/en\/ressources$/);
    // Retour sur une adresse sans langue : l'anglais choisi l'emporte sur le navigateur.
    await page.goto("/");
    await expect(page).toHaveURL(/\/en$/);
    await page.goto("/ressources");
    await expect(page).toHaveURL(/\/en\/ressources$/);
    await context.close();
  });

  test("affiche la carte, les trois raids et le titre", async ({ page }) => {
    await page.goto("/fr");
    await expect(page.getByRole("heading", { level: 1, name: "Elysion" })).toBeVisible();
    await expect(page.getByRole("group", { name: /Carte stylisée d'Azeroth/ })).toBeVisible();
    for (const name of [
      "Barrow Deeps, 10 joueurs",
      "Hyjal Summit, 20 joueurs",
      "Onyxia's Lair, 40 joueurs",
    ]) {
      await expect(page.getByRole("link", { name })).toBeAttached();
    }
    await expect(page.locator("html")).toHaveAttribute("lang", "fr");
  });

  test("bascule en anglais", async ({ page }) => {
    await page.goto("/fr");
    await page.getByRole("link", { name: /Langue : EN/ }).click();
    await expect(page).toHaveURL(/\/en$/);
    await expect(page.locator("html")).toHaveAttribute("lang", "en");
    await expect(page.getByText("Raids unlock")).toBeVisible();
  });

  test("ne présente aucune violation d'accessibilité", async ({ page }) => {
    await page.goto("/fr");
    const results = await new AxeBuilder({ page })
      .withTags(["wcag2a", "wcag2aa", "wcag21aa"])
      .analyze();
    expect(results.violations.map((v) => `${v.id}: ${v.help}`)).toEqual([]);
  });

  test("ne déclenche aucune violation CSP ni erreur console", async ({ page }) => {
    const problems: string[] = [];
    page.on("console", (msg) => {
      if (msg.type() === "error") problems.push(msg.text());
    });
    page.on("pageerror", (err) => problems.push(err.message));
    await page.goto("/fr", { waitUntil: "networkidle" });
    expect(problems).toEqual([]);
  });

  test("n'a pas de défilement horizontal", async ({ page }) => {
    await page.goto("/fr");
    const overflow = await page.evaluate(
      () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
    );
    expect(overflow).toBeLessThanOrEqual(0);
  });
});

test.describe("en-têtes de sécurité", () => {
  test("posent une CSP stricte avec un nonce unique par requête", async ({ request }) => {
    const a = await request.get("/fr");
    const b = await request.get("/fr");
    const cspA = a.headers()["content-security-policy"];
    const cspB = b.headers()["content-security-policy"];
    expect(cspA).toContain("'strict-dynamic'");
    expect(cspA).toContain("frame-ancestors 'none'");
    expect(cspA).not.toContain("unsafe-inline");
    expect(cspA).not.toContain("unsafe-eval");
    expect(cspA.match(/'nonce-([^']+)'/)?.[1]).not.toEqual(cspB.match(/'nonce-([^']+)'/)?.[1]);
  });

  test("posent les en-têtes de durcissement et masquent la techno", async ({ request }) => {
    const res = await request.get("/fr");
    const h = res.headers();
    expect(h["x-content-type-options"]).toBe("nosniff");
    expect(h["x-frame-options"]).toBe("DENY");
    expect(h["referrer-policy"]).toBe("strict-origin-when-cross-origin");
    expect(h["permissions-policy"]).toContain("camera=()");
    expect(h["strict-transport-security"]).toContain("max-age=");
    expect(h["x-powered-by"]).toBeUndefined();
  });

  test("renvoie une 404 pour une langue inconnue", async ({ request }) => {
    const res = await request.get("/de", { maxRedirects: 0 });
    expect([307, 308]).toContain(res.status());
    const followed = await request.get("/fr/../xx-yy");
    expect(followed.status()).toBe(404);
  });
});
