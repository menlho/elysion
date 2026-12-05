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
}: {
  /** Nom accessible du bouton. */
  label: string;
  trigger: ReactNode;
  children: ReactNode;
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
    <div ref={root} className="relative">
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
        className="absolute right-0 top-full z-30 mt-2 w-72 max-w-[calc(100vw-2rem)] border border-line-strong bg-surface"
      >
        {children}
      </div>
    </div>
  );
}
