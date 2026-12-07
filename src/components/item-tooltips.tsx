"use client";
import { useEffect } from "react";

/** Lien d'objet qui porte l'infobulle Wowhead (un seul par conteneur). */
export const TOOLTIP_LINK = "a[data-item-tooltip]";
/** Conteneur d'objet : le survoler (nom, icône ou zone vide) affiche l'infobulle de son lien. */
export const TOOLTIP_AREA = "[data-item-area]";
/** Contrôles du conteneur (boutons d'officier…) : ils gardent leur rôle, sans infobulle. */
const CONTROLS = "a, button, input, select, textarea, label, summary, [role='button']";

/** Infobulle créée par Wowhead (ajoutée au document). */
export const WOWHEAD_TOOLTIP = ".wowhead-tooltip";
/** Écart entre le pointeur et l'infobulle, et marge minimale avec le bord de la fenêtre. */
const CURSOR_GAP = 16;
const EDGE = 8;

/**
 * Place l'infobulle près du pointeur : en bas à droite, ou à gauche / au-dessus quand elle
 * déborderait de la fenêtre. Coordonnées de page si l'infobulle est en position absolue.
 * Écriture par le CSSOM (autorisée par la CSP, contrairement à un attribut style).
 */
export function placeNearCursor(tooltip: HTMLElement, x: number, y: number) {
  const { width, height } = tooltip.getBoundingClientRect();
  const vw = document.documentElement.clientWidth || window.innerWidth;
  const vh = document.documentElement.clientHeight || window.innerHeight;
  let left = x + CURSOR_GAP;
  if (left + width > vw - EDGE) left = Math.max(EDGE, x - CURSOR_GAP - width);
  let top = y + CURSOR_GAP;
  if (top + height > vh - EDGE) top = Math.max(EDGE, vh - EDGE - height);
  const fixed = getComputedStyle(tooltip).position === "fixed";
  const next = {
    left: `${Math.round(left + (fixed ? 0 : window.scrollX))}px`,
    top: `${Math.round(top + (fixed ? 0 : window.scrollY))}px`,
  };
  if (tooltip.style.left !== next.left) tooltip.style.left = next.left;
  if (tooltip.style.top !== next.top) tooltip.style.top = next.top;
}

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
  // Dernière position du pointeur sur un objet : Wowhead place l'infobulle contre le lien
  // (souvent vers le centre de la page) ; on la ramène près du pointeur à chaque mise à jour.
  let cursor: { x: number; y: number } | null = null;

  function follow() {
    if (!cursor) return;
    const tooltip = document.querySelector<HTMLElement>(WOWHEAD_TOOLTIP);
    if (tooltip) placeNearCursor(tooltip, cursor.x, cursor.y);
  }
  // Wowhead repositionne l'infobulle après nos écouteurs et au chargement de son contenu :
  // on la replace à chacune de ses écritures (nos propres écritures identiques sont ignorées).
  const observer =
    typeof MutationObserver === "undefined" ? null : new MutationObserver(() => follow());
  observer?.observe(document.body, {
    subtree: true,
    childList: true,
    attributes: true,
    attributeFilter: ["style", "class"],
  });

  function track(event: MouseEvent) {
    cursor = locate(event.target) ? { x: event.clientX, y: event.clientY } : null;
    if (cursor) requestAnimationFrame(follow);
  }

  function onOver(event: MouseEvent) {
    if (synthetic.has(event)) return;
    track(event);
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
    track(event);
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
    observer?.disconnect();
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
