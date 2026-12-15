# Razorpay setup: what to do once the client's account details arrive

For Ajinkya. Payments are switched off until this is done: with the three Razorpay settings empty, the Buy buttons stay disabled and the site can be live without them. Nothing here has been tried against the client's real account yet. The longer background is in `docs/DEPLOYMENT.md` (sections 2, 3 and 6).

## 1. What to ask the client for

| What | Where the client finds it | Notes |
|---|---|---|
| Access to the Razorpay dashboard, or the items below sent securely | dashboard.razorpay.com | A team-member invite to your email is better than a shared password |
| **Key ID** and **Key Secret**, Test mode | Account & Settings, API Keys, with the dashboard switched to Test Mode | The Key ID starts `rzp_test_`. The secret is shown once: copy it when it is generated |
| **Key ID** and **Key Secret**, Live mode | The same page in Live Mode, after the account is activated | The Key ID starts `rzp_live_` |
| Confirmation that the account is activated (KYC done) | The dashboard's home page | Live keys do not exist before this |

Never put a key in an email, a chat or the repository. Paste them straight into the host's settings (step 4).

Razorpay normally asks, before it activates an account, that the website shows Terms, Privacy Policy, Refund Policy and Contact Us pages. The site has all four, with the client's own text. Confirm what Razorpay asks for in the client's dashboard: this line is from general knowledge, not from their account.

## 2. Check two settings in the dashboard

1. **Automatic capture is on.** Account & Settings, Payment capture: "Automatic". The platform starts a plan as soon as Checkout says the payment succeeded, which is only safe when a successful payment is captured by itself.
2. **UPI is switched on** as a payment method, along with whatever else the client wants (cards, net banking). The platform shows every method the account allows and restricts none.

## 3. Create the webhook

The webhook is how Razorpay tells the platform that a payment succeeded when the student's browser did not (a closed tab, a dropped connection). Do this in Test Mode first, and again in Live Mode later: the two modes have separate webhooks.

1. Account & Settings, Webhooks, Add New Webhook.
2. **Webhook URL:** `https://www.pharmquest.in/api/webhooks/razorpay`
3. **Secret:** make up a long random value (a password manager's generator is fine). This is NOT the Key Secret. Keep it for step 4.
4. **Active events:** tick exactly these three and nothing else: `payment.captured`, `order.paid`, `payment.failed`.
5. Save.

## 4. Put the three values into the host

In Hostinger, in the app's environment variables, set:

| Name | Value |
|---|---|
| `NEXT_PUBLIC_RAZORPAY_KEY_ID` | the Key ID (`rzp_test_...` first) |
| `RAZORPAY_KEY_SECRET` | the Key Secret |
| `RAZORPAY_WEBHOOK_SECRET` | the webhook secret you made up in step 3 |

Then **rebuild and restart the app**. The Key ID is built into the pages, so a restart alone is not enough.

## 5. Test in Test Mode

1. Log in to the site as a student and open Pricing & Referral. The Buy buttons are enabled now.
2. Buy the 3 Months plan with one of Razorpay's test cards (their documentation lists them; no real money moves).
3. The page should say the plan is active within a few seconds.
4. In the Razorpay dashboard: Webhooks, open the webhook, and check that the delivery for this payment shows a success (HTTP 200).
5. Repeat once with a test UPI payment.
6. As the admin, check Subscriptions shows the new plan and the Overview's revenue moved.

If the plan does not activate, do not go live. Note the payment id and what the page said, and check the host's log for a line starting `[payments:`.

## 6. Go live

1. Switch the dashboard to Live Mode. Generate the live keys, and create the live webhook exactly as in step 3 (with its own secret).
2. Replace the three values in the host with the live ones. Rebuild and restart.
3. Make one small real payment yourself (the 3 Months plan). Check the plan activates and the webhook delivery succeeded.
4. Refund that payment in the Razorpay dashboard, then mark it refunded in the database (next section), so the revenue figure is right.

## 7. Refunds, and money without a plan

The platform never refunds by itself.

- **To refund:** find the payment in the Razorpay dashboard and refund it there. This does not end the student's plan. Then, in the Supabase SQL editor: `update public.payments set status = 'refunded' where razorpay_payment_id = '<the payment id>';` Until that is done the Overview still counts the money, and a referred friend whose payment was refunded still counts as a paid referral.
- **A student paid but has no plan:** wait a few minutes (the webhook usually fixes it). If it is still missing, find the payment in Razorpay by the payment id the student was shown. If Razorpay shows it captured, the fix is in the database; if not, no plan is owed.

## 8. To switch payments off again

Clear the three values in the host, rebuild and restart. The Buy buttons go back to disabled. A payment already taken is still matched when payments are switched back on.

## Not covered by the platform

- GST invoices are not produced.
- There is no admin page listing payments; use the Razorpay dashboard.
- The homepage's "50 questions for ₹1" offer is not something the platform sells yet: no plan exists for it.
