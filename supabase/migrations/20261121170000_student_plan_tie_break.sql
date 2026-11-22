-- Migration 21: the current plan of a student is chosen the same way every time (DEC-75, from
-- the independent review). admin_students_matching picked the current plan by "active first,
-- then the one that ends last"; two plans that tie on both (the same end date) gave an
-- arbitrary one, so the plan name and the dates in the list and the file could change
-- between two calls. A later start and then the subscription id now break the tie. Nothing
-- else changes: this is migration 19's function with those two sort keys added. create or
-- replace keeps the grants, which are stated again so the file is complete.

create or replace function public.admin_students_matching(
  p_search text default null,
  p_state text default null,
  p_college text default null,
  p_plan_state text default null
)
returns table (
  id uuid,
  full_name text,
  email text,
  mobile text,
  created_at timestamptz,
  college_name text,
  city text,
  home_state text,
  referral_code_used text,
  plan_state text,
  plan_name text,
  plan_starts_at timestamptz,
  plan_ends_at timestamptz
)
language sql
stable
security definer
set search_path = ''
as $$
  with base as (
    select p.id,
           p.full_name,
           u.email::text as email,
           p.mobile,
           p.created_at,
           p.college_name,
           p.city,
           p.state as home_state,
           p.referral_code_used,
           -- The one date rule of the plans (DEC-11): the current plan is the active one
           -- that ends last, else the one that ended last.
           case when cur.plan_id is null then 'none'
                when cur.is_active then 'active'
                else 'ended' end as plan_state,
           pl.name as plan_name,
           cur.starts_at as plan_starts_at,
           cur.ends_at as plan_ends_at
    from public.profiles p
    join auth.users u on u.id = p.id
    left join lateral (
      select s.plan_id, s.starts_at, s.ends_at,
             (s.status = 'active' and s.starts_at <= now() and s.ends_at > now()) as is_active
      from public.subscriptions s
      where s.user_id = p.id
      order by (s.status = 'active' and s.starts_at <= now() and s.ends_at > now()) desc,
               s.ends_at desc,
               s.starts_at desc,
               s.id
      limit 1
    ) cur on true
    left join public.plans pl on pl.id = cur.plan_id
    where p.role = 'student'
  )
  select b.id, b.full_name, b.email, b.mobile, b.created_at, b.college_name, b.city,
         b.home_state, b.referral_code_used, b.plan_state, b.plan_name, b.plan_starts_at,
         b.plan_ends_at
  from base b
  where
    -- A search matches a name, an email or (by its digits: a mobile number is stored as
    -- +91 and ten digits, and people type spaces and dashes) a mobile number.
    (
      nullif(btrim(coalesce(p_search, '')), '') is null
      or strpos(lower(b.full_name), lower(btrim(p_search))) > 0
      or strpos(lower(b.email), lower(btrim(p_search))) > 0
      or (
        nullif(regexp_replace(coalesce(p_search, ''), '[[:space:]-]', '', 'g'), '') is not null
        and strpos(coalesce(b.mobile, ''), regexp_replace(p_search, '[[:space:]-]', '', 'g')) > 0
      )
    )
    and (nullif(btrim(coalesce(p_state, '')), '') is null or b.home_state = btrim(p_state))
    and (
      nullif(btrim(coalesce(p_college, '')), '') is null
      or strpos(lower(coalesce(b.college_name, '')), lower(btrim(p_college))) > 0
    )
    and (p_plan_state is null or b.plan_state = p_plan_state)
$$;

revoke all on function public.admin_students_matching(text, text, text, text)
  from public, anon, authenticated;
grant execute on function public.admin_students_matching(text, text, text, text) to service_role;
