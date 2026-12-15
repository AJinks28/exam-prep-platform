import type { Metadata } from "next";
import Link from "next/link";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { BuyButton } from "@/components/subscribe/buy-button";
import { requireUser } from "@/lib/auth/require-user";
import { subscriptionLine } from "@/lib/dashboard/rules";
import { getActivePlans } from "@/lib/marketing/data";
import { referralSummaryText } from "@/lib/referrals";
import { loadReferralSummary } from "@/lib/referrals-load";
import { boughtBySamePerson } from "@/lib/payments/bought-before";
import { ALREADY_BOUGHT_MESSAGE } from "@/lib/payments/one-per-student";
import { razorpayConfig } from "@/lib/payments/razorpay";
import { createClient } from "@/lib/supabase/server";
import {
  BEST_VALUE_CARD,
  BEST_VALUE_LABEL,
  bestValuePlanId,
  planPriceText,
  summariseSubscription,
} from "@/lib/subscribe/rules";
import { cn } from "@/lib/utils";

export const metadata: Metadata = { title: "Pricing & Referral" };

// The plans page (section 12, W4-01). The plans are public data; the student's own
// subscriptions are read through RLS, named by user id because RLS lets an admin read
// everyone's. Buy works only when the Razorpay keys are configured (W4-02); without
// them the buttons stay disabled and the page says payments are not open, so a site
// without keys can never look as if it takes payment.
export default async function SubscribePage() {
  const user = await requireUser();

  // Admins do not buy plans (section 14): send them back to the console.
  if (user.role === "admin") {
    return (
      <div className="max-w-3xl space-y-4">
        <h1 className="text-2xl font-semibold">Pricing &amp; Referral</h1>
        <p className="text-sm">Admin accounts do not buy plans.</p>
        <Button asChild className="max-md:h-11">
          <Link href="/admin">Back to the admin console</Link>
        </Button>
      </div>
    );
  }

  const supabase = await createClient();
  const [{ plans, failed }, referral, subscriptions] = await Promise.all([
    getActivePlans(),
    loadReferralSummary(user.id),
    supabase
      .from("subscriptions")
      .select("status, starts_at, ends_at")
      .eq("user_id", user.id),
  ]);
  if (subscriptions.error) {
    throw new Error(`subscription lookup failed: ${subscriptions.error.code}`);
  }

  // A plan that can be bought once per person, which this person already has (DEC-74):
  // shown as such instead of a Buy button. A check that cannot be made leaves the button:
  // create-order checks again and refuses.
  const alreadyBought = new Set<string>();
  await Promise.all(
    plans
      .filter((plan) => plan.one_per_student)
      .map(async (plan) => {
        if ((await boughtBySamePerson(user.id, plan.id)) === true) {
          alreadyBought.add(plan.id);
        }
      }),
  );

  const paymentsOpen = razorpayConfig() !== null;
  const bestValue = bestValuePlanId(plans);
  const current = subscriptionLine(
    summariseSubscription(subscriptions.data ?? []),
  );

  return (
    <div className="max-w-3xl space-y-8">
      <div className="space-y-1">
        <h1 className="text-2xl font-semibold">Pricing &amp; Referral</h1>
        <p className="text-muted-foreground text-sm">
          Choose the plan that fits your preparation.
        </p>
      </div>

      <section
        aria-labelledby="current-plan"
        className="space-y-1 rounded-lg border p-4"
      >
        <h2 id="current-plan" className="text-sm font-medium">
          Your subscription
        </h2>
        <p
          className={cn(
            "text-sm",
            current.tone === "ended" && "text-muted-foreground",
          )}
        >
          {current.text}
        </p>
      </section>

      <section aria-labelledby="available-plans" className="space-y-3">
        <h2 id="available-plans" className="text-lg font-semibold">
          Available plans
        </h2>
        {failed ? (
          <Alert variant="destructive">
            <AlertDescription>
              We could not load the plans right now. Please try again later.
            </AlertDescription>
          </Alert>
        ) : plans.length === 0 ? (
          <p className="text-sm">Pricing will be announced soon.</p>
        ) : (
          <>
            {paymentsOpen ? (
              current.tone === "active" ? (
                <p className="text-sm">
                  Buying a plan while you have one adds its length to the end of
                  your current plan.
                </p>
              ) : null
            ) : (
              <p role="status" className="text-sm">
                Payments are not open yet. You will be able to buy a plan here
                soon.
              </p>
            )}
            <ul className="grid gap-4 sm:grid-cols-2">
              {plans.map((plan) => (
                <li key={plan.id}>
                  <Card
                    className={cn(
                      "h-full",
                      plan.id === bestValue && BEST_VALUE_CARD,
                    )}
                  >
                    <CardHeader>
                      {plan.id === bestValue ? (
                        <p className="text-xs font-semibold tracking-wide uppercase">
                          {BEST_VALUE_LABEL}
                        </p>
                      ) : null}
                      <CardTitle>{plan.name}</CardTitle>
                      <p className="text-xl font-bold">{planPriceText(plan)}</p>
                      {plan.description ? (
                        <CardDescription>{plan.description}</CardDescription>
                      ) : null}
                    </CardHeader>
                    <CardContent className="mt-auto">
                      {alreadyBought.has(plan.id) ? (
                        <p role="status" className="text-sm">
                          {ALREADY_BOUGHT_MESSAGE}
                        </p>
                      ) : paymentsOpen ? (
                        <BuyButton planId={plan.id} planName={plan.name} />
                      ) : (
                        <Button
                          disabled
                          aria-label={`Buy ${plan.name}`}
                          className="w-full max-md:h-11"
                        >
                          Buy
                        </Button>
                      )}
                    </CardContent>
                  </Card>
                </li>
              ))}
            </ul>
          </>
        )}
      </section>

      <section
        aria-labelledby="referral"
        className="space-y-2 rounded-lg border p-4"
      >
        <h2 id="referral" className="text-lg font-semibold">
          Refer a friend
        </h2>
        <p className="text-sm">Your referral code</p>
        <p className="font-mono text-lg font-semibold tracking-widest">
          {referral.code}
        </p>
        <p className="text-sm">
          Share this code with a friend. They enter it in the Referral code box
          when they register.
        </p>
        <p className="text-muted-foreground text-sm">
          {referralSummaryText(referral.joined, referral.paid)}
        </p>
      </section>
    </div>
  );
}
