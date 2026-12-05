import "server-only";
import { cache } from "react";
import { cookies, headers } from "next/headers";
import { redirect } from "next/navigation";
import { eq } from "drizzle-orm";
import { hasRole, isUserRole, type UserRole } from "@/lib/auth/roles";
import type { Locale } from "@/lib/i18n/config";
import { serverEnv } from "@/env";
import { auth } from "@/server/auth";
import { db } from "@/server/db";
import { user as userTable } from "@/server/db/schema";
import { readViewAsToken, VIEW_AS_COOKIE, VISITOR_TARGET } from "@/server/view-as/token";

export type CurrentUser = {
  id: string;
  name: string;
  image: string | null;
  role: UserRole;
  status: "active" | "kicked" | "banned";
  isTest: boolean;
};

/** Aperçu en cours : l'admin réel et ce qu'il regarde. */
export type ViewAs = {
  admin: CurrentUser;
  /** null : aperçu visiteur. */
  target: CurrentUser | null;
  /** Vrai pour un vrai joueur : aucune action possible. Faux pour un compte de test piloté. */
  readOnly: boolean;
};

async function loadUser(id: string): Promise<CurrentUser | null> {
  const [row] = await db()
    .select({
      id: userTable.id,
      name: userTable.name,
      image: userTable.image,
      role: userTable.role,
      status: userTable.status,
      isTest: userTable.isTest,
    })
    .from(userTable)
    .where(eq(userTable.id, id))
    .limit(1);
  // Banni : aucun accès. Exclu : reste connecté comme compte en attente et peut repostuler.
  if (!row || row.status === "banned" || !isUserRole(row.role)) return null;
  return row;
}

/**
 * Utilisateur réellement connecté, relu en base à chaque requête : un changement de rôle
 * ou un bannissement s'applique immédiatement, sans attendre l'expiration de session.
 */
export const getSessionUser = cache(async (): Promise<CurrentUser | null> => {
  const session = await auth().api.getSession({ headers: await headers() });
  if (!session) return null;
  return loadUser(session.user.id);
});

/** Aperçu actif, seulement pour un admin réel dont le cookie signé correspond. */
export const getViewAs = cache(async (): Promise<ViewAs | null> => {
  const secret = serverEnv().BETTER_AUTH_SECRET;
  if (!secret) return null;
  const token = (await cookies()).get(VIEW_AS_COOKIE)?.value;
  const payload = readViewAsToken(token, secret);
  if (!payload) return null;
  const admin = await getSessionUser();
  if (!admin || admin.role !== "admin" || admin.id !== payload.admin) return null;
  if (payload.target === VISITOR_TARGET) return { admin, target: null, readOnly: true };
  if (payload.target === admin.id) return null;
  const target = await loadUser(payload.target);
  if (!target) return null;
  return { admin, target, readOnly: !target.isTest };
});

/** Utilisateur tel que le site doit le traiter : le joueur affiché pendant un aperçu. */
export const getCurrentUser = cache(async (): Promise<CurrentUser | null> => {
  const viewAs = await getViewAs();
  if (viewAs) return viewAs.target;
  return getSessionUser();
});

/** Pour les pages : redirige vers la connexion ou l'accueil si le rôle manque. */
export async function requirePageRole(lang: Locale, minimum: UserRole): Promise<CurrentUser> {
  const current = await getCurrentUser();
  if (!current) redirect(`/${lang}/connexion`);
  if (!hasRole(current.role, minimum)) redirect(`/${lang}/compte`);
  return current;
}

/** Pour les pages d'aperçu : toujours l'admin réel, même pendant un aperçu. */
export async function requireRealAdminPage(lang: Locale): Promise<CurrentUser> {
  const current = await getSessionUser();
  if (!current) redirect(`/${lang}/connexion`);
  if (current.role !== "admin") redirect(`/${lang}/compte`);
  return current;
}

export class AuthorizationError extends Error {
  constructor() {
    super("Accès refusé");
    this.name = "AuthorizationError";
  }
}

/**
 * Pour les actions serveur : lève une erreur si le rôle manque.
 * Pendant l'aperçu d'un vrai joueur, toute action est refusée (lecture seule) ;
 * un compte de test piloté agit en son propre nom.
 */
export async function requireActionRole(minimum: UserRole): Promise<CurrentUser> {
  const viewAs = await getViewAs();
  if (viewAs?.readOnly) throw new AuthorizationError();
  const current = viewAs ? viewAs.target : await getSessionUser();
  if (!current || !hasRole(current.role, minimum)) throw new AuthorizationError();
  return current;
}

/** Pour les actions d'aperçu : l'admin réel, jamais le compte affiché. */
export async function requireRealAdminAction(): Promise<CurrentUser> {
  const current = await getSessionUser();
  if (!current || current.role !== "admin") throw new AuthorizationError();
  return current;
}
