import { expect, test } from "@playwright/test";
import AxeBuilder from "@axe-core/playwright";

const state = (role: string) => `tests/e2e/.auth/${role}.json`;

async function expectNoA11yViolations(page: import("@playwright/test").Page) {
  const results = await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa"]).analyze();
  expect(results.violations.map((v) => `${v.id}: ${v.help}`)).toEqual([]);
}

test.describe.configure({ mode: "serial" });

test.describe("visiteur", () => {
  test("est renvoyé vers la connexion sur les pages protégées", async ({ page }) => {
    for (const path of ["/fr/calendrier", "/fr/compte", "/fr/admin/raids", "/fr/admin/membres"]) {
      await page.goto(path);
      await expect(page).toHaveURL(/\/fr\/connexion$/);
    }
    await expect(page.getByRole("heading", { level: 1, name: "Connexion" })).toBeVisible();
  });

  test("ne peut pas forger une session", async ({ browser }) => {
    const context = await browser.newContext();
    await context.addCookies([
      {
        name: "better-auth.session_token",
        value: "faux.jeton",
        url: "http://localhost:3100",
      },
    ]);
    const page = await context.newPage();
    await page.goto("/fr/calendrier");
    await expect(page).toHaveURL(/\/fr\/connexion$/);
    await context.close();
  });
});

test.describe("compte en attente", () => {
  test.use({ storageState: state("pending") });

  test("voit sa page compte mais pas le calendrier", async ({ page }) => {
    await page.goto("/fr/calendrier");
    await expect(page).toHaveURL(/\/fr\/compte$/);
    await expect(page.getByText(/attend la validation d'un officier/)).toBeVisible();
  });
});

test.describe("membre", () => {
  test.use({ storageState: state("member") });

  test("s'inscrit en bench puis présent", async ({ page }) => {
    await page.goto("/fr/calendrier");
    const raid = page.getByRole("article").filter({ hasText: "Onyxia's Lair" }).first();
    await expect(raid.getByText("Membre Test")).toBeVisible(); // non inscrit

    await raid.getByText("Bench", { exact: true }).first().click();
    await raid.getByLabel("Commentaire (facultatif)").fill("Dispo après 21 h");
    await raid.getByRole("button", { name: "Valider" }).click();
    await expect(page.getByRole("status")).toHaveText("Inscription enregistrée.");

    const updated = page.getByRole("article").filter({ hasText: "Onyxia's Lair" }).first();
    await expect(
      updated.locator("section", { hasText: "Bench" }).getByText("Korvash"),
    ).toBeVisible();

    await updated.locator("label", { hasText: "Présent" }).click();
    await updated.getByRole("button", { name: "Valider" }).click();
    const final = page.getByRole("article").filter({ hasText: "Onyxia's Lair" }).first();
    await expect(
      final.locator("section", { hasText: "Présent" }).getByText("Korvash"),
    ).toBeVisible();
    await expectNoA11yViolations(page);
  });

  test("n'accède pas à l'administration", async ({ page }) => {
    await page.goto("/fr/admin/raids");
    await expect(page).toHaveURL(/\/fr\/compte$/);
    await page.goto("/fr/admin/membres");
    await expect(page).toHaveURL(/\/fr\/compte$/);
  });
});

test.describe("officier", () => {
  test.use({ storageState: state("officer") });

  test("crée puis annule un raid", async ({ page }) => {
    await page.goto("/fr/admin/raids");
    await page.getByLabel("Raid").selectOption("barrow-deeps");
    await page.getByLabel("Date et heure (Paris)").fill("2030-01-15T21:00");
    await page.getByLabel("Tanks").fill("1");
    await page.getByLabel("Soigneurs").fill("2");
    await page.getByLabel("DPS").fill("7");
    await page.getByLabel("Notes").fill("Raid test e2e");
    await page.getByRole("button", { name: "Créer le raid" }).click();
    await expect(page.getByRole("status")).toHaveText("Raid enregistré.");

    const row = page.getByRole("listitem").filter({ hasText: "Barrow Deeps" });
    await expect(row).toContainText("mardi 15 janvier à 21:00");
    await row.getByRole("button", { name: "Annuler le raid" }).click();
    await expect(
      page.getByRole("listitem").filter({ hasText: "Barrow Deeps" }).getByText("Annulé"),
    ).toBeVisible();
    await expectNoA11yViolations(page);
  });

  test("refuse des besoins supérieurs à la taille du raid", async ({ page }) => {
    await page.goto("/fr/admin/raids");
    await page.getByLabel("Raid").selectOption("barrow-deeps");
    await page.getByLabel("Date et heure (Paris)").fill("2030-01-16T21:00");
    await page.getByLabel("DPS").fill("30");
    await page.getByRole("button", { name: "Créer le raid" }).click();
    await expect(page.locator("main [role=alert]")).toHaveText("Saisie invalide.");
  });

  test("valide un compte en attente, sans pouvoir nommer d'officier", async ({ page }) => {
    await page.goto("/fr/admin/membres");
    const row = page.getByRole("listitem").filter({ hasText: "Recrue Test" });
    const select = row.getByRole("combobox");
    await expect(select.locator("option")).toHaveText(["En attente", "Membre"]);
    await select.selectOption("member");
    await row.getByRole("button", { name: "Appliquer" }).click();
    await expect(page.getByRole("status")).toHaveText("Rôle mis à jour.");
    // L'admin n'est pas modifiable par un officier.
    await expect(
      page.getByRole("listitem").filter({ hasText: "Admin Test" }).getByRole("combobox"),
    ).toHaveCount(0);
    await expectNoA11yViolations(page);
  });
});

test.describe("admin", () => {
  test.use({ storageState: state("admin") });

  test("peut nommer un officier, mais pas modifier son propre rôle", async ({ page }) => {
    await page.goto("/fr/admin/membres");
    const member = page.getByRole("listitem").filter({ hasText: "Membre Test" });
    await expect(member.getByRole("combobox").locator("option")).toHaveText([
      "En attente",
      "Membre",
      "Officier",
      "Admin",
    ]);
    await expect(
      page.getByRole("listitem").filter({ hasText: "(toi)" }).getByRole("combobox"),
    ).toHaveCount(0);
  });
});
