// Decides what a new registration may do when its mobile number already belongs to
// an account (section 8: mobile is unique). Pure so the rule can be tested.
//
//   confirmed: the owner verified their email. The number stays theirs.
//   pending:   unconfirmed and young enough that its verification link may still
//              work. The owner may still be reading their mail, so nobody else may
//              delete it.
//   stale:     unconfirmed long after its link expired (a mistyped email, an
//              abandoned signup). Nobody can ever log in to it, so a new
//              registration may replace it.

// How long an emailed verification link stays valid: `otp_expiry` in
// supabase/config.toml and the Auth setting in the dashboard (1 hour by default).
// A test fails if the config is raised without raising this.
export const EMAIL_LINK_EXPIRY_MINUTES = 60;

// Twice the link lifetime, so a signup is never replaced while its link works.
export const STALE_SIGNUP_MINUTES = EMAIL_LINK_EXPIRY_MINUTES * 2;

export type SignupState = "confirmed" | "pending" | "stale";

export function classifyExistingSignup(
  user: { email_confirmed_at?: string | null; created_at: string },
  now: Date = new Date(),
): SignupState {
  if (user.email_confirmed_at) return "confirmed";
  const created = new Date(user.created_at).getTime();
  // An unreadable date must never lead to a deletion.
  if (Number.isNaN(created)) return "pending";
  const ageMinutes = (now.getTime() - created) / 60_000;
  return ageMinutes >= STALE_SIGNUP_MINUTES ? "stale" : "pending";
}
