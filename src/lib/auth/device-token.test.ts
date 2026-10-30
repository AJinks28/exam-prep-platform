import { describe, expect, it } from "vitest";
import {
  deviceTokenMatches,
  generateDeviceToken,
  hashDeviceToken,
  isLastSeenStale,
  LAST_SEEN_INTERVAL_MS,
} from "@/lib/auth/device-token";

describe("device token", () => {
  it("generates a long url-safe token that is different every time", () => {
    const a = generateDeviceToken();
    const b = generateDeviceToken();
    expect(a).not.toBe(b);
    expect(a).toMatch(/^[A-Za-z0-9_-]{43}$/); // 32 bytes, base64url
  });

  it("hashes to a stable 64-character hex string that is not the token", () => {
    const token = generateDeviceToken();
    const hash = hashDeviceToken(token);
    expect(hash).toMatch(/^[0-9a-f]{64}$/);
    expect(hashDeviceToken(token)).toBe(hash);
    expect(hash).not.toBe(token);
    expect(hashDeviceToken(generateDeviceToken())).not.toBe(hash);
  });

  it("matches only the token whose hash is stored", () => {
    const token = generateDeviceToken();
    const stored = hashDeviceToken(token);
    expect(deviceTokenMatches(token, stored)).toBe(true);
    expect(deviceTokenMatches(generateDeviceToken(), stored)).toBe(false);
  });

  it("does not match when the cookie or the stored hash is missing", () => {
    const stored = hashDeviceToken("x");
    expect(deviceTokenMatches(undefined, stored)).toBe(false);
    expect(deviceTokenMatches("", stored)).toBe(false);
    expect(deviceTokenMatches("x", null)).toBe(false);
    expect(deviceTokenMatches("x", undefined)).toBe(false);
    expect(deviceTokenMatches("x", "")).toBe(false);
  });

  it("does not match a malformed stored hash", () => {
    expect(deviceTokenMatches("x", "not-hex")).toBe(false);
    expect(deviceTokenMatches("x", "abcd")).toBe(false);
  });

  it("treats the stored hash itself as a different token", () => {
    const token = generateDeviceToken();
    const stored = hashDeviceToken(token);
    expect(deviceTokenMatches(stored, stored)).toBe(false);
  });
});

describe("isLastSeenStale", () => {
  const now = new Date("2026-10-30T10:00:00Z");

  it("is stale when never seen or unparseable", () => {
    expect(isLastSeenStale(null, now)).toBe(true);
    expect(isLastSeenStale(undefined, now)).toBe(true);
    expect(isLastSeenStale("garbage", now)).toBe(true);
  });

  it("is fresh just under the interval and stale at it", () => {
    const justUnder = new Date(now.getTime() - LAST_SEEN_INTERVAL_MS + 1000);
    const exactly = new Date(now.getTime() - LAST_SEEN_INTERVAL_MS);
    expect(isLastSeenStale(justUnder, now)).toBe(false);
    expect(isLastSeenStale(exactly, now)).toBe(true);
  });

  it("accepts ISO strings as stored by the database", () => {
    expect(isLastSeenStale("2026-10-30T09:59:00Z", now)).toBe(false);
    expect(isLastSeenStale("2026-10-30T09:00:00Z", now)).toBe(true);
  });
});
