import { existsSync } from "node:fs";

// Loads .env.local into process.env without printing anything. The file holds the
// secret key: it is git-ignored and never read by anything but this process.
export function loadEnv() {
  if (existsSync(".env.local")) process.loadEnvFile(".env.local");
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
