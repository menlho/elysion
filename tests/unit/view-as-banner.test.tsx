// @vitest-environment jsdom
import { describe, expect, it, vi } from "vitest";
import { render, screen } from "@testing-library/react";
import { ViewAsBanner } from "@/components/view-as-banner";
import fr from "@/dictionaries/fr.json";

const exit = vi.fn(async () => {});

describe("ViewAsBanner", () => {
  it("annonce un aperçu visiteur et propose d'en sortir", () => {
    render(<ViewAsBanner lang="fr" dict={fr} targetName={null} readOnly exitAction={exit} />);
    expect(screen.getByRole("complementary", { name: "Voir en tant que" })).toHaveTextContent(
      "Aperçu : visiteur non connecté",
    );
    expect(screen.getByRole("button", { name: "Quitter l'aperçu" })).toBeInTheDocument();
  });

  it("distingue la lecture seule d'un compte de test piloté", () => {
    const { unmount } = render(
      <ViewAsBanner lang="fr" dict={fr} targetName="Korvash" readOnly exitAction={exit} />,
    );
    expect(screen.getByText("Aperçu de Korvash : lecture seule")).toBeInTheDocument();
    unmount();
    render(
      <ViewAsBanner lang="fr" dict={fr} targetName="Testeur" readOnly={false} exitAction={exit} />,
    );
    expect(screen.getByText("Tu pilotes le compte de test Testeur")).toBeInTheDocument();
  });
});
