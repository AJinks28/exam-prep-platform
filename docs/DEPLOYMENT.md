# Production setup and deployment runbook (W5-05, W5-06)

For the person who creates the production Supabase project and puts the app on the host. Written 2026-11-16 from the code and the security review (`docs/SECURITY_REVIEW.md`); **nothing in it has been run against a production project or the real host yet**: both are outside this repository's reach until they exist. Where a step depends on something not yet known it says so. Never run the RLS proof (`npm run test:rls`) or the browser suite (`npm run test:e2e`) against production: they create and delete real users and data.

## 0. What has to exist first (the client's side)

| Item | Why | Open question |
|---|---|---|
| A Supabase organisation in the client's account, on a paid plan | The free plan pauses projects and cannot carry exam-day traffic; the auth rate limits are project settings | OQ-16 |
| A Node-capable Hostinger plan (Node 22 or newer), a domain with HTTPS | The app is a Node server (`next start`); plain shared hosting will not run it | OQ-10 |
| A transactional email provider (SMTP) | Sign-up verification and password reset cannot be sent in real use without one (the built-in sender mails only the team and is heavily limited) | OQ-15 |
| Razorpay: automatic capture on, test mode first, live keys later | `payment.captured` and `order.paid` only arrive for captured payments | OQ-22, OQ-24 |
| The real plans (names, prices, lengths) | The database starts with **no plans**: they are in `supabase/seed.sql` only, never in a migration | OQ-02 |
| The contact details and the platform name for the static pages | They are placeholders (`src/content/legal.ts`, `src/content/home.ts`) | OQ-11 |

## 1. The production Supabase project (W5-05)

1. **Create the project** in the client's organisation, region Mumbai (or the nearest to the students), a strong database password kept by the client. Note the project reference.
2. **Authentication settings** (dashboard; the full list with reasons is section 7 of `docs/SECURITY_REVIEW.md`): Confirm email on; minimum password length 8; Secure password change on; asymmetric JWT signing keys; Site URL = `https://<domain>`; Redirect URLs = `https://<domain>/**` only; OTP expiry 1 hour or less; custom SMTP with link tracking off, then the two email templates from section 15 of `docs/PROJECT_APPROACH.md` (`{{ .TokenHash }}` links to `/auth/confirm`); the rate limits raised for exam day (sign-in and sign-up, token refresh, verification, emails). Do **not** run `supabase config push` (the local `config.toml` is for development).
3. **Apply every migration** in `supabase/migrations/` (the count is in `docs/SESSION_HANDOFF.md`), and do it **before the app is deployed**: the app reads columns that later migrations add (for example `plans.one_per_student`, migration 18), so an app deployed first fails on every plans page and on every payment start. The CLI uses whichever project the folder is linked to, and your folder is linked to the development project: linking it to production would point `npm run test:rls` and the browser suite at production the next time someone runs them. Do the push from a **separate clone** (`git clone` into another folder, `npx supabase link --project-ref <production ref>`, `npx supabase db push --linked`), then delete that clone, or relink your folder to the development project straight afterwards. Check with `npx supabase migration list --linked` that local and remote show the same list.
4. **Create the plans** (the SQL editor, one insert; replace the values; `price_paise` is rupees times 100; `duration_days` is 30 for a month, 365 for a year; they are active by default). Not `seed.sql`: it holds sample questions and placeholder plans.

   ```sql
   insert into public.plans (name, description, price_paise, duration_days, display_order, one_per_student) values
     ('3 Months', null, 34900, 90, 1, false),
     ('6 Months', null, 54900, 180, 2, false),
     ('12 Months', null, 74900, 365, 3, false);
   ```

   `one_per_student` is `true` for a plan that one person may buy only once (the short intro plan: DEC-74); a person is one email, so `a.b+x@gmail.com` and `ab@gmail.com` are the same. A plan cannot cost 0 (`price_paise` must be above zero). A student who pays for such a plan a second time gets the money recorded and no plan: find it in the Razorpay dashboard (the host's log shows `[payments:webhook:attention]` with `duplicate_plan`, and the student was told on the page) and refund it by hand.
5. **The first admin**: register normally through the site, verify the email, then in the SQL editor `update public.profiles set role = 'admin' where id = '<that user's id>';` (section 10.1 of the approach doc). There is no other way to become an admin.
6. **The content**: the client's question bank (about 38,000 questions in 40 subjects), the 34 previous year papers and the twelve blog posts. The question bank and the papers were loaded into the development project by scripts outside the repo (DEC-79, DEC-81): the admin upload takes 5,000 rows a file, creates no subject or chapter and cannot load a paper, so the same scripts are run again for production, against the client's files, with the same checks. The blog posts are `supabase/seed-blogs.sql`, run once after the client approves them (OQ-30). Do not run `supabase/seed.sql` here: it is sample data.
7. **Keys**: from Project Settings, API Keys: the project URL, the publishable key and the secret key go into the host's environment (section 2), nowhere else.
8. **Check from the Supabase dashboard**: the Security Advisor shows no table without RLS; no storage bucket exists; the Auth settings above are as listed.

## 2. The host (W5-06)

**Hostinger's managed Node.js hosting, as its help articles describe it (read 2026-12-16, DEC-87; nothing tried on a real account):** it builds Next.js with `output: "standalone"` and starts the server itself; for this Next version the build must use webpack (`next build --webpack`); one process per app, which **stops after a time without traffic** and starts again on the next request (the abuse limits below are counters in that process, so they start from zero each time); `pharmquest.in` and `www.pharmquest.in` are two processes if both are attached, so attach one and redirect the other; Node 22 is selectable; SSL is issued for a domain pointed by an A record. Not documented: the largest request body (the bulk upload sends up to 5 MB) and the hop count behind the visitor's address. **The build command there is `npm run build -- --webpack`** (DEC-88: `postcss.config.mjs` compiles the styles for a webpack build; a standalone webpack build was run and opened in a browser locally, and the real host has not been tried). If Hostinger does not set standalone output itself, add `output: "standalone"` to `next.config.ts` for the deploy.

**Environment variables** (set at build time **and** at run time: the build stops with an error naming a missing one):

| Name | Value | Visibility |
|---|---|---|
| `NEXT_PUBLIC_SUPABASE_URL` | production project URL | public |
| `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY` | publishable key | public |
| `SUPABASE_SECRET_KEY` | secret key | **server only** |
| `NEXT_PUBLIC_RAZORPAY_KEY_ID` | Razorpay key id (`rzp_test_` first, `rzp_live_` later) | public |
| `RAZORPAY_KEY_SECRET` | Razorpay key secret | **server only** |
| `RAZORPAY_WEBHOOK_SECRET` | the webhook's own secret (not the key secret) | **server only** |
| `NEXT_PUBLIC_SITE_URL` | `https://<domain>` (optional, not used yet) | public |

**Payments off switch:** leave the three Razorpay variables empty and the plans page keeps Buy disabled and the payment routes answer 503. Use it to open the site before payments are ready, and to close payments if something goes wrong.

**Before every build:** `npm audit --omit=dev` must say 0 vulnerabilities (an advisory published since the last deploy is a reason to upgrade `next` first: `docs/SECURITY_REVIEW.md` section 4).

**Build and run:** `node -v` (22 or newer), `npm ci` (dev dependencies included, no `NODE_ENV=production` before it: the build needs `typescript`, `tailwindcss` and `shadcn`), `npm run build`, `npm start` (listens on the port in `PORT`, default 3000) under a process manager that restarts it. **Exactly one instance**, and ask Hostinger whether its Node hosting starts several workers (unverified): the abuse limits (`src/lib/security`) are counters in the process's memory, so a second instance or worker would count separately and a restart clears them.

**The reverse proxy in front of the app** (Hostinger's, or nginx):

1. It must pass the visitor's address in `X-Forwarded-For` as the **last** entry, with exactly one proxy in front (`TRUSTED_PROXY_HOPS = 1` in `src/lib/security/client-ip.ts`; a CDN plus the host's proxy is two hops). Only that header is read (a port after the address is fine; `X-Real-IP` is ignored). Two things go wrong silently, so check both on the real host with the two-network test in the smoke test below: a missing header only logs `[security:no-client-address]` (at most once a minute) and switches every address limit off; a second proxy hop logs nothing and makes every visitor look like one address, so the limits block everybody together after 15 failed sign-ins or 60 registrations in an hour.
   The app must be reachable **only through the proxy**: bind it to loopback (`next start -H 127.0.0.1 -p <port>`) or firewall its port. A visitor who can reach the port chooses the whole header, can rotate addresses past every limit, or can send somebody else's address to lock them out.
2. Request bodies up to **6 MB** (the bulk upload sends up to 5 MB; nginx defaults to 1 MB).
3. HTTPS only (the app sends `Strict-Transport-Security: max-age=2592000`, 30 days; raise it to a year in `next.config.ts` after a month of stable HTTPS); redirect http to https.
4. No cache in front of the app: pages are `Cache-Control: no-store` and signed-in pages must never be shared.

**UPI (DEC-77):** the platform restricts no payment method: Checkout shows what the Razorpay account allows. Before opening payments, check in the dashboard that **UPI is switched on**, make one UPI payment in test mode and, when the live keys are in, one small live UPI payment, and see the plan activate each time (unverified: nobody has tried UPI against this account yet).

**Razorpay dashboard:** Settings, Webhooks, add `https://<domain>/api/webhooks/razorpay` with its own secret (put in `RAZORPAY_WEBHOOK_SECRET`) and the events `payment.captured`, `order.paid` and `payment.failed` only. Make one **test-mode** payment first and watch it arrive (the host's log shows no `[payments:webhook]` error and the plan is active); only then put the live keys in and repeat once with a small real payment (refunded by hand in the dashboard: refunds are manual and do not end the plan, OQ-13, RISK-28b).

## 3. Smoke test after every deploy

Run it in this order; stop at the first failure and use the off switch or the rollback below.

1. `https://<domain>/` loads over HTTPS; the response headers include `Strict-Transport-Security: max-age=2592000`, `X-Content-Type-Options`, `X-Frame-Options` and `Referrer-Policy`, and no `X-Powered-By`.
2. The footer's eight pages (About Us, Terms, Privacy, Cookie Policy, Refund, Disclaimer, Contact, Copyright & Intellectual Property Rights Policy) open. The six policies and About Us are the client's own text (DEC-85, DEC-86) and show no notice; Contact Us shows the client's email address and Instagram page (DEC-87).
3. Register with a real mailbox; the verification email arrives; its link lands on the login page with "Email verified"; log in.
4. The plans page lists the real plans with the right prices.
5. Buy a plan with a small real payment; the plan is active within seconds; refund it in the Razorpay dashboard.
6. Practice a few questions, take a test, open the results and the dashboard.
7. Log in on a second device: the first is signed out with the "another device" message (this needs asymmetric JWT signing keys).
8. Admin login; the overview, students and subscriptions pages load.
9. In the host's log: no `[security:no-client-address]`, no `[payments:...:db]` or `:attention` lines.
10. The **two-network check**: from one network make five wrong-password sign-ins for the same email (the sixth says "Too many attempts"), then sign in correctly from a second network (another mobile connection): it must work. If it is blocked too, visitors are reaching the app as one address (a second proxy hop, or no header): fix the proxy before opening the site.

## 4. Rollback and what cannot be rolled back

- **The app:** redeploy the previous commit (`git checkout <previous tag>`, build, restart). Keep the previous build folder until the smoke test has passed.
- **The database:** migrations only go forward; never edit an applied one. A bad migration is fixed by a new migration that replaces the function or policy (migrations 12 and 16 are examples), and a destructive change needs a backup first (Supabase's daily backups on a paid plan, or a point-in-time export taken just before).
- **Payments:** the off switch above; a payment already taken is matched by the webhook when it is switched back on (the order is in the database, the activation is idempotent).

## 5. After launch

Watch the host's log for the lines above and for Razorpay's webhook delivery log (Razorpay retries a failed delivery for a while; the app answers 200 to everything a retry cannot change, so a retry only happens when the database failed). Revisit, with a real payment to test against, a Content-Security-Policy (DEC-71 explains why there is none), and the Supabase auth limits against real traffic.

## 6. Money without a plan (a duplicate payment, DEC-74, RISK-33)

A student who pays for a plan that can be bought once, and already has it, has the money taken and no second plan: the payment is recorded as `paid` with no subscription, the page told the student to contact you, and the host's log shows `[payments:webhook:attention]` with `duplicate_plan` (no ids: the log never holds them). No admin page lists such payments, and nothing marks a payment refunded when you refund it in Razorpay, so do both steps below. In the Supabase SQL editor (it runs as the owner and can read emails):

```sql
-- Paid payments that have no plan, newest first.
select p.razorpay_order_id, p.razorpay_payment_id, p.amount_paise, p.paid_at, u.email
from public.payments p
join auth.users u on u.id = p.user_id
left join public.subscriptions s on s.payment_id = p.id
where p.status = 'paid' and s.id is null
order by p.paid_at desc;
```

1. Refund that payment in the Razorpay dashboard, by its payment id.
2. Then mark it, so that revenue is right and a repeated confirmation cannot start a plan from money that was returned (the payment becomes `not_payable`): `update public.payments set status = 'refunded' where razorpay_payment_id = '<the payment id>';`

The same two steps apply to any refund (OQ-13): the app never learns of a refund by itself.
