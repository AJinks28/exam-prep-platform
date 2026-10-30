import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import {
  classifyExistingSignup,
  EMAIL_LINK_EXPIRY_MINUTES,
  STALE_SIGNUP_MINUTES,
} from "@/lib/auth/stale-signup";

const now = new Date("2026-10-30T10:00:00Z");
const minutesAgo = (m: number) =>
  new Date(now.getTime() - m * 60_000).toISOString();

describe("stale threshold versus the email link lifetime", () => {
  it("is longer than the lifetime of the verification link", () => {
    expect(STALE_SIGNUP_MINUTES).toBeGreaterThan(EMAIL_LINK_EXPIRY_MINUTES);
  });

  it("still holds if supabase/config.toml raises the link lifetime", () => {
    const config = readFileSync(
      new URL("../../../supabase/config.toml", import.meta.url),
      "utf-8",
    );
    const match = config.match(/^otp_expiry\s*=\s*(\d+)/m);
    expect(match).not.toBeNull();
    const configMinutes = Number(match![1]) / 60;
    // If this fails, raise EMAIL_LINK_EXPIRY_MINUTES (and with it the stale threshold).
    expect(configMinutes).toBeLessThanOrEqual(EMAIL_LINK_EXPIRY_MINUTES);
  });
});

describe("classifyExistingSignup", () => {
  it("never touches a confirmed account, however old", () => {
    expect(
      classifyExistingSignup(
        { email_confirmed_at: minutesAgo(5), created_at: minutesAgo(99999) },
        now,
      ),
    ).toBe("confirmed");
  });

  it("protects a recent unconfirmed signup that may still be in progress", () => {
    expect(classifyExistingSignup({ created_at: minutesAgo(1) }, now)).toBe(
      "pending",
    );
    expect(
      classifyExistingSignup(
        {
          email_confirmed_at: null,
          created_at: minutesAgo(STALE_SIGNUP_MINUTES - 1),
        },
        now,
      ),
    ).toBe("pending");
  });

  it("allows replacing an unconfirmed signup once it is old enough", () => {
    expect(
      classifyExistingSignup(
        { created_at: minutesAgo(STALE_SIGNUP_MINUTES) },
        now,
      ),
    ).toBe("stale");
    expect(
      classifyExistingSignup({ created_at: minutesAgo(60 * 24) }, now),
    ).toBe("stale");
  });

  it("treats an unreadable date as pending, never as deletable", () => {
    expect(classifyExistingSignup({ created_at: "garbage" }, now)).toBe(
      "pending",
    );
    expect(classifyExistingSignup({ created_at: "" }, now)).toBe("pending");
  });
});
