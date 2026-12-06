// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from "vitest";
import { act, render, screen } from "@testing-library/react";
import { RaidCountdown } from "@/components/raid-countdown";
import { countdown, formatCountdown, isoDuration } from "@/lib/raids/countdown";
import fr from "@/dictionaries/fr.json";

const labels = {
  startsIn: fr.calendar.countdownStartsIn,
  started: fr.calendar.countdownStarted,
  day: fr.calendar.countdownDay,
};
const now = new Date("2026-12-07T08:00:00Z").getTime();
const at = (seconds: number) => new Date(now + seconds * 1000).toISOString();

afterEach(() => vi.useRealTimers());

describe("countdown", () => {
  it("découpe le temps restant en jours, heures, minutes et secondes", () => {
    const left = countdown(now + ((2 * 24 + 4) * 3600 + 12 * 60 + 9) * 1000, now);
    expect(left).toEqual({ days: 2, hours: 4, minutes: 12, seconds: 9 });
    expect(formatCountdown(left!, "j")).toBe("2 j 04:12:09");
    expect(isoDuration(left!)).toBe("P2DT4H12M9S");
  });

  it("n'affiche que l'horloge le jour même", () => {
    expect(formatCountdown(countdown(now + 59_999, now)!, "j")).toBe("00:00:59");
  });

  it("s'arrête une fois le raid commencé", () => {
    expect(countdown(now, now)).toBeNull();
    expect(countdown(now - 1000, now)).toBeNull();
    expect(countdown(now + 999, now)).toBeNull();
  });
});

describe("RaidCountdown", () => {
  it("affiche le décompte avec l'heure du serveur, puis le fait défiler chaque seconde", async () => {
    vi.useFakeTimers({ now });
    render(<RaidCountdown startsAt={at(3 * 3600 + 2)} now={now} labels={labels} />);
    const timer = screen.getByRole("timer");
    expect(timer).toHaveTextContent("Début dans 03:00:02");
    expect(timer.querySelector("time")).toHaveAttribute("datetime", "P0DT3H0M2S");

    await act(async () => {
      vi.advanceTimersByTime(1000);
    });
    expect(timer).toHaveTextContent("Début dans 03:00:01");

    await act(async () => {
      vi.advanceTimersByTime((3 * 3600 + 1) * 1000);
    });
    expect(screen.queryByRole("timer")).toBeNull();
    expect(screen.getByText("En cours")).toBeInTheDocument();
  });

  it("se recale sur l'horloge du navigateur si l'heure du serveur est ancienne", async () => {
    vi.useFakeTimers({ now });
    render(<RaidCountdown startsAt={at(26 * 3600)} now={now - 60_000} labels={labels} />);
    expect(screen.getByRole("timer")).toHaveTextContent("1 j 02:01:00");
    await act(async () => {
      vi.advanceTimersByTime(0);
    });
    expect(screen.getByRole("timer")).toHaveTextContent("1 j 02:00:00");
  });

  it("indique un raid en cours", () => {
    render(<RaidCountdown startsAt={at(-60)} now={now} labels={labels} />);
    expect(screen.getByText("En cours")).toBeInTheDocument();
  });
});
