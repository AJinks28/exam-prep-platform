// In-process counters for abuse protection (W5-04, DEC-71). No database and no library:
// one Node process holds them, so they are lost when it restarts and are NOT shared
// between several instances (a deployment with more than one instance needs a shared
// store instead). Pure and testable: the clock is passed in.

export type LimitDecision =
  { allowed: true } | { allowed: false; retryAfterSeconds: number };

type Entry = { count: number; resetAt: number };

export type RateLimiter = {
  // Is this key already at its limit? Counts nothing.
  check(key: string): LimitDecision;
  // Counts one event for the key (it starts a window when there is none).
  record(key: string): void;
  // check, then record when allowed: "at most `limit` events per window".
  hit(key: string): LimitDecision;
  // Takes back one counted event (an attempt that turned out not to be a failure).
  release(key: string): void;
  // Forgets the key (a successful sign-in clears that visitor's failures).
  reset(key: string): void;
  size(): number;
};

export function createRateLimiter(options: {
  limit: number;
  windowMs: number;
  // A visitor who rotates addresses or emails must not grow the map without end.
  maxKeys?: number;
  now?: () => number;
}): RateLimiter {
  const { limit, windowMs, maxKeys = 10_000, now = Date.now } = options;
  const entries = new Map<string, Entry>();

  function live(key: string): Entry | undefined {
    const entry = entries.get(key);
    if (!entry) return undefined;
    if (entry.resetAt <= now()) {
      entries.delete(key);
      return undefined;
    }
    return entry;
  }

  function prune() {
    if (entries.size <= maxKeys) return;
    const t = now();
    for (const [key, entry] of entries) {
      if (entry.resetAt <= t) entries.delete(key);
    }
    // Still too many live keys: drop the oldest ones (a Map keeps insertion order), down
    // to 90 percent of the cap, so the next few new keys do not each scan the whole map.
    const target = Math.floor(maxKeys * 0.9);
    if (entries.size <= maxKeys) return;
    for (const key of entries.keys()) {
      if (entries.size <= target) break;
      entries.delete(key);
    }
  }

  const limiter: RateLimiter = {
    check(key) {
      const entry = live(key);
      if (entry && entry.count >= limit) {
        return {
          allowed: false,
          retryAfterSeconds: Math.max(
            1,
            Math.ceil((entry.resetAt - now()) / 1000),
          ),
        };
      }
      return { allowed: true };
    },
    record(key) {
      const entry = live(key);
      if (entry) {
        entry.count += 1;
        return;
      }
      entries.set(key, { count: 1, resetAt: now() + windowMs });
      prune();
    },
    hit(key) {
      const decision = limiter.check(key);
      if (decision.allowed) limiter.record(key);
      return decision;
    },
    release(key) {
      const entry = live(key);
      if (!entry) return;
      entry.count -= 1;
      if (entry.count <= 0) entries.delete(key);
    },
    reset(key) {
      entries.delete(key);
    },
    size() {
      return entries.size;
    },
  };
  return limiter;
}
