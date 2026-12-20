# PharmQuest: GPAT exam preparation platform

**Live site: <https://www.pharmquest.in>**

Subscription-based MCQ practice, previous year papers and mock tests for GPAT, with a student app and an admin console.

Stack: Next.js 16 (App Router), React, TypeScript, Tailwind CSS, shadcn/ui, Supabase (Postgres, Auth, Storage), Razorpay.

The project reference (scope, data model, security rules, decisions, task list and current status) is [docs/PROJECT_APPROACH.md](docs/PROJECT_APPROACH.md). Read it before changing anything. [CLAUDE.md](CLAUDE.md) holds the short rules for AI agents.

## Requirements

- Node.js 22 or newer (`.nvmrc` is set to 22; `npm install` refuses to run on an older Node), and npm
- A Supabase project (the free plan is enough for development)
- Git. The Supabase CLI is installed by `npm ci`; use it through `npx supabase`, no global install needed.

## Run it locally from a clean clone

1. **Install dependencies**

   ```bash
   git clone <repository-url>
   cd exam-prep-platform
   npm ci
   ```

2. **Create a Supabase project** at <https://supabase.com/dashboard>. Then, in the dashboard:
   - Authentication, Sign In / Providers, Email: keep **Confirm email** on, set the minimum password length to 8, and turn on **Secure password change**.
   - Authentication, URL Configuration: set **Site URL** to `http://localhost:3000` and add `http://localhost:3000/**` to **Redirect URLs**.
   - Project Settings, JWT Keys: use asymmetric signing keys (the default for new projects). The "signed out because your account was used on another device" message depends on it.

3. **Set the environment variables.** Copy the template and fill it in (Project Settings, API Keys for the three Supabase values):

   ```bash
   cp .env.example .env.local
   ```

   | Variable                               | Value                                                          |
   | -------------------------------------- | -------------------------------------------------------------- |
   | `NEXT_PUBLIC_SITE_URL`                 | `http://localhost:3000` (optional, not used yet)               |
   | `NEXT_PUBLIC_SUPABASE_URL`             | Project URL, `https://<project-id>.supabase.co`                |
   | `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY` | Publishable key, `sb_publishable_...`                          |
   | `SUPABASE_SECRET_KEY`                  | Secret key, `sb_secret_...` (server only, never expose it)     |
   | `NEXT_PUBLIC_RAZORPAY_KEY_ID`, `RAZORPAY_KEY_SECRET`, `RAZORPAY_WEBHOOK_SECRET` | Razorpay **test-mode** keys (the webhook secret is for the webhook route, W4-03). Leave them empty and the plans page keeps Buy disabled and the payment routes answer 503. Never use live keys here or with the browser suite |

   `.env.local` is git-ignored. Never commit real values. These variables are needed for `npm run dev`, `npm run build` and `npm start`. If a required one is missing, the app (or the build) stops with an error that names it.

4. **Create the database.** Log in, link the project (use the project id from the dashboard URL), then apply the migrations. The CLI may ask for the database password (Project Settings, Database):

   ```bash
   npx supabase login
   npx supabase link --project-ref <project-id>
   npx supabase db push --linked
   ```

5. **Load sample data** (3 subjects, 6 chapters, 18 questions with solutions, 3 placeholder plans). Safe to run twice, but only ever against a development project, never production:

   ```bash
   npx supabase db query --linked -f supabase/seed.sql
   ```

6. **Start the app**

   ```bash
   npm run dev
   ```

   Open <http://localhost:3000>. Register, then verify your email and log in. The verification link only works once custom SMTP and the email templates exist (see the email note below).

7. **Make yourself an admin.** There is no sign-up path to become an admin. Register normally, then in the Supabase SQL editor run (find your id under Authentication, Users):

   ```sql
   update profiles set role = 'admin' where id = '<your-user-id>';
   ```

### Email note

Supabase's built-in email sender only delivers to members of your Supabase project and is heavily rate-limited. It also locks the email templates, and this app needs custom templates (see section 15 of the project reference). Until custom SMTP is configured, the verification and password-reset emails will not work for other people. To create a verified test user without email, use Authentication, Users, Add user in the dashboard with "Auto Confirm User" ticked.

## Scripts

| Command                                | What it does                                                         |
| -------------------------------------- | -------------------------------------------------------------------- |
| `npm run dev`                          | Development server on port 3000                                      |
| `npm run build` / `npm start`          | Production build and server                                          |
| `npm run build:webpack`                | The production build the live host (Hostinger) runs                  |
| `npm run lint`                         | ESLint                                                               |
| `npm run typecheck`                    | Generates Next route types, then runs the TypeScript compiler        |
| `npm test`                             | Unit tests (Vitest), pure logic only                                 |
| `npm run test:rls`                     | The RLS proof against the linked Supabase project (development only) |
| `npm run format` / `format:check`      | Prettier                                                             |
| `scripts/demo-accounts.mjs`            | Demo accounts and data for the client demo, see [docs/DEMO.md](docs/DEMO.md) |

A task is done when lint, typecheck, build and tests all pass.

## Browser tests

`npm run test:e2e` drives a real browser (Playwright, Chromium) through the homepage and the static pages, registration and email verification, sign-in, the single-device lock, practice mode, the timed tests and their results, payments and the webhook, and the admin screens (subjects, questions, the bulk upload, tests, reports, people and the overview), and checks the database behind them. `e2e/phone.spec.ts` visits every page at 320, 360 and 390 px and fails if a page of the app is not in it; `e2e/security-headers.spec.ts` and `e2e/rate-limits.spec.ts` check the security headers and the abuse limits (`docs/SECURITY_REVIEW.md`). It covers what the unit tests cannot: the two-device lock matrix, that no explanation or answer key reaches the page before it should, a dropped connection, two tabs, and a test that runs out of time.

- **Development project only.** It creates and deletes real users with the secret key, so it needs `.env.local` (the same file `npm run dev` uses) and must never point at production. It is not part of CI. **Optional guard:** add `E2E_PROJECT_REF=<the development project's reference>` (the first part of its `<ref>.supabase.co` address) to `.env.local`, and the suite refuses to start unless `NEXT_PUBLIC_SUPABASE_URL` is exactly that project. Unset, empty or misspelled means no check, so confirm it works once with a wrong value (the run stops at once). It cannot see a server already running on port 3000 (below). Do this before the suite is ever used with a second project.
- **First time:** `npx playwright install chromium`.
- **Payment tests:** `e2e/payments.spec.ts` needs `NEXT_PUBLIC_RAZORPAY_KEY_ID` and `RAZORPAY_KEY_SECRET` set in the environment the app runs in (made-up values are enough: Checkout is replaced by a stand-in and orders are made in the database). One test asks the app to create a real order at Razorpay and is skipped, visibly, unless the key is a real `rzp_test_` key. `e2e/webhook.spec.ts` also needs `RAZORPAY_WEBHOOK_SECRET` (any value: the suite signs its deliveries with it). The suite refuses `rzp_live_` keys.
- **What it makes:** users `e2e-...@example.test`, and subjects, questions, tests and plans named `E2E ...`, all deleted when it ends. If a run is killed, the next run sweeps what was left behind (only those names).
- **How it runs:** it builds the app and starts it, then runs one test at a time. If a server is already on port 3000 it is used as it is: make sure that server points at the same Supabase project as `.env.local`, or the app and the test helpers will talk to different databases. A full run takes about 40 minutes on a steady connection (271 tests in 27 files; 21 are skipped when the Razorpay variables are not set). Run it no more than once every few minutes: Supabase limits sign-ins per IP address (about 30 per 5 minutes), and a run makes a few dozen sign-in attempts (the number grows with the specs).
- **The clocks:** the "time runs out" tests move a deadline to a few seconds from now, so the computer's clock must be within a few seconds of the database's (any computer that syncs its time is).
- **One spec:** `npx playwright test e2e/auth.spec.ts`. After a failure, `npx playwright show-trace test-results/<test>/trace.zip` shows what happened.
- Credentials are generated per run and held in memory; none is committed. A trace of a failed test (`test-results/`, git-ignored) records what was typed, including that run's throwaway password, and is deleted with the folder.

## Database

- Change the database only with a new file in `supabase/migrations/` (`npx supabase migration new <name>`), then `npx supabase db push --linked`. Never edit a migration that has been applied.
- Every table has row level security on, and the answer key (`question_solutions`) has no user-level access at all. After any migration that touches policies, grants or functions, run the isolation proof (development project only). A pass is reported as an error whose message starts with `PASS:` (the script always rolls back, so it keeps no data):

  ```bash
  npm run test:rls
  ```

- After each migration, regenerate the types:

  ```bash
  npx supabase gen types typescript --linked > src/types/database.ts
  ```

## Layout

```
docs/                project reference (source of truth)
supabase/            migrations, seed data, RLS test script
src/app/             routes: (marketing), (auth), (student), admin, auth, api (payments, webhooks)
src/components/      ui (shadcn), admin, auth, blog, dashboard, marketing, practice, subscribe, tests
src/content/         homepage, About Us, contact and policy text
src/lib/             env, supabase clients, auth, validation, formatting, admin helpers,
                     import (bulk upload parsing), practice rules
src/proxy.ts         session refresh and route guards (Next.js 16 proxy)
```

## Deployment note

The live site, <https://www.pharmquest.in>, runs on Hostinger's managed Node.js hosting, with its own Supabase project in Mumbai, separate from the development one. A merge to `main` does not deploy: each release is uploaded as a zip made with `git archive` and built there with `npm run build:webpack`. Online payments are not switched on yet.

**The step-by-step runbook for the production Supabase project and the host is `docs/DEPLOYMENT.md`; what the security review found and what to set in the production project is `docs/SECURITY_REVIEW.md`.**

The server needs Node 22 or newer (OQ-10 in the project reference). Install **dev dependencies** on the build host (`npm ci` without `--omit=dev`, and no `NODE_ENV=production` before it): the build needs `typescript`, `tailwindcss` and `shadcn`. The environment variables above must be set at build time as well as at run time.

`supabase/config.toml` mirrors the Auth settings (confirmation on, minimum password 8, secure password change). Read it before ever running `supabase config push`. The hosted Auth "OTP expiry" must stay at 1 hour or less, or `EMAIL_LINK_EXPIRY_MINUTES` in `src/lib/auth/stale-signup.ts` must be raised with it.

The bulk question upload sends a file of up to 5 MB to a Server Action, so `next.config.ts` raises the Server Action body limit to 6 MB. A reverse proxy in front of the app (nginx and similar default to 1 MB) must allow request bodies of at least 6 MB, or the upload fails.

CI (`.github/workflows/ci.yml`) runs lint, typecheck, format check, unit tests and a build on every push to `main` and every pull request. The RLS proof and the browser tests need a real Supabase project and are run by hand.

## Status

See section 1 of the project reference for what is done and what is next.
