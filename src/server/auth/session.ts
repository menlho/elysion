import "server-only";
import { cache } from "react";
import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { eq } from "drizzle-orm";
import { hasRole, isUserRole, type UserRole } from "@/lib/auth/roles";
import type { Locale } from "@/lib/i18n/config";
import { auth } from "@/server/auth";
import { db } from "@/server/db";
import { user as userTable } from "@/server/db/schema";

export type CurrentUser = {
  id: string;
  name: string;
  image: string | null;
  role: UserRole;
  status: "active" | "kicked" | "banned";
};

/**
 * Utilisateur courant, relu en base à chaque requête : un changement de rôle
 * ou un bannissement s'applique immédiatement, sans attendre l'expiration de session.
 */
export const getCurrentUser = cache(async (): Promise<CurrentUser | null> => {
  const session = await auth().api.getSession({ headers: await headers() });
  if (!session) return null;
  const [row] = await db()
    .select({
      id: userTable.id,
      name: userTable.name,
      image: userTable.image,
      role: userTable.role,
      status: userTable.status,
    })
    .from(userTable)
    .where(eq(userTable.id, session.user.id))
    .limit(1);
  // Banni : aucun accès. Exclu : reste connecté comme compte en attente et peut repostuler.
  if (!row || row.status === "banned" || !isUserRole(row.role)) return null;
  return row;
});

/** Pour les pages : redirige vers la connexion ou l'accueil si le rôle manque. */
export async function requirePageRole(lang: Locale, minimum: UserRole): Promise<CurrentUser> {
  const current = await getCurrentUser();
  if (!current) redirect(`/${lang}/connexion`);
  if (!hasRole(current.role, minimum)) redirect(`/${lang}/compte`);
  return current;
}

export class AuthorizationError extends Error {
  constructor() {
    super("Accès refusé");
    this.name = "AuthorizationError";
  }
}

/** Pour les actions serveur : lève une erreur si le rôle manque. */
export async function requireActionRole(minimum: UserRole): Promise<CurrentUser> {
  const current = await getCurrentUser();
  if (!current || !hasRole(current.role, minimum)) throw new AuthorizationError();
  return current;
}
