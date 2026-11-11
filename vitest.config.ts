import { fileURLToPath } from "node:url";
import { defineConfig } from "vitest/config";

// Unit tests are for pure logic only (section 17): scoring, subscription dates,
// validation, signatures, device tokens, timers.
export default defineConfig({
  resolve: {
    alias: { "@": fileURLToPath(new URL("./src", import.meta.url)) },
  },
  test: {
    environment: "node",
    // The browser suite's pure helpers (e2e/helpers) are tested here too; the specs
    // (*.spec.ts) are Playwright's.
    include: ["src/**/*.test.ts", "e2e/helpers/**/*.test.ts"],
  },
});
