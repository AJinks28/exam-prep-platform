import { CopyCodeButton } from "@/components/subscribe/copy-code-button";
import { REFERRAL_CASHBACK, referralSummaryText } from "@/lib/referrals";

const STEPS = [
  "Share your code with a friend.",
  "They enter it in the Referral code box when they register.",
  "When they buy a 6 Months or 12 Months plan, you get cashback.",
];

// "Refer a friend, get cashback" on the Pricing & Referral page (DEC-83, DEC-86): the
// two amounts the client pays, the student's code with a button to copy it, how it
// works, and what has come of it so far. The amounts are the client's offer; the
// platform pays nothing itself, the client pays the cashback by hand.
export function ReferralCard({
  code,
  joined,
  paid,
}: {
  code: string;
  joined: number;
  paid: number;
}) {
  return (
    <section
      aria-labelledby="referral"
      className="bg-card space-y-5 rounded-xl border p-5 sm:p-6"
    >
      <div className="space-y-1">
        <p className="text-brand-green text-xs font-semibold tracking-wide uppercase">
          Refer &amp; earn
        </p>
        <h2 id="referral" className="text-xl font-semibold sm:text-2xl">
          Refer a friend, get cashback
        </h2>
        <p className="text-sm">
          Invite your friends to PharmQuest. Every friend who joins with your
          code and buys a plan earns you cashback.
        </p>
      </div>

      <ul className="grid gap-3 sm:grid-cols-2">
        <li className="bg-brand-amber text-foreground rounded-lg p-4">
          <p className="font-heading text-3xl font-bold">
            ₹{REFERRAL_CASHBACK.twelveMonths}
          </p>
          <p className="text-sm font-medium">
            cashback when your friend buys the 12 Months plan
          </p>
        </li>
        <li className="bg-muted rounded-lg p-4">
          <p className="font-heading text-3xl font-bold">
            ₹{REFERRAL_CASHBACK.sixMonths}
          </p>
          <p className="text-sm font-medium">
            cashback when your friend buys the 6 Months plan
          </p>
        </li>
      </ul>

      <div className="space-y-2">
        <p className="text-sm font-medium">Your referral code</p>
        <div className="flex flex-wrap items-center gap-3">
          <p className="border-primary rounded-lg border-2 border-dashed px-4 py-2 font-mono text-xl font-semibold tracking-widest select-all">
            {code}
          </p>
          <CopyCodeButton code={code} />
        </div>
      </div>

      <div className="space-y-2">
        <h3 className="text-sm font-semibold">How it works</h3>
        <ol className="list-decimal space-y-1 pl-5 text-sm">
          {STEPS.map((step) => (
            <li key={step}>{step}</li>
          ))}
        </ol>
      </div>

      <p className="text-muted-foreground border-t pt-3 text-sm">
        {referralSummaryText(joined, paid)}
      </p>
    </section>
  );
}
