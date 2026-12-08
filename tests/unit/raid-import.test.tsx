// @vitest-environment jsdom
import { describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { RaidGroups } from "@/components/raid-groups";
import { RaidImport } from "@/components/raid-import";
import fr from "@/dictionaries/fr.json";
import en from "@/dictionaries/en.json";
import type { Dictionary } from "@/lib/i18n/dictionaries";
import { parseRaidImport } from "@/lib/raids/import-string";
import { groupLabels, importLabels } from "@/lib/raids/import-labels";
import { slotViews } from "@/lib/raids/slot-views";
import type { RaidImportPreview } from "@/server/raids/import";
import { EXAMPLE_A } from "../support/ely1";

const dict = fr as Dictionary;

function exampleA() {
  const parsed = parseRaidImport(EXAMPLE_A);
  if (!parsed.ok) throw new Error("exemple A invalide");
  return parsed.value;
}

function preview(current: RaidImportPreview["current"] = null): RaidImportPreview {
  const raid = exampleA();
  const statuses = ["recognized", "recognized", "open", "unknown"] as const;
  return {
    raid,
    current,
    slots: raid.slots.map((s, i) => ({
      ...s,
      status: statuses[i],
      characterId: i < 2 ? `c${i}` : null,
      userId: i < 2 ? `u${i}` : null,
    })),
  };
}

describe("vue en groupes", () => {
  it("affiche 8 groupes de 5 pour un raid 40, places nommées, à pourvoir et vides", () => {
    render(
      <RaidGroups
        size={40}
        lang="fr"
        labels={groupLabels(dict)}
        slots={slotViews(
          [
            { position: 1, classSlug: "warrior", role: "tank", playerName: "Aldren", userId: "u1" },
            { position: 3, classSlug: "mage", role: "dps", playerName: null, userId: null },
            { position: 6, classSlug: "druid", role: "heal", playerName: "Inconnu", userId: null },
          ],
          "fr",
          dict.raidGroups.noAccount,
        )}
      />,
    );
    expect(screen.getAllByRole("region")).toHaveLength(8);
    const group1 = screen.getByRole("region", { name: "Groupe 1" });
    expect(within(group1).getByRole("link", { name: "Aldren" })).toHaveAttribute(
      "href",
      "/fr/membres/u1",
    );
    expect(within(group1).getByText(/À pourvoir/)).toBeInTheDocument();
    expect(within(group1).getAllByText("—")).toHaveLength(3);
    const group2 = screen.getByRole("region", { name: "Groupe 2" });
    expect(within(group2).getByText("Inconnu")).toBeInTheDocument();
    expect(within(group2).getByText(dict.raidGroups.noAccount)).toBeInTheDocument();
    expect(within(group2).queryByRole("link")).toBeNull();
  });

  it("affiche 2 groupes pour un raid 10", () => {
    render(<RaidGroups size={10} lang="en" labels={groupLabels(en as Dictionary)} slots={[]} />);
    expect(screen.getAllByRole("region").map((r) => r.getAttribute("aria-label"))).toEqual([
      "Group 1",
      "Group 2",
    ]);
  });
});

describe("panneau d'import", () => {
  function setup(result: unknown, eventId?: string) {
    const previewAction = vi.fn().mockResolvedValue(result);
    const applyAction = vi.fn();
    render(
      <RaidImport
        lang="fr"
        eventId={eventId}
        from="raids"
        labels={importLabels(dict, Boolean(eventId))}
        previewAction={previewAction}
        applyAction={applyAction}
      />,
    );
    const field = screen.getByLabelText(dict.raidImport.field);
    const analyse = screen.getByRole("button", { name: dict.raidImport.analyse });
    return { previewAction, field, analyse };
  }

  it("n'analyse pas une chaîne vide", () => {
    const { analyse } = setup({ ok: false, error: { code: "empty" } });
    expect(analyse).toBeDisabled();
  });

  it("montre l'erreur du décodeur avec le numéro de ligne", async () => {
    const { previewAction, field, analyse } = setup({
      ok: false,
      error: { code: "role_not_allowed", line: 5 },
    });
    fireEvent.change(field, { target: { value: "ELY1:xxxx" } });
    fireEvent.click(analyse);
    await waitFor(() =>
      expect(
        screen.getByText("Chaîne refusée (ligne 5) : rôle impossible pour cette classe."),
      ).toBeInTheDocument(),
    );
    expect(previewAction).toHaveBeenCalledWith({
      lang: "fr",
      raw: "ELY1:xxxx",
      eventId: undefined,
    });
  });

  it("montre une erreur métier et une erreur sans ligne", async () => {
    const { field, analyse } = setup({ ok: false, domainError: "forbidden" });
    fireEvent.change(field, { target: { value: "x" } });
    fireEvent.click(analyse);
    await waitFor(() => expect(screen.getByText(fr.errors.forbidden)).toBeInTheDocument());
  });

  it("montre l'aperçu d'une création et envoie la chaîne au formulaire", async () => {
    const { field, analyse } = setup({ ok: true, preview: preview() });
    fireEvent.change(field, { target: { value: EXAMPLE_A } });
    fireEvent.click(analyse);
    const section = await screen.findByRole("region", { name: dict.raidImport.previewTitle });
    expect(within(section).getByText("Addon 0.11.0")).toBeInTheDocument();
    expect(within(section).getByText(/Onyxia's Lair \(40\)/)).toBeInTheDocument();
    expect(
      within(section).getByText("2 reconnus · 1 sans inscription · 1 à pourvoir"),
    ).toBeInTheDocument();
    expect(within(section).getAllByText(dict.raidImport.statuses.recognized)).toHaveLength(2);
    expect(within(section).getByText(dict.raidImport.statuses.unknown)).toBeInTheDocument();
    expect(section.querySelector<HTMLInputElement>('input[name="raw"]')?.value).toBe(EXAMPLE_A);
    expect(section.querySelector('input[name="eventId"]')).toBeNull();
    expect(section.querySelector('input[name="keepSchedule"]')).toBeNull();
    expect(
      within(section).getByRole("button", { name: dict.raidImport.submitCreate }),
    ).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: dict.raidImport.reset }));
    expect(screen.queryByRole("region", { name: dict.raidImport.previewTitle })).toBeNull();
    expect(field).toHaveValue("");
  });

  it("montre les différences avec le raid existant et propose de garder la date", async () => {
    const current = {
      id: "e1",
      instanceSlug: "hyjal-summit",
      startsAt: new Date("2026-12-10T20:00:00.000Z"),
      needs: { tank: 1, heal: 1, dps: 1 },
      notes: "Ancienne note",
      slotCount: 12,
    };
    const { field, analyse } = setup({ ok: true, preview: preview(current) }, "e1");
    fireEvent.change(field, { target: { value: EXAMPLE_A } });
    fireEvent.click(analyse);
    const section = await screen.findByRole("region", { name: dict.raidImport.previewTitle });
    expect(within(section).getByText("Actuellement : Hyjal Summit")).toBeInTheDocument();
    expect(within(section).getByText(/Actuellement : 1 Tank/)).toBeInTheDocument();
    expect(within(section).getByText("Actuellement : Ancienne note")).toBeInTheDocument();
    expect(within(section).getByText(dict.raidImport.keepSchedule)).toBeInTheDocument();
    expect(
      within(section).getByText(
        "L'import est prioritaire : chaque joueur de la chaîne prend sa case. Les joueurs déjà placés (12 cases) qui n'y figurent pas sont replacés dans les places libres.",
      ),
    ).toBeInTheDocument();
    expect(section.querySelector<HTMLInputElement>('input[name="eventId"]')?.value).toBe("e1");
    expect(
      within(section).getByRole("button", { name: dict.raidImport.submitEdit }),
    ).toBeInTheDocument();
  });

  it("indique que les notes actuelles sont gardées et que les besoins sont comptés", async () => {
    const base = preview({
      id: "e1",
      instanceSlug: "onyxias-lair",
      startsAt: exampleA().startsAt,
      needs: { tank: 2, heal: 8, dps: 30 },
      notes: "Note du site",
      slotCount: 0,
    });
    const value = {
      ...base,
      raid: { ...base.raid, notes: null, explicitNeeds: false },
      slots: [],
    };
    const { field, analyse } = setup({ ok: true, preview: value }, "e1");
    fireEvent.change(field, { target: { value: EXAMPLE_A } });
    fireEvent.click(analyse);
    const section = await screen.findByRole("region", { name: dict.raidImport.previewTitle });
    expect(within(section).getByText(dict.raidImport.notesKept)).toBeInTheDocument();
    expect(within(section).getByText(/comptés sur les cases/)).toBeInTheDocument();
    expect(within(section).getByText(dict.raidImport.noSlots)).toBeInTheDocument();
    expect(section.querySelector('input[name="keepSchedule"]')).toBeNull();
  });
});
