// @vitest-environment jsdom
import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { BackToPanel } from "@/components/back-to-panel";
import { PanelTile } from "@/components/panel-tile";

describe("PanelTile", () => {
  it("fait de toute la tuile un lien vers la page de gestion", () => {
    render(
      <PanelTile href="/fr/admin/raids" title="Raid Planner" value={3} caption="raids à venir">
        <span>Onyxia</span>
      </PanelTile>,
    );
    const link = screen.getByRole("link", { name: /Raid Planner/ });
    expect(link).toHaveAttribute("href", "/fr/admin/raids");
    expect(link).toHaveTextContent("3raids à venir");
    expect(link).toHaveTextContent("Onyxia");
    expect(screen.getByText("3")).toHaveClass("text-fg");
  });

  it("met le chiffre en avant quand une action est attendue", () => {
    render(<PanelTile href="/x" title="Candidatures" value={2} caption="à traiter" alert />);
    expect(screen.getByText("2")).toHaveClass("text-warn");
  });
});

describe("BackToPanel", () => {
  it("ramène au Panel Gestion dans la langue courante", () => {
    render(<BackToPanel lang="en" label="Management Panel" />);
    expect(screen.getByRole("link", { name: /Management Panel/ })).toHaveAttribute(
      "href",
      "/en/admin",
    );
  });
});
