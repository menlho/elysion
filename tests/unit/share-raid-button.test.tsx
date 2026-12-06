// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from "vitest";
import { act, fireEvent, render, screen } from "@testing-library/react";
import { ShareRaidButton } from "@/components/share-raid-button";
import fr from "@/dictionaries/fr.json";

const labels = {
  share: fr.calendar.share,
  copied: fr.calendar.shareCopied,
  failed: fr.calendar.shareFailed,
};

function mockClipboard(writeText: ((text: string) => Promise<void>) | undefined) {
  Object.defineProperty(navigator, "clipboard", {
    configurable: true,
    value: writeText ? { writeText } : undefined,
  });
}

afterEach(() => {
  vi.useRealTimers();
  mockClipboard(undefined);
});

function renderButton() {
  render(<ShareRaidButton code="abc12345" raidLabel="Onyxia's Lair" labels={labels} />);
  expect(screen.queryByRole("status")).toBeNull();
  return screen.getByRole("button", { name: "Copier le lien de partage : Onyxia's Lair" });
}

describe("ShareRaidButton", () => {
  it("copie le lien court et affiche un message qui s'efface", async () => {
    vi.useFakeTimers();
    const writeText = vi.fn().mockResolvedValue(undefined);
    mockClipboard(writeText);
    const button = renderButton();

    await act(async () => {
      fireEvent.click(button);
    });

    expect(writeText).toHaveBeenCalledWith(`${window.location.origin}/r/abc12345`);
    expect(screen.getByRole("status")).toHaveTextContent(fr.calendar.shareCopied);

    await act(async () => {
      vi.advanceTimersByTime(4000);
    });
    expect(screen.queryByRole("status")).toBeNull();
  });

  it("affiche le lien à copier à la main si le presse-papier refuse", async () => {
    mockClipboard(vi.fn().mockRejectedValue(new Error("denied")));
    const button = renderButton();
    await act(async () => {
      fireEvent.click(button);
    });
    expect(screen.getByRole("alert")).toHaveTextContent(
      `Copie impossible. Lien à copier : ${window.location.origin}/r/abc12345`,
    );
  });

  it("gère un navigateur sans presse-papier (page non sécurisée)", async () => {
    mockClipboard(undefined);
    const button = renderButton();
    await act(async () => {
      fireEvent.click(button);
    });
    expect(screen.getByRole("alert")).toHaveTextContent("/r/abc12345");
  });

  it("affiche le message sous l'icône dans une liste, sans décaler la ligne", async () => {
    mockClipboard(vi.fn().mockResolvedValue(undefined));
    render(
      <ShareRaidButton
        code="abc12345"
        raidLabel="Onyxia's Lair"
        labels={labels}
        placement="below"
      />,
    );
    await act(async () => {
      fireEvent.click(screen.getByRole("button"));
    });
    expect(screen.getByRole("status")).toHaveClass("absolute", "top-full");
  });

  it("garde le message en ligne par défaut", async () => {
    mockClipboard(vi.fn().mockResolvedValue(undefined));
    const button = renderButton();
    await act(async () => {
      fireEvent.click(button);
    });
    expect(screen.getByRole("status")).not.toHaveClass("absolute");
  });
});
