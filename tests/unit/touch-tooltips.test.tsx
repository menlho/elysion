// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { TouchTooltips } from "@/components/touch-tooltips";

function setup(touch: boolean) {
  window.matchMedia = vi.fn((query: string) => ({
    matches: touch && query === "(hover: none)",
  })) as unknown as typeof window.matchMedia;
  const hide = vi.fn();
  (window as unknown as { WH: unknown }).WH = { Tooltip: { hide } };
  const utils = render(
    <div>
      <a href="https://www.wowhead.com/forever/item=13510" data-item-tooltip>
        Flacon
      </a>
      <a href="https://www.wowhead.com/forever/item=13511" data-item-tooltip>
        Élixir
      </a>
      <p>Ailleurs</p>
      <TouchTooltips />
    </div>,
  );
  const flask = screen.getByText("Flacon");
  const elixir = screen.getByText("Élixir");
  const events: string[] = [];
  for (const link of [flask, elixir]) {
    link.addEventListener("mouseover", () => events.push(`over:${link.textContent}`));
    link.addEventListener("mouseout", () => events.push(`out:${link.textContent}`));
  }
  return { ...utils, flask, elixir, events, hide };
}

/** Renvoie true si le clic a été annulé (pas de navigation). */
function tap(element: Element) {
  return !fireEvent.click(element);
}

afterEach(cleanup);

describe("TouchTooltips", () => {
  it("au toucher : ouvre l'infobulle sans naviguer, puis la ferme au toucher suivant", () => {
    const { flask, elixir, events, hide } = setup(true);
    expect(tap(flask)).toBe(true);
    expect(flask).toHaveAttribute("data-tooltip-open", "true");
    expect(events).toEqual(["over:Flacon"]);

    // Toucher ailleurs ferme.
    expect(tap(screen.getByText("Ailleurs"))).toBe(false);
    expect(flask).not.toHaveAttribute("data-tooltip-open");
    expect(events).toEqual(["over:Flacon", "out:Flacon"]);
    expect(hide).toHaveBeenCalledTimes(1);

    // Toucher un autre objet quand une infobulle est ouverte : ferme seulement.
    tap(flask);
    expect(tap(elixir)).toBe(true);
    expect(elixir).not.toHaveAttribute("data-tooltip-open");
    expect(flask).not.toHaveAttribute("data-tooltip-open");
  });

  it("à la souris : ne change rien, le lien s'ouvre normalement", () => {
    const { flask, events } = setup(false);
    expect(tap(flask)).toBe(false);
    expect(flask).not.toHaveAttribute("data-tooltip-open");
    expect(events).toEqual([]);
  });

  it("ferme l'infobulle et retire l'écouteur au démontage", () => {
    const { flask, events, unmount } = setup(true);
    tap(flask);
    unmount();
    expect(events).toEqual(["over:Flacon", "out:Flacon"]);
  });
});
