import { describe, expect, it } from "vitest";
import { canAssignRole, hasRole, isUserRole, USER_ROLES } from "@/lib/auth/roles";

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
