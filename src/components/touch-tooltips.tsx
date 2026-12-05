"use client";
import { useEffect } from "react";

/** Sélecteur des liens d'objet qui ont une infobulle Wowhead. */
export const TOOLTIP_LINK = "a[data-item-tooltip]";

type WowheadGlobal = { WH?: { Tooltip?: { hide?: () => void } } };

function hover(link: HTMLElement, type: "mouseover" | "mouseout", x = 0, y = 0) {
  link.dispatchEvent(new MouseEvent(type, { bubbles: true, clientX: x, clientY: y }));
}

/**
 * Sur écran tactile (sans survol) : toucher un objet affiche son infobulle au lieu d'ouvrir
 * Wowhead ; toucher à nouveau, n'importe où, la ferme. Sans effet à la souris.
 */
export function TouchTooltips() {
  useEffect(() => {
    if (!window.matchMedia?.("(hover: none)").matches) return;
    let open: HTMLAnchorElement | null = null;

    function close() {
      if (!open) return;
      hover(open, "mouseout");
      (window as unknown as WowheadGlobal).WH?.Tooltip?.hide?.();
      open.removeAttribute("data-tooltip-open");
      open = null;
    }

    function onClick(event: MouseEvent) {
      const target = event.target instanceof Element ? event.target : null;
      const link = target?.closest<HTMLAnchorElement>(TOOLTIP_LINK) ?? null;
      if (open) {
        // Une infobulle est ouverte : ce toucher sert seulement à la fermer.
        if (link) event.preventDefault();
        close();
        return;
      }
      if (!link) return;
      event.preventDefault();
      open = link;
      link.setAttribute("data-tooltip-open", "true");
      hover(link, "mouseover", event.clientX, event.clientY);
    }

    document.addEventListener("click", onClick, true);
    return () => {
      document.removeEventListener("click", onClick, true);
      close();
    };
  }, []);
  return null;
}
