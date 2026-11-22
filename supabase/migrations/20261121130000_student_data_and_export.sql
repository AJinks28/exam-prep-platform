-- Migration 19: student data for the admin, and its download (DEC-75, item 7 of the
-- client's revision list).
--
-- 1. student_exports: one row per download of student data (who, when, how many rows, which
--    filters). RLS on; an admin can read it, nobody can write it through the API. The rows
--    are written by admin_export_students below, in the same call that returns the data, so
--    a download cannot skip the record. Only whether a search was typed is kept, never the
--    text (it can be an email or a number).
--
-- 2. admin_students_matching: ONE place that decides which students match the page's search
--    and filters (name, email or mobile; the home state; part of the college name; the state
--    of the plan), with the fields the page and the file need. The list and the export both
--    read it, so the page and the file cannot disagree. SECURITY DEFINER with search_path ''
--    because service_role cannot read auth.users (migration 14).
--
-- 3. admin_list_students is replaced: the same page of students as migration 14, with the
--    three new filters, the college, city, state, referral code and plan name, and the same
--    JSON keys it had (the page's checks depend on them). Its signature changes, so the old
--    function is dropped first.
--
-- 4. admin_export_students: all matching students in one call, up to 50,000, for an admin
--    only, and the log row.
--
-- Everything is closed to users and open to service_role only, like the other admin lists;
-- the route that downloads the file runs requireAdmin() first.

create table public.student_exports (
  id uuid primary key default gen_random_uuid(),
  admin_id uuid references public.profiles (id) on delete set null,
  created_at timestamptz not null default now(),
  row_count integer not null check (row_count >= 0),
  filters jsonb not null default '{}'::jsonb
);

alter table public.student_exports enable row level security;
revoke all on public.student_exports from public, anon, authenticated;
grant select on public.student_exports to authenticated;

create policy student_exports_select_admin on public.student_exports
  for select to authenticated
  using ((select public.is_admin()));

create index student_exports_admin_idx on public.student_exports (admin_id);

-- The filters, checked in one place. Anything outside these is a bug in the caller, not a
-- search that returns nothing.
create function public.admin_validate_student_filters(
  p_search text,
  p_state text,
  p_college text,
  p_plan_state text
)
returns void
language plpgsql
immutable
set search_path = ''
as $$
begin
  if p_search is not null and char_length(p_search) > 200 then
    raise exception 'search is too long' using errcode = '22023';
  end if;
  if p_college is not null and char_length(p_college) > 150 then
    raise exception 'college filter is too long' using errcode = '22023';
  end if;
  if p_state is not null and char_length(p_state) > 60 then
    raise exception 'state filter is too long' using errcode = '22023';
  end if;
  if p_plan_state is not null and p_plan_state not in ('none', 'active', 'ended') then
    raise exception 'plan state must be none, active or ended' using errcode = '22023';
  end if;
end;
$$;

create function public.admin_students_matching(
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
               s.ends_at desc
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

drop function public.admin_list_students(text, integer, integer);

create function public.admin_list_students(
  p_search text default null,
  p_limit integer default 25,
  p_offset integer default 0,
  p_state text default null,
  p_college text default null,
  p_plan_state text default null
)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_result jsonb;
begin
  if p_limit is null or p_limit not between 1 and 100 then
    raise exception 'limit must be 1 to 100' using errcode = '22023';
  end if;
  if p_offset is null or p_offset < 0 then
    raise exception 'offset must not be negative' using errcode = '22023';
  end if;
  perform public.admin_validate_student_filters(p_search, p_state, p_college, p_plan_state);

  select jsonb_build_object(
           'total', (
             select count(*)
             from public.admin_students_matching(p_search, p_state, p_college, p_plan_state)
           ),
           'rows', coalesce((
             select jsonb_agg(
                      jsonb_build_object(
                        'id', m.id,
                        'full_name', m.full_name,
                        'email', m.email,
                        'mobile', m.mobile,
                        'joined', m.created_at,
                        'state', m.plan_state,
                        'ends_at', m.plan_ends_at,
                        'plan_name', m.plan_name,
                        'college_name', m.college_name,
                        'city', m.city,
                        'home_state', m.home_state,
                        'referral_code_used', m.referral_code_used
                      ) order by m.created_at desc, m.id)
             from (
               select *
               from public.admin_students_matching(p_search, p_state, p_college, p_plan_state)
               order by created_at desc, id
               limit p_limit offset p_offset
             ) m
           ), '[]'::jsonb)
         )
    into v_result;

  return v_result;
end;
$$;

create function public.admin_export_students(
  p_admin_id uuid,
  p_search text default null,
  p_state text default null,
  p_college text default null,
  p_plan_state text default null
)
returns jsonb
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  v_rows jsonb;
  v_count integer;
begin
  -- The route has already run requireAdmin(); this is the second check, for the record's
  -- sake: a log row names a real admin.
  if p_admin_id is null
     or not exists (select 1 from public.profiles where id = p_admin_id and role = 'admin') then
    raise exception 'only an admin can export student data' using errcode = '42501';
  end if;
  perform public.admin_validate_student_filters(p_search, p_state, p_college, p_plan_state);

  if (select count(*) from public.admin_students_matching(p_search, p_state, p_college, p_plan_state)) > 50000 then
    raise exception 'too many students to export at once' using errcode = '22023';
  end if;

  select coalesce(
           jsonb_agg(
             jsonb_build_object(
               'full_name', m.full_name,
               'email', m.email,
               'mobile', m.mobile,
               'college_name', m.college_name,
               'city', m.city,
               'home_state', m.home_state,
               'joined', m.created_at,
               'plan_name', m.plan_name,
               'plan_state', m.plan_state,
               'plan_starts_at', m.plan_starts_at,
               'plan_ends_at', m.plan_ends_at,
               'referral_code_used', m.referral_code_used
             ) order by m.created_at desc, m.id),
           '[]'::jsonb)
    into v_rows
  from public.admin_students_matching(p_search, p_state, p_college, p_plan_state) m;

  v_count := jsonb_array_length(v_rows);

  -- Who, when, how many, and which filters. Whether a search was typed, not its text.
  insert into public.student_exports (admin_id, row_count, filters)
  values (
    p_admin_id,
    v_count,
    jsonb_strip_nulls(jsonb_build_object(
      'search_used', nullif(btrim(coalesce(p_search, '')), '') is not null,
      'state', nullif(btrim(coalesce(p_state, '')), ''),
      'college', nullif(btrim(coalesce(p_college, '')), ''),
      'plan_state', p_plan_state
    ))
  );

  return jsonb_build_object('count', v_count, 'rows', v_rows);
end;
$$;

revoke all on function public.admin_validate_student_filters(text, text, text, text)
  from public, anon, authenticated;
revoke all on function public.admin_students_matching(text, text, text, text)
  from public, anon, authenticated;
revoke all on function public.admin_list_students(text, integer, integer, text, text, text)
  from public, anon, authenticated;
revoke all on function public.admin_export_students(uuid, text, text, text, text)
  from public, anon, authenticated;
grant execute on function public.admin_validate_student_filters(text, text, text, text) to service_role;
grant execute on function public.admin_students_matching(text, text, text, text) to service_role;
grant execute on function public.admin_list_students(text, integer, integer, text, text, text) to service_role;
grant execute on function public.admin_export_students(uuid, text, text, text, text) to service_role;
