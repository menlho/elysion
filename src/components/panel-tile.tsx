import Link from "next/link";
import type { ReactNode } from "react";

/** Tuile du Panel Gestion : titre, chiffre clé, détails ; toute la tuile ouvre la page dédiée. */
export function PanelTile({
  href,
  title,
  value,
  caption,
  alert,
  children,
}: {
  href: string;
  title: string;
  value: string | number;
  caption: string;
  /** Met le chiffre en avant (action attendue). */
  alert?: boolean;
  children?: ReactNode;
}) {
  return (
    <Link
      href={href}
      className="group flex flex-col gap-4 bg-surface p-5 transition-colors duration-200 hover:bg-bg focus-visible:bg-bg"
    >
      <span className="flex items-center justify-between font-display text-xs uppercase tracking-[0.25em]">
        {title}
        <span
          aria-hidden="true"
          className="text-muted transition-transform duration-200 group-hover:translate-x-0.5 group-hover:text-accent"
        >
          →
        </span>
      </span>
      <span className="flex items-baseline gap-2">
        <span className={`font-mono text-3xl ${alert ? "text-warn" : "text-fg"}`}>{value}</span>
        <span className="text-xs uppercase tracking-widest text-muted">{caption}</span>
      </span>
      {children && <span className="block space-y-1 text-sm text-muted">{children}</span>}
    </Link>
  );
}
