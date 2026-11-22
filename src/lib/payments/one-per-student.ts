// A plan that can be bought once per person (DEC-74). Pure decisions, tested; the check
// itself is SQL (`plan_bought_by_same_person`, migration 18) because only the database can
// read the emails of other accounts.

export const ALREADY_BOUGHT_MESSAGE =
  "You have already bought this plan. It can be bought once per student.";

export type PurchaseRefusal = "already-bought" | "check-failed" | null;

// Whether a student may start a payment for this plan. `boughtBefore` is the database's
// answer, or null when it could not be asked. A plan that is not bought-once is never
// refused (a renewal is meant to work), and a failed check on a bought-once plan REFUSES:
// a lost check would let the very repeat this exists to stop through.
export function purchaseRefusal(
  plan: { one_per_student: boolean },
  boughtBefore: boolean | null,
): PurchaseRefusal {
  if (!plan.one_per_student) return null;
  if (boughtBefore === null) return "check-failed";
  return boughtBefore ? "already-bought" : null;
}
