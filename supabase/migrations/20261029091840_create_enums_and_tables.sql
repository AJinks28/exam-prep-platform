-- Migration 1 (W1-04): enums, tables, indexes and constraints (approach doc section 8).
-- RLS is switched on for every table here (RULE-7) with no policies, so access
-- is denied by default. Policies, grants, functions and triggers come in migration 2.

-- ---------------------------------------------------------------------------
-- Enums
-- ---------------------------------------------------------------------------

create type public.user_role as enum ('student', 'admin');
create type public.difficulty as enum ('easy', 'medium', 'hard');
create type public.question_status as enum ('draft', 'published');
create type public.test_type as enum ('chapter', 'subject', 'mock');
create type public.attempt_mode as enum ('practice', 'test');
-- 'expired' = auto-submitted because time ran out.
create type public.attempt_status as enum ('in_progress', 'submitted', 'expired');
create type public.report_status as enum ('open', 'resolved', 'dismissed');
create type public.payment_status as enum ('created', 'paid', 'failed', 'refunded');
create type public.subscription_status as enum ('active', 'expired', 'cancelled');

-- ---------------------------------------------------------------------------
-- Users and content
-- ---------------------------------------------------------------------------

-- One row per user; created by a trigger on auth.users (migration 2).
create table public.profiles (
  id uuid primary key references auth.users (id) on delete cascade,
  full_name text not null,
  -- Normalised +91XXXXXXXXXX. Nullable so a user created outside the signup
  -- form (e.g. the first admin) does not break the signup trigger.
  mobile text unique,
  referral_code_used text,
  role public.user_role not null default 'student',
  created_at timestamptz not null default now(),
  constraint profiles_mobile_format check (mobile is null or mobile ~ '^\+91[6-9][0-9]{9}$')
);

create table public.subjects (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  slug text not null unique,
  description text,
  display_order integer not null default 0,
  is_active boolean not null default true,
  created_at timestamptz not null default now()
);
-- Bulk upload matches names case-insensitively (section 13), so uniqueness is too.
create unique index subjects_name_lower_key on public.subjects (lower(name));

create table public.chapters (
  id uuid primary key default gen_random_uuid(),
  subject_id uuid not null references public.subjects (id),
  name text not null,
  display_order integer not null default 0,
  is_active boolean not null default true,
  created_at timestamptz not null default now(),
  -- Lets questions prove their chapter belongs to their subject (composite FK below).
  constraint chapters_id_subject_key unique (id, subject_id)
);
create unique index chapters_subject_name_lower_key on public.chapters (subject_id, lower(name));

create table public.questions (
  id uuid primary key default gen_random_uuid(),
  subject_id uuid not null references public.subjects (id),
  chapter_id uuid not null,
  stem text not null,
  stem_image_url text,
  -- Array of {key, text, image_url?}; shape is validated by zod in server code.
  options jsonb not null,
  difficulty public.difficulty not null,
  status public.question_status not null default 'draft',
  created_by uuid references public.profiles (id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint questions_chapter_in_subject
    foreign key (chapter_id, subject_id) references public.chapters (id, subject_id),
  constraint questions_options_count
    check (jsonb_typeof(options) = 'array' and jsonb_array_length(options) between 2 and 5)
);
create index questions_selection_idx
  on public.questions (subject_id, chapter_id, difficulty, status);

-- Correct answer and explanation, kept apart so students can never read them (DEC-07).
create table public.question_solutions (
  question_id uuid primary key references public.questions (id) on delete cascade,
  -- A key from questions.options; checked in server code (a CHECK cannot look at another table).
  correct_option text not null,
  explanation text not null,
  explanation_image_url text,
  constraint question_solutions_explanation_not_blank check (btrim(explanation) <> '')
);

create table public.tests (
  id uuid primary key default gen_random_uuid(),
  title text not null,
  description text,
  test_type public.test_type not null,
  subject_id uuid references public.subjects (id),
  chapter_id uuid references public.chapters (id),
  duration_minutes integer not null check (duration_minutes > 0),
  question_count integer not null check (question_count > 0),
  -- null = any difficulty.
  difficulty public.difficulty,
  is_published boolean not null default false,
  created_by uuid references public.profiles (id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint tests_scope_matches_type check (
    (test_type = 'chapter' and subject_id is not null and chapter_id is not null)
    or (test_type = 'subject' and subject_id is not null and chapter_id is null)
    or (test_type = 'mock' and chapter_id is null)
  )
);

-- ---------------------------------------------------------------------------
-- Practice sessions and tests
-- ---------------------------------------------------------------------------

create table public.attempts (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles (id) on delete cascade,
  mode public.attempt_mode not null,
  test_id uuid references public.tests (id),
  -- Scope of a practice session (null = random across everything).
  subject_id uuid references public.subjects (id),
  chapter_id uuid references public.chapters (id),
  status public.attempt_status not null default 'in_progress',
  started_at timestamptz not null default now(),
  -- null for practice sessions (no timer).
  deadline_at timestamptz,
  submitted_at timestamptz,
  total_questions integer not null default 0 check (total_questions >= 0),
  correct_count integer not null default 0 check (correct_count >= 0),
  incorrect_count integer not null default 0 check (incorrect_count >= 0),
  skipped_count integer not null default 0 check (skipped_count >= 0),
  constraint attempts_mode_fields check (
    (mode = 'test' and test_id is not null and deadline_at is not null)
    or (mode = 'practice' and test_id is null and deadline_at is null)
  )
);
create index attempts_user_started_idx on public.attempts (user_id, started_at desc);
-- At most one in-progress test per user (DEC-22).
create unique index one_active_test_attempt
  on public.attempts (user_id) where mode = 'test' and status = 'in_progress';

-- Snapshot of the questions in an attempt, plus the student's answers.
create table public.attempt_questions (
  id uuid primary key default gen_random_uuid(),
  attempt_id uuid not null references public.attempts (id) on delete cascade,
  question_id uuid not null references public.questions (id),
  position integer not null check (position >= 1),
  selected_option text,
  -- null until judged.
  is_correct boolean,
  marked_for_review boolean not null default false,
  answered_at timestamptz,
  -- These two also serve lookups by attempt_id, so no separate index is needed.
  constraint attempt_questions_position_key unique (attempt_id, position),
  constraint attempt_questions_question_key unique (attempt_id, question_id)
);

create table public.bookmarks (
  user_id uuid not null references public.profiles (id) on delete cascade,
  question_id uuid not null references public.questions (id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (user_id, question_id)
);

create table public.question_reports (
  id uuid primary key default gen_random_uuid(),
  question_id uuid not null references public.questions (id) on delete cascade,
  user_id uuid not null references public.profiles (id) on delete cascade,
  reason text not null check (char_length(btrim(reason)) between 1 and 1000),
  status public.report_status not null default 'open',
  created_at timestamptz not null default now(),
  resolved_by uuid references public.profiles (id) on delete set null,
  resolved_at timestamptz
);

-- ---------------------------------------------------------------------------
-- Payments and subscriptions (money is integer paise, DEC-09)
-- ---------------------------------------------------------------------------

-- Seeded, not edited through the app (DEC-18).
create table public.plans (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  description text,
  price_paise integer not null check (price_paise > 0),
  currency text not null default 'INR' check (currency = 'INR'),
  duration_days integer not null check (duration_days > 0),
  is_active boolean not null default true,
  display_order integer not null default 0,
  created_at timestamptz not null default now()
);

-- One row per Razorpay order. No cascade from profiles: financial records stay.
create table public.payments (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles (id),
  plan_id uuid not null references public.plans (id),
  razorpay_order_id text not null unique,
  razorpay_payment_id text unique,
  amount_paise integer not null check (amount_paise > 0),
  currency text not null default 'INR' check (currency = 'INR'),
  status public.payment_status not null default 'created',
  created_at timestamptz not null default now(),
  paid_at timestamptz
);

-- Webhook log; the unique event id makes duplicate deliveries harmless (DEC-10).
create table public.payment_events (
  id uuid primary key default gen_random_uuid(),
  razorpay_event_id text not null unique,
  event_type text not null,
  payload jsonb not null,
  processed_at timestamptz not null default now()
);

create table public.subscriptions (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles (id),
  plan_id uuid not null references public.plans (id),
  -- Unique: one payment can only ever activate one subscription.
  payment_id uuid not null unique references public.payments (id),
  status public.subscription_status not null default 'active',
  starts_at timestamptz not null,
  ends_at timestamptz not null,
  created_at timestamptz not null default now(),
  constraint subscriptions_period check (ends_at > starts_at)
);
create index subscriptions_user_status_ends_idx
  on public.subscriptions (user_id, status, ends_at);

-- ---------------------------------------------------------------------------
-- Single-device lock (section 10.3)
-- ---------------------------------------------------------------------------

create table public.device_sessions (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles (id) on delete cascade,
  token_hash text not null,
  user_agent text,
  created_at timestamptz not null default now(),
  last_seen_at timestamptz not null default now(),
  revoked_at timestamptz
);
-- The database itself guarantees at most one active device per user.
create unique index one_active_device_per_user
  on public.device_sessions (user_id) where revoked_at is null;

-- ---------------------------------------------------------------------------
-- Default deny: RLS on every table, no policies yet (policies in migration 2).
-- ---------------------------------------------------------------------------

alter table public.profiles enable row level security;
alter table public.subjects enable row level security;
alter table public.chapters enable row level security;
alter table public.questions enable row level security;
alter table public.question_solutions enable row level security;
alter table public.tests enable row level security;
alter table public.attempts enable row level security;
alter table public.attempt_questions enable row level security;
alter table public.bookmarks enable row level security;
alter table public.question_reports enable row level security;
alter table public.plans enable row level security;
alter table public.payments enable row level security;
alter table public.payment_events enable row level security;
alter table public.subscriptions enable row level security;
alter table public.device_sessions enable row level security;
