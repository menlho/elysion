// @vitest-environment jsdom
/* eslint-disable @next/next/no-img-element -- miniatures factices pour jsdom */
import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { ItemTooltips, placeNearCursor } from "@/components/item-tooltips";

function setup(touch: boolean) {
  window.matchMedia = vi.fn((query: string) => ({
    matches: touch && query === "(hover: none)",
  })) as unknown as typeof window.matchMedia;
  const hide = vi.fn();
  (window as unknown as { WH: unknown }).WH = { Tooltip: { hide } };
  const utils = render(
    <ul>
      <li data-item-area="">
        <img alt="icône flacon" />
        <a href="https://www.wowhead.com/forever/item=13510" data-item-tooltip>
          Flacon
        </a>
        <span>× 20</span>
        <button type="button">Supprimer</button>
      </li>
      <li data-item-area="">
        <img alt="icône élixir" />
        <a href="https://www.wowhead.com/forever/item=13511" data-item-tooltip>
          Élixir
        </a>
      </li>
      <li>
        <a href="https://www.wowhead.com/forever/item=1" data-item-tooltip>
          Seul
        </a>
      </li>
      <li>Ailleurs</li>
      <ItemTooltips />
    </ul>,
  );
  const flask = screen.getByText("Flacon");
  const elixir = screen.getByText("Élixir");
  const alone = screen.getByText("Seul");
  const events: string[] = [];
  for (const link of [flask, elixir, alone]) {
    for (const type of ["mouseover", "mousemove", "mouseout"]) {
      link.addEventListener(type, (e) => {
        // Seuls les événements transmis par le composant nous intéressent.
        if (e.target === link && !(e as MouseEvent & { _real?: boolean })._real) {
          events.push(`${type.replace("mouse", "")}:${link.textContent}`);
        }
      });
    }
  }
  return {
    ...utils,
    flask,
    elixir,
    alone,
    events,
    hide,
    flaskIcon: screen.getByAltText("icône flacon"),
    elixirIcon: screen.getByAltText("icône élixir"),
    quantity: screen.getByText("× 20"),
    remove: screen.getByRole("button", { name: "Supprimer" }),
    outside: screen.getByText("Ailleurs"),
  };
}

/** Déplacement réel du pointeur de `from` vers `to` (mouseout puis mouseover). */
function move(from: Element | null, to: Element) {
  const mark = (e: Event) => Object.assign(e, { _real: true });
  if (from) fireEvent(from, mark(new MouseEvent("mouseout", { bubbles: true, relatedTarget: to })));
  fireEvent(to, mark(new MouseEvent("mouseover", { bubbles: true, relatedTarget: from })));
}

/** Renvoie true si le clic a été annulé (pas de navigation). */
function tap(element: Element) {
  return !fireEvent.click(element);
}

afterEach(cleanup);

describe("ItemTooltips à la souris", () => {
  it("survoler l'icône ou la zone du conteneur affiche l'infobulle de son lien", () => {
    const { flaskIcon, quantity, outside, events } = setup(false);
    move(outside, flaskIcon);
    expect(events).toEqual(["over:Flacon"]);
    // Rester dans le conteneur ne relance pas l'infobulle.
    move(flaskIcon, quantity);
    expect(events).toEqual(["over:Flacon"]);
    // Le pointeur est suivi.
    fireEvent.mouseMove(quantity, { clientX: 10, clientY: 20 });
    expect(events).toEqual(["over:Flacon", "move:Flacon"]);
    // Sortir du conteneur la ferme.
    move(quantity, outside);
    expect(events).toEqual(["over:Flacon", "move:Flacon", "out:Flacon"]);
  });

  it("passer du lien au reste du conteneur garde l'infobulle", () => {
    const { flask, flaskIcon, outside, events } = setup(false);
    // Sur le lien, Wowhead gère seul : rien n'est transmis.
    move(outside, flask);
    expect(events).toEqual([]);
    // Wowhead masque en quittant son lien : l'infobulle est réaffichée sur l'icône.
    move(flask, flaskIcon);
    expect(events).toEqual(["over:Flacon"]);
    // Sur le lien, les mouvements restent à Wowhead.
    fireEvent(
      flask,
      Object.assign(new MouseEvent("mousemove", { bubbles: true }), { _real: true }),
    );
    expect(events).toEqual(["over:Flacon"]);
    // Revenir sur le lien puis sortir directement : Wowhead masque, rien à transmettre.
    move(flaskIcon, flask);
    move(flask, outside);
    expect(events).toEqual(["over:Flacon"]);
  });

  it("d'un objet à l'autre, l'infobulle suit", () => {
    const { flaskIcon, elixirIcon, events } = setup(false);
    move(null, flaskIcon);
    move(flaskIcon, elixirIcon);
    expect(events).toEqual(["over:Flacon", "out:Flacon", "over:Élixir"]);
  });

  it("les boutons du conteneur n'ont pas d'infobulle", () => {
    const { quantity, remove, events } = setup(false);
    move(null, quantity);
    move(quantity, remove);
    expect(events).toEqual(["over:Flacon", "out:Flacon"]);
    fireEvent.mouseMove(remove);
    move(remove, quantity);
    expect(events).toEqual(["over:Flacon", "out:Flacon", "over:Flacon"]);
  });

  it("un clic ouvre le lien normalement", () => {
    const { flask, flaskIcon, events } = setup(false);
    expect(tap(flask)).toBe(false);
    expect(tap(flaskIcon)).toBe(false);
    expect(flask).not.toHaveAttribute("data-tooltip-open");
    expect(events).toEqual([]);
  });

  it("retire ses écouteurs au démontage", () => {
    const { flaskIcon, outside, events, unmount } = setup(false);
    unmount();
    move(outside, flaskIcon);
    expect(events).toEqual([]);
  });
});

/** Infobulle Wowhead factice, de taille fixe, placée d'abord contre le lien. */
function wowheadTooltip(width = 300, height = 200) {
  const tooltip = document.createElement("div");
  tooltip.className = "wowhead-tooltip";
  tooltip.style.position = "absolute";
  tooltip.getBoundingClientRect = () => ({ width, height }) as DOMRect;
  document.body.appendChild(tooltip);
  return tooltip;
}

describe("infobulle près du pointeur", () => {
  afterEach(() => document.querySelectorAll(".wowhead-tooltip").forEach((n) => n.remove()));

  it("place l'infobulle en bas à droite du pointeur, même après Wowhead", async () => {
    const { quantity } = setup(false);
    const tooltip = wowheadTooltip();
    fireEvent.mouseMove(quantity, { clientX: 100, clientY: 50 });
    await vi.waitFor(() => expect(tooltip.style.left).toBe("116px"));
    expect(tooltip.style.top).toBe("66px");
    // Wowhead la replace contre le lien : elle revient près du pointeur.
    tooltip.style.left = "500px";
    await vi.waitFor(() => expect(tooltip.style.left).toBe("116px"));
  });

  it("passe à gauche ou remonte près des bords de la fenêtre", () => {
    const tooltip = wowheadTooltip();
    // jsdom : fenêtre de 1024 × 768.
    placeNearCursor(tooltip, 1000, 700);
    expect(tooltip.style.left).toBe(`${1000 - 16 - 300}px`);
    expect(tooltip.style.top).toBe(`${768 - 8 - 200}px`);
    // Trop large des deux côtés : collée à la marge gauche.
    const wide = wowheadTooltip(2000, 100);
    placeNearCursor(wide, 50, 10);
    expect(wide.style.left).toBe("8px");
  });

  it("ne déplace pas l'infobulle hors des objets ni après démontage", async () => {
    const { outside, quantity, unmount } = setup(false);
    const tooltip = wowheadTooltip();
    tooltip.style.left = "500px";
    fireEvent.mouseMove(outside, { clientX: 10, clientY: 10 });
    await new Promise((r) => setTimeout(r, 30));
    expect(tooltip.style.left).toBe("500px");
    unmount();
    fireEvent.mouseMove(quantity, { clientX: 10, clientY: 10 });
    await new Promise((r) => setTimeout(r, 30));
    expect(tooltip.style.left).toBe("500px");
  });
});

describe("ItemTooltips au toucher", () => {
  it("toucher le conteneur ouvre l'infobulle sans naviguer, toucher à nouveau la ferme", () => {
    const { flask, flaskIcon, quantity, outside, events, hide } = setup(true);
    expect(tap(flaskIcon)).toBe(true);
    expect(flask).toHaveAttribute("data-tooltip-open", "true");
    expect(events).toEqual(["over:Flacon"]);

    expect(tap(outside)).toBe(false);
    expect(flask).not.toHaveAttribute("data-tooltip-open");
    expect(events).toEqual(["over:Flacon", "out:Flacon"]);
    expect(hide).toHaveBeenCalledTimes(1);

    expect(tap(quantity)).toBe(true);
    expect(flask).toHaveAttribute("data-tooltip-open", "true");
  });

  it("toucher le lien ouvre l'infobulle ; un toucher qui ferme n'ouvre rien d'autre", () => {
    const { flask, elixir } = setup(true);
    expect(tap(flask)).toBe(true);
    expect(flask).toHaveAttribute("data-tooltip-open", "true");
    expect(tap(elixir)).toBe(true);
    expect(elixir).not.toHaveAttribute("data-tooltip-open");
    expect(flask).not.toHaveAttribute("data-tooltip-open");
  });

  it("un lien hors conteneur garde son infobulle au toucher", () => {
    const { alone } = setup(true);
    expect(tap(alone)).toBe(true);
    expect(alone).toHaveAttribute("data-tooltip-open", "true");
  });

  it("les boutons du conteneur gardent leur action", () => {
    const { remove, flask, events } = setup(true);
    expect(tap(remove)).toBe(false);
    expect(flask).not.toHaveAttribute("data-tooltip-open");
    expect(events).toEqual([]);
  });

  it("ferme l'infobulle au démontage", () => {
    const { flaskIcon, events, unmount } = setup(true);
    tap(flaskIcon);
    unmount();
    expect(events).toEqual(["over:Flacon", "out:Flacon"]);
  });
});
