import { readFile } from "node:fs/promises";
import { devices, expect, test, type Page } from "@playwright/test";
import { encodeLines } from "../support/ely1";
import { expectNoA11yViolations } from "./a11y";

const state = (role: string) => `tests/e2e/.auth/${role}.json`;
const RAID_PAGE = /\/fr\/calendrier\/[0-9a-f-]{36}$/;

/** Ouvre la page d'un raid depuis la liste du calendrier (clic sur son titre). */
async function openRaid(page: Page, name = "Onyxia's Lair") {
  await page.goto("/fr/calendrier");
  await page.getByRole("link", { name, exact: true }).first().click();
  await expect(page).toHaveURL(RAID_PAGE);
  await expect(page.getByRole("heading", { level: 1, name })).toBeVisible();
  return page.getByRole("article");
}

test.describe.configure({ mode: "serial" });

test.describe("visiteur", () => {
  test("est renvoyé vers la connexion sur les pages protégées", async ({ page }) => {
    for (const path of [
      "/fr/calendrier",
      "/fr/compte",
      "/fr/membres",
      "/fr/membres/seed-member",
      "/fr/ressources",
      "/fr/admin/raids",
      "/fr/admin/membres",
      "/fr/admin/candidatures",
    ]) {
      await page.goto(path);
      await expect(page).toHaveURL(/\/fr\/connexion$/);
    }
    await expect(page.getByRole("heading", { level: 1, name: "Connexion" })).toBeVisible();
  });

  test("est invité poliment à se connecter s'il ouvre la page d'un raid", async ({ page }) => {
    const id = "0b7f2c1e-4d3a-4f5b-9c8d-1a2b3c4d5e6f";
    await page.goto(`/fr/calendrier/${id}`);
    await expect(page).toHaveURL(
      `/fr/connexion?suite=${encodeURIComponent(`/fr/calendrier/${id}`)}`,
    );
    await expect(page.getByText(/Ce raid est réservé aux membres/)).toBeVisible();
    await expectNoA11yViolations(page);
    // Un retour vers un autre site est ignoré.
    await page.goto("/fr/connexion?suite=%2F%2Fexemple.invalid");
    await expect(page.getByText(/Ce raid est réservé aux membres/)).toHaveCount(0);
  });

  test("voit la page de candidature et doit d'abord se connecter", async ({ page }) => {
    await page.goto("/fr");
    await page.getByRole("link", { name: "Postuler" }).first().click();
    await expect(page).toHaveURL(/\/fr\/candidature$/);
    await expect(page.getByRole("heading", { level: 1, name: "Candidature" })).toBeVisible();
    await expect(page.getByText(/Connecte-toi d'abord avec Discord/)).toBeVisible();
    await expect(page.locator("form textarea")).toHaveCount(0);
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

  test("arrive sur son profil avec un message de bienvenue après la connexion", async ({
    page,
  }) => {
    await page.goto("/fr/compte?bienvenue=1");
    await expect(page.getByRole("status").first()).toContainText(
      "Connexion réussie. Bienvenue, Recrue Test !",
    );
  });

  test("voit sa page compte mais pas le calendrier", async ({ page }) => {
    await page.goto("/fr/calendrier");
    await expect(page).toHaveURL(/\/fr\/compte$/);
    await expect(page.getByText(/attend la validation d'un officier/)).toBeVisible();
  });

  test("ne voit pas la liste des membres ni leurs pseudos Discord", async ({ page }) => {
    await page.goto("/fr/membres");
    await expect(page).toHaveURL(/\/fr\/compte$/);
    await page.goto("/fr/membres/seed-officer");
    await expect(page).toHaveURL(/\/fr\/compte$/);
    await page.goto("/fr/ressources");
    await expect(page).toHaveURL(/\/fr\/compte$/);
    await expect(page.getByRole("link", { name: "Ressources" })).toHaveCount(0);
    await expect(page.getByRole("link", { name: "Membres" })).toHaveCount(0);
    await expect(page.getByText("Membre Test")).toHaveCount(0);
  });
});

test.describe("candidat", () => {
  test.use({ storageState: state("applicant") });

  test("envoie sa candidature, une seule à la fois", async ({ page }) => {
    await page.goto("/fr/candidature");
    await page.getByLabel("Prénom", { exact: true }).fill("Thalren");
    await page.getByLabel("Nom de famille").fill("Aubelumière");
    await page.getByLabel("BattleTag").fill("Thalren#2187");
    await page.getByLabel("Âge").fill("27");
    await page.getByLabel("Disponibilités").fill("Mercredi et dimanche, 21 h – minuit");
    await page.getByLabel("Message").fill("Prêtre soigneur, raids en Vanilla et en Classic.");
    await expectNoA11yViolations(page);
    await page.getByRole("button", { name: "Envoyer ma candidature" }).click();

    await expect(page.getByRole("status")).toHaveText(
      "Candidature envoyée. Un officier va la lire.",
    );
    await expect(page.getByRole("heading", { name: "Candidature envoyée" })).toBeVisible();
    await expect(page.getByText("Thalren#2187")).toBeVisible();
    await expect(page.getByText("Thalren Aubelumière")).toBeVisible();
    await expect(page.getByRole("button", { name: "Envoyer ma candidature" })).toHaveCount(0);
  });

  test("est refusé par le serveur si la saisie est invalide", async ({ browser }) => {
    // Compte neuf : le seul candidat a déjà une candidature en attente.
    const context = await browser.newContext({ storageState: state("pending") });
    const page = await context.newPage();
    await page.goto("/fr/candidature");
    await page.getByLabel("Prénom", { exact: true }).fill("Ab1");
    await page.getByLabel("BattleTag").fill("pas-un-battletag");
    await page.getByLabel("Âge").fill("30");
    await page.getByLabel("Disponibilités").fill("Le soir");
    await page.getByLabel("Message").fill("Bonjour");
    await page.getByRole("button", { name: "Envoyer ma candidature" }).click();
    await expect(page.locator("main [role=alert]")).toHaveText("Saisie invalide.");
    await context.close();
  });
});

test.describe("membre", () => {
  test.use({ storageState: state("member") });

  test("voit la liste des raids, chacun avec son statut et son lien de partage", async ({
    page,
  }) => {
    await page.goto("/fr/calendrier");
    const row = page.getByRole("listitem").filter({ hasText: "Onyxia's Lair" }).first();
    await expect(row.getByRole("link", { name: "Onyxia's Lair", exact: true })).toBeVisible();
    await expect(row).toContainText("Mon statut");
    // Décompte avant le raid, qui défile chaque seconde.
    const timer = row.getByRole("timer");
    await expect(timer).toHaveText(/^Début dans (\d+ j )?\d{2}:\d{2}:\d{2}$/);
    const first = await timer.textContent();
    await expect(timer).not.toHaveText(first ?? "");
    await expect(row.getByRole("button", { name: /^Copier le lien de partage/ })).toBeVisible();
    // La liste reste compacte : ni formulaire d'inscription ni roster.
    await expect(page.getByRole("button", { name: "Valider" })).toHaveCount(0);
    await expect(page.locator("main").getByText("Korvash")).toHaveCount(0);
    await expectNoA11yViolations(page);
  });

  test("s'inscrit en bench puis présent", async ({ page }) => {
    const raid = await openRaid(page);
    // Non inscrit : affiché avec son main, jamais avec son pseudo Discord.
    const notSigned = raid.locator("section", { hasText: "Non inscrits" });
    await expect(notSigned.getByText("Korvash")).toBeVisible();
    await expect(raid.getByText("Membre Test")).toHaveCount(0);

    await raid.getByText("Bench", { exact: true }).first().click();
    await raid.getByLabel("Commentaire (facultatif)").fill("Dispo après 21 h");
    await raid.getByRole("button", { name: "Valider" }).click();
    await expect(page.getByRole("status")).toHaveText("Inscription enregistrée.");

    await expect(page).toHaveURL(/\/fr\/calendrier\/[0-9a-f-]{36}\?ok=1$/);
    const updated = page.getByRole("article");
    await expect(
      updated.locator("section", { hasText: "Bench" }).getByText("Korvash"),
    ).toBeVisible();

    await updated.locator("label", { hasText: "Présent" }).click();
    await updated.getByRole("button", { name: "Valider" }).click();
    // Un inscrit présent prend place dans les groupes, sans catégorie « Présent ».
    const final = page.getByRole("article");
    await expect(final.getByRole("region", { name: "Groupes" }).getByText("Korvash")).toBeVisible();
    await expect(final.locator("section", { hasText: "Bench" }).getByText("Korvash")).toHaveCount(
      0,
    );
    await expectNoA11yViolations(page);

    // Le statut apparaît dans la liste.
    await page.getByRole("link", { name: "Retour au calendrier" }).click();
    await expect(
      page.getByRole("listitem").filter({ hasText: "Onyxia's Lair" }).first(),
    ).toContainText("Présent");
  });

  test("ne voit pas l'édition des raids depuis le calendrier", async ({ page }) => {
    const raid = await openRaid(page);
    await expect(raid.getByRole("timer")).toHaveText(/^Début dans /);
    // Les présents sont rangés dans les groupes ; pas de second tableau de groupes.
    const groups = raid.getByRole("region", { name: "Groupes" });
    await expect(groups.getByRole("region", { name: "Groupe 1" })).toContainText("Sylwen");
    await expect(groups.getByRole("region", { name: /^Groupe \d$/ })).toHaveCount(8);
    await expect(page.getByRole("region", { name: /^Groupe \d$/ })).toHaveCount(8);
    await expect(raid.getByRole("link", { name: /^Modifier/ })).toHaveCount(0);
    await expect(raid.getByRole("link", { name: "Composer" })).toHaveCount(0);
    // Forcer le paramètre d'URL n'ouvre pas le formulaire.
    await page.goto(`${page.url()}?edit=1`);
    await expect(page.getByRole("form", { name: /^Modifier le raid/ })).toHaveCount(0);
    await expect(page.getByLabel("Date et heure (Paris)")).toHaveCount(0);
  });

  test("copie le lien court d'un raid, dont l'aperçu Discord donne nom, date et inscrits", async ({
    page,
    context,
    playwright,
    baseURL,
  }) => {
    await context.grantPermissions(["clipboard-read", "clipboard-write"]);
    await page.goto("/fr/calendrier");
    const raid = page.getByRole("listitem").filter({ hasText: "Onyxia's Lair" }).first();
    await raid.getByRole("button", { name: /^Copier le lien de partage : Onyxia's Lair/ }).click();
    // Copier le lien ne quitte pas la liste.
    await expect(page).toHaveURL(/\/fr\/calendrier$/);
    await expect(raid.getByRole("status")).toHaveText(
      "Lien copié. Colle-le sur Discord pour partager le raid.",
    );
    const link = await page.evaluate(() => navigator.clipboard.readText());
    expect(link).toMatch(/^http:\/\/localhost:\d+\/r\/[0-9a-z]{8}$/);
    await expectNoA11yViolations(page);

    // Le robot Discord, sans session, reçoit les métadonnées Open Graph du raid.
    const bot = await playwright.request.newContext({
      baseURL,
      storageState: { cookies: [], origins: [] },
    });
    const response = await bot.get(new URL(link).pathname, {
      headers: {
        "user-agent": "Mozilla/5.0 (compatible; Discordbot/2.0; +https://discordapp.com)",
      },
    });
    expect(response.ok()).toBe(true);
    expect(response.url()).toMatch(/\/fr\/r\/[0-9a-z]{8}$/);
    const html = await response.text();
    expect(html).toContain('<meta property="og:title" content="Onyxia&#x27;s Lair · Elysion"/>');
    expect(html).toMatch(
      /<meta property="og:description" content="[^"]+\(heure de Paris\) · \d+ inscrits \/ 40"\/>/,
    );
    expect(html).not.toContain("Korvash");
    await bot.dispose();

    // Un membre connecté qui ouvre le lien arrive sur la page du raid.
    await page.goto(new URL(link).pathname);
    await expect(page).toHaveURL(RAID_PAGE);
    await expect(page.getByRole("heading", { level: 1, name: "Onyxia's Lair" })).toBeVisible();

    // Le même lien se copie depuis la page du raid.
    await page
      .getByRole("article")
      .getByRole("button", { name: /^Copier le lien de partage : Onyxia's Lair/ })
      .click();
    expect(await page.evaluate(() => navigator.clipboard.readText())).toBe(link);
  });

  test("un visiteur qui ouvre le lien voit le raid sans les joueurs", async ({ page, browser }) => {
    await page.goto("/fr/calendrier");
    const code = await page
      .getByRole("button", { name: /^Copier le lien de partage : Onyxia's Lair/ })
      .first()
      .getAttribute("data-share-code");
    const visitor = await browser.newContext({
      locale: "fr-FR",
      storageState: { cookies: [], origins: [] },
    });
    const tab = await visitor.newPage();
    await tab.goto(`/r/${code}`);
    await expect(tab).toHaveURL(new RegExp(`/fr/r/${code}$`));
    await expect(tab.getByRole("heading", { level: 1, name: "Onyxia's Lair" })).toBeVisible();
    await expect(tab.getByText(/\d+ inscrits \/ 40/)).toBeVisible();
    await expect(tab.getByText("Korvash")).toHaveCount(0);
    await expect(tab.getByText(/réservés aux membres de la guilde/)).toBeVisible();
    await expectNoA11yViolations(tab);
    // Se connecter mène à la connexion, qui ramènera ensuite sur le raid.
    await tab.getByRole("link", { name: "Se connecter pour s'inscrire" }).click();
    await expect(tab).toHaveURL(/\/fr\/connexion\?suite=%2Ffr%2Fcalendrier%2F[0-9a-f-]{36}$/);
    await expect(tab.getByText(/Ce raid est réservé aux membres/)).toBeVisible();
    await tab.goto("/fr/r/zzzzzzzz");
    await expect(tab.getByRole("heading", { name: /Page introuvable/ })).toBeVisible();
    await visitor.close();
  });

  test("n'accède pas à l'administration", async ({ page }) => {
    await page.goto("/fr/admin");
    await expect(page).toHaveURL(/\/fr\/compte$/);
    await expect(page.getByRole("link", { name: "Panel Gestion" })).toHaveCount(0);
    await page.goto("/fr/admin/raids");
    await expect(page).toHaveURL(/\/fr\/compte$/);
    await page.goto("/fr/admin/membres");
    await expect(page).toHaveURL(/\/fr\/compte$/);
    await page.goto("/fr/admin/candidatures");
    await expect(page).toHaveURL(/\/fr\/compte$/);
  });
});

test.describe("membre : profil et membres", () => {
  test.use({ storageState: state("member") });

  test("voit la liste des membres avec mains et rosters, sans pseudos Discord", async ({
    page,
  }) => {
    await page.goto("/fr");
    await page.getByRole("link", { name: "Membres", exact: true }).click();
    await expect(page).toHaveURL(/\/fr\/membres$/);
    const row = page.getByRole("row", { name: /Sylwen/ });
    await expect(row.getByText("Roster 10")).toBeAttached();
    await expect(row.getByRole("cell").filter({ hasText: "Roster 40" })).toBeAttached();
    // Le pseudo Discord n'est réservé qu'à Gestion membres.
    await expect(page.getByRole("columnheader", { name: "Discord" })).toHaveCount(0);
    await expect(page.getByText("Officier Test")).toHaveCount(0);
    await expect(page.getByText("Membre Test")).toHaveCount(0);
    // Rang coloré, avatar générique faute d'avatar Battle.net.
    await expect(row.getByText("Officier", { exact: true })).toHaveClass(/#c27cf5/);
    await expect(row.getByRole("img", { name: "Avatar de Sylwen" })).toHaveAttribute(
      "src",
      "/avatars/default.svg",
    );
    await expectNoA11yViolations(page);

    // Un clic sur le nom ouvre le profil du membre.
    await row.getByRole("link", { name: "Sylwen" }).click();
    await expect(page).toHaveURL(/\/fr\/membres\/seed-officer$/);
    await expect(page.getByRole("heading", { level: 1 })).toHaveText("Sylwen");
    const profile = page.getByRole("region", { name: "Profil" });
    await expect(profile.getByText("Prêtre · Niv. 60")).toBeVisible();
    await expect(page.getByText("Officier Test")).toHaveCount(0);
    await expect(profile.getByText("Roster 10")).toBeAttached();
    await expect(page.getByRole("link", { name: "Modifier mes paramètres" })).toHaveCount(0);
    await expectNoA11yViolations(page);
    await page.getByRole("link", { name: /Tous les membres/ }).click();
    await expect(page).toHaveURL(/\/fr\/membres$/);
  });

  test("ne voit jamais l'invitation Battle.net sur le profil d'un autre", async ({ page }) => {
    await page.goto("/fr/membres/seed-officer");
    await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
    await expect(page.getByText(/Lie Battle\.net/)).toHaveCount(0);
    await expect(page.getByText("Fiche personnage")).toHaveCount(0);
  });

  test("n'ouvre pas le profil d'un candidat ni d'un inconnu", async ({ page }) => {
    for (const id of ["seed-pending", "inconnu"]) {
      const response = await page.goto(`/fr/membres/${id}`);
      expect(response?.status()).toBe(404);
    }
  });

  test("voit son profil avec ses badges et renseigne ses métiers", async ({ page }) => {
    await page.goto("/fr/compte");
    await expect(page.getByRole("heading", { level: 1 })).toHaveText("Korvash");
    const profile = page.getByRole("region", { name: "Profil" });
    await expect(profile.getByRole("img", { name: "Avatar de Korvash" })).toBeVisible();
    await expect(profile.getByText("Roster 40")).toBeAttached();
    await expect(profile.getByText("Membre Test")).toHaveCount(0);
    await expect(profile.getByText("Aucun métier renseigné.")).toBeVisible();
    // Le profil est en lecture seule : les métiers se renseignent dans les Paramètres.
    await expect(profile.getByRole("button")).toHaveCount(0);
    await page.getByRole("button", { name: "Menu du compte" }).click();
    await page.getByRole("link", { name: "Paramètres", exact: true }).click();
    await expect(page).toHaveURL(/\/fr\/compte\/parametres$/);
    await expect(page.getByRole("heading", { level: 1 })).toHaveText("Paramètres");
    await page.getByRole("checkbox", { name: "Couture" }).check();
    await page.getByLabel("Niveau : Couture").fill("285");
    await page.getByRole("checkbox", { name: "Cuisine" }).check();
    await page.getByRole("button", { name: "Enregistrer mes métiers" }).click();
    await expect(page).toHaveURL(/\/fr\/compte\/parametres\?ok=1$/);
    await expectNoA11yViolations(page);

    // Trois métiers principaux : refusé côté serveur.
    await page.getByRole("checkbox", { name: "Alchimie" }).check();
    await page.getByRole("checkbox", { name: "Minage" }).check();
    await page.getByRole("button", { name: "Enregistrer mes métiers" }).click();
    await expect(page.locator("main [role=alert]")).toHaveText("Saisie invalide.");

    // Le profil reflète les métiers enregistrés.
    await page.getByRole("button", { name: "Menu du compte" }).click();
    await page.getByRole("link", { name: "Profil", exact: true }).click();
    await expect(page).toHaveURL(/\/fr\/compte$/);
    const saved = page.getByRole("region", { name: "Profil" });
    await expect(saved.getByText("285/300")).toBeVisible();
    await expect(saved.getByRole("listitem").filter({ hasText: "Cuisine" })).toBeVisible();
    // Un membre n'a pas de cloche de notifications.
    await expect(page.getByRole("button", { name: /^Notifications/ })).toHaveCount(0);
    await expectNoA11yViolations(page);
  });
});

test.describe("officier", () => {
  test.use({ storageState: state("officer") });

  test("voit ses notifications dans la cloche et les ouvre", async ({ page }) => {
    await page.goto("/fr");
    // « Recrue Test » reste en attente : il y a toujours au moins une notification.
    const bell = page.getByRole("button", { name: /^Notifications : \d+$/ });
    await expect(bell).toBeVisible();
    await bell.click();
    const item = page.getByRole("link", { name: /compte\(s\) en attente de validation/ });
    await expect(item).toBeVisible();
    await expectNoA11yViolations(page);
    await page.keyboard.press("Escape");
    await expect(item).toBeHidden();
    await bell.click();
    await item.click();
    await expect(page).toHaveURL(/\/fr\/admin\/membres$/);
  });

  test("ouvre le Panel Gestion depuis le menu de l'avatar et chaque tuile mène à sa page", async ({
    page,
  }) => {
    await page.goto("/fr");
    const nav = page.getByRole("navigation", { name: "Navigation principale" });
    for (const name of [
      "Panel Gestion",
      "Raid Planner",
      "Gestion membres",
      "Ressources Manager",
      "Candidatures",
    ]) {
      await expect(nav.getByRole("link", { name })).toHaveCount(0);
    }
    await page.getByRole("button", { name: "Menu du compte" }).click();
    await expectNoA11yViolations(page);
    await page.getByRole("link", { name: "Panel Gestion" }).click();
    await expect(page).toHaveURL(/\/fr\/admin$/);
    await expect(page.getByRole("heading", { level: 1 })).toHaveText("Panel Gestion");
    const tiles = page.getByRole("navigation", { name: "Panel Gestion" });
    await expect(tiles.getByRole("link", { name: /Raid Planner/ })).toContainText("Onyxia's Lair");
    await expect(tiles.getByRole("link", { name: /Gestion membres/ })).toContainText(
      "membre(s) sans roster",
    );
    // L'aperçu est réservé aux admins.
    await expect(tiles.getByRole("link", { name: /Aperçu/ })).toHaveCount(0);
    await expectNoA11yViolations(page);

    await tiles.getByRole("link", { name: /Raid Planner/ }).click();
    await expect(page).toHaveURL(/\/fr\/admin\/raids$/);
    await expect(page.getByRole("heading", { level: 1 })).toHaveText("Raid Planner");
    await page
      .getByRole("link", { name: /Panel Gestion/ })
      .first()
      .click();
    await expect(page).toHaveURL(/\/fr\/admin$/);
    await page.goto("/fr/admin/apercu");
    await expect(page).toHaveURL(/\/fr\/compte$/);
  });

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

    // Un raid annulé se supprime définitivement, après confirmation.
    const cancelled = page.getByRole("listitem").filter({ hasText: "mardi 15 janvier à 21:00" });
    await cancelled.getByLabel(/^Supprimer : Barrow Deeps/).click();
    await expectNoA11yViolations(page);
    await cancelled
      .getByRole("button", { name: /^Supprimer définitivement : Barrow Deeps/ })
      .click();
    await expect(page.getByRole("status")).toHaveText("Raid enregistré.");
    await expect(
      page.getByRole("listitem").filter({ hasText: "mardi 15 janvier à 21:00" }),
    ).toHaveCount(0);
  });

  test("refuse des besoins supérieurs à la taille du raid", async ({ page }) => {
    await page.goto("/fr/admin/raids");
    await page.getByLabel("Raid").selectOption("barrow-deeps");
    await page.getByLabel("Date et heure (Paris)").fill("2030-01-16T21:00");
    await page.getByLabel("DPS").fill("30");
    await page.getByRole("button", { name: "Créer le raid" }).click();
    await expect(page.locator("main [role=alert]")).toHaveText("Saisie invalide.");
  });

  test("accepte une candidature, ce qui ouvre le calendrier au candidat", async ({
    page,
    browser,
  }) => {
    await page.goto("/fr/admin/candidatures");
    const card = page.getByRole("article", { name: "Thalren" });
    await expect(card).toContainText("Thalren#2187");
    await expect(card).toContainText("Candidat Test");
    await expectNoA11yViolations(page);
    await card.getByRole("button", { name: "Accepter : Thalren" }).click();
    await expect(page.getByRole("status")).toHaveText("Décision enregistrée.");
    await expect(
      page.getByRole("listitem").filter({ hasText: "Thalren" }).getByText("Acceptée"),
    ).toBeVisible();

    const context = await browser.newContext({ storageState: state("applicant") });
    const applicant = await context.newPage();
    await applicant.goto("/fr/calendrier");
    await expect(applicant).toHaveURL(/\/fr\/calendrier$/);
    await context.close();
  });

  test("valide un compte en attente, sans pouvoir nommer d'officier", async ({ page }) => {
    await page.goto("/fr/admin/membres");
    const row = page.getByRole("listitem").filter({ hasText: "Nouvelle Recrue" });
    // Gestion membres est le seul endroit où le pseudo Discord apparaît.
    await expect(row.getByText("Discord :")).toBeVisible();
    const select = row.getByRole("combobox");
    await expect(select.locator("option")).toHaveText(["En attente", "Membre"]);
    await select.selectOption("member");
    await row.getByRole("button", { name: "Appliquer" }).click();
    await expect(page.getByRole("status")).toHaveText("Modification enregistrée.");
    // L'admin n'est pas modifiable par un officier.
    await expect(
      page
        .getByRole("listitem")
        .filter({ hasText: "Admin Test" })
        .getByRole("combobox", { name: "Rôle Admin Test", exact: true }),
    ).toHaveCount(0);
    await expectNoA11yViolations(page);
  });
});

test.describe("rôle en raid", () => {
  test.use({ storageState: state("officer") });

  test("un officier change le rôle d'un joueur selon sa classe", async ({ page }) => {
    await page.goto("/fr/admin/membres");
    // Un mage ne peut que DPS : rôle affiché, rien à choisir.
    const mage = page.getByRole("listitem").filter({ hasText: "Membre Test" });
    await expect(mage.getByRole("combobox", { name: /^Rôle en raid/ })).toHaveCount(0);
    await expect(mage.getByText("DPS", { exact: true })).toBeVisible();

    // Un guerrier passe de tank à DPS, puis revient tank.
    const warrior = page.getByRole("combobox", { name: "Rôle en raid Aldren" });
    await expect(warrior.locator("option")).toHaveText(["Tank", "DPS"]);
    await expect(warrior).toHaveValue("tank");
    await warrior.selectOption("dps");
    await page.getByRole("button", { name: "Appliquer : Rôle en raid Aldren" }).click();
    await expect(page.getByRole("status")).toHaveText("Modification enregistrée.");
    await expect(page.getByRole("combobox", { name: "Rôle en raid Aldren" })).toHaveValue("dps");
    await expectNoA11yViolations(page);

    await page.getByRole("combobox", { name: "Rôle en raid Aldren" }).selectOption("tank");
    await page.getByRole("button", { name: "Appliquer : Rôle en raid Aldren" }).click();
    await expect(page.getByRole("combobox", { name: "Rôle en raid Aldren" })).toHaveValue("tank");
  });

  test("le joueur change le rôle de son propre personnage", async ({ page }) => {
    await page.goto("/fr/compte/parametres");
    const priest = page.getByRole("combobox", { name: "Rôle en raid Sylwen" });
    await expect(priest.locator("option")).toHaveText(["Soigneur", "DPS"]);
    await priest.selectOption("dps");
    await page.getByRole("button", { name: "Appliquer : Rôle en raid Sylwen" }).click();
    await expect(page).toHaveURL(/\/fr\/compte\/parametres\?ok=1$/);
    await expect(page.getByRole("combobox", { name: "Rôle en raid Sylwen" })).toHaveValue("dps");
    await expectNoA11yViolations(page);

    await page.getByRole("combobox", { name: "Rôle en raid Sylwen" }).selectOption("heal");
    await page.getByRole("button", { name: "Appliquer : Rôle en raid Sylwen" }).click();
    await expect(page.getByRole("combobox", { name: "Rôle en raid Sylwen" })).toHaveValue("heal");
  });
});

test.describe("raids terminés et archives", () => {
  test.use({ storageState: state("officer") });

  test("un officier commente un raid terminé, l'archive, le retrouve puis le supprime", async ({
    page,
  }) => {
    // Le raid passé n'est plus dans le calendrier.
    await page.goto("/fr/calendrier");
    await expect(page.getByRole("listitem").filter({ hasText: "Hyjal Summit" })).toHaveCount(0);

    await page.goto("/fr/admin/raids");
    const ended = page.locator("#termines");
    const row = ended.getByRole("listitem").filter({ hasText: "Hyjal Summit" });
    await expect(row).toContainText("1/20 présent");
    await row.getByRole("textbox", { name: "Commentaire de bilan" }).fill("Bonne soirée.");
    await row.getByRole("button", { name: /^Enregistrer le commentaire/ }).click();
    await expect(page.getByRole("status")).toHaveText("Raid enregistré.");
    await expect(
      ended
        .getByRole("listitem")
        .filter({ hasText: "Hyjal Summit" })
        .getByRole("textbox", { name: "Commentaire de bilan" }),
    ).toHaveValue("Bonne soirée.");
    await expectNoA11yViolations(page);

    await ended
      .getByRole("listitem")
      .filter({ hasText: "Hyjal Summit" })
      .getByRole("button", { name: /^Archiver/ })
      .click();
    await expect(page.getByRole("status")).toHaveText("Raid enregistré.");
    await expect(ended.getByRole("listitem").filter({ hasText: "Hyjal Summit" })).toHaveCount(0);

    await page.getByRole("link", { name: "Explorer les archives" }).click();
    await expect(page).toHaveURL(/\/fr\/admin\/raids\/archives$/);
    await expect(page.getByRole("heading", { level: 1 })).toHaveText("Archives");
    const archived = page.getByRole("listitem").filter({ hasText: "Hyjal Summit" });
    await expect(archived).toContainText("Archivé le");
    await expect(archived.getByRole("textbox", { name: "Commentaire de bilan" })).toHaveValue(
      "Bonne soirée.",
    );
    await expectNoA11yViolations(page);

    await archived.getByText("Supprimer", { exact: true }).click();
    await archived.getByRole("button", { name: /^Supprimer définitivement/ }).click();
    await expect(page).toHaveURL(/\/fr\/admin\/raids\/archives\?ok=1$/);
    await expect(page.getByText("Aucun raid archivé.")).toBeVisible();
  });
});

test.describe("organisation des groupes", () => {
  test.use({ storageState: state("officer") });

  test("un officier organise les groupes depuis Modifier", async ({ page }) => {
    const raid = await openRaid(page);
    // Plus de bouton Composer : tout passe par Modifier.
    await expect(raid.getByRole("link", { name: "Composer" })).toHaveCount(0);
    await raid.getByRole("link", { name: /^Modifier/ }).click();
    await expect(page).toHaveURL(/\?edit=1$/);
    const zone = (name: string) => page.getByRole("region", { name: new RegExp(`^${name}`) });
    const groups = page.getByRole("region", { name: "Groupes" });
    await expect(groups.getByText("Sylwen")).toBeVisible();
    await expectNoA11yViolations(page);

    // Glisser-déposer : Aldren (non inscrit) passe sur le banc.
    await zone("Non inscrits").getByText("Aldren").dragTo(zone("Bench"));
    await expect(page.getByRole("status")).toHaveText("Groupes enregistrés.");
    await expect(zone("Bench").getByText("Aldren")).toBeVisible();

    // Menu (clavier, mobile) : du banc vers le groupe 3.
    await zone("Bench").getByLabel("Déplacer Aldren").selectOption({ label: "Groupe 3" });
    await expect(zone("Groupe 3").getByText("Aldren")).toBeVisible();

    // Ajout d'un joueur sans compte, marqué NI, prénom seul.
    const form = page.getByRole("form", { name: "Ajouter un joueur sans compte" });
    await form.getByLabel("Nom").fill("Pugman-Dehors");
    await form.getByLabel("Classe").selectOption({ label: "Druide" });
    await form.getByLabel("Rôle").selectOption({ label: "Soigneur" });
    await form.getByLabel("Groupe").selectOption({ label: "Groupe 4" });
    await form.getByRole("button", { name: "Ajouter" }).click();
    await expect(page.getByRole("status")).toHaveText("Joueur ajouté aux groupes.");
    const g4 = zone("Groupe 4");
    await expect(g4.getByText("Pugman", { exact: true })).toBeVisible();
    await expect(g4.getByTitle("Non inscrit sur le site")).toHaveText("NI");

    // Rôle corrigé dans le groupe.
    await g4.getByLabel("Rôle de Pugman").selectOption({ label: "Tank" });
    await expect(page.getByRole("status")).toHaveText("Groupes enregistrés.");

    // Après rechargement (lecture), tout est resté en place.
    await page.goto(page.url().replace("?edit=1", ""));
    const view = page.getByRole("region", { name: "Groupes" });
    await expect(view.getByRole("region", { name: "Groupe 3" })).toContainText("Aldren");
    await expect(view.getByRole("region", { name: "Groupe 4" })).toContainText("PugmanNITank");

    // Nettoyage : Aldren redevient non inscrit, le joueur NI est retiré.
    await page.goto(`${page.url()}?edit=1`);
    await zone("Groupe 3").getByLabel("Déplacer Aldren").selectOption({ label: "Retirer" });
    await expect(zone("Non inscrits").getByText("Aldren")).toBeVisible();
    await zone("Groupe 4").getByLabel("Déplacer Pugman").selectOption({ label: "Retirer" });
    await expect(zone("Groupe 4").getByText("Pugman")).toHaveCount(0);
    await page.reload();
    await expect(zone("Non inscrits").getByText("Aldren")).toBeVisible();
  });
});

test.describe("édition d'un raid depuis le calendrier", () => {
  test.use({ storageState: state("officer") });

  test("un officier modifie un raid depuis sa page", async ({ page }) => {
    await openRaid(page);
    const card = () => page.getByRole("article");
    await card()
      .getByRole("link", { name: /^Modifier : Onyxia's Lair/ })
      .click();
    await expect(page).toHaveURL(/\/fr\/calendrier\/[0-9a-f-]{36}\?edit=1$/);

    const form = page.getByRole("form", { name: /^Modifier le raid : Onyxia's Lair/ });
    await expect(form.getByRole("combobox", { name: /^Raid/ })).toHaveValue("onyxias-lair");
    await expect(form.getByRole("textbox", { name: "Notes" })).toHaveValue("Raid de démonstration");
    await expectNoA11yViolations(page);

    // Saisie invalide : le serveur refuse et le formulaire reste ouvert.
    await form.getByRole("spinbutton", { name: "DPS" }).fill("40");
    await form.getByRole("button", { name: "Enregistrer" }).click();
    await expect(page.locator("main [role=alert]")).toHaveText("Saisie invalide.");
    await expect(form).toBeVisible();

    await form.getByRole("spinbutton", { name: "DPS" }).fill("29");
    await form.getByRole("spinbutton", { name: "Tanks" }).fill("3");
    await form
      .getByRole("textbox", { name: "Notes" })
      .fill("Rendez-vous devant l'instance à 20 h 45");
    await form.getByRole("button", { name: "Enregistrer" }).click();
    await expect(page.getByRole("status").first()).toHaveText("Raid modifié.");
    await expect(form).toHaveCount(0);
    await expect(card()).toContainText("Rendez-vous devant l'instance à 20 h 45");
    await expect(card().getByRole("definition").first()).toHaveText(/\/3$/);

    // Annuler referme le formulaire sans rien changer.
    await card()
      .getByRole("link", { name: /^Modifier : Onyxia's Lair/ })
      .click();
    await page.getByRole("link", { name: "Annuler", exact: true }).click();
    await expect(page.getByRole("form", { name: /^Modifier le raid/ })).toHaveCount(0);
  });
});

test.describe("ressources", () => {
  test.use({ storageState: state("officer") });

  test("un officier ajoute une ressource, visible par tous avec son lien Wowhead", async ({
    page,
    browser,
  }) => {
    // Wowhead est simulé : les tests ne dépendent pas d'un service externe.
    await page.route("**/api/wowhead/items?*", (route) =>
      route.fulfill({
        json: {
          items: [{ id: 13510, name: "Flacon des Titans", quality: 1, icon: "inv_potion_62" }],
        },
      }),
    );
    await page.route("https://wow.zamimg.com/**", (route) => route.abort());
    await page.goto("/fr/admin/ressources");
    // La catégorie n'est pas modifiable : aucun menu, seulement une explication.
    await expect(page.getByLabel("Catégorie")).toHaveCount(0);
    await expect(page.getByText(/catégorie est attribuée automatiquement/)).toBeVisible();
    await expect(page.getByText(/Catégories automatiques indisponibles/)).toBeVisible();
    await page.getByRole("combobox", { name: "Objet" }).pressSequentially("flacon");
    await page.getByRole("option", { name: /Flacon des Titans/ }).click();
    await expect(page.getByText("Objet Wowhead #13510 sélectionné.")).toBeVisible();
    await page.getByLabel("Quantité").fill("20");
    await page.getByRole("button", { name: "Ajouter" }).click();
    await expect(page.getByRole("status")).toHaveText("Modification enregistrée.");
    await expectNoA11yViolations(page);
    // Panel de gestion : un seul lien d'infobulle, déclenché par tout le conteneur de l'objet.
    const area = page.locator("li[data-item-area]", { hasText: "Flacon des Titans" });
    const tooltipLink = area.locator("a[data-item-tooltip][href$='item=13510']");
    await expect(page.locator("a[data-item-tooltip]")).toHaveCount(1);
    await tooltipLink.evaluate((link) => {
      link.addEventListener("mouseover", (e) => {
        if (!e.isTrusted) link.dataset.relayed = String(Number(link.dataset.relayed ?? 0) + 1);
      });
    });
    await area.locator("img").hover();
    await expect(tooltipLink).toHaveAttribute("data-relayed", "1");
    await expect(page.locator("script[src='https://wow.zamimg.com/js/tooltips.js']")).toHaveCount(
      1,
    );

    await page.getByRole("link", { name: "Modifier : Flacon des Titans" }).click();
    await expect(page.getByRole("heading", { name: "Modifier la ressource" })).toBeVisible();
    await expect(page.getByLabel("Quantité")).toHaveValue("20");
    await page.getByLabel("Un maximum").check();
    await expect(page.getByLabel("Quantité")).toBeDisabled();
    await page.getByLabel("Précision (facultatif)").fill("Pour Onyxia");
    await page.getByRole("button", { name: "Enregistrer" }).click();
    await expect(page.getByRole("status")).toHaveText("Modification enregistrée.");

    // Un membre voit la ressource, sans les outils de gestion.
    const context = await browser.newContext({ storageState: state("member") });
    const visitor = await context.newPage();
    await visitor.route("https://wow.zamimg.com/**", (route) => route.abort());
    await visitor.goto("/fr/ressources");
    const link = visitor.getByRole("link", { name: "Flacon des Titans" });
    await expect(link).toHaveAttribute("href", "https://www.wowhead.com/forever/fr/item=13510");
    await expect(visitor.getByText("Pour Onyxia")).toBeVisible();
    await expect(visitor.getByText("Un maximum")).toBeVisible();
    // Sans identifiants Battle.net (CI), la catégorie est inconnue : groupe « Autres objets ».
    await expect(visitor.getByRole("heading", { name: /Autres objets/ })).toBeVisible();
    await expect(
      visitor.locator(
        "img[src='https://wow.zamimg.com/images/wow/icons/medium/inv_potion_62.jpg']",
      ),
    ).toHaveCount(1);
    // Ressources : l'objet entier est une zone d'infobulle, avec un seul lien.
    await expect(
      visitor.locator("li[data-item-area] a[data-item-tooltip][href$='item=13510']"),
    ).toHaveCount(1);
    await expectNoA11yViolations(visitor);
    // Le navigateur masque la valeur du nonce : on vérifie la présence des deux scripts.
    await expect(visitor.locator("script[src='/wowhead-config.js'][nonce]")).toHaveCount(1);
    await expect(
      visitor.locator("script[src='https://wow.zamimg.com/js/tooltips.js'][nonce]"),
    ).toHaveCount(1);
    await visitor.goto("/fr/admin/ressources");
    await expect(visitor).toHaveURL(/\/fr\/compte$/);
    // La recherche Wowhead n'est pas un relais ouvert.
    const api = await visitor.request.get("/api/wowhead/items?q=flacon&lang=fr");
    expect(api.status()).toBe(403);
    await context.close();

    // Sur mobile : toucher l'objet ouvre l'infobulle sans quitter la page, toucher ailleurs la ferme.
    const phone = await browser.newContext({
      ...devices["Pixel 7"],
      storageState: state("member"),
    });
    const mobile = await phone.newPage();
    await mobile.route("https://wow.zamimg.com/**", (route) => route.abort());
    await mobile.goto("/fr/ressources");
    const item = mobile.locator("a[data-item-tooltip]", { hasText: "Flacon des Titans" });
    await item.tap();
    await expect(item).toHaveAttribute("data-tooltip-open", "true");
    await expect(mobile).toHaveURL(/\/fr\/ressources$/);
    await mobile.getByRole("heading", { level: 1 }).tap();
    await expect(item).not.toHaveAttribute("data-tooltip-open");
    // Un toucher qui ferme l'infobulle n'ouvre pas Wowhead, même sur un objet.
    await item.tap();
    await item.tap();
    await expect(item).not.toHaveAttribute("data-tooltip-open");
    await expect(mobile).toHaveURL(/\/fr\/ressources$/);
    // Toucher la miniature (le conteneur) ouvre aussi l'infobulle.
    await mobile.locator("li[data-item-area] img").tap();
    await expect(item).toHaveAttribute("data-tooltip-open", "true");
    await mobile.getByRole("heading", { level: 1 }).tap();
    await expect(item).not.toHaveAttribute("data-tooltip-open");
    expect(phone.pages()).toHaveLength(1);
    await phone.close();

    await page.getByRole("button", { name: "Supprimer : Flacon des Titans" }).click();
    await expect(page.getByText("Aucune ressource pour le moment.")).toBeVisible();
  });
});

test.describe("sanctions", () => {
  test.use({ storageState: state("officer") });

  test("un officier exclut puis bannit un membre, qui perd l'accès", async ({ page, browser }) => {
    await page.goto("/fr/admin/membres");
    const row = () => page.getByRole("listitem").filter({ hasText: "Fauteur Test" });
    await row().getByText("Sanctions").click();
    await expectNoA11yViolations(page);
    await row().getByRole("button", { name: "Exclure : Fauteur Test" }).click();
    await expect(page.getByRole("status")).toHaveText("Modification enregistrée.");
    await expect(row().getByText("Exclu", { exact: true })).toBeVisible();

    // Exclu : il reste connecté comme compte en attente, sans calendrier.
    const context = await browser.newContext({ storageState: state("troublemaker") });
    const victim = await context.newPage();
    await victim.goto("/fr/calendrier");
    await expect(victim).toHaveURL(/\/fr\/compte$/);
    await expect(victim.getByText(/retiré du roster/)).toBeVisible();

    await row().getByText("Sanctions").click();
    await row().getByRole("button", { name: "Bannir : Fauteur Test" }).click();
    await expect(row().getByText("Banni", { exact: true })).toBeVisible();

    // Banni : sa session est coupée.
    await victim.goto("/fr/compte");
    await expect(victim).toHaveURL(/\/fr\/connexion$/);
    await context.close();

    // Un officier ne peut pas sanctionner un admin.
    await expect(
      page.getByRole("listitem").filter({ hasText: "Admin Test" }).getByText("Sanctions"),
    ).toHaveCount(0);
  });
});

test.describe("admin", () => {
  test.use({ storageState: state("admin") });

  test("voit la tuile Aperçu dans le Panel Gestion", async ({ page }) => {
    await page.goto("/fr/admin");
    const tile = page.getByRole("link", { name: /Aperçu/ });
    await expect(tile).toContainText("comptes de test");
    await tile.click();
    await expect(page).toHaveURL(/\/fr\/admin\/apercu$/);
  });

  test("peut nommer un officier, mais ni un admin ni modifier son propre rôle", async ({
    page,
  }) => {
    await page.goto("/fr/admin/membres");
    const member = page.getByRole("listitem").filter({ hasText: "Membre Test" });
    // Nommer un admin est réservé aux comptes protégés (ADMIN_DISCORD_IDS).
    await expect(member.getByRole("combobox").locator("option")).toHaveText([
      "En attente",
      "Membre",
      "Officier",
    ]);
    await expect(
      page
        .getByRole("listitem")
        .filter({ hasText: "(toi)" })
        .getByRole("combobox", { name: "Rôle Admin Test", exact: true }),
    ).toHaveCount(0);
  });
});

test.describe("aperçu admin", () => {
  test.use({ storageState: state("admin") });

  test("pilote un compte de test de la candidature à l'inscription en raid", async ({ page }) => {
    const banner = page.getByRole("complementary", { name: "Voir en tant que" });
    const exit = () => banner.getByRole("button", { name: "Quitter l'aperçu" }).click();

    await page.goto("/fr/admin/apercu");
    await page.getByLabel("Nom du compte").fill("Testeur");
    await page.getByLabel("Personnage").fill("Lumen");
    await page.getByLabel("Classe").selectOption("priest");
    await page.getByLabel("Rôle").selectOption("heal");
    await page.getByRole("button", { name: "Créer le compte de test" }).click();
    await expect(page.getByRole("status")).toHaveText("Modification enregistrée.");
    await expectNoA11yViolations(page);

    // 1. Le compte de test postule.
    await page.getByRole("button", { name: "Piloter : Testeur" }).click();
    await expect(page).toHaveURL(/\/fr\/compte$/);
    await expect(banner).toContainText("Tu pilotes le compte de test Testeur");
    // Personnage saisi à la main, sans Battle.net : invitation à lier le compte, pas de fiche.
    await expect(
      page.getByText(/Lie Battle\.net et choisis ton personnage principal/),
    ).toBeVisible();
    await expect(page.getByRole("link", { name: "Ouvrir les Paramètres" })).toHaveAttribute(
      "href",
      "/fr/compte/parametres",
    );
    await page.goto("/fr/compte/parametres");
    await expect(page.getByText(/pas disponible pendant un aperçu/)).toBeVisible();
    await page.goto("/fr/candidature");
    await page.getByLabel("Prénom", { exact: true }).fill("Lumen");
    await page.getByLabel("BattleTag").fill("Lumen#4242");
    await page.getByLabel("Âge").fill("30");
    await page.getByLabel("Disponibilités").fill("Tous les soirs");
    await page.getByLabel("Message").fill("Compte de test");
    await page.getByRole("button", { name: "Envoyer ma candidature" }).click();
    await expect(page.getByRole("status")).toHaveText(
      "Candidature envoyée. Un officier va la lire.",
    );

    // 2. L'admin, revenu à lui, accepte.
    await exit();
    await expect(page).toHaveURL(/\/fr\/admin\/apercu$/);
    await expect(banner).toHaveCount(0);
    await page.goto("/fr/admin/candidatures");
    await page.getByRole("button", { name: "Accepter : Lumen" }).click();
    await expect(page.getByRole("status")).toHaveText("Décision enregistrée.");

    // 2 bis. Sans roster, le raid lui reste fermé : l'admin l'affecte au roster 40.
    await page.goto("/fr/admin/membres");
    const rosters = page.getByRole("group", { name: "Rosters de Lumen" });
    await rosters.getByLabel("40").check();
    await page.getByRole("button", { name: "Enregistrer les rosters : Lumen" }).click();
    await expect(page.getByRole("status")).toHaveText("Modification enregistrée.");
    await expect(
      page.getByRole("group", { name: "Rosters de Lumen" }).getByLabel("40"),
    ).toBeChecked();

    // 3. Le compte de test, devenu membre, s'inscrit au raid.
    await page.goto("/fr/admin/apercu");
    await page.getByRole("button", { name: "Piloter : Testeur" }).click();
    await expect(banner).toContainText("Tu pilotes le compte de test Testeur");
    const raid = await openRaid(page);
    await raid.locator("label", { hasText: "Présent" }).click();
    await raid.getByRole("button", { name: "Valider" }).click();
    await expect(page.getByRole("status")).toHaveText("Inscription enregistrée.");
    await expect(
      page.getByRole("article").getByRole("region", { name: "Groupes" }).getByText("Lumen"),
    ).toBeVisible();
    await exit();

    // 4. Suppression du compte de test.
    await page.getByRole("button", { name: "Supprimer : Testeur" }).click();
    await expect(page.getByText("Aucun compte de test.")).toBeVisible();
  });

  test("voit le site comme un vrai joueur, sans pouvoir agir, puis comme un visiteur", async ({
    page,
  }) => {
    const banner = page.getByRole("complementary", { name: "Voir en tant que" });

    await page.goto("/fr/admin/apercu");
    await page.getByLabel("Joueur").selectOption({ label: "Membre Test · Membre" });
    await page.getByRole("button", { name: "Voir", exact: true }).click();
    await expect(banner).toContainText("Aperçu de Membre Test : lecture seule");
    const raid = await openRaid(page);
    await raid.locator("label", { hasText: "Absent" }).click();
    await raid.getByRole("button", { name: "Valider" }).click();
    await expect(page.locator("main [role=alert]")).toHaveText("Action non autorisée.");
    // L'administration reste fermée : on voit ce que voit un membre.
    await page.goto("/fr/admin/raids");
    await expect(page).toHaveURL(/\/fr\/compte$/);
    await expectNoA11yViolations(page);
    await banner.getByRole("button", { name: "Quitter l'aperçu" }).click();

    await page.getByLabel("Joueur").selectOption("visitor");
    await page.getByRole("button", { name: "Voir", exact: true }).click();
    await expect(page).toHaveURL(/\/fr$/);
    await expect(banner).toContainText("Aperçu : visiteur non connecté");
    await expect(page.getByRole("link", { name: "Connexion" })).toBeVisible();
    await banner.getByRole("button", { name: "Quitter l'aperçu" }).click();
    // De retour en admin : la cloche réapparaît.
    await expect(page.getByRole("button", { name: /^Notifications/ })).toBeVisible();
  });
});

test.describe("joueur qui supprime son compte", () => {
  test.use({ storageState: state("leaver") });

  test("doit recopier le mot de confirmation, puis perd toute session", async ({ page }) => {
    await page.goto("/fr/compte/parametres");
    const panel = page.locator("#mes-donnees");
    await expect(panel.getByRole("heading", { name: "Supprimer mon compte" })).toBeVisible();
    // Pas de Battle.net relié : rien à délier.
    await expect(panel.getByRole("button", { name: "Délier Battle.net" })).toHaveCount(0);
    await expect(panel.getByRole("link", { name: "politique de confidentialité" })).toHaveAttribute(
      "href",
      "/fr/confidentialite",
    );
    await expectNoA11yViolations(page);

    // Export JSON de ses données avant de partir.
    const [download] = await Promise.all([
      page.waitForEvent("download"),
      panel.getByRole("link", { name: "Télécharger mes données" }).click(),
    ]);
    expect(download.suggestedFilename()).toMatch(/^elysion-mes-donnees-\d{4}-\d{2}-\d{2}\.json$/);
    const exported = JSON.parse(await readFile(await download.path(), "utf8"));
    expect(exported.profile).toMatchObject({ id: "seed-leaver", name: "Partant Test" });

    const field = panel.getByLabel("Pour confirmer, écris SUPPRIMER");
    const submit = panel.getByRole("button", { name: "Supprimer définitivement mon compte" });
    // Mauvais mot : le navigateur bloque l'envoi, le compte reste.
    await field.fill("supprimer");
    await submit.click();
    await expect(page).toHaveURL(/\/fr\/compte\/parametres$/);

    await field.fill("SUPPRIMER");
    await submit.click();
    await expect(page).toHaveURL(/\/fr\/connexion\?compte=supprime$/);
    await expect(
      page.getByRole("status").filter({ hasText: "Ton compte et toutes tes données" }),
    ).toHaveText("Ton compte et toutes tes données ont été supprimés. À bientôt peut-être !");
    // Le cookie de session est effacé et la session n'existe plus en base.
    await page.goto("/fr/compte");
    await expect(page).toHaveURL(/\/fr\/connexion$/);
    // Plus de session : l'export est refusé.
    expect((await page.request.get("/api/account/export")).status()).toBe(401);
  });
});

test.describe("import de raid depuis l'addon", () => {
  test.use({ storageState: state("officer") });

  test("colle la chaîne, voit l'aperçu, crée le raid et retrouve les groupes", async ({ page }) => {
    const raw = encodeLines([
      "addon;ForeverElysion;0.11.0",
      "raid;barrow-deeps;2031-06-10T21:00;10",
      "note;Import e2e",
      "s;1;PRIEST;H;Sylwen",
      "s;2;MAGE;D;Korvash",
      "s;3;ROGUE;D;Inconnu-Dehors",
      "s;6;WARRIOR;T;",
    ]);
    await page.goto("/fr/admin/raids");
    const panel = page
      .locator("section")
      .filter({ has: page.getByRole("heading", { name: "Importer depuis l'addon" }) });
    await panel.getByLabel("Chaîne de l'addon").fill("ELY1:abcd");
    await panel.getByRole("button", { name: "Analyser" }).click();
    await expect(panel.getByText(/^Chaîne refusée/)).toBeVisible();

    await panel.getByLabel("Chaîne de l'addon").fill(raw);
    await panel.getByRole("button", { name: "Analyser" }).click();
    const preview = panel.getByRole("region", { name: "Aperçu de l'import" });
    await expect(preview).toContainText("Barrow Deeps (10)");
    await expect(preview).toContainText("1 reconnus · 2 sans inscription · 1 à pourvoir");
    await expect(preview.getByText("Reconnu, inscrit présent")).toBeVisible();
    await expect(preview.getByText("Reconnu, hors roster")).toBeVisible();
    await expect(preview.getByText("Pas de compte sur le site")).toBeVisible();
    await expectNoA11yViolations(page);

    await preview.getByRole("button", { name: "Créer le raid" }).click();
    // Le raid créé s'ouvre en mode Modifier, pour vérifier les groupes.
    await expect(page).toHaveURL(/\/fr\/calendrier\/[0-9a-f-]{36}\?imported=1&edit=1$/);
    await expect(
      page.getByRole("status").filter({ hasText: "Composition importée." }),
    ).toBeVisible();
    const g1 = page.getByRole("region", { name: "Groupe 1" });
    await expect(g1.getByRole("link", { name: "Sylwen" })).toBeVisible();
    // Joueur sans compte : prénom seul et mention NI.
    await expect(g1.getByText("Inconnu", { exact: true })).toBeVisible();
    await expect(g1.getByTitle("Non inscrit sur le site")).toBeVisible();
    await expect(page.getByRole("region", { name: "Groupe 2" })).toContainText("À pourvoir");

    // En lecture : les groupes, la note, l'officier reconnu inscrit présent.
    await page.goto(page.url().replace(/\?.*$/, ""));
    await expect(page.getByRole("heading", { level: 2, name: "Groupes" })).toBeVisible();
    await expect(page.getByRole("article")).toContainText("Import e2e");
    await expect(page.getByRole("region", { name: "Groupe 1" })).toContainText("Korvash");
    await expectNoA11yViolations(page);
  });
});
