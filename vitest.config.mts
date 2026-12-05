import { defineConfig } from "vitest/config";
import react from "@vitejs/plugin-react";
import { fileURLToPath } from "node:url";

export default defineConfig({
  plugins: [react()],
  resolve: {
    alias: {
      "@": fileURLToPath(new URL("./src", import.meta.url)),
      "server-only": fileURLToPath(new URL("./tests/stubs/server-only.ts", import.meta.url)),
    },
  },
  test: {
    include: ["tests/unit/**/*.test.{ts,tsx}"],
    environment: "node",
    setupFiles: ["./tests/setup.ts"],
    coverage: {
      provider: "v8",
      include: [
        "src/lib/**",
        "src/components/**",
        "src/server/raids/rules.ts",
        "src/server/view-as/token.ts",
        "src/server/integrations/**",
        "src/proxy.ts",
        "src/env.ts",
      ],
      // La couche base de données est couverte par les tests d'intégration (vrai PostgreSQL).
      exclude: [
        "src/server/db/**",
        "src/lib/auth-client.ts",
        "src/components/auth-buttons.tsx",
        "src/components/page-shell.tsx",
      ],
      thresholds: { lines: 80, functions: 80, branches: 75, statements: 80 },
    },
  },
});
