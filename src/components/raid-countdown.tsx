"use client";
import { useEffect, useState } from "react";
import { countdown, formatCountdown, isoDuration } from "@/lib/raids/countdown";

export type RaidCountdownLabels = { startsIn: string; started: string; day: string };

/**
 * Décompte jusqu'au début du raid, mis à jour chaque seconde.
 * Le premier rendu utilise l'heure du serveur (`now`) : même texte côté serveur et client,
 * puis l'horloge du navigateur prend le relais.
 */
export function RaidCountdown({
  startsAt,
  now,
  labels,
  className = "",
}: {
  startsAt: string;
  now: number;
  labels: RaidCountdownLabels;
  className?: string;
}) {
  const [current, setCurrent] = useState(now);
  const start = new Date(startsAt).getTime();
  const left = countdown(start, current);

  useEffect(() => {
    const tick = () => setCurrent(Date.now());
    // Recale tout de suite sur l'horloge du navigateur (page restée en cache, par exemple).
    const first = setTimeout(tick, 0);
    const timer = setInterval(tick, 1000);
    return () => {
      clearTimeout(first);
      clearInterval(timer);
    };
  }, []);

  if (!left) {
    return (
      <p className={`font-mono text-xs uppercase tracking-widest text-accent ${className}`}>
        {labels.started}
      </p>
    );
  }

  // role="timer" : lu à la demande par les lecteurs d'écran, sans annonce chaque seconde.
  return (
    <p role="timer" className={`font-mono text-xs tracking-widest text-muted ${className}`}>
      <span className="uppercase">{labels.startsIn}</span>{" "}
      <time dateTime={isoDuration(left)} className="tabular-nums text-fg">
        {formatCountdown(left, labels.day)}
      </time>
    </p>
  );
}
