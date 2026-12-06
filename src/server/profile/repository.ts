import { and, eq, inArray } from "drizzle-orm";
import type { UserRole } from "@/lib/auth/roles";
import type { RaidSize } from "@/lib/game/raids";
import { sortProfessions, type ProfessionEntry } from "@/lib/game/professions";
import type { Database } from "@/server/db";
import { character, user } from "@/server/db/schema";
import type { CharacterProfile } from "@/server/integrations/character-profile";
import { listProfessions } from "@/server/professions/repository";
import { getUserRosters } from "@/server/rosters/repository";

export type ProfileMain = {
  name: string;
  surname: string | null;
  classSlug: string;
  level: number;
  realm: string | null;
  /** Identifiant Battle.net du personnage : sert à retrouver son portrait. */
  bnetId: string | null;
};

export type Profile = {
  id: string;
  /** Pseudo Discord : réservé aux membres de la guilde. */
  name: string;
  role: UserRole;
  main: ProfileMain | null;
  rosters: RaidSize[];
  avatarUrl: string | null;
  professions: ProfessionEntry[];
  /** Vrai si les métiers viennent de Battle.net (pas de saisie manuelle). */
  autoProfessions: boolean;
  /** Métiers saisis par le joueur, pour préremplir le formulaire. */
  manualProfessions: ProfessionEntry[];
};

/** Lecture de l'armurerie (injectée : Battle.net réel ou simulé en test). */
export type ArmoryLookup = (main: ProfileMain) => Promise<CharacterProfile>;

/** Membre actif de la guilde (membre et au-delà), ou null : les candidats n'ont pas de profil public. */
export async function findGuildMember(database: Database, id: string) {
  const [row] = await database
    .select({ id: user.id, name: user.name, role: user.role })
    .from(user)
    .where(
      and(
        eq(user.id, id),
        eq(user.status, "active"),
        inArray(user.role, ["member", "officer", "admin"]),
      ),
    )
    .limit(1);
  return row ?? null;
}

/** Personnage principal d'un joueur, ou null. */
export async function findMain(database: Database, userId: string): Promise<ProfileMain | null> {
  const [main] = await database
    .select({
      name: character.name,
      surname: character.surname,
      classSlug: character.classSlug,
      level: character.level,
      realm: character.realm,
      bnetId: character.bnetId,
    })
    .from(character)
    .where(and(eq(character.userId, userId), eq(character.isMain, true)))
    .limit(1);
  return main ?? null;
}

/** Profil complet d'un joueur : main, rosters, avatar et métiers. */
export async function loadProfile(
  database: Database,
  owner: { id: string; name: string; role: UserRole },
  armory: ArmoryLookup,
): Promise<Profile> {
  const [main, rosters, manualProfessions] = await Promise.all([
    findMain(database, owner.id),
    getUserRosters(database, owner.id),
    listProfessions(database, owner.id),
  ]);
  const fetched = main ? await armory(main) : { avatarUrl: null, professions: null };
  return {
    id: owner.id,
    name: owner.name,
    role: owner.role,
    main,
    rosters,
    avatarUrl: fetched.avatarUrl,
    professions: sortProfessions(fetched.professions ?? manualProfessions),
    autoProfessions: fetched.professions !== null,
    manualProfessions,
  };
}
