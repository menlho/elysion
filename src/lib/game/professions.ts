import { z } from "zod";

/** Métiers de WoW Classic : deux métiers principaux au plus, plus les secondaires. */
export type ProfessionKind = "primary" | "secondary";

export type Profession = {
  slug: string;
  /** Identifiant Blizzard du métier (API profil). */
  id: number;
  kind: ProfessionKind;
  name: { fr: string; en: string };
};

export const PROFESSIONS: readonly Profession[] = [
  { slug: "alchemy", id: 171, kind: "primary", name: { fr: "Alchimie", en: "Alchemy" } },
  {
    slug: "blacksmithing",
    id: 164,
    kind: "primary",
    name: { fr: "Forge", en: "Blacksmithing" },
  },
  { slug: "enchanting", id: 333, kind: "primary", name: { fr: "Enchantement", en: "Enchanting" } },
  { slug: "engineering", id: 202, kind: "primary", name: { fr: "Ingénierie", en: "Engineering" } },
  { slug: "herbalism", id: 182, kind: "primary", name: { fr: "Herboristerie", en: "Herbalism" } },
  {
    slug: "leatherworking",
    id: 165,
    kind: "primary",
    name: { fr: "Travail du cuir", en: "Leatherworking" },
  },
  { slug: "mining", id: 186, kind: "primary", name: { fr: "Minage", en: "Mining" } },
  { slug: "skinning", id: 393, kind: "primary", name: { fr: "Dépeçage", en: "Skinning" } },
  { slug: "tailoring", id: 197, kind: "primary", name: { fr: "Couture", en: "Tailoring" } },
  { slug: "cooking", id: 185, kind: "secondary", name: { fr: "Cuisine", en: "Cooking" } },
  { slug: "fishing", id: 356, kind: "secondary", name: { fr: "Pêche", en: "Fishing" } },
  { slug: "first-aid", id: 129, kind: "secondary", name: { fr: "Secourisme", en: "First Aid" } },
];

export const MAX_PRIMARY = 2;
export const MAX_SKILL = 300;

export function professionBySlug(slug: string): Profession | undefined {
  return PROFESSIONS.find((p) => p.slug === slug);
}

export function professionById(id: number): Profession | undefined {
  return PROFESSIONS.find((p) => p.id === id);
}

export type ProfessionEntry = { slug: string; skill: number | null };

const SLUGS = PROFESSIONS.map((p) => p.slug) as [string, ...string[]];

/** Saisie du joueur : métiers connus, sans doublon, au plus deux principaux, niveau 1 à 300. */
export const professionsSchema = z
  .array(
    z.object({
      slug: z.enum(SLUGS),
      skill: z.union([
        z.literal("").transform(() => null),
        z
          .string()
          .regex(/^\d{1,3}$/)
          .transform(Number)
          .pipe(z.number().int().min(1).max(MAX_SKILL)),
      ]),
    }),
  )
  .max(PROFESSIONS.length)
  .refine((list) => new Set(list.map((p) => p.slug)).size === list.length, "duplicate")
  .refine(
    (list) =>
      list.filter((p) => professionBySlug(p.slug)?.kind === "primary").length <= MAX_PRIMARY,
    "too_many_primary",
  );

/** Lit les champs `profession` (cases) et `skill-<slug>` d'un formulaire. */
export function parseProfessionsForm(formData: FormData) {
  const slugs = formData.getAll("profession").map(String);
  return professionsSchema.safeParse(
    slugs.map((slug) => ({ slug, skill: String(formData.get(`skill-${slug}`) ?? "") })),
  );
}

/** Principaux d'abord, puis ordre du référentiel. */
export function sortProfessions<T extends { slug: string }>(list: readonly T[]): T[] {
  const order = (slug: string) => PROFESSIONS.findIndex((p) => p.slug === slug);
  return [...list].sort((a, b) => order(a.slug) - order(b.slug));
}
