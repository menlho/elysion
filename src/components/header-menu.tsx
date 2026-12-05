"use client";
import { useEffect, useId, useRef, useState, type ReactNode } from "react";

/**
 * Bouton d'en-tête qui déroule un volet (notifications, menu du compte).
 * Se referme sur Échap, sur un clic à l'extérieur ou en suivant un lien du volet.
 */
export function HeaderMenu({
  label,
  trigger,
  children,
  className = "",
}: {
  /** Nom accessible du bouton. */
  label: string;
  trigger: ReactNode;
  children: ReactNode;
  /** Classes du conteneur (ex. affichage selon la taille d'écran). */
  className?: string;
}) {
  const [open, setOpen] = useState(false);
  const root = useRef<HTMLDivElement>(null);
  const button = useRef<HTMLButtonElement>(null);
  const id = useId();

  useEffect(() => {
    if (!open) return;
    const onPointer = (event: PointerEvent) => {
      if (!root.current?.contains(event.target as Node)) setOpen(false);
    };
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        setOpen(false);
        button.current?.focus();
      }
    };
    document.addEventListener("pointerdown", onPointer);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("pointerdown", onPointer);
      document.removeEventListener("keydown", onKey);
    };
  }, [open]);

  return (
    <div ref={root} className={`relative ${className}`}>
      <button
        ref={button}
        type="button"
        aria-label={label}
        aria-expanded={open}
        aria-controls={id}
        onClick={() => setOpen((v) => !v)}
        className="relative flex size-10 items-center justify-center border border-transparent text-muted transition-colors duration-200 hover:border-line-strong hover:text-fg aria-expanded:border-line-strong aria-expanded:text-fg"
      >
        {trigger}
      </button>
      <div
        id={id}
        hidden={!open}
        onClick={(event) => {
          if ((event.target as HTMLElement).closest("a")) setOpen(false);
        }}
        className="fixed inset-x-0 top-full z-30 max-h-[calc(100dvh-4rem)] overflow-y-auto border-y border-line-strong bg-surface md:absolute md:inset-x-auto md:right-0 md:mt-2 md:w-72 md:border-x"
      >
        {children}
      </div>
    </div>
  );
}
