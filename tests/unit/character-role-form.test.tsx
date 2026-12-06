// @vitest-environment jsdom
import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { CharacterRoleForm } from "@/components/character-role-form";

const labels = {
  role: "Rôle en raid",
  apply: "Appliquer",
  roles: { tank: "Tank", heal: "Heal", dps: "DPS" },
};
const action = async () => {};

describe("CharacterRoleForm", () => {
  it("propose les trois rôles d'un paladin, rôle actuel sélectionné", () => {
    render(
      <CharacterRoleForm
        action={action}
        lang="fr"
        characterId="c1"
        characterName="Arthas"
        classSlug="paladin"
        role="heal"
        labels={labels}
      />,
    );
    const select = screen.getByRole("combobox", { name: "Rôle en raid Arthas" });
    expect(
      Array.from(select.querySelectorAll("option")).map((o) => o.getAttribute("value")),
    ).toEqual(["tank", "heal", "dps"]);
    expect((select as HTMLSelectElement).value).toBe("heal");
    expect(screen.getByRole("button", { name: "Appliquer : Rôle en raid Arthas" })).toBeVisible();
    expect(document.querySelector('input[name="characterId"]')).toHaveValue("c1");
  });

  it("limite un prêtre au heal et au DPS", () => {
    render(
      <CharacterRoleForm
        action={action}
        lang="fr"
        characterId="c2"
        characterName="Anduin"
        classSlug="priest"
        role="dps"
        labels={labels}
      />,
    );
    expect(screen.getAllByRole("option").map((o) => o.textContent)).toEqual(["Heal", "DPS"]);
  });

  it("affiche seulement le rôle d'un mage, sans formulaire", () => {
    const { container } = render(
      <CharacterRoleForm
        action={action}
        lang="fr"
        characterId="c3"
        characterName="Jaina"
        classSlug="mage"
        role="dps"
        labels={labels}
      />,
    );
    expect(screen.getByText("DPS")).toBeInTheDocument();
    expect(screen.queryByRole("combobox")).toBeNull();
    expect(container.querySelector("form")).toBeNull();
  });
});
