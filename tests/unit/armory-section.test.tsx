// @vitest-environment jsdom
import { describe, expect, it } from "vitest";
import { render, screen, within } from "@testing-library/react";
import { ArmorySection } from "@/components/armory-section";
import fr from "@/dictionaries/fr.json";
import en from "@/dictionaries/en.json";
import type { Dictionary } from "@/lib/i18n/dictionaries";
import type { CharacterArmory } from "@/server/integrations/character-armory";

const dict = fr as Dictionary;
const RENDER = "https://render.worldofwarcraft.com/forever-eu/character/1/1-main-raw.png";
const ICON = "https://render.worldofwarcraft.com/eu/icons/56/inv_helmet_15.jpg";

const armory: CharacterArmory = {
  renderUrl: RENDER,
  renderBox: null,
  equipment: [
    {
      slot: "HEAD",
      itemId: 16921,
      name: "Halo of Transcendence",
      quality: 4,
      itemLevel: 76,
      enchantId: 2543,
      enchant: "Arcanum of Rapidity",
      iconUrl: ICON,
    },
    {
      slot: "HANDS",
      itemId: 10,
      name: "Gants",
      quality: 1,
      itemLevel: null,
      enchantId: null,
      enchant: null,
      iconUrl: null,
    },
  ],
  talents: [
    {
      name: "Discipline",
      points: 21,
      talents: [
        { talentId: 1, spellId: 14751, name: "Inner Focus", rank: 1 },
        { talentId: null, spellId: null, name: "Sans sort", rank: 3 },
      ],
      specId: null,
      layout: null,
    },
  ],
};

function show(props: Partial<React.ComponentProps<typeof ArmorySection>> = {}, d = dict) {
  return render(
    <ArmorySection
      lang="fr"
      dict={d}
      characterName="Sylwen"
      armory={armory}
      own={false}
      linked
      tooltips={<span data-testid="tooltips" />}
      {...props}
    />,
  );
}

describe("fiche personnage", () => {
  it("affiche le rendu, l'équipement avec infobulles et les talents", () => {
    show();
    const section = screen.getByRole("region", { name: "Fiche personnage" });
    expect(within(section).getByRole("img", { name: "Sylwen, en pied" })).toHaveAttribute(
      "src",
      RENDER,
    );
    // Décor du portrait : purement visuel, masqué aux lecteurs d'écran.
    expect(section.querySelector("svg[aria-hidden='true'] circle")).not.toBeNull();
    const helm = within(section).getByRole("link", { name: "Halo of Transcendence" });
    expect(helm).toHaveAttribute("href", "https://www.wowhead.com/forever/fr/item=16921");
    expect(helm).toHaveAttribute("data-wowhead", "ench=2543");
    expect(helm).toHaveAttribute("data-item-tooltip");
    expect(within(section).getByText("Tête · Niv. 76")).toBeInTheDocument();
    expect(within(section).getByText("Arcanum of Rapidity")).toBeInTheDocument();
    expect(within(section).getByRole("link", { name: "Gants" })).not.toHaveAttribute(
      "data-wowhead",
    );
    // 19 emplacements : 17 vides.
    expect(within(section).getAllByText("Vide")).toHaveLength(17);
    const tree = within(section).getByRole("region", { name: "Discipline" });
    expect(tree).toHaveTextContent("21 points");
    expect(within(tree).getByRole("link", { name: "Inner Focus" })).toHaveAttribute(
      "href",
      "https://www.wowhead.com/forever/fr/spell=14751",
    );
    expect(within(tree).getByText("Sans sort").tagName).toBe("SPAN");
    expect(screen.getByTestId("tooltips")).toBeInTheDocument();
  });

  it("cadre le rendu sur la silhouette mesurée", () => {
    show({
      armory: {
        ...armory,
        renderBox: { width: 1600, height: 1200, x: 700, y: 500, w: 200, h: 400 },
      },
    });
    const render = screen.getByRole("img", { name: "Sylwen, en pied" });
    expect(render.tagName.toLowerCase()).toBe("svg");
    // Marges : 6 % de côté, 4 % en haut, 1 % en bas.
    expect(render).toHaveAttribute("viewBox", "688 484 224 420");
    expect(render.querySelector("image")).toHaveAttribute("href", RENDER);
    expect(render.querySelector("image")).toHaveAttribute("width", "1600");
  });

  it("dessine l'arbre de talents avec icônes, rangs, liens et flèches", () => {
    const layout = {
      rows: 2,
      cols: 3,
      nodes: [
        {
          id: 10,
          row: 0,
          col: 0,
          name: "Volonté inflexible",
          spellId: 14788,
          iconUrl: "https://wow.zamimg.com/images/wow/icons/large/spell_magic_magearmor.jpg",
          rank: 2,
          maxRank: 2,
          lockedBy: [],
        },
        {
          id: 20,
          row: 1,
          col: 0,
          name: "Focalisation intérieure",
          spellId: 14751,
          iconUrl: null,
          rank: 0,
          maxRank: 1,
          lockedBy: [10],
        },
        {
          id: 30,
          row: 1,
          col: 2,
          name: "Sans sort",
          spellId: null,
          iconUrl: null,
          rank: 1,
          maxRank: 3,
          lockedBy: [20],
        },
      ],
    };
    const { container } = show({
      armory: {
        ...armory,
        talents: [{ name: "Discipline", points: 3, talents: [], specId: 256, layout }],
      },
    });
    const tree = screen.getByRole("region", { name: "Discipline" });
    // Six cases (2 × 3), dont trois talents.
    expect(tree.querySelectorAll("[data-talent-tree] li")).toHaveLength(6);
    const will = within(tree).getByRole("link", { name: "Volonté inflexible, rang 2/2" });
    expect(will).toHaveAttribute("href", "https://www.wowhead.com/forever/fr/spell=14788");
    expect(will).toHaveAttribute("data-item-tooltip");
    expect(will).toHaveAttribute("data-wh-rename-link", "false");
    expect(will.className).toContain("border-warn");
    expect(will.querySelector("img")?.className).not.toContain("grayscale");
    const focus = within(tree).getByRole("link", { name: "Focalisation intérieure, rang 0/1" });
    expect(focus.textContent).toContain("FI");
    expect(within(tree).getByRole("img", { name: "Sans sort, rang 1/3" }).className).toContain(
      "border-accent",
    );
    // Deux flèches : la première allumée (parent au maximum), la seconde éteinte.
    const arrows = container.querySelectorAll("[data-talent-tree] svg > path");
    expect(arrows).toHaveLength(2);
    expect(arrows[0]?.getAttribute("class")).toContain("stroke-accent");
    expect(arrows[0]?.getAttribute("d")).toBe("M0.5 0.86V1.14");
    expect(arrows[1]?.getAttribute("class")).toContain("stroke-line-strong");
    expect(arrows[1]?.getAttribute("d")).toBe("M0.86 1.5H2.14");
  });

  it("trace un coude vers un talent d'une autre rangée et d'une autre colonne", () => {
    const node = (id: number, row: number, col: number, lockedBy: number[] = []) => ({
      id,
      row,
      col,
      name: `T${id}`,
      spellId: id,
      iconUrl: null,
      rank: 0,
      maxRank: 1,
      lockedBy,
    });
    const { container } = show({
      armory: {
        ...armory,
        talents: [
          {
            name: "Ombre",
            points: 0,
            talents: [],
            specId: 1,
            layout: { rows: 3, cols: 2, nodes: [node(1, 0, 1), node(2, 2, 0, [1])] },
          },
        ],
      },
    });
    const arrow = container.querySelector("[data-talent-tree] svg > path");
    expect(arrow?.getAttribute("d")).toBe("M1.5 0.86V2.5H0.86");
  });

  it("signale les parties indisponibles", () => {
    show({ armory: { equipment: null, renderUrl: null, renderBox: null, talents: [] } });
    expect(screen.getByText(fr.armory.noEquipment)).toBeInTheDocument();
    expect(screen.getByText(fr.armory.noRender)).toBeInTheDocument();
    expect(screen.queryByTestId("tooltips")).toBeNull();
  });

  it("affiche un message quand Battle.net ne répond pas du tout", () => {
    show({ armory: { equipment: null, renderUrl: null, renderBox: null, talents: null } });
    expect(screen.getByText(fr.armory.unavailable)).toBeInTheDocument();
    expect(screen.queryByRole("region")).toBeNull();
  });

  it("invite seulement le propriétaire à lier Battle.net", () => {
    const { container, unmount } = show({ linked: false, armory: null });
    expect(container).toBeEmptyDOMElement();
    unmount();
    show({ linked: false, armory: null, own: true });
    expect(screen.getByText(/Lie Battle.net/)).toBeInTheDocument();
    expect(screen.getByRole("link", { name: fr.armory.linkCta })).toHaveAttribute(
      "href",
      "/fr/compte/parametres",
    );
  });

  it("n'affiche rien sans lecture, et parle anglais", () => {
    const { container, unmount } = show({ armory: null });
    expect(container).toBeEmptyDOMElement();
    unmount();
    render(
      <ArmorySection
        lang="en"
        dict={en as Dictionary}
        characterName="Sylwen"
        armory={{ ...armory, talents: null }}
        own
        linked
      />,
    );
    expect(screen.getByRole("region", { name: "Character sheet" })).toBeInTheDocument();
    expect(screen.getByText("Talents unavailable for now.")).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Halo of Transcendence" })).toHaveAttribute(
      "href",
      "https://www.wowhead.com/forever/item=16921",
    );
  });
});
