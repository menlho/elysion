/** Avatar générique, dans le style du site (heaume au trait, fond sombre). */
export const DEFAULT_AVATAR = "/avatars/default.svg";

const SIZES = { xs: "size-8", sm: "size-10", lg: "size-21" } as const;
const PIXELS = { xs: 32, sm: 40, lg: 84 } as const;

/** Avatar carré du personnage principal, ou avatar générique. */
export function Avatar({
  src,
  alt,
  size = "sm",
}: {
  src: string | null;
  alt: string;
  size?: keyof typeof SIZES;
}) {
  const px = PIXELS[size];
  return (
    // eslint-disable-next-line @next/next/no-img-element -- image distante ou SVG statique, déjà à la bonne taille
    <img
      src={src ?? DEFAULT_AVATAR}
      alt={alt}
      width={px}
      height={px}
      loading="lazy"
      referrerPolicy="no-referrer"
      className={`${SIZES[size]} shrink-0 border border-line-strong bg-surface`}
    />
  );
}
