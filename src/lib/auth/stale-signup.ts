// Decides what a new registration may do when its mobile number already belongs to
// an account (section 8: mobile is unique). Pure so the rule can be tested.
//
//   confirmed: the owner verified their email. The number stays theirs.
//   pending:   unconfirmed but recent. The owner may still be reading their mail,
//              so nobody else may delete it.
//   stale:     unconfirmed for a long time (a mistyped email, a abandoned signup).
//              Nobody can ever log in to it, so a new registration may replace it.

export const STALE_SIGNUP_MINUTES = 30;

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
