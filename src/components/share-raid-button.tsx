"use client";
import { useEffect, useRef, useState } from "react";
import { shareUrl } from "@/lib/raids/share";

export type ShareRaidLabels = { share: string; copied: string; failed: string };

const MESSAGE_MS = 4000;

/**
 * Icône chaîne : copie le lien court du raid dans le presse-papier et l'annonce.
 * `placement="below"` affiche le message sous l'icône, par-dessus la page, sans décaler
 * une ligne de liste.
 */
export function ShareRaidButton({
  code,
  raidLabel,
  labels,
  placement = "inline",
}: {
  code: string;
  raidLabel: string;
  labels: ShareRaidLabels;
  placement?: "inline" | "below";
}) {
  const [message, setMessage] = useState<{ tone: "ok" | "error"; text: string } | null>(null);
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined);

  useEffect(() => () => clearTimeout(timer.current), []);

  async function copy() {
    const url = shareUrl(window.location.origin, code);
    let next: { tone: "ok" | "error"; text: string };
    try {
      if (!navigator.clipboard) throw new Error("clipboard");
      await navigator.clipboard.writeText(url);
      next = { tone: "ok", text: labels.copied };
    } catch {
      next = { tone: "error", text: labels.failed.replace("{url}", url) };
    }
    setMessage(next);
    clearTimeout(timer.current);
    // Le lien reste affiché en cas d'échec, pour pouvoir le copier à la main.
    if (next.tone === "ok") timer.current = setTimeout(() => setMessage(null), MESSAGE_MS);
  }

  return (
    <span className="relative inline-flex flex-wrap items-center gap-2">
      <button
        type="button"
        onClick={copy}
        aria-label={`${labels.share} : ${raidLabel}`}
        title={labels.share}
        data-share-code={code}
        className="inline-flex h-8 w-8 items-center justify-center border border-line text-muted transition-colors hover:border-accent hover:text-accent"
      >
        <svg
          aria-hidden="true"
          viewBox="0 0 24 24"
          className="h-4 w-4"
          fill="none"
          stroke="currentColor"
          strokeWidth="1.5"
          strokeLinecap="square"
        >
          <path d="M10 14a4 4 0 0 0 5.66 0l3-3a4 4 0 0 0-5.66-5.66l-1 1" />
          <path d="M14 10a4 4 0 0 0-5.66 0l-3 3a4 4 0 0 0 5.66 5.66l1-1" />
        </svg>
      </button>
      <span
        // Région vivante toujours présente (pour être annoncée), mais sans rôle tant qu'elle est vide :
        // elle ne se confond pas avec les messages de la page.
        role={message ? (message.tone === "error" ? "alert" : "status") : undefined}
        aria-live="polite"
        className={
          message
            ? `animate-enter break-all border px-2 py-1 font-mono text-xs normal-case tracking-normal ${message.tone === "ok" ? "border-accent text-accent" : "border-warn text-warn"} ${placement === "below" ? "absolute right-0 top-full z-20 mt-2 w-max max-w-72 bg-bg" : ""}`
            : "sr-only"
        }
      >
        {message?.text}
      </span>
    </span>
  );
}
