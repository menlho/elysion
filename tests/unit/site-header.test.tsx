// @vitest-environment jsdom
import { describe, expect, it } from "vitest";
import { fireEvent, render, screen } from "@testing-library/react";
import { SiteHeader } from "@/components/site-header";
import fr from "@/dictionaries/fr.json";
import en from "@/dictionaries/en.json";

describe("SiteHeader", () => {
  it("propose un lien d'évitement et la navigation principale", () => {
    render(<SiteHeader lang="fr" dict={fr} />);
    expect(screen.getByRole("link", { name: "Aller au contenu" })).toHaveAttribute(
      "href",
      "#content",
    );
    expect(screen.getByRole("navigation", { name: "Navigation principale" })).toBeInTheDocument();
  });

  it("pointe vers l'autre langue", () => {
    const { unmount } = render(<SiteHeader lang="fr" dict={fr} />);
    expect(screen.getByRole("link", { name: "Langue : EN" })).toHaveAttribute("href", "/en");
    unmount();
    render(<SiteHeader lang="en" dict={en} />);
    expect(screen.getByRole("link", { name: "Language : FR" })).toHaveAttribute("href", "/fr");
  });
});

describe("SiteHeader selon le rôle", () => {
  it("un visiteur voit seulement la connexion", () => {
    render(<SiteHeader lang="fr" dict={fr} />);
    expect(screen.getByRole("link", { name: "Connexion" })).toHaveAttribute(
      "href",
      "/fr/connexion",
    );
    expect(screen.queryByRole("link", { name: "Calendrier" })).toBeNull();
    // Ressources : réservées aux membres.
    expect(screen.queryByRole("link", { name: "Ressources" })).toBeNull();
    expect(screen.queryByRole("link", { name: "Panel Gestion" })).toBeNull();
    expect(screen.getByRole("link", { name: "Recrutement" })).toHaveAttribute(
      "href",
      "/fr/candidature",
    );
  });

  it("un compte en attente n'a pas accès au calendrier", () => {
    render(<SiteHeader lang="fr" dict={fr} user={{ name: "R", role: "pending" }} />);
    expect(screen.queryByRole("link", { name: "Calendrier" })).toBeNull();
    expect(screen.queryByRole("link", { name: "Ressources" })).toBeNull();
    // Pas de lien texte « Profil » : l'avatar ouvre le menu du compte.
    expect(screen.queryByRole("link", { name: "Profil" })).toBeNull();
    expect(screen.getByRole("button", { name: "Menu du compte" })).toBeInTheDocument();
    // Pas de cloche sous le rang d'officier.
    expect(screen.queryByRole("button", { name: /Notifications/ })).toBeNull();
  });

  it("un membre voit le calendrier mais pas l'administration", () => {
    render(<SiteHeader lang="fr" dict={fr} user={{ name: "M", role: "member" }} />);
    expect(screen.getByRole("link", { name: "Calendrier" })).toHaveAttribute(
      "href",
      "/fr/calendrier",
    );
    expect(screen.getByRole("link", { name: "Ressources" })).toHaveAttribute(
      "href",
      "/fr/ressources",
    );
    expect(screen.queryByRole("link", { name: "Panel Gestion" })).toBeNull();
    expect(screen.queryByRole("link", { name: "Recrutement" })).toBeNull();
    expect(screen.queryByRole("link", { name: "Candidatures" })).toBeNull();
  });

  it("un officier n'a aucune page de gestion dans la barre", () => {
    render(
      <SiteHeader lang="fr" dict={fr} user={{ name: "O", role: "officer" }} path="/admin/raids" />,
    );
    for (const name of [
      "Panel Gestion",
      "Raid Planner",
      "Gestion membres",
      "Ressources Manager",
      "Candidatures",
      "Aperçu",
    ]) {
      expect(screen.queryByRole("link", { name })).toBeNull();
    }
    expect(screen.getByRole("link", { name: "Langue : EN" })).toHaveAttribute(
      "href",
      "/en/admin/raids",
    );
  });
});

describe("Menu du compte", () => {
  const account = {
    displayName: "Korvash",
    avatarUrl: "https://render.worldofwarcraft.com/eu/avatar.jpg",
    notifications: [],
  };

  it("l'avatar déroule Profil et Paramètres pour un membre, sans Panel Gestion", () => {
    render(
      <SiteHeader
        lang="fr"
        dict={fr}
        user={{ name: "discord-korv", role: "member" }}
        account={account}
      />,
    );
    const button = screen.getByRole("button", { name: "Menu du compte" });
    expect(button).toHaveAttribute("aria-expanded", "false");
    expect(button.querySelector("img")).toHaveAttribute("src", account.avatarUrl);
    expect(screen.queryByRole("link", { name: "Profil" })).toBeNull();

    fireEvent.click(button);
    expect(button).toHaveAttribute("aria-expanded", "true");
    expect(screen.getByText("Korvash")).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Profil" })).toHaveAttribute("href", "/fr/compte");
    expect(screen.getByRole("link", { name: "Paramètres" })).toHaveAttribute(
      "href",
      "/fr/compte/parametres",
    );
    expect(screen.queryByRole("link", { name: "Panel Gestion" })).toBeNull();
    expect(screen.getByRole("button", { name: "Déconnexion" })).toBeInTheDocument();

    // Échap referme le volet et rend le focus au bouton.
    fireEvent.keyDown(document, { key: "Escape" });
    expect(button).toHaveAttribute("aria-expanded", "false");
    expect(button).toHaveFocus();
  });

  it("un officier trouve le Panel Gestion dans le volet ; un clic à l'extérieur le referme", () => {
    render(
      <SiteHeader lang="fr" dict={fr} user={{ name: "O", role: "officer" }} account={account} />,
    );
    const button = screen.getByRole("button", { name: "Menu du compte" });
    fireEvent.click(button);
    const panel = screen.getByRole("link", { name: "Panel Gestion" });
    expect(panel).toHaveAttribute("href", "/fr/admin");
    fireEvent.click(panel);
    expect(button).toHaveAttribute("aria-expanded", "false");

    fireEvent.click(button);
    fireEvent.pointerDown(document.body);
    expect(button).toHaveAttribute("aria-expanded", "false");
  });

  it("sans avatar Battle.net, affiche l'avatar générique et le nom du compte", () => {
    render(<SiteHeader lang="en" dict={en} user={{ name: "Recruit", role: "pending" }} />);
    const button = screen.getByRole("button", { name: "Account menu" });
    expect(button.querySelector("img")).toHaveAttribute("src", "/avatars/default.svg");
    fireEvent.click(button);
    expect(screen.getByText("Recruit")).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Settings" })).toHaveAttribute(
      "href",
      "/en/compte/parametres",
    );
  });
});

describe("Cloche de notifications", () => {
  it("affiche le total en pastille et le détail une fois déroulée", () => {
    render(
      <SiteHeader
        lang="fr"
        dict={fr}
        user={{ name: "O", role: "officer" }}
        account={{
          displayName: "Sylwen",
          avatarUrl: null,
          notifications: [
            { kind: "applications", count: 2, path: "/admin/candidatures" },
            { kind: "rosters", count: 1, path: "/admin/membres" },
          ],
        }}
      />,
    );
    const bell = screen.getByRole("button", { name: "Notifications : 3" });
    expect(bell).toHaveTextContent("3");
    fireEvent.click(bell);
    expect(
      screen.getByRole("link", { name: "2 nouvelle(s) candidature(s) à traiter" }),
    ).toHaveAttribute("href", "/fr/admin/candidatures");
    expect(
      screen.getByRole("link", { name: "1 membre(s) en attente d'affectation à un roster" }),
    ).toHaveAttribute("href", "/fr/admin/membres");
  });

  it("sans notification : pas de pastille, un message vide", () => {
    render(
      <SiteHeader
        lang="en"
        dict={en}
        user={{ name: "A", role: "admin" }}
        account={{ displayName: "Aldren", avatarUrl: null, notifications: [] }}
      />,
    );
    const bell = screen.getByRole("button", { name: "Notifications" });
    expect(bell).toHaveTextContent("");
    fireEvent.click(bell);
    expect(screen.getByText("No notifications.")).toBeInTheDocument();
  });

  it("plafonne la pastille à 99+", () => {
    render(
      <SiteHeader
        lang="fr"
        dict={fr}
        user={{ name: "O", role: "officer" }}
        account={{
          displayName: "O",
          avatarUrl: null,
          notifications: [{ kind: "accounts", count: 120, path: "/admin/membres" }],
        }}
      />,
    );
    expect(screen.getByRole("button", { name: "Notifications : 120" })).toHaveTextContent("99+");
  });
});

describe("Menu burger (mobile)", () => {
  it("déroule les liens de navigation selon le rang", () => {
    render(<SiteHeader lang="fr" dict={fr} user={{ name: "M", role: "member" }} />);
    const burger = screen.getByRole("button", { name: "Menu de navigation" });
    // Fermé : seuls les liens de la barre desktop sont présents.
    expect(screen.getAllByRole("link", { name: "Calendrier" })).toHaveLength(1);
    fireEvent.click(burger);
    expect(burger).toHaveAttribute("aria-expanded", "true");
    expect(screen.getAllByRole("link", { name: "Calendrier" })).toHaveLength(2);
    expect(screen.queryAllByRole("link", { name: "Recrutement" })).toHaveLength(0);
  });
});

describe("Ordre des boutons de l'en-tête", () => {
  it("place l'avatar tout à droite, après le burger", () => {
    render(<SiteHeader lang="fr" dict={fr} user={{ name: "O", role: "officer" }} />);
    const names = screen.getAllByRole("button").map((b) => b.getAttribute("aria-label"));
    expect(names).toEqual(["Notifications", "Menu de navigation", "Menu du compte"]);
  });
});
