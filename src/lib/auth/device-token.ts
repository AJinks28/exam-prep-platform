import { createHash, randomBytes, timingSafeEqual } from "node:crypto";

// Pure logic for the single-device lock (section 10.3). No database or framework
// imports, so it can be unit tested.

export const DEVICE_COOKIE_NAME = "dsid";

// Long-lived, like the Supabase auth cookie, so closing the browser does not
// make a student lose their device.
export const DEVICE_COOKIE_MAX_AGE_SECONDS = 60 * 60 * 24 * 400;

// last_seen_at is refreshed at most this often, not on every request.
export const LAST_SEEN_INTERVAL_MS = 5 * 60 * 1000;

export const deviceCookieOptions = {
  httpOnly: true,
  sameSite: "lax",
  secure: process.env.NODE_ENV === "production",
  path: "/",
  maxAge: DEVICE_COOKIE_MAX_AGE_SECONDS,
} as const;

export function generateDeviceToken(): string {
  return randomBytes(32).toString("base64url");
}

// Only the hash is stored, so a database leak does not reveal usable cookies.
export function hashDeviceToken(token: string): string {
  return createHash("sha256").update(token).digest("hex");
}

export function deviceTokenMatches(
  token: string | undefined,
  storedHash: string | null | undefined,
): boolean {
  if (!token || !storedHash) return false;
  const actual = Buffer.from(hashDeviceToken(token), "hex");
  const expected = Buffer.from(storedHash, "hex");
  return actual.length === expected.length && timingSafeEqual(actual, expected);
}

export function isLastSeenStale(
  lastSeenAt: string | Date | null | undefined,
  now: Date = new Date(),
): boolean {
  if (!lastSeenAt) return true;
  const last = new Date(lastSeenAt).getTime();
  if (Number.isNaN(last)) return true;
  return now.getTime() - last >= LAST_SEEN_INTERVAL_MS;
}
