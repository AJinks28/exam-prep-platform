import { createRateLimiter } from "@/lib/security/rate-limit";

// Abuse limits for the auth actions (W5-04, DEC-71). Why they exist: Supabase Auth limits
// by the address a request comes FROM, and every auth call comes from this server, so all
// visitors share one budget (about 30 sign-ins per 5 minutes; checked against the
// development project, which ignores a forwarded address). One abusive visitor must not be
// able to spend it for everyone. The numbers are generous on purpose: a college or an
// office shares one public address, so a limit per address must not stop a class.
//  - sign-in: an attempt is counted BEFORE Supabase is asked (so a burst of parallel
//    attempts cannot all pass a check that none has been counted for yet) and given back
//    when it was not a wrong password; per address and per address and email, so a guesser
//    is stopped while a right password is never counted; a lock-out applies to the address
//    that guessed, not to the account's owner somewhere else. There is deliberately no
//    limit per email alone: it would let anyone lock a student out by guessing at them.
//  - registration: every attempt, per address.
//  - reset and resend (each counted on its own): 3 an hour per address and email, 20 per
//    address, and a high cap of 30 per email alone (so one address cannot use up a victim's
//    mail and it takes about ten addresses to lock one out, while mail-bombing from many
//    addresses stays bounded, under Supabase's own 60 an hour per email); the email counts
//    whether or not the account exists, so the answer reveals nothing.
// An address of null (no proxy header) switches the address-based limits off: never one
// shared bucket for everybody.
const MINUTE = 60_000;
const HOUR = 60 * MINUTE;

export const AUTH_LIMITS = {
  loginFailuresPerIp: { limit: 15, windowMs: 5 * MINUTE },
  loginFailuresPerIpAndEmail: { limit: 5, windowMs: 15 * MINUTE },
  registrationsPerIp: { limit: 60, windowMs: HOUR },
  mailPerIp: { limit: 20, windowMs: HOUR },
  mailPerIpAndEmail: { limit: 3, windowMs: HOUR },
  mailPerEmail: { limit: 30, windowMs: HOUR },
} as const;

export function createAuthLimits(now?: () => number) {
  const make = (config: { limit: number; windowMs: number }) =>
    createRateLimiter({ ...config, now });
  const loginFailuresByIp = make(AUTH_LIMITS.loginFailuresPerIp);
  const loginFailuresByPair = make(AUTH_LIMITS.loginFailuresPerIpAndEmail);
  const registerByIp = make(AUTH_LIMITS.registrationsPerIp);
  const mailByIp = make(AUTH_LIMITS.mailPerIp);
  const mailByPair = make(AUTH_LIMITS.mailPerIpAndEmail);
  const mailByEmail = make(AUTH_LIMITS.mailPerEmail);
  const pair = (ip: string, email: string) => `${ip}|${email}`;

  return {
    // Call before asking Supabase to sign in. False when this visitor has already used up
    // the failures it is allowed; otherwise the attempt is counted at once (synchronously,
    // so parallel attempts are counted too) and must be settled with endLogin.
    beginLogin(ip: string | null, email: string): boolean {
      if (ip === null) return true;
      if (
        !loginFailuresByIp.check(ip).allowed ||
        !loginFailuresByPair.check(pair(ip, email)).allowed
      ) {
        return false;
      }
      loginFailuresByIp.record(ip);
      loginFailuresByPair.record(pair(ip, email));
      return true;
    },
    // How the attempt ended. "failed" (a wrong password) stays counted. "ok" (a right
    // password, signed in or only unconfirmed) gives the attempt back and clears that
    // email's failures for that address, not the address's total. "error" (Supabase
    // limited it, or broke) gives the attempt back and clears nothing.
    endLogin(
      ip: string | null,
      email: string,
      outcome: "failed" | "ok" | "error",
    ) {
      if (ip === null || outcome === "failed") return;
      loginFailuresByIp.release(ip);
      if (outcome === "ok") loginFailuresByPair.reset(pair(ip, email));
      else loginFailuresByPair.release(pair(ip, email));
    },
    // False when this attempt is over the limit (and then it is not counted again).
    registrationAllowed(ip: string | null): boolean {
      return ip === null || registerByIp.hit(ip).allowed;
    },
    // Password reset and "send the verification email again": both send mail, and each
    // kind has its own counts (two resends must not use up a student's reset). Every limit
    // is looked at first and an attempt is counted only when all of them allow it, so a
    // refused request never creates counters (an address already over its limit cannot
    // fill the maps with fresh keys).
    mailAllowed(
      kind: "reset" | "resend",
      ip: string | null,
      email: string,
    ): boolean {
      const pairKey = ip === null ? null : `${kind}|${pair(ip, email)}`;
      const ipKey = ip === null ? null : `${kind}|${ip}`;
      const emailKey = `${kind}|${email}`;
      if (
        (pairKey !== null && !mailByPair.check(pairKey).allowed) ||
        !mailByEmail.check(emailKey).allowed ||
        (ipKey !== null && !mailByIp.check(ipKey).allowed)
      ) {
        return false;
      }
      if (pairKey !== null) mailByPair.record(pairKey);
      mailByEmail.record(emailKey);
      if (ipKey !== null) mailByIp.record(ipKey);
      return true;
    },
  };
}

// The one the running server uses.
export const authLimits = createAuthLimits();
