# Accounts and access needed to put PharmQuest live

Two parts: what the client does to give Ajinkya access (send them part 1), and what Ajinkya sets up (part 2). Written 2026-12-16. Steps that name a menu in someone else's product are from general knowledge of those products, not checked against the client's own screens: the wording of a menu may differ slightly.

Decisions already taken (the call of 2026-12-16):
- **Database (Supabase):** in Ajinkya's own Supabase account, on the free plan, with no backups. The client needs to do nothing for it. See "The risk you have accepted" in part 2. **Changed 2026-12-17 (DEC-89):** for the demo of 18 December the existing development project is the live one; no new project is made. Part 2's Supabase steps 1 to 3 are replaced by `docs/DEPLOYMENT.md`, "Demo launch of 18 December 2026".
- **Email:** sent from the client's existing mailbox, `founder@pharmquest.in`, which is a GoDaddy mailbox (the domain's mail records point to GoDaddy's mail servers).
- **Razorpay:** on hold. `docs/RAZORPAY_SETUP.md` is the guide for when the account details arrive.

## Part 1. For the client: giving access

### 1. Hostinger (the web host)

Buy the plan first (see the note at the end of this part), then:

1. Log in to Hostinger.
2. Click your profile picture at the top right, then **Account Sharing** (in some accounts: Account Information, then Account Access).
3. Choose **Grant access**.
4. Enter Ajinkya's email address (he will tell you which one).
5. Choose access that lets him **manage** the hosting (not view-only), and confirm.

He gets an email and accepts. You keep ownership and can remove his access at any time from the same page. Do not share your Hostinger password.

### 2. GoDaddy (the domain pharmquest.in)

Ajinkya needs to change two DNS records so the domain opens the new site. Your email keeps working: he will not change the nameservers or the mail records.

1. Log in to GoDaddy.
2. Click your name at the top right, then **Account Settings**, then **Delegate Access**.
3. Under "People who can access my account", choose **Invite to Access**.
4. Enter his name and email address.
5. Access level: **Products & Domains** (the one that allows managing domains without seeing payment methods).
6. Send the invitation.

Remove the access from the same page when the site is live.

### 3. The mailbox founder@pharmquest.in

The site has to send two kinds of email by itself: "verify your email" when a student registers, and "reset your password". It will send them from your mailbox. Ajinkya needs:

- the mailbox's **password**, or better, a separate mailbox made only for this (for example `noreply@pharmquest.in`) and its password, so your own mailbox's password is never shared;
- to know which GoDaddy email product it is (GoDaddy sells two: "Professional Email / Workspace Email" and "Microsoft 365 from GoDaddy"). The name is on the Email & Office page of your GoDaddy account.

Send the password by a safe route (say it on a call, or use a password manager's share link), never in a plain email or chat.

### 4. Razorpay

Nothing now. When your account is ready, Ajinkya will ask for the items in section 1 of `docs/RAZORPAY_SETUP.md`.

### Before you pay for Hostinger

Wait for Ajinkya's go-ahead. He is checking that Hostinger's plan can run this kind of application; if it cannot, a different Hostinger product is needed.

## Part 2. For Ajinkya: what to set up

### Supabase (your account, free plan)

1. Create a **new project** for production in your account, region Mumbai. Do not reuse the development project: the tests create and delete users in it.
2. Apply the migrations and the Auth settings as in `docs/DEPLOYMENT.md` section 1, from a separate copy of the repository.
3. Load the plans, the question bank, the papers and the blog posts.

**The risk you have accepted** by staying on the free plan in your own account:
- **No backups.** If the data is lost or damaged, students' plans, payments records and history cannot be restored. A manual export now and then (Dashboard, Database, Backups is not offered on free; use `pg_dump` or the SQL editor's export) is the only protection.
- **Pausing.** A free project pauses after about a week with no activity. A live site with visitors does not go idle, but a quiet week before launch can pause it; restoring is one click in the dashboard.
- **Ownership.** The client's students' data sits in your personal account. Moving the project to an organisation the client owns later is possible (Supabase can transfer a project between organisations) and is worth doing before the platform has many students.
- **Limits.** 500 MB of database (it is about 91 MB with everything loaded) and shared compute: fine for a launch, not for an exam-day rush.

### Email (custom SMTP in Supabase)

The domain's mail goes through GoDaddy (`smtp.secureserver.net`), and its sender rule (SPF) already allows GoDaddy's servers, so mail sent through the mailbox will pass that check with no DNS change.

In the production project: Authentication, Emails, SMTP Settings, enable custom SMTP:

| Field | Value |
|---|---|
| Sender email | `founder@pharmquest.in` (or the `noreply@` mailbox) |
| Sender name | PharmQuest |
| Host | `smtpout.secureserver.net` for Professional / Workspace Email; `smtp.office365.com` if it is Microsoft 365 from GoDaddy |
| Port | 465 (SSL) for the first; 587 for the second |
| Username | the full email address |
| Password | the mailbox's password |

To confirm before relying on it (not verified here):
- **The daily sending limit.** GoDaddy's mailbox products limit how many messages a mailbox sends in a day (a few hundred on the basic product). Every registration and every password reset is one message. Ask GoDaddy for the number for this mailbox, and move to a transactional email service (Brevo, Resend) on a subdomain if registrations could exceed it.
- **Microsoft 365 only:** "Authenticated SMTP" must be switched on for the mailbox, or sending is refused.
- Send yourself a verification email and a password reset from the live site and check they arrive, and not in spam.

Then set the two email templates and raise the Auth rate limits (`docs/SECURITY_REVIEW.md` section 7).

### GoDaddy DNS

Once Hostinger gives the site's IP address: change only the `@` A record and the `www` record to point at it. Leave the nameservers, the MX records and the SPF (TXT) record alone: they carry the client's email.

### Hostinger

Deploy as in `docs/DEPLOYMENT.md` section 2, with the three Razorpay variables left empty until Razorpay is ready.

## What is still needed from the client, in one list

1. Hostinger bought (after the go-ahead) and access granted.
2. GoDaddy delegate access.
3. A mailbox for the site to send from, and its password; which GoDaddy email product it is.
4. Later: the Razorpay details.
