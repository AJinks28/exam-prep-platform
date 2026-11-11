import { existsSync } from "node:fs";
import { checkProjectRef } from "./project-guard";

// Loads .env.local into process.env without printing anything. The file holds the
// secret key: it is git-ignored and never read by anything but this process.
export function loadEnv() {
  if (existsSync(".env.local")) process.loadEnvFile(".env.local");
  assertProjectGuard();
}

// The opt-in production guard (see project-guard.ts). Runs when the config loads, before
// the app is built or started, and again before every secret-key client is made.
export function assertProjectGuard() {
  const refusal = checkProjectRef(
    process.env.NEXT_PUBLIC_SUPABASE_URL,
    process.env.E2E_PROJECT_REF,
  );
  if (refusal) throw new Error(refusal);
}

export function requireEnv(name: string): string {
  const value = process.env[name];
  if (!value) {
    throw new Error(
      `${name} is not set. The browser tests need .env.local (see README).`,
    );
  }
  return value;
}
