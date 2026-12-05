import { describe, expect, it } from "vitest";
import {
  canAssignRole,
  canModerate,
  hasRole,
  isUserRole,
  moderationActionsFor,
  USER_ROLES,
} from "@/lib/auth/roles";

describe("hasRole", () => {
  it("respecte la hiérarchie admin > officier > membre > en attente", () => {
    expect(hasRole("admin", "officer")).toBe(true);
    expect(hasRole("officer", "member")).toBe(true);
    expect(hasRole("member", "officer")).toBe(false);
    expect(hasRole("pending", "member")).toBe(false);
    expect(hasRole(null, "pending")).toBe(false);
    expect(hasRole(undefined, "pending")).toBe(false);
  });

  it("isUserRole refuse toute valeur inconnue", () => {
    expect(USER_ROLES.every(isUserRole)).toBe(true);
    expect(isUserRole("superadmin")).toBe(false);
    expect(isUserRole(1)).toBe(false);
  });
});

describe("canAssignRole", () => {
  const base = { actorId: "a", targetId: "t" };

  it("un admin attribue tous les rôles aux autres", () => {
    for (const newRole of USER_ROLES) {
      expect(canAssignRole({ ...base, actorRole: "admin", targetRole: "member", newRole })).toBe(
        true,
      );
    }
  });

  it("personne ne modifie son propre rôle", () => {
    expect(
      canAssignRole({
        actorId: "a",
        targetId: "a",
        actorRole: "admin",
        targetRole: "admin",
        newRole: "member",
      }),
    ).toBe(false);
  });

  it("un officier ne fait que valider ou remettre en attente", () => {
    expect(
      canAssignRole({ ...base, actorRole: "officer", targetRole: "pending", newRole: "member" }),
    ).toBe(true);
    expect(
      canAssignRole({ ...base, actorRole: "officer", targetRole: "member", newRole: "pending" }),
    ).toBe(true);
    expect(
      canAssignRole({ ...base, actorRole: "officer", targetRole: "member", newRole: "officer" }),
    ).toBe(false);
    expect(
      canAssignRole({ ...base, actorRole: "officer", targetRole: "officer", newRole: "member" }),
    ).toBe(false);
    expect(
      canAssignRole({ ...base, actorRole: "officer", targetRole: "admin", newRole: "pending" }),
    ).toBe(false);
  });

  it("un membre ou un compte en attente n'attribue rien", () => {
    for (const actorRole of ["member", "pending"] as const) {
      expect(canAssignRole({ ...base, actorRole, targetRole: "pending", newRole: "member" })).toBe(
        false,
      );
    }
  });
});

describe("canModerate", () => {
  const base = { actorId: "a", targetId: "b" };

  it("personne ne se sanctionne soi-même ni ne sanctionne un admin", () => {
    expect(
      canModerate({ actorId: "a", targetId: "a", actorRole: "admin", targetRole: "member" }),
    ).toBe(false);
    expect(canModerate({ ...base, actorRole: "admin", targetRole: "admin" })).toBe(false);
  });

  it("un admin sanctionne officiers, membres et comptes en attente", () => {
    for (const targetRole of ["officer", "member", "pending"] as const) {
      expect(canModerate({ ...base, actorRole: "admin", targetRole })).toBe(true);
    }
  });

  it("un officier ne sanctionne que membres et comptes en attente", () => {
    expect(canModerate({ ...base, actorRole: "officer", targetRole: "member" })).toBe(true);
    expect(canModerate({ ...base, actorRole: "officer", targetRole: "pending" })).toBe(true);
    expect(canModerate({ ...base, actorRole: "officer", targetRole: "officer" })).toBe(false);
  });

  it("un membre ou un compte en attente ne sanctionne personne", () => {
    for (const actorRole of ["member", "pending"] as const) {
      expect(canModerate({ ...base, actorRole, targetRole: "pending" })).toBe(false);
    }
  });
});

describe("moderationActionsFor", () => {
  it("propose les actions cohérentes avec l'état du joueur", () => {
    expect(moderationActionsFor("active")).toEqual(["kick", "ban"]);
    expect(moderationActionsFor("kicked")).toEqual(["ban", "reinstate"]);
    expect(moderationActionsFor("banned")).toEqual(["reinstate"]);
  });
});
