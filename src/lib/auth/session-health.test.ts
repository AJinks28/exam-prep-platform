import { describe, expect, it, vi } from "vitest";
import {
  brokenSessionKind,
  classifySession,
  guardRedirect,
  loginUrlAfterCleanup,
  releaseLockIfOwner,
} from "@/lib/auth/session-health";

describe("classifySession (what /auth/signout finds)", () => {
  it("leaves a student on the active device alone", () => {
    expect(classifySession({ role: "student" }, true)).toBe("healthy");
  });

  it("cleans up a student whose device was replaced", () => {
    expect(classifySession({ role: "student" }, false)).toBe("other-device");
  });

  it("exempts admins from the device lock", () => {
    expect(classifySession({ role: "admin" }, false)).toBe("healthy");
    expect(classifySession({ role: "admin" }, true)).toBe("healthy");
  });

  it("cleans up a session whose profile no longer exists", () => {
    expect(classifySession(null, true)).toBe("no-profile");
    expect(classifySession(null, false)).toBe("no-profile");
  });
});

describe("guardRedirect (what requireUser decides)", () => {
  it("sends an anonymous visitor to /login", () => {
    expect(guardRedirect({ kind: "anonymous" }, false)).toBe("/login");
  });

  it("sends an orphan session to /auth/signout, never to /login (that loops)", () => {
    const to = guardRedirect({ kind: "orphan" }, true);
    expect(to).toBe("/auth/signout");
    expect(to).not.toBe("/login");
  });

  it("sends a replaced student device to /auth/signout", () => {
    expect(guardRedirect({ kind: "user", role: "student" }, false)).toBe(
      "/auth/signout",
    );
  });

  it("lets the active student device through", () => {
    expect(guardRedirect({ kind: "user", role: "student" }, true)).toBeNull();
  });

  it("lets admins through whatever the device says", () => {
    expect(guardRedirect({ kind: "user", role: "admin" }, false)).toBeNull();
  });
});

describe("releaseLockIfOwner (logout)", () => {
  it("revokes the lock when this browser owns it", async () => {
    const revoke = vi.fn().mockResolvedValue(undefined);
    const released = await releaseLockIfOwner("u1", {
      checkDevice: async () => ({ matches: true }),
      revoke,
    });
    expect(released).toBe(true);
    expect(revoke).toHaveBeenCalledWith("u1");
  });

  it("does NOT revoke when the device was already replaced", async () => {
    const revoke = vi.fn().mockResolvedValue(undefined);
    const released = await releaseLockIfOwner("u1", {
      checkDevice: async () => ({ matches: false }),
      revoke,
    });
    expect(released).toBe(false);
    expect(revoke).not.toHaveBeenCalled();
  });

  it("passes on a failing revoke so the caller can log it", async () => {
    await expect(
      releaseLockIfOwner("u1", {
        checkDevice: async () => ({ matches: true }),
        revoke: async () => {
          throw new Error("db down");
        },
      }),
    ).rejects.toThrow("db down");
  });
});

describe("brokenSessionKind (which sessions requireUser cleans up in a Server Action)", () => {
  it("is a displaced device for a student whose device no longer matches", () => {
    expect(brokenSessionKind({ kind: "user", role: "student" }, false)).toBe(
      "other-device",
    );
  });

  it("is a missing profile for an orphan session", () => {
    expect(brokenSessionKind({ kind: "orphan" }, true)).toBe("no-profile");
    expect(brokenSessionKind({ kind: "orphan" }, false)).toBe("no-profile");
  });

  it("is nothing for a healthy student, an admin (whatever the device says) or an anonymous visitor", () => {
    expect(
      brokenSessionKind({ kind: "user", role: "student" }, true),
    ).toBeNull();
    expect(
      brokenSessionKind({ kind: "user", role: "admin" }, false),
    ).toBeNull();
    expect(brokenSessionKind({ kind: "anonymous" }, true)).toBeNull();
  });

  it("agrees with guardRedirect: exactly the sessions it sends to /auth/signout", () => {
    const sessions = [
      { kind: "anonymous" },
      { kind: "orphan" },
      { kind: "user", role: "student" },
      { kind: "user", role: "admin" },
    ] as const;
    for (const session of sessions) {
      for (const deviceMatches of [true, false]) {
        expect(brokenSessionKind(session, deviceMatches) !== null).toBe(
          guardRedirect(session, deviceMatches) === "/auth/signout",
        );
      }
    }
  });
});

describe("loginUrlAfterCleanup", () => {
  it("tells a displaced device why it was signed out", () => {
    expect(loginUrlAfterCleanup("other-device")).toBe(
      "/login?reason=other-device",
    );
  });

  it("says nothing to a session whose profile is gone", () => {
    expect(loginUrlAfterCleanup("no-profile")).toBe("/login");
  });
});
