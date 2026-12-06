// @vitest-environment jsdom
import { describe, expect, it, vi } from "vitest";
import { act, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { RaidBoard, type BoardLabels, type BoardPlayer } from "@/components/raid-board";
import fr from "@/dictionaries/fr.json";

const labels: BoardLabels = {
  columns: { present: "Présent", bench: "Bench", absent: "Absent", none: "Non inscrit" },
  combatRoles: fr.combatRoles,
  moveTo: fr.composition.moveTo,
  remove: fr.composition.remove,
  character: fr.calendar.character,
  search: fr.composition.search,
  empty: fr.composition.empty,
  noCharacter: fr.errors.no_character,
  moved: fr.composition.moved,
  needs: fr.calendar.needs,
  dragHint: fr.composition.dragHint,
  errors: fr.errors,
};

const aldren = { id: "c1", name: "Aldren", classSlug: "warrior", role: "tank" as const };
const korvash = { id: "c2", name: "Korvash", classSlug: "mage", role: "dps" as const };
const korvashAlt = { id: "c3", name: "Kalindra", classSlug: "priest", role: "heal" as const };

function players(): BoardPlayer[] {
  return [
    {
      userId: "u1",
      userName: "Admin",
      status: "present",
      character: aldren,
      characters: [aldren],
      comment: "Dispo",
    },
    {
      userId: "u2",
      userName: "Membre",
      status: "none",
      character: korvash,
      characters: [korvash, korvashAlt],
      comment: null,
    },
    {
      userId: "u3",
      userName: "Sans perso",
      status: "none",
      character: null,
      characters: [],
      comment: null,
    },
  ];
}

function setup(result: { ok: true } | { ok: false; error: string } = { ok: true }) {
  const moveAction = vi.fn(async () => result);
  render(
    <RaidBoard
      lang="fr"
      eventId="e1"
      players={players()}
      needs={{ tank: 1, heal: 2, dps: 3 }}
      labels={labels}
      moveAction={moveAction}
    />,
  );
  return moveAction;
}

const column = (name: string) => screen.getByRole("region", { name: new RegExp(`^${name}`) });

describe("RaidBoard", () => {
  it("répartit les joueurs en colonnes et compte les rôles présents", () => {
    setup();
    expect(within(column("Présent")).getByText("Aldren")).toBeInTheDocument();
    expect(within(column("Non inscrit")).getByText("Korvash")).toBeInTheDocument();
    expect(within(column("Bench")).getByText("Personne.")).toBeInTheDocument();
    expect(screen.getByText("Tank 1/1")).toHaveClass("text-accent");
    expect(screen.getByText(/Soigneur 0\/2/)).not.toHaveClass("text-accent");
  });

  it("garde la disposition de la page du raid : Bench et Absent en lignes sous le tableau", () => {
    setup();
    expect(column("Présent")).toHaveAttribute("data-layout", "wide");
    expect(column("Non inscrit")).toHaveAttribute("data-layout", "column");
    expect(column("Bench")).toHaveAttribute("data-layout", "row");
    expect(column("Absent")).toHaveAttribute("data-layout", "row");
    const regions = screen.getAllByRole("region").map((r) => r.getAttribute("aria-labelledby"));
    expect(regions).toEqual(["col-present", "col-none", "col-bench", "col-absent"]);
  });

  it("déplace un joueur par le menu, avec le personnage choisi", async () => {
    const moveAction = setup();
    fireEvent.change(screen.getByLabelText("Personnage Membre"), { target: { value: "c3" } });
    await act(async () => {
      fireEvent.change(screen.getByLabelText("Déplacer Kalindra"), { target: { value: "bench" } });
    });
    expect(moveAction).toHaveBeenCalledWith({
      lang: "fr",
      eventId: "e1",
      userId: "u2",
      status: "bench",
      characterId: "c3",
    });
    await waitFor(() => expect(screen.getByRole("status")).toHaveTextContent("Kalindra → Bench"));
  });

  it("retire un joueur inscrit", async () => {
    const moveAction = setup();
    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: "Retirer : Aldren" }));
    });
    expect(moveAction).toHaveBeenCalledWith(
      expect.objectContaining({ userId: "u1", status: "none", characterId: undefined }),
    );
  });

  it("accepte le glisser-déposer entre colonnes", async () => {
    const moveAction = setup();
    const store = new Map<string, string>();
    const dataTransfer = {
      setData: (k: string, v: string) => store.set(k, v),
      getData: (k: string) => store.get(k) ?? "",
      effectAllowed: "",
      dropEffect: "",
    };
    const card = within(column("Présent")).getByText("Aldren").closest("li")!;
    fireEvent.dragStart(card, { dataTransfer });
    fireEvent.dragOver(column("Absent"), { dataTransfer });
    expect(column("Absent")).toHaveClass("ring-accent");
    fireEvent.dragLeave(column("Absent"), { dataTransfer, relatedTarget: document.body });
    expect(column("Absent")).not.toHaveClass("ring-accent");
    await act(async () => {
      fireEvent.drop(column("Absent"), { dataTransfer });
    });
    expect(moveAction).toHaveBeenCalledWith(
      expect.objectContaining({ userId: "u1", status: "absent" }),
    );
  });

  it("refuse d'inscrire un joueur sans personnage et affiche les erreurs du serveur", async () => {
    const moveAction = setup({ ok: false, error: "forbidden" });
    // Sans personnage : pas de menu, et le glisser-déposer est bloqué avec un message.
    expect(screen.queryByLabelText("Déplacer Sans perso")).toBeNull();
    const store = new Map([["application/x-elysion-player", "u3"]]);
    const dataTransfer = { getData: (k: string) => store.get(k) ?? "", setData: () => {} };
    fireEvent.drop(column("Présent"), { dataTransfer });
    expect(moveAction).not.toHaveBeenCalled();
    expect(screen.getByRole("alert")).toHaveTextContent("aucun personnage");

    await act(async () => {
      fireEvent.change(screen.getByLabelText("Déplacer Aldren"), { target: { value: "bench" } });
    });
    await waitFor(() =>
      expect(screen.getByRole("alert")).toHaveTextContent("Action non autorisée."),
    );
  });

  it("filtre les non-inscrits", () => {
    setup();
    fireEvent.change(screen.getByLabelText("Chercher un joueur"), { target: { value: "sans" } });
    expect(within(column("Non inscrit")).queryByText("Korvash")).toBeNull();
    expect(within(column("Non inscrit")).getByText("Sans perso")).toBeInTheDocument();
  });
});
