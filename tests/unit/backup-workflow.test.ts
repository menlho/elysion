import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

const workflow = readFileSync(".github/workflows/backup.yml", "utf8");
const restore = readFileSync("scripts/db-restore.sh", "utf8");

describe("sauvegarde nocturne de la base", () => {
  it("tourne chaque nuit et peut être lancée à la main", () => {
    expect(workflow).toMatch(/schedule:\s*\n\s*- cron: "\d+ \d+ \* \* \*"/);
    expect(workflow).toContain("workflow_dispatch:");
  });

  it("ne demande aucun droit d'écriture sur le dépôt", () => {
    expect(workflow).toMatch(/^permissions:\s*\n\s*contents: read\s*$/m);
    expect(workflow).not.toMatch(/: write/);
    expect(workflow).toContain("persist-credentials: false");
  });

  it("utilise un pg_dump de la même version que le serveur", () => {
    expect(workflow).toContain("show server_version_num");
    expect(workflow).toMatch(/PG_IMAGE=postgres:\$major-alpine/);
    expect(workflow).not.toMatch(/postgres:1\d-alpine/);
  });

  it("vérifie le contenu de l'export avant de le garder", () => {
    expect(workflow).toContain("pg_restore --list");
    for (const table of ["user", "raid_event", "signup", "audit_log"]) {
      expect(workflow).toContain(table);
    }
  });

  it("ne publie que le fichier chiffré, gardé 30 jours", () => {
    expect(workflow).toContain("--symmetric --cipher-algo AES256");
    expect(workflow).toMatch(/rm -f "\$dump"/);
    expect(workflow).toMatch(/path: .*\.dump\.gpg\s*$/m);
    expect(workflow).toContain("retention-days: 30");
  });

  it("ne passe jamais la phrase secrète en argument de commande", () => {
    expect(workflow).not.toMatch(/--passphrase[ =]/);
    expect(restore).not.toMatch(/--passphrase[ =]/);
    // Les secrets n'apparaissent que dans le bloc env du job.
    const secretLines = workflow.split("\n").filter((line) => line.includes("secrets."));
    expect(secretLines).toHaveLength(2);
    for (const line of secretLines) expect(line).toMatch(/^\s+BACKUP_[A-Z_]+: \$\{\{ secrets\./);
  });

  it("sait restaurer une sauvegarde chiffrée", () => {
    expect(restore).toContain('"${FILE%.gpg}" != "$FILE"');
    expect(restore).toContain("--decrypt");
  });
});
