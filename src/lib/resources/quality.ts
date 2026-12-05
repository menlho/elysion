/** Couleurs de qualité Wowhead, en classes statiques (aucun style inline : CSP). */
const QUALITY_TEXT = [
  "text-[#9d9d9d]",
  "text-fg",
  "text-[#1eff00]",
  "text-[#0070dd]",
  "text-[#a335ee]",
  "text-[#ff8000]",
  "text-[#e6cc80]",
  "text-[#00ccff]",
];

export function qualityClass(quality: number | null | undefined): string {
  return (quality !== null && quality !== undefined && QUALITY_TEXT[quality]) || "text-fg";
}

/** Nom d'icône Wowhead sûr pour construire une URL. */
export const ICON_NAME = /^[a-z0-9_-]{1,80}$/;

/** Icône Wowhead « medium » (36 px). */
export function itemIconUrl(icon: string): string {
  return `https://wow.zamimg.com/images/wow/icons/medium/${icon}.jpg`;
}
