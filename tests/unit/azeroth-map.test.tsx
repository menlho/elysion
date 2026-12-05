// @vitest-environment jsdom
import { describe, expect, it } from "vitest";
import { render, screen } from "@testing-library/react";
import { AzerothMap } from "@/components/azeroth-map";
import { RAID_INSTANCES } from "@/lib/game/raids";

describe("AzerothMap", () => {
  function setup(highlight?: string) {
    return render(
      <AzerothMap
        raids={RAID_INSTANCES}
        label="Carte d'Azeroth"
        playersLabel="joueurs"
        hrefFor={(raid) => `/fr#${raid.slug}`}
        highlight={highlight}
      />,
    );
  }

  it("est un groupe accessible avec un libellé", () => {
    setup();
    expect(screen.getByRole("group", { name: "Carte d'Azeroth" })).toBeInTheDocument();
  });

  it("affiche un lien accessible par raid", () => {
    const { container } = setup();
    for (const raid of RAID_INSTANCES) {
      const link = container.querySelector(`a[data-raid="${raid.slug}"]`);
      expect(link).not.toBeNull();
      expect(link).toHaveAttribute("href", `/fr#${raid.slug}`);
      expect(link).toHaveAttribute("aria-label", `${raid.name}, ${raid.size} joueurs`);
    }
  });

  it("fait respirer chaque point de raid, en décalé", () => {
    const { container } = setup();
    const dots = Array.from(container.querySelectorAll("a.raid-link .raid-dot"));
    expect(dots).toHaveLength(RAID_INSTANCES.length);
    expect(container.querySelectorAll("a.raid-link .raid-halo")).toHaveLength(
      RAID_INSTANCES.length,
    );
    const delays = new Set(
      dots.map((d) => /\[animation-delay:[^\]]+\]/.exec(d.getAttribute("class") ?? "")?.[0]),
    );
    expect(delays.size).toBe(Math.min(RAID_INSTANCES.length, 8));
  });

  it("n'ajoute l'anneau d'accent qu'au raid mis en avant", () => {
    const { container } = setup("onyxias-lair");
    expect(container.querySelectorAll(".pulse-ring")).toHaveLength(1);
    expect(container.querySelector('a[data-raid="onyxias-lair"] .pulse-ring')).not.toBeNull();
  });

  it("ne contient aucun attribut style inline (CSP stricte)", () => {
    const { container } = setup("onyxias-lair");
    expect(container.querySelectorAll("[style]")).toHaveLength(0);
  });
});
