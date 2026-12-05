import { itemIconUrl } from "@/lib/resources/quality";

/**
 * Miniature carrée d'un objet ; cadre vide quand l'icône est inconnue.
 * Avec `href` (lien Wowhead), la miniature devient elle aussi un lien d'infobulle :
 * le survol (ou le toucher sur mobile) affiche la même infobulle que le nom de l'objet.
 * Ce lien est un doublon du nom : masqué aux lecteurs d'écran et hors de l'ordre de tabulation.
 */
export function ResourceIcon({ icon, href }: { icon: string | null; href?: string | null }) {
  const image = icon ? (
    // eslint-disable-next-line @next/next/no-img-element
    <img
      src={itemIconUrl(icon)}
      alt=""
      width={36}
      height={36}
      loading="lazy"
      className="block size-9 border border-line-strong"
    />
  ) : (
    <span aria-hidden="true" className="block size-9 border border-line bg-bg" />
  );
  if (!href) return <span className="inline-block shrink-0">{image}</span>;
  return (
    <a
      href={href}
      target="_blank"
      rel="noopener noreferrer"
      data-item-tooltip
      data-wh-rename-link="false"
      aria-hidden="true"
      tabIndex={-1}
      className="inline-block shrink-0"
    >
      {image}
    </a>
  );
}
