# Security review (W5-04), 2026-11-16

What was checked, how, and what it found; what was changed; what is left for the production project (W5-05) and the host (W5-06). The decisions are DEC-71 in `docs/PROJECT_APPROACH.md`; the risks are RISK-13, 18, 23, 26 and the new ones there. "Verified" means run against the real thing in this review; everything else is said to be unverified.

## 1. Row Level Security and grants (against the live development project)

Read-only queries through `npx supabase db query --linked`, independent of `supabase/tests/rls.sql` (which also passed twice on 2026-11-14, 437 checks).

| Check | Result |
|---|---|
| Tables in `public` | 15, all with RLS enabled, none forced; no table without RLS |
| Views, materialised views, storage buckets, realtime-published tables | 0, 0, 0, 0 |
| Policies | 30; every table's policies match section 9 (students read their own rows; admins read all and write only the content tables; `plans` and `subjects` readable by visitors, active rows only) |
| Table grants to `anon` | `SELECT` on `plans` and `subjects` only |
| Table grants to `authenticated` | none on `question_solutions`; `SELECT` only on `attempts`, `device_sessions`, `payments`, `payment_events`, `profiles`, `subscriptions`; no `DELETE` on `tests` or `question_reports` |
| Column grants | `attempt_questions` omits `is_correct`; `profiles` can be updated only in `full_name` and `mobile` (so never `role`) |
| Functions in `public` (24) | none executable by `anon`; `authenticated` can run only `is_admin` and `current_user_has_active_subscription` (the policies need them); every other function is `service_role` only; every function has `search_path = ''` |
| Default privileges | Supabase's own defaults grant new objects created by `supabase_admin` to `anon` and `authenticated`; objects the migrations create (as `postgres`) get `service_role` only, and the RLS proof fails if a table or function is left open. **A table created by hand in the dashboard SQL editor would be exposed**: create tables only through migrations |

**Update 2026-11-21:** migration 19 added `student_exports` (the record of each download of student data: RLS on, an admin can read it, nobody can write it through the API), so the count is now 16 of 16; the proof (`supabase/tests/rls.sql`) covers its grants and policy, and the functions that read other accounts' emails are `service_role` only.

Not checked: the Supabase Auth settings of the project (they are not readable from the database; section 5), and the production project (it does not exist yet).

## 2. Secrets

| Check | Result |
|---|---|
| Server secrets in the browser bundle | The built `.next/static` (38 files) holds neither the value nor the name of `SUPABASE_SECRET_KEY`, `RAZORPAY_KEY_SECRET` or `RAZORPAY_WEBHOOK_SECRET`; the scanner was shown to work (strings that must be in client code were found). The three `NEXT_PUBLIC_` values are not in the bundle either: no browser code uses them (the browser has no Supabase client, DEC-06, and the Razorpay key id reaches the page through the create-order answer) |
| Server-only code in client components | No `"use client"` file imports the admin client, `lib/env`, `server-only` modules or the Razorpay and signature code |
| Where the admin client is used | 18 server files (actions, route handlers, loaders); each starts from `requireUser()`, `requireAdmin()` or the route's own check (section 9 of the approach doc) |
| Logs | Every `console.*` in `src` logs a code, a name, an id or the message of one of our own errors (a few, such as `[auth:end-session]`, log `error.message`; none was found to carry user text); none logs an email, a mobile number, a card or payment detail, or text a user typed |
| Repository and history | A scan of every branch for secret-shaped strings found none (W5-02); the only env file ever committed is the template. The client's two spreadsheets are now in `docs/` on purpose (DEC-70) |

## 3. Headers

Before: `X-Content-Type-Options`, `Referrer-Policy` and `X-Frame-Options` on every response, including redirects and API errors; `X-Powered-By: Next.js` was announced. Changed (and now tested for eight kinds of response in `e2e/security-headers.spec.ts`): `Strict-Transport-Security: max-age=2592000` (30 days for now, to be raised to a year after a month of stable HTTPS, because a certificate mistake is remembered for as long as it says; no `includeSubDomains`, no preload; browsers ignore it on plain http, so it does nothing on localhost) and no `X-Powered-By`.

**Not added, on purpose (DEC-71):** a `Content-Security-Policy` (it would have to allow Razorpay's Checkout script, frames and API hosts, and cannot be proved safe without a real payment; a wrong one breaks payments silently) and a `Permissions-Policy` (Razorpay's frame may need the payment request API). Revisit after launch with a real payment to test against. Pages are `Cache-Control: no-store` (tested on `/`, `/login` and `/terms`), so a shared cache cannot hold a signed-in page.

## 4. Dependencies

`npm audit` is a point in time. On 2026-11-16 `npm audit --omit=dev` found **0** vulnerabilities; on 2026-11-17 it found **1 moderate in `next` 16.3.0 to 16.4.4** (GHSA-mfr8-8qww-v76h: information disclosure across root params when a `'use cache'` function is also called through `unstable_cache()`, CVSS 6.3, a race on a cold start; patched in 16.4.5). **This app uses none of the three** (no `'use cache'`, no `unstable_cache`, no root params), so it was not exploitable here; the advisory had been published after the first audit, and Next's development overlay showed it as a "Security Insight" badge (which also sat over buttons at narrow widths and broke two browser tests: a development-only effect). **Upgraded `next` and `eslint-config-next` from 16.4.3 to 16.4.6 (the latest), pinned exactly**: the production audit is back to 0. Tested in a clean clone with its own `node_modules`: `npm ci` is consistent with the lockfile, typecheck, lint, format check, unit tests and build exit 0, and the whole browser suite ran against the production build.

`npm audit` (all) lists 13 (2 low, 11 moderate; 22 on 2026-11-02), every one in development tooling (`eslint-config-next`'s `@typescript-eslint` packages and `minimatch`; the `shadcn` CLI, `deepmerge`, `ts-morph`); the suggested fixes are breaking downgrades, so none was taken. Production installs keep the dev dependencies only on the build host. **Run `npm audit --omit=dev` again on the day of deployment and at every deploy.**

## 5. Abuse protection

### What the hosted Supabase Auth does (verified against the development project)

Every auth call comes from this server, so Supabase sees one address. A probe of 36 wrong-password sign-ins from one address was limited at the 36th (a burst of 30 and a refill), and **a different `X-Forwarded-For` value, or none, was limited just the same**: Supabase limits by the address that connects, not by a forwarded one. So (a) visitor addresses cannot be forwarded to Supabase, and (b) the limit cannot be dodged by forging the header. All students share one sign-in budget of about 30 per 5 minutes. Supabase's documentation (the production checklist) lists per-address limits of 360 verifications and 1,800 token refreshes an hour, and says the limits can be changed in the dashboard (Authentication, Rate Limits; whether a free plan may change them was not verified), and that with custom SMTP "30 new users per hour" is the default limit on emails.

**These are exam-day capacity limits the app cannot lift: they are settings of the production project.** Raise them in W5-05 (section 7).

### What the app now does (DEC-71)

In-process counters, no library and no database (`src/lib/security`, wired in `src/lib/auth/actions.ts`, the create-order route and the report action; 40 unit tests for the counters, the address reader and every number; `e2e/rate-limits.spec.ts`):

| Action | Limit |
|---|---|
| Sign-in | Counted **before** Supabase is asked (so a burst of parallel attempts cannot all pass a check that none has been counted for), given back when the attempt was not a wrong password: 5 per address and email per 15 minutes and 15 per address per 5 minutes. A right password is never counted and clears that email's failures for that address. Same answer for an email with no account. **No limit per email alone**: it would let anyone lock a student out by guessing at them |
| Registration | 60 attempts per address per hour, checked before anything is read |
| Password reset and "send the verification email again" (each counted on its own) | 3 per address and email per hour (so one address cannot use up a victim's mail), 20 per address per hour, and a high cap of 30 per email across addresses (it takes about ten addresses to lock one email out, and mail-bombing stays under Supabase's own limit of one mail a minute per email). An attempt is counted only when all three allow it, so an address that is already over its limit cannot fill the counters with new keys. The email counts whether or not the account exists |
| Starting a payment (`create-order`) | 10 per student per 10 minutes, every call counted, checked before the body is read (RISK-26b) |
| Reporting a question | 30 per student per hour, every report counted (RISK-23a) |

The address is the last `X-Forwarded-For` entry (what one trusted proxy adds; anything a visitor puts in front is ignored; `TRUSTED_PROXY_HOPS` in `client-ip.ts`); a port after it (`1.2.3.4:5678`, `[2001:db8::1]:443`) is read, and **`X-Real-IP` is ignored** (a visitor can write it when the proxy does not overwrite it). **This is sound only if the app is reachable only through the proxy**: a visitor who can reach the app's own port chooses the whole header, can rotate addresses past every limit, or can send another visitor's address to lock them out (section 7). An IPv6 address counts as its /64 (one household or office holds a whole /64, so rotating through its addresses gains nothing) and an IPv4-mapped IPv6 address counts as its IPv4 form. With no such header (local development) the address limits are switched off, never one shared bucket; **in production that is logged** (`[security:no-client-address]`, at most once a minute) because it means the proxy is not reporting visitor addresses. The numbers are generous because a college or office shares one public address.

**Limits of the app's counters, stated plainly:** they bound what one visitor can spend of the shared budget; they cannot make the shared budget bigger. They live in one Node process: a restart clears them, and several instances would not share them. They depend on the host's proxy reporting the visitor's address in `X-Forwarded-For` with exactly one proxy in front (W5-06 must check this on the real host; a wrong value makes every visitor look like the proxy, which would block everybody after 15 failures or 60 registrations in an hour). The per-address cap of 15 failed sign-ins per 5 minutes protects the shared budget from one address spending all of it, and it also means one abuser on a shared address (a hostel, a college) can lock that address out for a while. Its right number depends on what the production project's sign-in limit is raised to: set `AUTH_LIMITS.loginFailuresPerIp` to about half of it. There is no per-email limit on registration (`signUp` sends mail); plus-addressing is not collapsed, so mail to one inbox through `register` is bounded only by the 60 an hour per address.

### Still open, for the owner (OQ-28)

A Supabase CAPTCHA (Cloudflare Turnstile or hCaptcha) on sign-up and password reset is the only thing that also stops a direct call to Supabase's sign-up endpoint with the public key, which bypasses the app entirely: the terms box (DEC-68), the mobile-number check and every limit above. It needs a third-party script on `/register` and a token passed to Supabase, and a switch in the project's dashboard. Recommended before a public launch of registration; not built without the owner's yes.

### What the automated review of the first version found, and what was done

A security scan of the first commit (run automatically on every commit) found three issues, all confirmed and fixed: a race between checking and counting a sign-in (now counted before the await and given back when it was not a wrong password); the per-email mail limit that let anyone use up a victim's three resets (now per address and email, plus a higher cap per email); and IPv6 addresses that could be rotated to dodge a per-address limit (now bucketed by /64). It also asked for a limit per email alone for sign-ins and for failing closed when the address is unknown: **both declined on purpose**: a per-email sign-in limit is a lock-out switch for anyone who can send requests, and failing closed would lock every visitor out behind a proxy that does not report addresses (the production log line and the checklist below are the answer). A later notice from the same scan about `if (false as boolean)` was one of my own temporary mutation checks, restored right after.

An independent security review of the finished branch found nothing that blocks and six things to fix, all done: the mail limiter counted before it checked (an address over its limit could still create counters and push others out; now every limit is looked at first and an attempt counted only when all allow it), the cross-address per-email cap of 10 was easy to exhaust (now 30), reset and resend shared one count (now separate), a port in the proxy's entry silently switched the limits off (now read), `X-Real-IP` could be written by a visitor (now ignored), and eviction rescanned the map for every new key at capacity (now amortised). It also asked for HSTS to start short (done: 30 days), for the docs to say the app must be unreachable except through the proxy, that a two-hop proxy chain is not detected by the log line, and that the worker count on the host is unverified (all added to section 7), and noted that a sign-in limit per address can lock a shared address (stated above). One question it left open was settled by a committed test: Supabase checks the password before the confirmation, so a wrong password on an unconfirmed account is "incorrect email or password" and the "unverified" answer, which the limits treat as proof of a right password, cannot be reached without it.

## 6. Other findings and what was not checked

- **Registration reveals whether a mobile number is registered** (RISK-13, DEC-28): unchanged; the registration limit and a CAPTCHA are the mitigations.
- **Not checked:** the Supabase project's Auth settings (confirm email, password policy, secure password change, JWT signing keys, OTP expiry, Site URL and redirect URLs: they are not in the repository and the production project does not exist; list in section 7); a load test of sign-in and registration against a hosted project (the probe measured the limit, not capacity); the host (proxy, TLS, HTTP versions, request size limit); a penetration test; the Razorpay dashboard settings.

## 7. Checklist for the production Supabase project (W5-05) and the host (W5-06)

Supabase project, in the client's account, region near the users (Mumbai, OQ-16), paid plan:

1. Apply every migration with `supabase db push`, before the app is deployed; never run the RLS proof or the browser suite against it; create no table by hand (section 1).
2. Authentication, Sign In / Providers, Email: **Confirm email on**, minimum password length 8, **Secure password change on**.
3. Authentication, URL Configuration: Site URL = the production domain; Redirect URLs = `https://<domain>/**` only (not localhost).
4. Project Settings, JWT Keys: **asymmetric signing keys** (the other-device message depends on it).
5. **Custom SMTP** (OQ-15), link tracking off, then the two email templates of section 15; the default of 30 new users an hour with custom SMTP must be raised.
6. Authentication, Rate Limits: raise the **sign-in and sign-up** limit (30 per 5 minutes per address), the **token refresh** limit (all students refresh through this one server address), the **verification** limit (360 an hour: every sign-up confirmation and every reset link is one) and the **email** limits, sized for exam day (for example the number of students expected to log in within five minutes). Check that the plan allows it.
7. OTP expiry 1 hour or less (or raise `EMAIL_LINK_EXPIRY_MINUTES` in `stale-signup.ts`).
8. Decide OQ-28 (CAPTCHA) and OQ-27 (record acceptance of the terms).
9. The seed's plans are placeholders: insert the client's real plans (OQ-02); never load `seed.sql` into production.
10. Keep the secret key and the Razorpay secrets only in the host's environment.

Host:

1. Node 22 or newer, dev dependencies installed on the build host, **exactly one** `next start` process under a process manager (the in-process counters need exactly one). **Ask Hostinger whether its Node hosting starts several workers** (unverified): if it does, the counters are per worker and the limits are weaker than written.
2. The reverse proxy must pass `X-Forwarded-For` with the visitor's address as its **last** entry, with exactly one proxy in front of the app (a CDN plus the host's proxy is two: change `TRUSTED_PROXY_HOPS`, or all visitors look like the proxy). The app must be **reachable only through that proxy**: bind it to loopback (`next start -H 127.0.0.1 -p <port>`) or firewall its port. Allow 6 MB request bodies (bulk upload, RISK-20) and serve HTTPS (the HSTS header assumes it).
3. The Razorpay webhook: `https://<domain>/api/webhooks/razorpay`, its own secret, the events `payment.captured`, `order.paid`, `payment.failed`; live keys only after one real delivery has been seen working (OQ-24).
4. No CDN cache in front of authenticated routes.
5. A smoke test after deploy: register, verify the email, log in, buy a plan with a small real payment and refund it, take a test, admin login, open `https://<domain>/` to confirm the headers (`Strict-Transport-Security` present, no `X-Powered-By`), and do the **two-network check**: from one network make five wrong-password sign-ins for the same email (the sixth must say "Too many attempts"), then sign in correctly from a second network (a different mobile connection will do): it must work. If the second is blocked too, every visitor is reaching the app as one address (a second proxy hop, or the header is missing) and the limits would block everybody. Then raise `max-age` of `Strict-Transport-Security` to a year (`next.config.ts`) after a month of stable HTTPS.
