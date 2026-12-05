import type { UserRole } from "@/lib/auth/roles";
import type { Database } from "@/server/db";
import { getNotifications, type HeaderNotification } from "@/server/notifications";
import { findMain, type ProfileMain } from "@/server/profile/repository";

export type HeaderAccount = {
  /** Nom affiché sur l'avatar : le main, sinon le compte. */
  displayName: string;
  avatarUrl: string | null;
  notifications: HeaderNotification[];
};

/** Lecture de l'avatar du main (injectée : Battle.net réel ou simulé en test). */
export type AvatarLookup = (main: ProfileMain) => Promise<string | null>;

/** Données de l'en-tête d'un joueur connecté : avatar du main et notifications selon le rang. */
export async function loadHeaderAccount(
  database: Database,
  owner: { id: string; name: string; role: UserRole },
  avatar: AvatarLookup,
): Promise<HeaderAccount> {
  const [main, notifications] = await Promise.all([
    findMain(database, owner.id),
    getNotifications(database, owner.role),
  ]);
  return {
    displayName: main?.name ?? owner.name,
    avatarUrl: main ? await avatar(main) : null,
    notifications,
  };
}
