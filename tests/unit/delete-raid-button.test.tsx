// @vitest-environment jsdom
import { render, screen, within } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { DeleteRaidButton } from "@/components/delete-raid-button";

const id = "11111111-1111-4111-8111-111111111111";
const labels = {
  delete: "Supprimer",
  deleteConfirm: "Supprimer définitivement",
  deleteHelp: "Irréversible.",
};

describe("DeleteRaidButton", () => {
  it("affiche une icône poubelle qui ouvre une confirmation", () => {
    render(
      <DeleteRaidButton
        id={id}
        lang="fr"
        subject="Barrow Deeps, jeudi 10 décembre"
        labels={labels}
        action={async () => {}}
      />,
    );
    const summary = screen.getByLabelText("Supprimer : Barrow Deeps, jeudi 10 décembre");
    expect(summary.tagName).toBe("SUMMARY");
    expect(summary).toHaveAttribute("title", "Supprimer");
    expect(summary.querySelector("svg")).toHaveAttribute("aria-hidden", "true");

    const details = summary.closest("details")!;
    expect(details).not.toHaveAttribute("open");
    const confirm = within(details).getByRole("button", {
      name: "Supprimer définitivement : Barrow Deeps, jeudi 10 décembre",
      hidden: true,
    });
    expect(confirm).toHaveAttribute("type", "submit");
    const form = confirm.closest("form")!;
    expect(within(form).getByText("Irréversible.")).toBeInTheDocument();
    expect(within(form).getByDisplayValue(id)).toHaveAttribute("name", "id");
    expect(within(form).getByDisplayValue("fr")).toHaveAttribute("name", "lang");
  });
});
