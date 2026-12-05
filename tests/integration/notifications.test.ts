import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import type { Database } from "@/server/db";
import { application, character } from "@/server/db/schema";
import { loadHeaderAccount } from "@/server/header-account";
import { getNotifications } from "@/server/notifications";
import { addToRoster, createUser, startDatabase } from "./helpers";

let db: Database;
let stop: () => Promise<void>;

beforeAll(async () => {
  ({ db, stop } = await startDatabase());
});
afterAll(async () => stop?.());

describe("Notifications de l'en-tête", () => {
  it("n'envoie rien sans notification, ni sous le rang d'officier", async () => {
    expect(await getNotifications(db, "officer")).toEqual([]);
    await createUser(db, "pending");
    expect(await getNotifications(db, "member")).toEqual([]);
    expect(await getNotifications(db, "pending")).toEqual([]);
    expect(await getNotifications(db, null)).toEqual([]);
  });

  it("compte candidatures, comptes à valider et membres sans roster", async () => {
    const applicant = await createUser(db, "pending");
    await db.insert(application).values({
      userId: applicant.id,
      characterName: "Lumen",
      battletag: "Lumen#1234",
      age: 30,
      availability: "Soirs",
      message: "Bonjour",
    });
    const placed = await createUser(db, "member");
    await addToRoster(db, placed.id, 40);
    await createUser(db, "member"); // sans roster

    // Deux comptes en attente (celui du premier test et le candidat), un sans roster.
    expect(await getNotifications(db, "admin")).toEqual([
      { kind: "applications", count: 1, path: "/admin/candidatures" },
      { kind: "accounts", count: 2, path: "/admin/membres" },
      { kind: "rosters", count: 1, path: "/admin/membres" },
    ]);
  });

  it("charge l'avatar du main et le nom à afficher", async () => {
    const officer = await createUser(db, "officer", "discord-syl");
    await addToRoster(db, officer.id, 10);
    await db.insert(character).values({
      userId: officer.id,
      name: "Sylwen",
      classSlug: "priest",
      level: 60,
      role: "heal",
      realm: "Thunderstrike",
      isMain: true,
    });
    const avatar = vi.fn(async () => "https://render.worldofwarcraft.com/eu/syl.jpg");
    const account = await loadHeaderAccount(db, officer, avatar);
    expect(account.displayName).toBe("Sylwen");
    expect(account.avatarUrl).toBe("https://render.worldofwarcraft.com/eu/syl.jpg");
    expect(avatar).toHaveBeenCalledWith(expect.objectContaining({ name: "Sylwen" }));
    expect(account.notifications.map((n) => n.kind)).toContain("applications");
  });

  it("sans main : nom du compte, pas d'avatar ni d'appel à Battle.net", async () => {
    const member = await createUser(db, "member", "discord-new");
    const avatar = vi.fn(async () => "x");
    expect(await loadHeaderAccount(db, member, avatar)).toEqual({
      displayName: "discord-new",
      avatarUrl: null,
      notifications: [],
    });
    expect(avatar).not.toHaveBeenCalled();
  });
});
