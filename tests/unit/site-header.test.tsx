// @vitest-environment jsdom
import { describe, expect, it } from "vitest";
import { render, screen } from "@testing-library/react";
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
    expect(screen.getByRole("link", { name: "Mon profil" })).toBeInTheDocument();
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

  it("un officier voit le Panel Gestion, sans les pages de gestion dans la barre", () => {
    render(
      <SiteHeader lang="fr" dict={fr} user={{ name: "O", role: "officer" }} path="/admin/raids" />,
    );
    expect(screen.getByRole("link", { name: "Panel Gestion" })).toHaveAttribute(
      "href",
      "/fr/admin",
    );
    for (const name of [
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

  it("un admin passe aussi par le Panel Gestion", () => {
    render(<SiteHeader lang="fr" dict={fr} user={{ name: "A", role: "admin" }} />);
    expect(screen.getByRole("link", { name: "Panel Gestion" })).toBeInTheDocument();
    expect(screen.queryByRole("link", { name: "Aperçu" })).toBeNull();
  });
});
