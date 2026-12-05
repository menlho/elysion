// @vitest-environment jsdom
import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { ProfessionsForm } from "@/components/professions-form";
import { RosterBadges } from "@/components/roster-badges";

describe("RosterBadges", () => {
  it("affiche un badge par roster, avec un nom accessible", () => {
    render(<RosterBadges rosters={[10, 40]} label="Roster {size}" listLabel="Rosters" />);
    const list = screen.getByRole("list", { name: "Rosters" });
    expect(list.querySelectorAll("li")).toHaveLength(2);
    expect(screen.getByText("Roster 10")).toBeInTheDocument();
    expect(screen.getByText("Roster 40")).toBeInTheDocument();
    expect(screen.getByTitle("Roster 40").className).toContain("#a335ee");
  });

  it("affiche le texte vide sans roster, ou rien", () => {
    const { container, rerender } = render(
      <RosterBadges rosters={[]} label="Roster {size}" listLabel="Rosters" empty="Aucun" />,
    );
    expect(screen.getByText("Aucun")).toBeInTheDocument();
    rerender(<RosterBadges rosters={[]} label="Roster {size}" listLabel="Rosters" />);
    expect(container).toBeEmptyDOMElement();
  });
});

describe("ProfessionsForm", () => {
  it("coche les métiers déjà déclarés et préremplit leur niveau", () => {
    render(
      <ProfessionsForm
        action={async () => {}}
        lang="fr"
        current={[{ slug: "alchemy", skill: 250 }]}
        labels={{
          edit: "Modifier",
          primary: "Principaux",
          secondary: "Secondaires",
          skill: "Niveau",
          hint: "Aide",
          save: "Enregistrer",
        }}
      />,
    );
    expect(screen.getByLabelText("Alchimie")).toBeChecked();
    expect(screen.getByLabelText("Minage")).not.toBeChecked();
    expect(screen.getByLabelText("Niveau : Alchimie")).toHaveValue(250);
    expect(screen.getByRole("group", { name: "Secondaires" })).toBeInTheDocument();
  });
});
