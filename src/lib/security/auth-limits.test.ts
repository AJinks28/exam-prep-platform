import { describe, expect, it } from "vitest";
import { AUTH_LIMITS, createAuthLimits } from "@/lib/security/auth-limits";

function setup() {
  let t = 5_000_000;
  const limits = createAuthLimits(() => t);
  return { limits, advance: (ms: number) => void (t += ms) };
}
const IP = "198.51.100.7";
const A = "a@example.test";

// One wrong password: begun, then settled as failed.
function fail(
  limits: ReturnType<typeof createAuthLimits>,
  ip: string | null,
  email: string,
) {
  const allowed = limits.beginLogin(ip, email);
  if (allowed) limits.endLogin(ip, email, "failed");
  return allowed;
}

describe("sign-in attempts", () => {
  it("lets an address and email fail 5 times, and refuses the 6th attempt", () => {
    const { limits } = setup();
    const max = AUTH_LIMITS.loginFailuresPerIpAndEmail.limit;
    expect(max).toBe(5);
    for (let i = 0; i < max; i += 1) expect(fail(limits, IP, A)).toBe(true);
    expect(limits.beginLogin(IP, A)).toBe(false);
  });

  it("counts attempts that are still in flight: a parallel burst cannot all get through", () => {
    const { limits } = setup();
    // Twenty requests begin before any of them has an answer from Supabase.
    const begun = Array.from({ length: 20 }, () => limits.beginLogin(IP, A));
    expect(begun.filter(Boolean)).toHaveLength(5);
  });

  it("does not refuse the same email from another address (the owner is not locked out)", () => {
    const { limits } = setup();
    for (let i = 0; i < 5; i += 1) fail(limits, IP, A);
    expect(limits.beginLogin(IP, A)).toBe(false);
    expect(limits.beginLogin("198.51.100.8", A)).toBe(true);
  });

  it("does not refuse another email from the same address until the address itself has failed 15 times", () => {
    const { limits } = setup();
    for (let i = 0; i < 5; i += 1) fail(limits, IP, A);
    expect(limits.beginLogin(IP, "b@example.test")).toBe(true);
    limits.endLogin(IP, "b@example.test", "ok");

    const { limits: spent } = setup();
    const max = AUTH_LIMITS.loginFailuresPerIp.limit;
    expect(max).toBe(15);
    for (let i = 0; i < max; i += 1)
      expect(fail(spent, IP, `u${i}@example.test`)).toBe(true);
    expect(spent.beginLogin(IP, "fresh@example.test")).toBe(false);
    expect(spent.beginLogin("198.51.100.99", "fresh@example.test")).toBe(true);
  });

  it("a right password is never counted: any number of sign-ins in a row are allowed", () => {
    const { limits } = setup();
    for (let i = 0; i < 100; i += 1) {
      expect(limits.beginLogin(IP, A)).toBe(true);
      limits.endLogin(IP, A, "ok");
    }
  });

  it("a right password clears that email's failures but not the address's total", () => {
    const { limits } = setup();
    for (let i = 0; i < 4; i += 1) fail(limits, IP, A);
    expect(limits.beginLogin(IP, A)).toBe(true);
    limits.endLogin(IP, A, "ok");
    for (let i = 0; i < 4; i += 1) expect(fail(limits, IP, A)).toBe(true);
    // 8 failures so far on the address: 7 more spend its 15.
    for (let i = 0; i < 7; i += 1) fail(limits, IP, `x${i}@example.test`);
    expect(limits.beginLogin(IP, "z@example.test")).toBe(false);
  });

  it("an attempt that ended in an error (Supabase limited it or broke) is given back", () => {
    const { limits } = setup();
    for (let i = 0; i < 40; i += 1) {
      expect(limits.beginLogin(IP, A)).toBe(true);
      limits.endLogin(IP, A, "error");
    }
    expect(limits.beginLogin(IP, A)).toBe(true);
  });

  it("opens again after the window", () => {
    const { limits, advance } = setup();
    for (let i = 0; i < 5; i += 1) fail(limits, IP, A);
    expect(limits.beginLogin(IP, A)).toBe(false);
    advance(AUTH_LIMITS.loginFailuresPerIpAndEmail.windowMs);
    expect(limits.beginLogin(IP, A)).toBe(true);
  });

  it("an unknown address switches the address limits off, never one shared bucket", () => {
    const { limits } = setup();
    for (let i = 0; i < 100; i += 1)
      expect(fail(limits, null, `u${i}@example.test`)).toBe(true);
    expect(limits.registrationAllowed(null)).toBe(true);
  });

  it("treats an email that has no account exactly like one that has", () => {
    const { limits } = setup();
    for (let i = 0; i < 5; i += 1) {
      fail(limits, IP, "exists@example.test");
      fail(limits, IP, "ghost@example.test");
    }
    expect(limits.beginLogin(IP, "exists@example.test")).toBe(
      limits.beginLogin(IP, "ghost@example.test"),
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
  it("allows 3 per address and email an hour, then refuses that pair", () => {
    const { limits } = setup();
    expect(AUTH_LIMITS.mailPerIpAndEmail.limit).toBe(3);
    for (let i = 0; i < 3; i += 1)
      expect(limits.mailAllowed("reset", IP, A)).toBe(true);
    expect(limits.mailAllowed("reset", IP, A)).toBe(false);
    expect(limits.mailAllowed("reset", IP, "b@example.test")).toBe(true);
  });

  it("counts a reset and a resend separately: two resends do not use up a reset", () => {
    const { limits } = setup();
    for (let i = 0; i < 3; i += 1)
      expect(limits.mailAllowed("resend", IP, A)).toBe(true);
    expect(limits.mailAllowed("resend", IP, A)).toBe(false);
    expect(limits.mailAllowed("reset", IP, A)).toBe(true);
  });

  it("one address cannot use up a victim's mail: the victim can still ask from another address", () => {
    const { limits } = setup();
    for (let i = 0; i < 50; i += 1)
      limits.mailAllowed("reset", "203.0.113.9", A);
    expect(limits.mailAllowed("reset", "203.0.113.9", A)).toBe(false);
    expect(limits.mailAllowed("reset", "198.51.100.20", A)).toBe(true);
  });

  it("it takes ten addresses at three each to lock one email out: the cap is 30 an hour", () => {
    const { limits } = setup();
    expect(AUTH_LIMITS.mailPerEmail.limit).toBe(30);
    // Nine addresses, three each: 27 of 30 spent, the victim still gets served.
    for (let a = 0; a < 9; a += 1) {
      for (let i = 0; i < 3; i += 1)
        limits.mailAllowed("reset", `198.51.100.${a + 10}`, A);
    }
    expect(limits.mailAllowed("reset", "198.51.100.200", A)).toBe(true);
    // A tenth and an eleventh address finish it.
    for (let i = 0; i < 3; i += 1)
      limits.mailAllowed("reset", "198.51.100.210", A);
    expect(limits.mailAllowed("reset", "198.51.100.211", A)).toBe(false);
    expect(
      limits.mailAllowed("reset", "198.51.100.211", "b@example.test"),
    ).toBe(true);
  });

  it("still caps by email when the address is unknown", () => {
    const { limits } = setup();
    for (let i = 0; i < 30; i += 1)
      expect(limits.mailAllowed("reset", null, A)).toBe(true);
    expect(limits.mailAllowed("reset", null, A)).toBe(false);
  });

  it("allows 20 per address per hour, whatever the emails", () => {
    const { limits } = setup();
    for (let i = 0; i < 20; i += 1) {
      expect(limits.mailAllowed("reset", IP, `u${i}@example.test`)).toBe(true);
    }
    expect(limits.mailAllowed("reset", IP, "another@example.test")).toBe(false);
    expect(
      limits.mailAllowed("reset", "198.51.100.8", "another@example.test"),
    ).toBe(true);
  });

  it("a refused request counts nothing: an address over its limit cannot fill the counters", () => {
    const { limits } = setup();
    for (let i = 0; i < 20; i += 1)
      limits.mailAllowed("reset", IP, `u${i}@example.test`);
    // The address is spent. A thousand more distinct emails from it are all refused...
    for (let i = 0; i < 1000; i += 1) {
      expect(limits.mailAllowed("reset", IP, `fresh${i}@example.test`)).toBe(
        false,
      );
    }
    // ...and none of them touched the per-email counters: each email can still be served
    // in full from another address.
    for (let i = 0; i < 3; i += 1) {
      expect(
        limits.mailAllowed("reset", "198.51.100.77", "fresh0@example.test"),
      ).toBe(true);
    }
  });
});
