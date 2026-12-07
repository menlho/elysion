// @vitest-environment jsdom
import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { AccountDataControls } from "@/components/account-data-controls";
import { SiteFooter } from "@/components/site-footer";
import fr from "@/dictionaries/fr.json";

const action = async () => {};

function renderControls(bnetLinked: boolean) {
  return render(
    <AccountDataControls
      lang="fr"
      bnetLinked={bnetLinked}
      confirmWord="SUPPRIMER"
      unlinkAction={action}
      deleteAction={action}
      labels={fr.dataControls}
    />,
  );
}

describe("AccountDataControls", () => {
  it("propose de délier Battle.net, case de confirmation obligatoire", () => {
    renderControls(true);
    expect(screen.getByRole("heading", { name: "Délier Battle.net" })).toBeVisible();
    const box = screen.getByRole("checkbox", { name: fr.dataControls.unlinkConfirm });
    expect(box).toBeRequired();
    expect(box).toHaveAttribute("name", "confirm");
    expect(screen.getByRole("button", { name: "Délier Battle.net" })).toBeVisible();
  });

  it("masque la déliaison sans Battle.net relié", () => {
    renderControls(false);
    expect(screen.queryByRole("button", { name: "Délier Battle.net" })).toBeNull();
    expect(
      screen.getByRole("button", { name: "Supprimer définitivement mon compte" }),
    ).toBeVisible();
  });

  it("demande de recopier le mot exact pour supprimer le compte", () => {
    renderControls(false);
    const field = screen.getByLabelText("Pour confirmer, écris SUPPRIMER");
    expect(field).toBeRequired();
    expect(field).toHaveAttribute("pattern", "SUPPRIMER");
    expect(field).toHaveAttribute("autocomplete", "off");
    // Chaque formulaire transmet la langue de la page.
    const langs = document.querySelectorAll('input[name="lang"]');
    expect(Array.from(langs).every((i) => (i as HTMLInputElement).value === "fr")).toBe(true);
  });

  it("propose de télécharger ses données en JSON", () => {
    renderControls(false);
    const link = screen.getByRole("link", { name: "Télécharger mes données" });
    expect(link).toHaveAttribute("href", "/api/account/export");
    expect(link).toHaveAttribute("download");
  });

  it("renvoie vers la politique de confidentialité", () => {
    renderControls(false);
    expect(screen.getByRole("link", { name: "politique de confidentialité" })).toHaveAttribute(
      "href",
      "/fr/confidentialite",
    );
  });
});

describe("SiteFooter", () => {
  it("affiche le crédit et les liens légaux de la langue", () => {
    render(
      <SiteFooter lang="en" labels={{ credit: "Made", privacy: "Privacy", legal: "Legal" }} />,
    );
    expect(screen.getByText("Made")).toBeVisible();
    expect(screen.getByRole("link", { name: "Privacy" })).toHaveAttribute(
      "href",
      "/en/confidentialite",
    );
    expect(screen.getByRole("link", { name: "Legal" })).toHaveAttribute(
      "href",
      "/en/confidentialite#mentions",
    );
  });
});
