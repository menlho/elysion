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
    expect(screen.getByRole("link", { name: "Ressources" })).toHaveAttribute(
      "href",
      "/fr/ressources",
    );
    expect(screen.queryByRole("link", { name: "Gérer les ressources" })).toBeNull();
    expect(screen.getByRole("link", { name: "Recrutement" })).toHaveAttribute(
      "href",
      "/fr/candidature",
    );
  });

  it("un compte en attente n'a pas accès au calendrier", () => {
    render(<SiteHeader lang="fr" dict={fr} user={{ name: "R", role: "pending" }} />);
    expect(screen.queryByRole("link", { name: "Calendrier" })).toBeNull();
    expect(screen.getByRole("link", { name: "Mon profil" })).toBeInTheDocument();
  });

  it("un membre voit le calendrier mais pas l'administration", () => {
    render(<SiteHeader lang="fr" dict={fr} user={{ name: "M", role: "member" }} />);
    expect(screen.getByRole("link", { name: "Calendrier" })).toHaveAttribute(
      "href",
      "/fr/calendrier",
    );
    expect(screen.queryByRole("link", { name: "Gérer les raids" })).toBeNull();
    expect(screen.queryByRole("link", { name: "Recrutement" })).toBeNull();
    expect(screen.queryByRole("link", { name: "Candidatures" })).toBeNull();
  });

  it("un officier voit l'administration, et la bascule de langue garde la page", () => {
    render(
      <SiteHeader lang="fr" dict={fr} user={{ name: "O", role: "officer" }} path="/admin/raids" />,
    );
    expect(screen.getByRole("link", { name: "Gérer les raids" })).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Gérer les membres" })).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Gérer les ressources" })).toHaveAttribute(
      "href",
      "/fr/admin/ressources",
    );
    expect(screen.getByRole("link", { name: "Candidatures" })).toHaveAttribute(
      "href",
      "/fr/admin/candidatures",
    );
    expect(screen.queryByRole("link", { name: "Aperçu" })).toBeNull();
    expect(screen.getByRole("link", { name: "Langue : EN" })).toHaveAttribute(
      "href",
      "/en/admin/raids",
    );
  });

  it("seul un admin voit l'aperçu", () => {
    render(<SiteHeader lang="fr" dict={fr} user={{ name: "A", role: "admin" }} />);
    expect(screen.getByRole("link", { name: "Aperçu" })).toHaveAttribute(
      "href",
      "/fr/admin/apercu",
    );
  });
});
