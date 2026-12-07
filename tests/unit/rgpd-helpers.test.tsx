// @vitest-environment jsdom
import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { RETENTION_MONTHS, retentionCutoff } from "@/lib/account/retention";
import { discordFingerprint, fingerprintWith } from "@/lib/security/fingerprint";
import { DEFAULT_CONTACT_EMAIL, parseContactEmailForm } from "@/lib/settings/schema";
import { WithEmail } from "@/components/with-email";

describe("retentionCutoff", () => {
  it("recule de 12 mois par défaut", () => {
    expect(RETENTION_MONTHS).toBe(12);
    expect(retentionCutoff(new Date("2026-12-07T08:00:00Z")).toISOString()).toBe(
      "2025-12-07T08:00:00.000Z",
    );
    expect(retentionCutoff(new Date("2026-03-15T00:00:00Z"), 3).toISOString()).toBe(
      "2025-12-15T00:00:00.000Z",
    );
  });
});

describe("discordFingerprint", () => {
  it("est stable, dépend du secret et ne contient pas l'identifiant", () => {
    const a = discordFingerprint("123456789012345678", "secret-a");
    expect(a).toMatch(/^[0-9a-f]{64}$/);
    expect(a).not.toContain("123456789012345678");
    expect(discordFingerprint("123456789012345678", "secret-a")).toBe(a);
    expect(discordFingerprint("123456789012345678", "secret-b")).not.toBe(a);
    expect(discordFingerprint("123456789012345679", "secret-a")).not.toBe(a);
    expect(fingerprintWith("secret-a")("123456789012345678")).toBe(a);
  });

  it("refuse un secret vide", () => {
    expect(() => discordFingerprint("1", "")).toThrow();
  });
});

describe("parseContactEmailForm", () => {
  function form(email?: string) {
    const data = new FormData();
    if (email !== undefined) data.set("email", email);
    return data;
  }

  it("normalise une adresse valide", () => {
    const parsed = parseContactEmailForm(form("  Contact@Elysion.FR "));
    expect(parsed.success && parsed.data.email).toBe("contact@elysion.fr");
    expect(DEFAULT_CONTACT_EMAIL).toBe("elysion@gmail.com");
  });

  it("refuse une adresse absente, invalide ou trop longue", () => {
    expect(parseContactEmailForm(form()).success).toBe(false);
    expect(parseContactEmailForm(form("pas-un-mail")).success).toBe(false);
    expect(parseContactEmailForm(form(`${"a".repeat(250)}@x.fr`)).success).toBe(false);
  });
});

describe("WithEmail", () => {
  it("remplace chaque {email} par un lien mailto", () => {
    render(
      <p data-testid="t">
        <WithEmail text="Écris à {email} ou {email}." email="a@b.fr" />
      </p>,
    );
    expect(screen.getByTestId("t")).toHaveTextContent("Écris à a@b.fr ou a@b.fr.");
    const links = screen.getAllByRole("link", { name: "a@b.fr" });
    expect(links).toHaveLength(2);
    expect(links[0]).toHaveAttribute("href", "mailto:a@b.fr");
  });

  it("laisse un texte sans adresse intact", () => {
    render(
      <p data-testid="t">
        <WithEmail text="Rien" email="a@b.fr" />
      </p>,
    );
    expect(screen.getByTestId("t")).toHaveTextContent("Rien");
    expect(screen.queryByRole("link")).toBeNull();
  });
});
