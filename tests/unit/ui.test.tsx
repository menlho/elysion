// @vitest-environment jsdom
import { describe, expect, it } from "vitest";
import { render, screen } from "@testing-library/react";
import { CharacterName, classTextColor, Notice, PageTitle, Panel } from "@/components/ui";
import { WOW_CLASSES } from "@/lib/game/classes";

describe("composants UI", () => {
  it("colore chaque classe sans style inline", () => {
    for (const c of WOW_CLASSES) {
      expect(classTextColor(c.slug)).toBe(`text-[${c.color}]`);
    }
    expect(classTextColor("inconnue")).toBe("text-fg");
    const { container } = render(<CharacterName name="Korvash" classSlug="mage" lang="fr" />);
    expect(screen.getByText("Korvash")).toHaveAttribute("title", "Mage");
    expect(container.querySelectorAll("[style]")).toHaveLength(0);
  });

  it("annonce les erreurs aux lecteurs d'écran", () => {
    render(<Notice tone="error">Oups</Notice>);
    expect(screen.getByRole("alert")).toHaveTextContent("Oups");
    render(<Notice tone="ok">OK</Notice>);
    expect(screen.getByRole("status")).toHaveTextContent("OK");
  });

  it("affiche titres et panneaux", () => {
    render(
      <>
        <PageTitle eyebrow="Admin">Raids</PageTitle>
        <Panel title="Liste" id="liste">
          contenu
        </Panel>
      </>,
    );
    expect(screen.getByRole("heading", { level: 1, name: "Raids" })).toBeInTheDocument();
    expect(screen.getByRole("heading", { level: 2, name: "Liste" })).toBeInTheDocument();
  });
});
