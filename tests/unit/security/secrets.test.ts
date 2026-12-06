import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

/**
 * Garde-fou local, complété en CI par gitleaks sur tout l'historique :
 * aucun fichier suivi par git ne contient de secret ni de fichier d'environnement réel.
 */
function trackedFiles(): string[] {
  return execFileSync("git", ["ls-files", "-z"], { encoding: "utf8" }).split("\0").filter(Boolean);
}

const files = trackedFiles();

/** Motifs de secrets connus des services utilisés par le projet (et quelques classiques). */
const SECRET_PATTERNS: [string, RegExp][] = [
  ["jeton de bot Discord", /\b[MNO][A-Za-z\d_-]{23,27}\.[A-Za-z\d_-]{6}\.[A-Za-z\d_-]{27,40}\b/],
  [
    "webhook Discord",
    /(?:^|[^\w.-])https:\/\/(?:ptb\.|canary\.)?discord(?:app)?\.com\/api\/webhooks\/\d+\/[\w-]{20,}/m,
  ],
  ["jeton GitHub", /\b(?:ghp|gho|ghu|ghs|ghr)_[A-Za-z0-9]{36}\b|\bgithub_pat_[A-Za-z0-9_]{40,}/],
  ["clé AWS", /\bAKIA[0-9A-Z]{16}\b/],
  ["clé privée", /-----BEGIN (?:RSA |EC |OPENSSH |DSA )?PRIVATE KEY-----/],
  ["jeton Vercel", /\bvercel_[A-Za-z0-9]{24,}\b/i],
  ["clé Anthropic / OpenAI", /\bsk-(?:ant-)?[A-Za-z0-9_-]{32,}\b/],
  [
    "URL PostgreSQL hébergée avec mot de passe",
    /postgres(?:ql)?:\/\/[^\s:@/]+:[^\s@]{12,}@(?!localhost|db[:/]|127\.0\.0\.1)[^\s/]+/,
  ],
];

/** Clés qui ne doivent jamais avoir de valeur dans un fichier suivi. */
const SECRET_KEYS = [
  "BETTER_AUTH_SECRET",
  "DISCORD_CLIENT_SECRET",
  "BATTLENET_CLIENT_SECRET",
  "POSTGRES_PASSWORD",
];

const BINARY = /\.(png|jpe?g|gif|webp|ico|woff2?|ttf|otf|pdf|zip|gz)$/i;

describe("dépôt git : aucun secret commité", () => {
  it("ne suit aucun fichier d'environnement autre que les modèles", () => {
    const envFiles = files.filter((f) => /(^|\/)\.env(\.|$)/.test(f));
    expect(envFiles.sort()).toEqual([".env.example", "deploy/.env.example"]);
  });

  it("ne suit aucune clé, certificat ni sauvegarde de base", () => {
    const risky = files.filter((f) =>
      /\.(pem|key|p12|pfx|dump|sqlite|db)$|(^|\/)(id_rsa|id_ed25519)|(^|\/)backups\//i.test(f),
    );
    expect(risky).toEqual([]);
  });

  it("laisse vides les secrets des modèles .env.example", () => {
    for (const file of [".env.example", "deploy/.env.example"]) {
      const lines = readFileSync(file, "utf8").split("\n");
      for (const key of [
        ...SECRET_KEYS,
        "DISCORD_CLIENT_ID",
        "BATTLENET_CLIENT_ID",
        "ADMIN_DISCORD_IDS",
      ]) {
        const line = lines.find((l) => l.startsWith(`${key}=`));
        if (line) expect(line, `${file} : ${key}`).toBe(`${key}=`);
      }
    }
  });

  it("ne contient aucun secret reconnaissable dans les fichiers suivis", () => {
    const findings: string[] = [];
    for (const file of files) {
      if (BINARY.test(file) || file === "pnpm-lock.yaml") continue;
      const text = readFileSync(file, "utf8");
      if (text.length > 2_000_000) continue;
      for (const [label, pattern] of SECRET_PATTERNS) {
        if (pattern.test(text)) findings.push(`${file} : ${label}`);
      }
    }
    expect(findings).toEqual([]);
  });

  it("n'affecte jamais en dur une vraie valeur aux clés secrètes", () => {
    // Seules exceptions : renvois vers une variable, gabarits de documentation, schéma Zod,
    // mot de passe de la base locale (jamais exposée hors de 127.0.0.1) et secret factice de CI.
    const allowed =
      /^(|\$.*|<.*|\.\*.*|optional,?|process\.env.*|env\..*|elysion|ci-only-secret-not-used-anywhere-else-0123)$/;
    const findings: string[] = [];
    for (const file of files) {
      if (BINARY.test(file) || file.startsWith("tests/")) continue;
      const text = readFileSync(file, "utf8");
      for (const key of SECRET_KEYS) {
        const re = new RegExp(`\\b${key}\\s*[:=]\\s*["']?([^"'\\s#]*)`, "g");
        for (const match of text.matchAll(re)) {
          const value = match[1] ?? "";
          if (!allowed.test(value)) {
            findings.push(`${file} : ${key}=${value.slice(0, 4)}…`);
          }
        }
      }
    }
    expect(findings).toEqual([]);
  });

  it("ignore les fichiers d'environnement dans git et dans l'image Docker", () => {
    const gitignore = readFileSync(".gitignore", "utf8");
    expect(gitignore).toMatch(/^\.env\*$/m);
    expect(gitignore).toMatch(/^\*\.pem$/m);
    expect(gitignore).toMatch(/^\/backups$/m);
    const dockerignore = readFileSync(".dockerignore", "utf8");
    expect(dockerignore).toMatch(/^\*\*\/\.env\*$/m);
    expect(dockerignore).toMatch(/^backups$/m);
  });

  it("ne publie aucune variable secrète côté navigateur", () => {
    const publicSecrets: string[] = [];
    for (const file of files.filter((f) => /^src\/.*\.(ts|tsx)$/.test(f))) {
      const text = readFileSync(file, "utf8");
      if (/NEXT_PUBLIC_[A-Z_]*(SECRET|TOKEN|PASSWORD|KEY)/.test(text)) publicSecrets.push(file);
      if (/^["']use client["']/.test(text) && /serverEnv\(|process\.env\.(?!NODE_ENV)/.test(text)) {
        publicSecrets.push(file);
      }
    }
    expect(publicSecrets).toEqual([]);
  });

  it("garde le module d'environnement hors du navigateur", () => {
    expect(readFileSync("src/env.ts", "utf8")).toMatch(/^import "server-only";/);
    expect(readFileSync("src/server/auth/index.ts", "utf8")).toMatch(/^import "server-only";/);
  });
});
