/**
 * Données factices pour le développement local et les tests e2e.
 * Ne jamais utiliser en production (voir les garde-fous de scripts/seed.ts).
 */
import { randomBytes, randomUUID, createHmac } from "node:crypto";
import { eq } from "drizzle-orm";
import type { Database } from "@/server/db/client";
import { character, raidEvent, rosterMember, session, signup, user } from "@/server/db/schema";
import type { UserRole } from "@/lib/auth/roles";

export const SESSION_COOKIE = "better-auth.session_token";

/** Reproduit la signature de cookie de Better Auth (HMAC-SHA256, base64). */
export function signSessionToken(token: string, secret: string): string {
  const signature = createHmac("sha256", secret).update(token).digest("base64");
  return encodeURIComponent(`${token}.${signature}`);
}

export async function createSeedUser(
  db: Database,
  { role, name, id = `seed-${role}` }: { role: UserRole; name: string; id?: string },
) {
  await db
    .insert(user)
    .values({ id, name, email: `${id}@seed.invalid`, role })
    .onConflictDoUpdate({ target: user.id, set: { name, role, status: "active" } });
  return { id, role, name };
}

export async function createSessionCookie(db: Database, userId: string, secret: string) {
  const token = randomBytes(24).toString("base64url");
  await db.insert(session).values({
    id: randomUUID(),
    token,
    userId,
    expiresAt: new Date(Date.now() + 7 * 24 * 3600 * 1000),
  });
  return signSessionToken(token, secret);
}

const SEED_CHARACTERS: Record<
  string,
  { name: string; classSlug: string; role: "tank" | "heal" | "dps" }
> = {
  "seed-admin": { name: "Aldren", classSlug: "warrior", role: "tank" },
  "seed-officer": { name: "Sylwen", classSlug: "priest", role: "heal" },
  "seed-member": { name: "Korvash", classSlug: "mage", role: "dps" },
};

export async function seedDemoData(db: Database) {
  const users = [
    await createSeedUser(db, { role: "admin", name: "Admin Test" }),
    await createSeedUser(db, { role: "officer", name: "Officier Test" }),
    await createSeedUser(db, { role: "member", name: "Membre Test" }),
    await createSeedUser(db, { role: "pending", name: "Recrue Test" }),
    await createSeedUser(db, { role: "pending", name: "Candidat Test", id: "seed-applicant" }),
    // Compte validé par un officier dans l'e2e, distinct de « Recrue Test » qui doit rester en attente.
    await createSeedUser(db, { role: "pending", name: "Nouvelle Recrue", id: "seed-newcomer" }),
    await createSeedUser(db, { role: "member", name: "Fauteur Test", id: "seed-troublemaker" }),
    // Supprime son propre compte dans l'e2e : à ne réutiliser nulle part ailleurs.
    await createSeedUser(db, { role: "pending", name: "Partant Test", id: "seed-leaver" }),
  ];

  for (const [userId, c] of Object.entries(SEED_CHARACTERS)) {
    await db.delete(character).where(eq(character.userId, userId));
    await db.insert(character).values({
      userId,
      bnetId: `seed-${userId}`,
      name: c.name,
      classSlug: c.classSlug,
      level: 60,
      role: c.role,
      isMain: true,
      bnetVerified: true,
    });
  }

  // Rosters : tout le monde au 40 (Onyxia) ; l'officier aussi au 10.
  await db
    .insert(rosterMember)
    .values([
      { userId: "seed-admin", size: 40 },
      { userId: "seed-officer", size: 40 },
      { userId: "seed-officer", size: 10 },
      { userId: "seed-member", size: 40 },
      { userId: "seed-troublemaker", size: 40 },
    ])
    .onConflictDoNothing();

  const inTwoDays = new Date(Date.now() + 2 * 24 * 3600 * 1000);
  inTwoDays.setUTCHours(19, 0, 0, 0);
  const [raid] = await db
    .insert(raidEvent)
    .values({
      instanceSlug: "onyxias-lair",
      startsAt: inTwoDays,
      needTank: 2,
      needHeal: 8,
      needDps: 30,
      notes: "Raid de démonstration",
      createdBy: "seed-officer",
    })
    .returning();

  const [officerChar] = await db
    .select()
    .from(character)
    .where(eq(character.userId, "seed-officer"));
  await db.insert(signup).values({
    eventId: raid.id,
    userId: "seed-officer",
    characterId: officerChar.id,
    status: "present",
  });

  // Raid joué il y a trois jours : il a quitté le calendrier et attend son bilan.
  const threeDaysAgo = new Date(Date.now() - 3 * 24 * 3600 * 1000);
  threeDaysAgo.setUTCHours(19, 0, 0, 0);
  const [pastRaid] = await db
    .insert(raidEvent)
    .values({ instanceSlug: "hyjal-summit", startsAt: threeDaysAgo, createdBy: "seed-officer" })
    .returning();
  await db.insert(signup).values({
    eventId: pastRaid.id,
    userId: "seed-officer",
    characterId: officerChar.id,
    status: "present",
  });

  return { users, raid };
}
