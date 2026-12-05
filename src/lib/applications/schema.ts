import { z } from "zod";

export const APPLICATION_STATUSES = ["pending", "accepted", "rejected"] as const;
export type ApplicationStatus = (typeof APPLICATION_STATUSES)[number];

export const APPLICATION_LIMITS = {
  ageMin: 13,
  ageMax: 99,
  availabilityMax: 500,
  messageMax: 2000,
} as const;

/** Prénom ou nom de famille en jeu : lettres uniquement (accents compris), 2 à 12 caractères. */
const NAME_PART = /^\p{L}{2,12}$/u;
/** Nom en jeu complet : un prénom, puis un nom de famille facultatif. */
export const CHARACTER_NAME = /^\p{L}{2,12}(?: \p{L}{2,12})?$/u;
/** BattleTag : 3 à 12 lettres ou chiffres, puis # et 4 à 6 chiffres. */
const BATTLETAG = /^[\p{L}\p{N}]{3,12}#\d{4,6}$/u;

/** Retire les caractères de contrôle (sauf retours à la ligne) et les espaces superflus. */
function clean(value: string): string {
  return value.replace(/[\u0000-\u0009\u000B-\u001F\u007F]/g, "").trim();
}

const text = (max: number) => z.string().transform(clean).pipe(z.string().min(1).max(max));

const namePart = z
  .string()
  .transform((v) => v.trim())
  .pipe(z.string().regex(NAME_PART));

/** Assemble « Prénom Nom » ; le nom de famille peut rester vide. */
export const characterNameSchema = z
  .object({
    firstName: namePart,
    lastName: z
      .string()
      .transform((v) => v.trim())
      .pipe(z.union([z.literal(""), z.string().regex(NAME_PART)])),
  })
  .transform(({ firstName, lastName }) => (lastName ? `${firstName} ${lastName}` : firstName))
  .pipe(z.string().regex(CHARACTER_NAME));

export const applicationInputSchema = z.object({
  characterName: characterNameSchema,
  battletag: z
    .string()
    .transform((v) => v.replace(/\s+/g, ""))
    .pipe(z.string().regex(BATTLETAG)),
  age: z.coerce.number().int().min(APPLICATION_LIMITS.ageMin).max(APPLICATION_LIMITS.ageMax),
  availability: text(APPLICATION_LIMITS.availabilityMax),
  message: text(APPLICATION_LIMITS.messageMax),
});

export type ApplicationInput = z.infer<typeof applicationInputSchema>;

/** Lit et valide un formulaire de candidature ; null si la saisie est invalide. */
export function parseApplicationForm(formData: FormData): ApplicationInput | null {
  const field = (name: string) => {
    const value = formData.get(name);
    return typeof value === "string" ? value : "";
  };
  const parsed = applicationInputSchema.safeParse({
    characterName: { firstName: field("firstName"), lastName: field("lastName") },
    battletag: field("battletag"),
    age: field("age"),
    availability: field("availability"),
    message: field("message"),
  });
  return parsed.success ? parsed.data : null;
}
