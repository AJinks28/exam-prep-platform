import { createRateLimiter } from "@/lib/security/rate-limit";

// Abuse limits for the auth actions (W5-04, DEC-71). Why they exist: Supabase Auth limits
// by the address a request comes FROM, and every auth call comes from this server, so all
// visitors share one budget (about 30 sign-ins per 5 minutes; checked against the
// development project, which ignores a forwarded address). One abusive visitor must not be
// able to spend it for everyone. The numbers are generous on purpose: a college or an
// office shares one public address, so a limit per address must not stop a class.
//  - sign-in: only FAILED attempts count, per address and per address and email, so a
//    guesser is stopped while a right password is never counted; a lock-out applies to
//    the address that guessed, not to the account's owner somewhere else.
//  - registration: every attempt, per address.
//  - reset and resend: per address and per email (the email counts whether or not the
//    account exists, so the answer reveals nothing).
// An address of null (no proxy header) switches the address-based limits off: never one
// shared bucket for everybody.
const MINUTE = 60_000;
const HOUR = 60 * MINUTE;

export const AUTH_LIMITS = {
  loginFailuresPerIp: { limit: 15, windowMs: 5 * MINUTE },
  loginFailuresPerIpAndEmail: { limit: 5, windowMs: 15 * MINUTE },
  registrationsPerIp: { limit: 60, windowMs: HOUR },
  mailPerIp: { limit: 20, windowMs: HOUR },
  mailPerEmail: { limit: 3, windowMs: HOUR },
} as const;

export function createAuthLimits(now?: () => number) {
  const make = (config: { limit: number; windowMs: number }) =>
    createRateLimiter({ ...config, now });
  const loginFailuresByIp = make(AUTH_LIMITS.loginFailuresPerIp);
  const loginFailuresByPair = make(AUTH_LIMITS.loginFailuresPerIpAndEmail);
  const registerByIp = make(AUTH_LIMITS.registrationsPerIp);
  const mailByIp = make(AUTH_LIMITS.mailPerIp);
  const mailByEmail = make(AUTH_LIMITS.mailPerEmail);
  const pair = (ip: string, email: string) => `${ip}|${email}`;

  return {
    // True when this visitor has failed too often to be let try again for now.
    loginBlocked(ip: string | null, email: string): boolean {
      if (ip === null) return false;
      return (
        !loginFailuresByIp.check(ip).allowed ||
        !loginFailuresByPair.check(pair(ip, email)).allowed
      );
    },
    recordLoginFailure(ip: string | null, email: string) {
      if (ip === null) return;
      loginFailuresByIp.record(ip);
      loginFailuresByPair.record(pair(ip, email));
    },
    // A right password clears that visitor's failures for that email, not the address's.
    recordLoginSuccess(ip: string | null, email: string) {
      if (ip === null) return;
      loginFailuresByPair.reset(pair(ip, email));
    },
    // False when this attempt is over the limit (and then it is not counted again).
    registrationAllowed(ip: string | null): boolean {
      return ip === null || registerByIp.hit(ip).allowed;
    },
    // Password reset and "send the verification email again": both send mail.
    mailAllowed(ip: string | null, email: string): boolean {
      // The per-email count does not need the address, so it still works without one.
      if (!mailByEmail.hit(email).allowed) return false;
      return ip === null || mailByIp.hit(ip).allowed;
    },
  };
}

// The one the running server uses.
export const authLimits = createAuthLimits();
