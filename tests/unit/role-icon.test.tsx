// @vitest-environment jsdom
import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { ROLE_ICON_PATHS, RoleIcon } from "@/components/role-icon";
import { COMBAT_ROLES } from "@/lib/game/classes";

describe("RoleIcon", () => {
  it("dessine une icône distincte par rôle, en traits d'1 px sans remplissage", () => {
    const shapes = new Set(COMBAT_ROLES.map((r) => ROLE_ICON_PATHS[r].join(" ")));
    expect(shapes.size).toBe(COMBAT_ROLES.length);
    for (const role of COMBAT_ROLES) {
      const { container, unmount } = render(<RoleIcon role={role} />);
      const svg = container.querySelector("svg")!;
      expect(svg.getAttribute("data-role")).toBe(role);
      expect(svg.getAttribute("fill")).toBe("none");
      expect(svg.getAttribute("stroke")).toBe("currentColor");
      expect(svg.getAttribute("stroke-width")).toBe("1");
      expect(svg.querySelectorAll("path")).toHaveLength(ROLE_ICON_PATHS[role].length);
      unmount();
    }
  });

  it("est décorative sans libellé", () => {
    const { container } = render(<RoleIcon role="tank" />);
    const svg = container.querySelector("svg")!;
    expect(svg.getAttribute("aria-hidden")).toBe("true");
    expect(svg.querySelector("title")).toBeNull();
  });

  it("porte son nom avec un libellé", () => {
    render(<RoleIcon role="heal" label="Soigneur" className="size-3" />);
    const icon = screen.getByRole("img", { name: "Soigneur" });
    expect(icon).toHaveClass("size-3");
    expect(icon.querySelector("title")?.textContent).toBe("Soigneur");
  });
});
