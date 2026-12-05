import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { eq } from "drizzle-orm";
import type { Database } from "@/server/db";
import { account, auditLog, user } from "@/server/db/schema";
import { DomainError } from "@/server/errors";
import { ensureOwnerRank, findOwnerIds } from "@/server/members/owners";
import { moderateUser, setUserRole } from "@/server/members/repository";
import { createUser, startDatabase } from "./helpers";

let db: Database;
let stop: () => Promise<void>;

beforeAll(async () => {
  ({ db, stop } = await startDatabase());
});
afterAll(async () => stop?.());

async function expectDomainError(promise: Promise<unknown>, code: string) {
  await expect(promise).rejects.toSatisfy((e) => e instanceof DomainError && e.code === code);
}

async function linkDiscord(userId: string, discordId: string) {
  await db
    .insert(account)
    .values({ id: randomUUID(), userId, providerId: "discord", accountId: discordId });
}

const DISCORD_IDS = new Set(["1001"]);

describe("compte protégé (ADMIN_DISCORD_IDS)", () => {
  it("retrouve les comptes protégés par leur identifiant Discord uniquement", async () => {
    expect(await findOwnerIds(db, new Set())).toEqual(new Set());
    const owner = await createUser(db, "admin");
    await linkDiscord(owner.id, "1001");
    const other = await createUser(db, "admin");
    await linkDiscord(other.id, "2002");
    // Un identifiant Battle.net identique ne compte pas.
    await db
      .insert(account)
      .values({ id: randomUUID(), userId: other.id, providerId: "battlenet", accountId: "1001" });
    expect(await findOwnerIds(db, DISCORD_IDS)).toEqual(new Set([owner.id]));
  });

  it("ne peut être ni rétrogradé ni sanctionné, même par un autre admin", async () => {
    const owner = await createUser(db, "admin");
    const admin = await createUser(db, "admin");
    const owners = new Set([owner.id]);
    await expectDomainError(setUserRole(db, admin, owner.id, "member", owners), "forbidden");
    await expectDomainError(moderateUser(db, admin, owner.id, "ban", owners), "forbidden");
    await expectDomainError(setUserRole(db, owner, owner.id, "member", owners), "forbidden");
    const [row] = await db.select().from(user).where(eq(user.id, owner.id));
    expect(row).toMatchObject({ role: "admin", status: "active" });
  });

  it("est le seul à nommer ou retirer un admin", async () => {
    const owner = await createUser(db, "admin");
    const admin = await createUser(db, "admin");
    const member = await createUser(db, "member");
    const owners = new Set([owner.id]);
    await expectDomainError(setUserRole(db, admin, member.id, "admin", owners), "forbidden");
    await expectDomainError(setUserRole(db, admin, admin.id, "member", owners), "forbidden");
    await setUserRole(db, owner, member.id, "admin", owners);
    await setUserRole(db, owner, admin.id, "officer", owners);
    const rows = await db.select({ id: user.id, role: user.role }).from(user);
    expect(rows.find((r) => r.id === member.id)?.role).toBe("admin");
    expect(rows.find((r) => r.id === admin.id)?.role).toBe("officer");
  });

  it("retrouve son rang d'admin actif à la connexion, avec une trace d'audit", async () => {
    const owner = await createUser(db, "member");
    await linkDiscord(owner.id, "3003");
    await db.update(user).set({ status: "kicked" }).where(eq(user.id, owner.id));
    const ids = new Set(["3003"]);
    expect(await ensureOwnerRank(db, owner.id, ids)).toBe(true);
    const [row] = await db.select().from(user).where(eq(user.id, owner.id));
    expect(row).toMatchObject({ role: "admin", status: "active" });
    const logs = await db.select().from(auditLog).where(eq(auditLog.targetId, owner.id));
    expect(logs.map((l) => l.action)).toContain("user.restore_owner");
    // Déjà en règle : rien à faire. Compte non protégé : rien non plus.
    expect(await ensureOwnerRank(db, owner.id, ids)).toBe(false);
    const member = await createUser(db, "member");
    expect(await ensureOwnerRank(db, member.id, ids)).toBe(false);
  });
});
