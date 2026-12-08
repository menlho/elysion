// @vitest-environment jsdom
import { describe, expect, it, vi } from "vitest";
import { act, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { RaidGroupGrid } from "@/components/raid-group-grid";
import {
  applyOperation,
  RaidGroupsEditor,
  type EditorPlayer,
} from "@/components/raid-groups-editor";
import fr from "@/dictionaries/fr.json";
import type { Dictionary } from "@/lib/i18n/dictionaries";
import { groupEditorLabels, groupGridLabels } from "@/lib/raids/import-labels";
import type { GroupEntryView } from "@/server/raids/groups";

const dict = fr as Dictionary;
const EVENT = "11111111-1111-4111-8111-111111111111";

const slots: GroupEntryView[] = [
  {
    position: 1,
    kind: "player",
    userId: "u1",
    name: "Karaba",
    classSlug: "druid",
    role: "tank",
    roleLocked: false,
  },
  {
    position: 2,
    kind: "guest",
    userId: null,
    name: "Danà",
    classSlug: "warrior",
    role: "tank",
    roleLocked: true,
  },
  {
    position: 3,
    kind: "open",
    userId: null,
    name: null,
    classSlug: "mage",
    role: "dps",
    roleLocked: true,
  },
  {
    position: 6,
    kind: "player",
    userId: "u2",
    name: "Lumen",
    classSlug: "priest",
    role: "heal",
    roleLocked: true,
  },
];

const players: EditorPlayer[] = [
  { userId: "u3", name: "Titi", classSlug: "rogue", role: "dps", status: "bench" },
  { userId: "u4", name: "Sooul", classSlug: "mage", role: "dps", status: "none" },
  { userId: "u5", name: "Extra", classSlug: "hunter", role: "dps", status: "present" },
];

describe("groupes en lecture", () => {
  it("affiche 8 groupes, prénoms, NI discret, places à pourvoir et lien de profil", () => {
    render(<RaidGroupGrid groups={8} slots={slots} lang="fr" labels={groupGridLabels(dict)} />);
    expect(screen.getAllByRole("region")).toHaveLength(8);
    const g1 = screen.getByRole("region", { name: "Groupe 1" });
    expect(within(g1).getByRole("link", { name: "Karaba" })).toHaveAttribute(
      "href",
      "/fr/membres/u1",
    );
    expect(within(g1).getByText("Danà")).toBeInTheDocument();
    expect(within(g1).getByTitle("Non inscrit sur le site")).toHaveTextContent("NI");
    expect(within(g1).getByText("À pourvoir", { exact: false })).toBeInTheDocument();
    expect(within(g1).getAllByRole("listitem")).toHaveLength(5);
    const g2 = screen.getByRole("region", { name: "Groupe 2" });
    expect(within(g2).getByText("Soigneur")).toBeInTheDocument();
  });

  it("aligne deux groupes pour un raid 10", () => {
    render(<RaidGroupGrid groups={2} slots={[]} lang="en" labels={groupGridLabels(dict)} />);
    expect(screen.getAllByRole("region")).toHaveLength(2);
  });
});

describe("état affiché pendant une modification", () => {
  const state = { slots, players };

  it("échange deux cases", () => {
    const next = applyOperation(state, { op: "move", from: 1, to: 6 }, 8);
    expect(next.slots.find((s) => s.userId === "u1")?.position).toBe(6);
    expect(next.slots.find((s) => s.userId === "u2")?.position).toBe(1);
  });

  it("fixe le rôle d'une case", () => {
    const next = applyOperation(state, { op: "role", position: 1, role: "heal" }, 8);
    expect(next.slots[0]).toMatchObject({ role: "heal", roleLocked: true });
  });

  it("retire un joueur du site vers les non inscrits, un NI disparaît", () => {
    let next = applyOperation(state, { op: "remove", position: 1 }, 8);
    expect(next.players.find((p) => p.userId === "u1")?.status).toBe("none");
    next = applyOperation(state, { op: "remove", position: 2 }, 8);
    expect(next.slots.some((s) => s.position === 2)).toBe(false);
    expect(next.players).toHaveLength(3);
  });

  it("place un joueur du bench dans une case, l'occupant va à la première place libre", () => {
    const next = applyOperation(
      state,
      { op: "place", userId: "u3", status: "present", position: 1 },
      8,
    );
    expect(next.slots.find((s) => s.position === 1)?.userId).toBe("u3");
    expect(next.slots.find((s) => s.userId === "u1")?.position).toBe(4);
    expect(next.players.some((p) => p.userId === "u3")).toBe(false);
  });

  it("remplace une place à pourvoir et place sans case précise", () => {
    let next = applyOperation(
      state,
      { op: "place", userId: "u4", status: "present", position: 3 },
      8,
    );
    expect(next.slots.filter((s) => s.position === 3)).toEqual([
      expect.objectContaining({ userId: "u4", kind: "player" }),
    ]);
    next = applyOperation(state, { op: "place", userId: "u4", status: "present" }, 8);
    expect(next.slots.find((s) => s.userId === "u4")?.position).toBe(4);
  });

  it("envoie un joueur des groupes en bench, ignore un joueur inconnu", () => {
    const next = applyOperation(state, { op: "place", userId: "u2", status: "absent" }, 8);
    expect(next.slots.some((s) => s.userId === "u2")).toBe(false);
    expect(next.players.find((p) => p.userId === "u2")?.status).toBe("absent");
    expect(applyOperation(state, { op: "place", userId: "x", status: "bench" }, 8)).toBe(state);
    expect(
      applyOperation(state, { op: "guest", name: "X", classSlug: "mage", role: "dps" }, 8),
    ).toBe(state);
  });

  it("garde le joueur hors groupes quand tout est plein", () => {
    const full = Array.from({ length: 10 }, (_, i) => ({
      ...slots[0],
      position: i + 1,
      userId: `f${i}`,
    }));
    const next = applyOperation(
      { slots: full, players },
      { op: "place", userId: "u3", status: "present" },
      2,
    );
    expect(next.players.find((p) => p.userId === "u3")?.status).toBe("bench");
  });
});

function renderEditor(action = vi.fn().mockResolvedValue({ ok: true })) {
  render(
    <RaidGroupsEditor
      lang="fr"
      eventId={EVENT}
      groups={8}
      slots={slots}
      players={players}
      withoutCharacter={2}
      labels={groupEditorLabels(dict, "fr")}
      action={action}
    />,
  );
  return action;
}

function drag(source: Element, target: Element) {
  const store = new Map<string, string>();
  const dataTransfer = {
    setData: (k: string, v: string) => store.set(k, v),
    getData: (k: string) => store.get(k) ?? "",
    effectAllowed: "",
    dropEffect: "",
  };
  fireEvent.dragStart(source, { dataTransfer });
  fireEvent.dragOver(target, { dataTransfer });
  fireEvent.drop(target, { dataTransfer });
}

describe("organisation des groupes", () => {
  it("montre les catégories du bas, le décompte sans personnage et les menus", () => {
    renderEditor();
    expect(screen.getByRole("region", { name: /Bench/ })).toHaveTextContent("Titi");
    const none = screen.getByRole("region", { name: /Non inscrits/ });
    expect(none).toHaveTextContent("Sooul");
    expect(none).toHaveTextContent("2 sans personnage enregistré");
    expect(screen.getByRole("region", { name: /Hors groupes/ })).toHaveTextContent("Extra");
    expect(screen.getByRole("combobox", { name: "Rôle de Karaba" })).toHaveValue("tank");
    // Un mage n'a qu'un rôle : pas de sélecteur.
    expect(screen.queryByRole("combobox", { name: "Rôle de À pourvoir" })).toBeNull();
  });

  it("change le rôle dans le groupe", async () => {
    const action = renderEditor();
    fireEvent.change(screen.getByRole("combobox", { name: "Rôle de Karaba" }), {
      target: { value: "heal" },
    });
    await waitFor(() =>
      expect(action).toHaveBeenCalledWith({
        op: "role",
        position: 1,
        role: "heal",
        lang: "fr",
        eventId: EVENT,
      }),
    );
    expect(await screen.findByRole("status")).toHaveTextContent("Groupes enregistrés.");
  });

  it("déplace par le menu vers un groupe, en bench, ou retire", async () => {
    const action = renderEditor();
    fireEvent.change(screen.getByRole("combobox", { name: "Déplacer Karaba" }), {
      target: { value: "g2" },
    });
    await waitFor(() =>
      expect(action).toHaveBeenLastCalledWith(
        expect.objectContaining({ op: "move", from: 1, to: 7 }),
      ),
    );
    fireEvent.change(screen.getByRole("combobox", { name: "Déplacer Lumen" }), {
      target: { value: "bench" },
    });
    await waitFor(() =>
      expect(action).toHaveBeenLastCalledWith(
        expect.objectContaining({ op: "place", userId: "u2", status: "bench" }),
      ),
    );
    fireEvent.change(screen.getByRole("combobox", { name: "Déplacer Danà" }), {
      target: { value: "none" },
    });
    await waitFor(() =>
      expect(action).toHaveBeenLastCalledWith(
        expect.objectContaining({ op: "remove", position: 2 }),
      ),
    );
    fireEvent.change(screen.getByRole("combobox", { name: "Déplacer Titi" }), {
      target: { value: "g1" },
    });
    await waitFor(() =>
      expect(action).toHaveBeenLastCalledWith(
        expect.objectContaining({ op: "place", userId: "u3", status: "present" }),
      ),
    );
    // Première place libre du groupe 1 (l'état affiché suit les déplacements en cours).
    expect(action.mock.lastCall?.[0].position).toBeLessThanOrEqual(5);
  });

  it("refuse un groupe complet et le bench pour un joueur sans compte", async () => {
    const full: GroupEntryView[] = Array.from({ length: 5 }, (_, i) => ({
      ...slots[0],
      position: i + 6,
      userId: `f${i}`,
      name: `F${i}`,
    }));
    const action = vi.fn().mockResolvedValue({ ok: true });
    render(
      <RaidGroupsEditor
        lang="fr"
        eventId={EVENT}
        groups={8}
        slots={[slots[1], ...full]}
        players={players}
        withoutCharacter={0}
        labels={groupEditorLabels(dict, "fr")}
        action={action}
      />,
    );
    fireEvent.change(screen.getByRole("combobox", { name: "Déplacer Titi" }), {
      target: { value: "g2" },
    });
    expect(await screen.findByRole("alert")).toHaveTextContent("Ce groupe est complet.");
    drag(
      screen.getByRole("region", { name: "Groupe 1" }).querySelector('[data-position="2"]')!,
      screen.getByRole("region", { name: /Bench/ }),
    );
    expect(await screen.findByRole("alert")).toHaveTextContent("sans compte");
    expect(action).not.toHaveBeenCalled();
  });

  it("glisse une case sur une autre, un joueur sur une case et une case vers une catégorie", async () => {
    const action = renderEditor();
    const cell = (p: number) => document.querySelector(`[data-position="${p}"]`)!;
    drag(cell(1), cell(4));
    await waitFor(() =>
      expect(action).toHaveBeenLastCalledWith(
        expect.objectContaining({ op: "move", from: 1, to: 4 }),
      ),
    );
    drag(document.querySelector('[data-player="u4"]')!, cell(5));
    await waitFor(() =>
      expect(action).toHaveBeenLastCalledWith(
        expect.objectContaining({ op: "place", userId: "u4", status: "present", position: 5 }),
      ),
    );
    drag(cell(6), screen.getByRole("region", { name: /Absent/ }));
    await waitFor(() =>
      expect(action).toHaveBeenLastCalledWith(
        expect.objectContaining({ op: "place", userId: "u2", status: "absent" }),
      ),
    );
    drag(
      document.querySelector('[data-player="u3"]')!,
      screen.getByRole("region", { name: /Non inscrits/ }),
    );
    await waitFor(() =>
      expect(action).toHaveBeenLastCalledWith(
        expect.objectContaining({ op: "place", userId: "u3", status: "none" }),
      ),
    );
    // Lâcher sur sa propre case ou une donnée étrangère ne fait rien.
    const calls = action.mock.calls.length;
    drag(cell(1), cell(1));
    fireEvent.drop(cell(2), { dataTransfer: { getData: () => "pas du json" } });
    expect(action).toHaveBeenCalledTimes(calls);
  });

  it("affiche l'erreur du serveur", async () => {
    renderEditor(vi.fn().mockResolvedValue({ ok: false, error: "group_full" }));
    fireEvent.change(screen.getByRole("combobox", { name: "Rôle de Karaba" }), {
      target: { value: "dps" },
    });
    expect(await screen.findByRole("alert")).toHaveTextContent(dict.errors.group_full);
  });

  it("ajoute un joueur sans compte, rôles limités à sa classe", async () => {
    const action = renderEditor();
    const form = screen.getByRole("form", { name: "Ajouter un joueur sans compte" });
    fireEvent.change(within(form).getByLabelText("Classe"), { target: { value: "mage" } });
    const role = within(form).getByLabelText("Rôle");
    expect(
      within(role)
        .getAllByRole("option")
        .map((o) => o.textContent),
    ).toEqual(["DPS"]);
    fireEvent.change(within(form).getByLabelText("Classe"), { target: { value: "priest" } });
    fireEvent.change(within(form).getByLabelText("Rôle"), { target: { value: "heal" } });
    fireEvent.change(within(form).getByLabelText("Nom"), { target: { value: "  Pugman  " } });
    fireEvent.change(within(form).getByLabelText("Groupe"), { target: { value: "3" } });
    await act(async () => {
      fireEvent.submit(form);
    });
    expect(action).toHaveBeenCalledWith(
      expect.objectContaining({
        op: "guest",
        name: "Pugman",
        classSlug: "priest",
        role: "heal",
        group: 3,
      }),
    );
    expect(await screen.findByRole("status")).toHaveTextContent("Joueur ajouté aux groupes.");
    // Sans nom : rien n'est envoyé.
    action.mockClear();
    fireEvent.submit(form);
    expect(action).not.toHaveBeenCalled();
  });
});
