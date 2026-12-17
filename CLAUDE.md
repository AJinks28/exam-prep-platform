# Exam Preparation Platform: agent instructions
Read docs/PROJECT_APPROACH.md first (§0 rules, §1 current status, §3 scope). It is the source of truth; this file only holds the essentials.
Then read docs/SESSION_HANDOFF.md: how the work is done here, the traps already hit, and the plan for the next tasks. Starting a session? Do its section 2 ("First ten minutes") before anything else.

## Non-negotiables
- Git identity: since 2026-12-17 the work is on the owner's own laptop, whose global git identity is the owner's (the repo-local identity and SSH key were needed only on the earlier office laptop). Before any commit, run `git config user.email` and confirm it is the owner's address used in the repo's history; if it is anyone else's, stop and ask. Never edit global git config, the remote, or the identity.
- Do not push, force-push, merge to main, deploy, or run destructive commands (dropping data, `git reset --hard`, `rm -rf`) unless I explicitly ask in the current conversation.
- Never use the GitHub CLI (`gh`) in this repo, and never log it in or switch its account (`gh auth ...`). The CLI on this machine is signed in to a different identity than this repo's, and that must never change. The owner opens, reviews and merges pull requests in the browser. If a task seems to need `gh`, stop and ask.
- Never read, print, log, or commit secrets. `.env*` files are git-ignored. Server-only keys never go in client code or NEXT_PUBLIC_ variables.
- Scope is fixed by §3 of the approach doc. Ask before adding features, pages, tables, or libraries.
- Database changes only through new files in supabase/migrations/. Enable RLS on every new table in the same migration.

## Workflow
- Work on a feature branch (feat/<area>-<short-name>) with small conventional commits (feat:, fix:, chore:, docs:, refactor:, test:).
- Work one step at a time. Give short explanations with each change.
- Before ending a session: update §1 and the checkboxes in §19 of the approach doc, record new decisions in §22 and open questions in §21, and make sure lint, typecheck, and build pass (or say clearly that they do not).

## Commands
- `npm run dev`: local dev server
- `npm run lint`, `npm run typecheck`, `npm run build`, `npm test`: all four must pass before a task is done (unit tests are for pure logic only)
- `npm run format` / `npm run format:check`: Prettier (markdown files are excluded)
- `npx supabase migration new <name>`, then `npx supabase db push --linked` (never edit an applied migration)
- `npx supabase gen types typescript --linked > src/types/database.ts` after each migration
- `npx supabase db query --linked -f supabase/tests/rls.sql`: RLS proof; success is an error starting `PASS:` (it always rolls back). Run after any migration touching policies, grants or functions
- `npx supabase db query --linked -f supabase/seed.sql`: sample data (safe to re-run)
