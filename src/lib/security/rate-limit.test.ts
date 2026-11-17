import { describe, expect, it } from "vitest";
import { createRateLimiter } from "@/lib/security/rate-limit";

function clock(start = 1_000_000) {
  let t = start;
  return { now: () => t, advance: (ms: number) => void (t += ms) };
}

describe("createRateLimiter", () => {
  it("allows up to the limit and then refuses, with the time left", () => {
    const c = clock();
    const limiter = createRateLimiter({
      limit: 3,
      windowMs: 60_000,
      now: c.now,
    });
    for (let i = 0; i < 3; i += 1) {
      expect(limiter.hit("a")).toEqual({ allowed: true });
    }
    c.advance(10_000);
    expect(limiter.hit("a")).toEqual({ allowed: false, retryAfterSeconds: 50 });
  });

  it("starts again when the window has passed", () => {
    const c = clock();
    const limiter = createRateLimiter({ limit: 1, windowMs: 1000, now: c.now });
    expect(limiter.hit("a").allowed).toBe(true);
    expect(limiter.hit("a").allowed).toBe(false);
    c.advance(1000);
    expect(limiter.hit("a").allowed).toBe(true);
  });

  it("counts each key on its own", () => {
    const limiter = createRateLimiter({ limit: 1, windowMs: 60_000 });
    expect(limiter.hit("a").allowed).toBe(true);
    expect(limiter.hit("b").allowed).toBe(true);
    expect(limiter.hit("a").allowed).toBe(false);
    expect(limiter.hit("b").allowed).toBe(false);
  });

  it("check does not count, record does", () => {
    const limiter = createRateLimiter({ limit: 2, windowMs: 60_000 });
    for (let i = 0; i < 10; i += 1)
      expect(limiter.check("a").allowed).toBe(true);
    limiter.record("a");
    expect(limiter.check("a").allowed).toBe(true);
    limiter.record("a");
    expect(limiter.check("a").allowed).toBe(false);
  });

  it("a refused hit is not counted again, so the window still ends on time", () => {
    const c = clock();
    const limiter = createRateLimiter({ limit: 1, windowMs: 1000, now: c.now });
    limiter.hit("a");
    for (let i = 0; i < 50; i += 1) limiter.hit("a");
    c.advance(1000);
    expect(limiter.check("a").allowed).toBe(true);
  });

  it("reset forgets the key", () => {
    const limiter = createRateLimiter({ limit: 1, windowMs: 60_000 });
    limiter.hit("a");
    expect(limiter.check("a").allowed).toBe(false);
    limiter.reset("a");
    expect(limiter.check("a").allowed).toBe(true);
  });

  it("release takes back one count, and forgets a key at zero", () => {
    const limiter = createRateLimiter({ limit: 2, windowMs: 60_000 });
    limiter.record("a");
    limiter.record("a");
    expect(limiter.check("a").allowed).toBe(false);
    limiter.release("a");
    expect(limiter.check("a").allowed).toBe(true);
    limiter.release("a");
    expect(limiter.size()).toBe(0);
    // Releasing what is not there does nothing.
    limiter.release("a");
    limiter.release("never-seen");
    expect(limiter.size()).toBe(0);
  });

  it("never holds more keys than the cap, dropping the oldest", () => {
    const limiter = createRateLimiter({
      limit: 5,
      windowMs: 60_000,
      maxKeys: 100,
    });
    for (let i = 0; i < 1000; i += 1) limiter.record(`key-${i}`);
    expect(limiter.size()).toBeLessThanOrEqual(100);
    // The newest are kept, the first is gone.
    limiter.record("key-999");
    expect(limiter.check("key-0").allowed).toBe(true);
  });

  it("makes room for a tenth of the cap at once, so new keys do not each rescan the map", () => {
    const limiter = createRateLimiter({
      limit: 5,
      windowMs: 60_000,
      maxKeys: 100,
    });
    for (let i = 0; i < 101; i += 1) limiter.record(`key-${i}`);
    // The 101st key pushed it over: it was cut to 90, not to 100, and kept the newest.
    expect(limiter.size()).toBe(90);
    expect(limiter.check("key-100").allowed).toBe(true);
    limiter.record("key-100");
    expect(limiter.size()).toBe(90);
  });

  it("drops expired keys before it drops live ones", () => {
    const c = clock();
    const limiter = createRateLimiter({
      limit: 1,
      windowMs: 1000,
      maxKeys: 3,
      now: c.now,
    });
    limiter.record("old-1");
    limiter.record("old-2");
    c.advance(2000);
    limiter.record("live-1");
    limiter.record("live-2");
    limiter.record("live-3");
    // The two expired keys went; all three live ones are still counted.
    expect(limiter.check("live-1").allowed).toBe(false);
    expect(limiter.check("live-2").allowed).toBe(false);
    expect(limiter.check("live-3").allowed).toBe(false);
  });
});
