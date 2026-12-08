// @vitest-environment jsdom
import { render, screen, within } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { EndedRaidItem, type EndedRaidLabels } from "@/components/ended-raid-item";

const labels: EndedRaidLabels = {
  open: "Composition",
  archive: "Archiver",
  unarchive: "Désarchiver",
  delete: "Supprimer",
  deleteConfirm: "Supprimer définitivement",
  deleteHelp: "Irréversible.",
  note: "Commentaire de bilan",
  notePlaceholder: "Boss tombés…",
  saveNote: "Enregistrer le commentaire",
  cancelled: "Annulé",
  archivedOn: "Archivé le",
};

const noop = async () => {};
const actions = { note: noop, archive: noop, remove: noop };
const raid = {
  id: "11111111-1111-4111-8111-111111111111",
  name: "Onyxia's Lair",
  date: "mercredi 9 décembre 21:00",
  attendance: "32/40 présents",
  cancelled: false,
  reviewNote: "Bon raid",
};

function renderItem(props: Partial<Parameters<typeof EndedRaidItem>[0]> = {}) {
  return render(
    <ul>
      <EndedRaidItem
        raid={raid}
        lang="fr"
        from="raids"
        labels={labels}
        actions={actions}
        {...props}
      />
    </ul>,
  );
}

describe("EndedRaidItem", () => {
  it("affiche le raid, le commentaire et les boutons de gestion", () => {
    renderItem();
    expect(screen.getByText("Onyxia's Lair")).toBeInTheDocument();
    expect(screen.getByText(/32\/40 présents/)).toBeInTheDocument();
    expect(screen.getByRole("textbox", { name: "Commentaire de bilan" })).toHaveValue("Bon raid");
    expect(
      screen.getByRole("link", { name: "Composition : Onyxia's Lair, mercredi 9 décembre 21:00" }),
    ).toHaveAttribute("href", `/fr/calendrier/${raid.id}?edit=1`);
    const archive = screen.getByRole("button", { name: /^Archiver :/ });
    const form = archive.closest("form")!;
    expect(within(form).getByDisplayValue("true")).toHaveAttribute("name", "archived");
    expect(within(form).getByDisplayValue("raids")).toHaveAttribute("name", "from");
    expect(screen.queryByText(/Archivé le/)).not.toBeInTheDocument();
  });

  it("demande une confirmation avant la suppression", () => {
    renderItem();
    const details = screen.getByText("Supprimer").closest("details")!;
    expect(details).not.toHaveAttribute("open");
    expect(
      within(details).getByRole("button", { name: /^Supprimer définitivement :/, hidden: true }),
    ).toHaveAttribute("type", "submit");
  });

  it("propose de désarchiver depuis les archives", () => {
    renderItem({
      from: "archives",
      raid: { ...raid, cancelled: true, reviewNote: null, archivedOn: "jeudi 10 décembre" },
    });
    const button = screen.getByRole("button", { name: /^Désarchiver :/ });
    expect(within(button.closest("form")!).getByDisplayValue("false")).toHaveAttribute(
      "name",
      "archived",
    );
    expect(screen.getByText("Annulé")).toBeInTheDocument();
    expect(screen.getByText(/Archivé le jeudi 10 décembre/)).toBeInTheDocument();
    expect(screen.getByRole("textbox", { name: "Commentaire de bilan" })).toHaveValue("");
  });
});
