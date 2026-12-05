// @vitest-environment jsdom
import { afterEach, describe, expect, it } from "vitest";
import { cleanup, render } from "@testing-library/react";
import { ResourceIcon } from "@/components/resource-icon";
import { TOOLTIP_LINK } from "@/components/touch-tooltips";

afterEach(cleanup);

const href = "https://www.wowhead.com/forever/fr/item=13510";

describe("ResourceIcon", () => {
  it("sans lien : simple miniature, sans infobulle", () => {
    const { container } = render(<ResourceIcon icon="inv_potion_62" />);
    expect(container.querySelector("a")).toBeNull();
    expect(container.querySelector("img")?.getAttribute("src")).toBe(
      "https://wow.zamimg.com/images/wow/icons/medium/inv_potion_62.jpg",
    );
  });

  it("icône inconnue : cadre vide décoratif", () => {
    const { container } = render(<ResourceIcon icon={null} />);
    expect(container.querySelector("img")).toBeNull();
    expect(container.querySelector("[aria-hidden='true']")).not.toBeNull();
  });

  it("avec lien : la miniature déclenche l'infobulle Wowhead", () => {
    const { container } = render(<ResourceIcon icon="inv_potion_62" href={href} />);
    const link = container.querySelector<HTMLAnchorElement>(TOOLTIP_LINK);
    expect(link?.getAttribute("href")).toBe(href);
    expect(link?.querySelector("img")).not.toBeNull();
    // Wowhead ne remplace pas la miniature par le nom de l'objet.
    expect(link?.getAttribute("data-wh-rename-link")).toBe("false");
    expect(link?.getAttribute("rel")).toBe("noopener noreferrer");
  });

  it("le lien de la miniature double le nom : masqué et non tabulable", () => {
    const { container } = render(<ResourceIcon icon={null} href={href} />);
    const link = container.querySelector(TOOLTIP_LINK);
    expect(link?.getAttribute("aria-hidden")).toBe("true");
    expect(link?.getAttribute("tabindex")).toBe("-1");
  });
});
