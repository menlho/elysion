// @vitest-environment jsdom
import { describe, expect, it } from "vitest";
import { render, screen } from "@testing-library/react";
import { SiteHeader } from "@/components/site-header";
import fr from "@/dictionaries/fr.json";
import en from "@/dictionaries/en.json";

describe("SiteHeader", () => {
  it("propose un lien d'évitement et la navigation principale", () => {
    render(<SiteHeader lang="fr" dict={fr} />);
    expect(screen.getByRole("link", { name: "Aller au contenu" })).toHaveAttribute(
      "href",
      "#content",
    );
    expect(screen.getByRole("navigation", { name: "Navigation principale" })).toBeInTheDocument();
  });

  it("pointe vers l'autre langue", () => {
    const { unmount } = render(<SiteHeader lang="fr" dict={fr} />);
    expect(screen.getByRole("link", { name: "Langue : EN" })).toHaveAttribute("href", "/en");
    unmount();
    render(<SiteHeader lang="en" dict={en} />);
    expect(screen.getByRole("link", { name: "Language : FR" })).toHaveAttribute("href", "/fr");
  });
});
