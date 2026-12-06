import { itemIconUrl } from "@/lib/resources/quality";

/** Miniature carrée d'un objet ; cadre vide quand l'icône est inconnue. */
export function ResourceIcon({ icon }: { icon: string | null }) {
  if (!icon) {
    return (
      <span aria-hidden="true" className="inline-block size-9 shrink-0 border border-line bg-bg" />
    );
  }
  return (
    // eslint-disable-next-line @next/next/no-img-element
    <img
      src={itemIconUrl(icon)}
      alt=""
      width={36}
      height={36}
      loading="lazy"
      className="size-9 shrink-0 border border-line-strong"
    />
  );
}
