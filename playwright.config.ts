import { defineConfig, devices } from "@playwright/test";
import { loadEnv } from "./e2e/helpers/env";

// The browser suite (W3-07). It runs by hand against the DEVELOPMENT Supabase project,
// never in CI and never against production: it creates and deletes real users with the
// secret key. See README, "Browser tests".
//
// The values come from .env.local (loaded here, never printed), so the workers inherit
// them. Next loads the same file itself when it starts the app.
loadEnv();

const PORT = 3000;

export default defineConfig({
  testDir: "./e2e",
  // Only the specs: the unit tests of the helpers (*.test.ts) belong to Vitest.
  testMatch: "**/*.spec.ts",
  globalSetup: "./e2e/global-setup.ts",
  // One worker: one app server, one database, and the Supabase Auth limits are per IP
  // (RISK-18), so the logins must not come in a burst.
  workers: 1,
  fullyParallel: false,
  // A failure must show as a failure, not pass on a second try.
  retries: 0,
  // The database is in another country: a page can take a few seconds.
  timeout: 120_000,
  expect: { timeout: 20_000 },
  reporter: [["list"]],
  outputDir: "./test-results",
  use: {
    baseURL: `http://localhost:${PORT}`,
    actionTimeout: 30_000,
    navigationTimeout: 60_000,
    trace: "retain-on-failure",
    ...devices["Desktop Chrome"],
  },
  projects: [{ name: "chromium" }],
  // The production build: no compile on the first visit of each page, and the same
  // cookies as the real thing. An app already running on the port is used as it is.
  webServer: {
    command: "npm run build && npm start",
    url: `http://localhost:${PORT}/login`,
    reuseExistingServer: true,
    timeout: 300_000,
  },
});
