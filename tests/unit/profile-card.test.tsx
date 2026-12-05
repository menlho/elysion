// @vitest-environment jsdom
import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { Avatar, DEFAULT_AVATAR } from "@/components/avatar";
import { ProfileCard } from "@/components/profile-card";
import { rankClass } from "@/lib/auth/rank-color";
import fr from "@/dictionaries/fr.json";
import type { Profile } from "@/server/profile/repository";

const base: Profile = {
  id: "u1",
  name: "discord-korv",
  role: "officer",
  main: { name: "Korvash", classSlug: "mage", level: 60, realm: "Kirin Tor" },
  rosters: [20, 40],
  avatarUrl: null,
  professions: [{ slug: "tailoring", skill: 285 }],
  autoProfessions: false,
  manualProfessions: [{ slug: "tailoring", skill: 285 }],
};

describe("couleurs de rang", () => {
  it("membre vert, officier violet, admin orange", () => {
    expect(rankClass("member")).toContain("#1eff00");
    expect(rankClass("officer")).toContain("#c27cf5");
    expect(rankClass("admin")).toContain("#ff8000");
    expect(rankClass("pending")).toBe("text-muted");
  });
});

describe("Avatar", () => {
  it("utilise l'avatar générique sans image Battle.net", () => {
    render(<Avatar src={null} alt="Avatar de X" />);
    expect(screen.getByRole("img", { name: "Avatar de X" })).toHaveAttribute("src", DEFAULT_AVATAR);
  });

  it("affiche l'image Battle.net en grand format", () => {
    render(<Avatar src="https://render.worldofwarcraft.com/a.jpg" alt="A" size="lg" />);
    const img = screen.getByRole("img", { name: "A" });
    expect(img).toHaveAttribute("src", "https://render.worldofwarcraft.com/a.jpg");
    expect(img).toHaveAttribute("width", "84");
  });
});

describe("ProfileCard", () => {
  it("affiche main, classe, niveau, royaume, rang coloré, rosters et métiers", () => {
    render(<ProfileCard lang="fr" dict={fr} profile={base} own={false} />);
    expect(screen.getByText("Korvash")).toBeInTheDocument();
    expect(screen.getByText("Mage · Niv. 60 · Kirin Tor")).toBeInTheDocument();
    expect(screen.getByText("Officier")).toHaveClass("text-[#c27cf5]");
    expect(screen.getByText("discord-korv")).toBeInTheDocument();
    expect(screen.getByText("Roster 40")).toBeInTheDocument();
    expect(screen.getByText("285/300")).toBeInTheDocument();
    expect(screen.getByRole("img", { name: "Avatar de Korvash" })).toHaveAttribute(
      "src",
      DEFAULT_AVATAR,
    );
    // Profil d'un autre : pas de consigne de saisie.
    expect(screen.queryByText(/renseigne-les toi-même/)).toBeNull();
  });

  it("propose la saisie des métiers sur son propre profil, sauf s'ils viennent de Battle.net", () => {
    const { rerender } = render(
      <ProfileCard lang="fr" dict={fr} profile={base} own professionsForm={<p>formulaire</p>} />,
    );
    expect(screen.getByText("formulaire")).toBeInTheDocument();
    rerender(
      <ProfileCard
        lang="fr"
        dict={fr}
        profile={{ ...base, autoProfessions: true }}
        own
        professionsForm={<p>formulaire</p>}
      />,
    );
    expect(screen.queryByText("formulaire")).toBeNull();
    expect(screen.getByText("Lus depuis Battle.net.")).toBeInTheDocument();
  });

  it("gère un joueur sans main", () => {
    render(
      <ProfileCard
        lang="en"
        dict={fr}
        profile={{ ...base, main: null, rosters: [], professions: [] }}
        own={false}
      />,
    );
    expect(screen.getByText(/pas encore choisi de personnage principal/)).toBeInTheDocument();
    expect(screen.getByRole("img", { name: "Avatar de discord-korv" })).toBeInTheDocument();
    expect(screen.getByText("Aucun roster pour le moment")).toBeInTheDocument();
  });
});
