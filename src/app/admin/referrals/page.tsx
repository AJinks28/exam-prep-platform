import type { Metadata } from "next";
import { RowAction } from "@/components/admin/row-action";
import { requireAdmin } from "@/lib/auth/require-user";
import { formatDateIst } from "@/lib/format";
import {
  groupByReferrer,
  REFERRAL_CAP,
  REFERRAL_LIST_LIMIT,
  referralState,
  referralStateText,
  referrerSummary,
} from "@/lib/referrals";
import { loadReferrals } from "@/lib/referrals-load";
import { setReferralCashback } from "./actions";

export const metadata: Metadata = { title: "Referrals" };

// Who joined with whose code (item 8, DEC-83). The cashback is paid by hand, outside the
// platform; this page shows which referrals count (the friend has bought a plan, and is
// among the first ten of that student to do so) and lets the admin mark each as paid.
export default async function ReferralsPage() {
  await requireAdmin();
  const rows = await loadReferrals();
  const groups = groupByReferrer(rows);

  return (
    <div className="space-y-6">
      <div className="space-y-1">
        <h1 className="text-2xl font-semibold">Referrals</h1>
        <p className="text-muted-foreground max-w-2xl text-sm">
          Students who joined with another student&apos;s referral code. A
          referral counts when the new student has bought a plan, for the first{" "}
          {REFERRAL_CAP} friends of each student. The cashback is paid by you,
          outside the platform: mark it here when it is paid.
        </p>
      </div>

      <p className="text-muted-foreground text-sm" role="status">
        {rows.length} referred student{rows.length === 1 ? "" : "s"}, from{" "}
        {groups.length} student{groups.length === 1 ? "" : "s"}
        {rows.length >= REFERRAL_LIST_LIMIT
          ? `. Showing the first ${REFERRAL_LIST_LIMIT}.`
          : ""}
      </p>

      {groups.length === 0 ? (
        <p className="text-sm">Nobody has joined with a referral code yet.</p>
      ) : (
        <ul className="space-y-4">
          {groups.map((group) => (
            <li
              key={group.referrer.id}
              className="space-y-3 rounded-lg border p-4"
            >
              <div className="space-y-1">
                <h2 className="font-medium break-words">
                  {group.referrer.name || "No name"}
                </h2>
                <p className="text-muted-foreground flex flex-wrap gap-x-3 gap-y-1 text-sm break-all">
                  <span>Code {group.referrer.code}</span>
                  {group.referrer.email ? (
                    <span>{group.referrer.email}</span>
                  ) : null}
                  {group.referrer.mobile ? (
                    <span>{group.referrer.mobile}</span>
                  ) : null}
                </p>
                <p className="text-sm">{referrerSummary(group)}</p>
              </div>
              <ul className="divide-y rounded-lg border text-sm">
                {group.students.map((student) => {
                  const state = referralState(student);
                  const settled = student.cashback_paid_at !== null;
                  return (
                    <li
                      key={student.student_id}
                      className="flex flex-wrap items-start justify-between gap-3 p-3"
                    >
                      <div className="min-w-0 space-y-1">
                        <p className="font-medium break-words">
                          {student.student_name || "No name"}
                        </p>
                        <p className="text-muted-foreground flex flex-wrap gap-x-3 gap-y-1 break-all">
                          {student.student_email ? (
                            <span>{student.student_email}</span>
                          ) : null}
                          <span>Joined {formatDateIst(student.joined_at)}</span>
                          {student.first_paid_at ? (
                            <span>
                              First paid {formatDateIst(student.first_paid_at)}
                            </span>
                          ) : null}
                        </p>
                        <p>
                          {referralStateText(student)}
                          {settled && student.cashback_paid_at
                            ? `. Cashback paid on ${formatDateIst(student.cashback_paid_at)}`
                            : ""}
                        </p>
                      </div>
                      {settled ? (
                        <RowAction
                          action={setReferralCashback}
                          fields={{
                            studentId: student.student_id,
                            paid: "false",
                          }}
                          label="Undo cashback paid"
                          variant="ghost"
                          ariaLabel={`Undo cashback paid for ${student.student_name}`}
                          confirm="Remove the mark that this cashback was paid?"
                        />
                      ) : state === "counts" ? (
                        <RowAction
                          action={setReferralCashback}
                          fields={{
                            studentId: student.student_id,
                            paid: "true",
                          }}
                          label="Mark cashback paid"
                          ariaLabel={`Mark cashback paid for ${student.student_name}`}
                        />
                      ) : null}
                    </li>
                  );
                })}
              </ul>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
