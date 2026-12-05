import type { ReactNode } from "react";
import { classBySlug } from "@/lib/game/classes";

/** Couleurs officielles de classe, en classes Tailwind statiques (aucun style inline : CSP). */
const CLASS_TEXT: Record<string, string> = {
  warrior: "text-[#C69B6D]",
  paladin: "text-[#F48CBA]",
  hunter: "text-[#AAD372]",
  rogue: "text-[#FFF468]",
  priest: "text-[#FFFFFF]",
  shaman: "text-[#0070DD]",
  mage: "text-[#3FC7EB]",
  warlock: "text-[#8788EE]",
  druid: "text-[#FF7C0A]",
};

export function classTextColor(slug: string): string {
  return CLASS_TEXT[slug] ?? "text-fg";
}

export function CharacterName({
  name,
  classSlug,
  lang,
}: {
  name: string;
  classSlug: string;
  lang: "fr" | "en";
}) {
  const wowClass = classBySlug(classSlug);
  return (
    <span className={classTextColor(classSlug)} title={wowClass?.name[lang]}>
      {name}
    </span>
  );
}

export function PageTitle({ eyebrow, children }: { eyebrow?: string; children: ReactNode }) {
  return (
    <div className="border-b border-line pb-6">
      {eyebrow && (
        <p className="font-mono text-xs uppercase tracking-[0.3em] text-accent">{eyebrow}</p>
      )}
      <h1 className="mt-2 font-display text-2xl font-medium uppercase tracking-[0.25em] sm:text-3xl">
        {children}
      </h1>
    </div>
  );
}

export function Panel({
  title,
  children,
  id,
}: {
  title?: ReactNode;
  children: ReactNode;
  id?: string;
}) {
  return (
    <section
      id={id}
      className="border border-line bg-surface p-4 transition-colors duration-300 hover:border-line-strong sm:p-6"
    >
      {title && <h2 className="mb-4 font-display text-sm uppercase tracking-[0.25em]">{title}</h2>}
      {children}
    </section>
  );
}

export function Notice({ tone, children }: { tone: "ok" | "error" | "info"; children: ReactNode }) {
  const styles = {
    ok: "border-accent text-accent",
    error: "border-warn text-warn",
    info: "border-line-strong text-muted",
  }[tone];
  return (
    <p
      role={tone === "error" ? "alert" : "status"}
      className={`animate-enter border px-4 py-3 text-sm ${styles}`}
    >
      {children}
    </p>
  );
}

export const inputClass =
  "w-full border border-line bg-bg px-3 py-2 text-sm text-fg transition-colors duration-200 placeholder:text-muted hover:border-line-strong focus:border-accent focus:outline-none";
export const buttonClass =
  "inline-flex items-center justify-center border border-accent px-4 py-2 text-sm uppercase tracking-widest text-accent transition-colors duration-200 hover:bg-accent hover:text-bg active:translate-y-px";
export const subtleButtonClass =
  "inline-flex items-center justify-center border border-line px-3 py-1.5 text-xs uppercase tracking-widest text-muted transition-colors duration-200 hover:border-accent hover:text-fg active:translate-y-px";
export const dangerButtonClass =
  "inline-flex items-center justify-center border border-warn px-3 py-1.5 text-xs uppercase tracking-widest text-warn transition-colors duration-200 hover:bg-warn hover:text-bg active:translate-y-px";
