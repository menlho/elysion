"use client";
import { useEffect } from "react";

/** Lien d'objet qui porte l'infobulle Wowhead (un seul par conteneur). */
export const TOOLTIP_LINK = "a[data-item-tooltip]";
/** Conteneur d'objet : le survoler (nom, icône ou zone vide) affiche l'infobulle de son lien. */
export const TOOLTIP_AREA = "[data-item-area]";
/** Contrôles du conteneur (boutons d'officier…) : ils gardent leur rôle, sans infobulle. */
const CONTROLS = "a, button, input, select, textarea, label, summary, [role='button']";

type WowheadGlobal = { WH?: { Tooltip?: { hide?: () => void } } };
type MouseType = "mouseover" | "mousemove" | "mouseout";

/** Événements simulés par ce composant : il les ignore lui-même. */
const synthetic = new WeakSet<Event>();

function send(link: HTMLElement, type: MouseType, x = 0, y = 0) {
  const event = new MouseEvent(type, { bubbles: true, clientX: x, clientY: y });
  synthetic.add(event);
  link.dispatchEvent(event);
}

type Target = { area: HTMLElement; link: HTMLAnchorElement; onLink: boolean; onControl: boolean };

/** Conteneur et lien d'infobulle sous le pointeur, ou null hors de tout conteneur. */
function locate(node: EventTarget | null): Target | null {
  if (!(node instanceof Element)) return null;
  // Un lien hors conteneur est son propre conteneur.
  const area = node.closest<HTMLElement>(TOOLTIP_AREA) ?? node.closest<HTMLElement>(TOOLTIP_LINK);
  const link = area?.matches(TOOLTIP_LINK)
    ? (area as HTMLAnchorElement)
    : area?.querySelector<HTMLAnchorElement>(TOOLTIP_LINK);
  if (!area || !link) return null;
  const onLink = link.contains(node);
  const control = node.closest(CONTROLS);
  const onControl = !onLink && control !== null && area.contains(control);
  return { area, link, onLink, onControl };
}

/**
 * Infobulles d'objet sur tout le conteneur (`data-item-area`).
 *
 * À la souris : Wowhead n'écoute que son lien ; survoler le reste du conteneur (icône, zone vide)
 * lui transmet les événements du pointeur, pour une seule infobulle continue sur tout l'objet.
 * Les boutons du conteneur n'affichent pas d'infobulle.
 *
 * Sur écran tactile (sans survol) : toucher le conteneur ou son lien affiche l'infobulle au lieu
 * d'ouvrir Wowhead ; toucher à nouveau, n'importe où, la ferme.
 */
export function ItemTooltips() {
  useEffect(() => {
    const touch = window.matchMedia?.("(hover: none)").matches ?? false;
    return touch ? touchMode() : mouseMode();
  }, []);
  return null;
}

function mouseMode() {
  // Conteneur dont l'infobulle est affichée (par Wowhead sur le lien, ou transmise).
  let shown: HTMLElement | null = null;

  function onOver(event: MouseEvent) {
    if (synthetic.has(event)) return;
    const at = locate(event.target);
    if (!at) return;
    if (at.onLink) {
      shown = at.area; // Wowhead gère le survol de son lien.
    } else if (at.onControl) {
      if (shown === at.area) send(at.link, "mouseout");
      shown = null;
    } else if (shown !== at.area) {
      send(at.link, "mouseover", event.clientX, event.clientY);
      shown = at.area;
    }
  }

  function onMove(event: MouseEvent) {
    if (synthetic.has(event)) return;
    const at = locate(event.target);
    if (at && !at.onLink && !at.onControl && shown === at.area) {
      send(at.link, "mousemove", event.clientX, event.clientY);
    }
  }

  function onOut(event: MouseEvent) {
    if (synthetic.has(event)) return;
    const at = locate(event.target);
    if (!at) return;
    const next = event.relatedTarget;
    const stays = next instanceof Node && at.area.contains(next);
    if (at.onLink) {
      // Wowhead masque l'infobulle en quittant son lien ; le survol suivant la réaffiche.
      if (!(next instanceof Node && at.link.contains(next))) shown = null;
    } else if (!stays && shown === at.area) {
      send(at.link, "mouseout");
      shown = null;
    }
  }

  document.addEventListener("mouseover", onOver, true);
  document.addEventListener("mousemove", onMove, true);
  document.addEventListener("mouseout", onOut, true);
  return () => {
    document.removeEventListener("mouseover", onOver, true);
    document.removeEventListener("mousemove", onMove, true);
    document.removeEventListener("mouseout", onOut, true);
  };
}

function touchMode() {
  let open: HTMLAnchorElement | null = null;

  function close() {
    if (!open) return;
    send(open, "mouseout");
    (window as unknown as WowheadGlobal).WH?.Tooltip?.hide?.();
    open.removeAttribute("data-tooltip-open");
    open = null;
  }

  function onClick(event: MouseEvent) {
    const at = locate(event.target);
    const link = at && !at.onControl ? at.link : null;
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
    send(link, "mouseover", event.clientX, event.clientY);
  }

  document.addEventListener("click", onClick, true);
  return () => {
    document.removeEventListener("click", onClick, true);
    close();
  };
}
