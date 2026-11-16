import { describe, expect, it } from "vitest";
import { AUTH_LIMITS, createAuthLimits } from "@/lib/security/auth-limits";

function setup() {
  let t = 5_000_000;
  const limits = createAuthLimits(() => t);
  return { limits, advance: (ms: number) => void (t += ms) };
}
const IP = "198.51.100.7";

describe("sign-in failures", () => {
  it("lets an address and email fail 4 times, and blocks the 5th failure's next try", () => {
    const { limits } = setup();
    const max = AUTH_LIMITS.loginFailuresPerIpAndEmail.limit;
    expect(max).toBe(5);
    for (let i = 0; i < max; i += 1) {
      expect(limits.loginBlocked(IP, "a@example.test")).toBe(false);
      limits.recordLoginFailure(IP, "a@example.test");
    }
    expect(limits.loginBlocked(IP, "a@example.test")).toBe(true);
  });

  it("does not block the same email from another address (the owner is not locked out)", () => {
    const { limits } = setup();
    for (let i = 0; i < 5; i += 1)
      limits.recordLoginFailure(IP, "a@example.test");
    expect(limits.loginBlocked(IP, "a@example.test")).toBe(true);
    expect(limits.loginBlocked("198.51.100.8", "a@example.test")).toBe(false);
  });

  it("does not block another email from the same address until the address itself has failed 15 times", () => {
    const { limits } = setup();
    for (let i = 0; i < 5; i += 1)
      limits.recordLoginFailure(IP, "a@example.test");
    expect(limits.loginBlocked(IP, "b@example.test")).toBe(false);
    // Fifteen different emails, one failure each: the address is spent.
    const { limits: spent } = setup();
    const max = AUTH_LIMITS.loginFailuresPerIp.limit;
    expect(max).toBe(15);
    for (let i = 0; i < max; i += 1) {
      expect(spent.loginBlocked(IP, `u${i}@example.test`)).toBe(false);
      spent.recordLoginFailure(IP, `u${i}@example.test`);
    }
    expect(spent.loginBlocked(IP, "fresh@example.test")).toBe(true);
    expect(spent.loginBlocked("198.51.100.99", "fresh@example.test")).toBe(
      false,
    );
  });

  it("a right password clears that email's failures but not the address's total", () => {
    const { limits } = setup();
    for (let i = 0; i < 4; i += 1)
      limits.recordLoginFailure(IP, "a@example.test");
    limits.recordLoginSuccess(IP, "a@example.test");
    for (let i = 0; i < 4; i += 1)
      limits.recordLoginFailure(IP, "a@example.test");
    expect(limits.loginBlocked(IP, "a@example.test")).toBe(false);
    // 8 failures so far on the address: 7 more spend its 15.
    for (let i = 0; i < 7; i += 1)
      limits.recordLoginFailure(IP, `x${i}@example.test`);
    expect(limits.loginBlocked(IP, "z@example.test")).toBe(true);
  });

  it("opens again after the window", () => {
    const { limits, advance } = setup();
    for (let i = 0; i < 5; i += 1)
      limits.recordLoginFailure(IP, "a@example.test");
    expect(limits.loginBlocked(IP, "a@example.test")).toBe(true);
    advance(AUTH_LIMITS.loginFailuresPerIpAndEmail.windowMs);
    expect(limits.loginBlocked(IP, "a@example.test")).toBe(false);
  });

  it("an unknown address switches the address limits off, never one shared bucket", () => {
    const { limits } = setup();
    for (let i = 0; i < 100; i += 1)
      limits.recordLoginFailure(null, `u${i}@example.test`);
    expect(limits.loginBlocked(null, "u1@example.test")).toBe(false);
    expect(limits.registrationAllowed(null)).toBe(true);
  });

  it("counts a failure for an email that has no account exactly like one that has", () => {
    const { limits } = setup();
    // The limiter is told nothing about accounts, so both are blocked after the same number.
    for (let i = 0; i < 5; i += 1) {
      limits.recordLoginFailure(IP, "exists@example.test");
      limits.recordLoginFailure(IP, "ghost@example.test");
    }
    expect(limits.loginBlocked(IP, "exists@example.test")).toBe(
      limits.loginBlocked(IP, "ghost@example.test"),
    );
  });
});

describe("registration", () => {
  it("allows 60 attempts per address per hour and refuses the 61st", () => {
    const { limits, advance } = setup();
    expect(AUTH_LIMITS.registrationsPerIp.limit).toBe(60);
    for (let i = 0; i < 60; i += 1)
      expect(limits.registrationAllowed(IP)).toBe(true);
    expect(limits.registrationAllowed(IP)).toBe(false);
    expect(limits.registrationAllowed("198.51.100.8")).toBe(true);
    advance(AUTH_LIMITS.registrationsPerIp.windowMs);
    expect(limits.registrationAllowed(IP)).toBe(true);
  });
});

describe("mail (password reset and the verification email again)", () => {
  it("allows 3 per email per hour, from any address, and then refuses", () => {
    const { limits } = setup();
    expect(AUTH_LIMITS.mailPerEmail.limit).toBe(3);
    for (let i = 0; i < 3; i += 1)
      expect(limits.mailAllowed(IP, "a@example.test")).toBe(true);
    expect(limits.mailAllowed(IP, "a@example.test")).toBe(false);
    expect(limits.mailAllowed("198.51.100.8", "a@example.test")).toBe(false);
    expect(limits.mailAllowed(IP, "b@example.test")).toBe(true);
  });

  it("still limits by email when the address is unknown", () => {
    const { limits } = setup();
    for (let i = 0; i < 3; i += 1)
      expect(limits.mailAllowed(null, "a@example.test")).toBe(true);
    expect(limits.mailAllowed(null, "a@example.test")).toBe(false);
  });

  it("allows 20 per address per hour, whatever the emails", () => {
    const { limits } = setup();
    for (let i = 0; i < 20; i += 1)
      expect(limits.mailAllowed(IP, `u${i}@example.test`)).toBe(true);
    expect(limits.mailAllowed(IP, "another@example.test")).toBe(false);
    expect(limits.mailAllowed("198.51.100.8", "another@example.test")).toBe(
      true,
    );
  });
});
