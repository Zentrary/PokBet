import { defineConfig } from "vitest/config";
import { fileURLToPath } from "node:url";

export default defineConfig({
  resolve: { alias: { "@": fileURLToPath(new URL("./src", import.meta.url)) } },
  test: {
    include: [
      "tests/lib/**/*.test.ts",
      "tests/ledger/**/*.test.ts",
      "tests/security/**/*.test.ts",
      "tests/candy-wonder/**/*.test.ts",
      "tests/demo-slots/**/*.test.tsx",
      "tests/naga-fortune/**/*.test.ts",
      "tests/naga-fortune/**/*.test.tsx",
      "tests/slots/**/*.test.ts",
      "tests/topup/**/*.test.ts",
      "tests/pgsoft/**/*.test.ts",
    ],
    environment: "node",
    maxWorkers: 1,
    minWorkers: 1,
    testTimeout: 30000,
    coverage: {
      provider: "v8",
      all: true,
      include: ["src/lib/**/*.ts"],
      exclude: ["src/lib/**/*.test.ts"],
      reporter: ["text", "json-summary", "lcov"],
      thresholds: { lines: 80, functions: 80, branches: 70, statements: 80 },
    },
  },
});
