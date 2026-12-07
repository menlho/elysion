import { z } from "zod";

/** E-mail de contact affiché tant que le compte protégé n'en a pas choisi un autre. */
export const DEFAULT_CONTACT_EMAIL = "elysion@gmail.com";

export const contactEmailSchema = z.email().max(254);

/** E-mail de contact venu du formulaire des paramètres (espaces retirés, minuscules). */
export function parseContactEmailForm(formData: FormData) {
  return z
    .object({ email: z.string().trim().toLowerCase().pipe(contactEmailSchema) })
    .safeParse({ email: formData.get("email") ?? "" });
}
