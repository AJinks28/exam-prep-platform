-- Migration 29: referrals (item 8 of the client's revision list, DEC-83).
--
-- The client pays a cashback by hand to a student whose friends join and buy a plan, so
-- the platform does not reward anyone: it gives every student a code, records who joined
-- with whose code, and shows the admin who has paid and which cashbacks are settled.
-- Nothing here touches the payment path (activate_payment is unchanged): whether a
-- referred student "has paid" is read from the payments table when it is asked.
--   * profiles.referral_code: every profile's own code, 8 characters, unique, made by the
--     column's default, so a profile made any way has one.
--   * profiles.referred_by: set once, by the sign-up trigger, when the code the student
--     typed is another student's code. The typed text is still kept in referral_code_used.
--   * profiles.referral_cashback_paid_at and _by: the admin's mark that the cashback for
--     this referred student was paid.
--   * admin_referrals: the admin's list (it reads auth.users for the emails, so it is
--     SECURITY DEFINER like the other admin lists).
--   * admin_set_referral_cashback: sets or clears the mark, only for a referral that
--     counts: the referred student has a paid payment and is among the first p_cap of
--     their referrer to pay.
--   * referral_summary: a student's own code and how many joined and paid with it.
-- The cap is passed in by the server (REFERRAL_CAP in src/lib/referrals.ts).

create function public.new_referral_code()
returns text
language plpgsql
set search_path = ''
as $$
declare
  code text;
begin
  loop
    code := upper(substr(replace(gen_random_uuid()::text, '-', ''), 1, 8));
    exit when not exists (select 1 from public.profiles p where p.referral_code = code);
  end loop;
  return code;
end;
$$;
revoke all on function public.new_referral_code() from public, anon, authenticated;

alter table public.profiles
  add column referral_code text,
  add column referred_by uuid references public.profiles (id) on delete set null,
  add column referral_cashback_paid_at timestamptz,
  add column referral_cashback_paid_by uuid references public.profiles (id) on delete set null,
  add constraint profiles_not_self_referred check (referred_by is null or referred_by <> id),
  -- A cashback mark belongs to a referral.
  add constraint profiles_cashback_needs_referrer
    check (referral_cashback_paid_at is null or referred_by is not null);

-- The profiles that exist. Not through the function: it reads the table being updated.
update public.profiles
set referral_code = upper(substr(replace(gen_random_uuid()::text, '-', ''), 1, 8))
where referral_code is null;

alter table public.profiles
  alter column referral_code set default public.new_referral_code(),
  alter column referral_code set not null,
  add constraint profiles_referral_code_shape check (referral_code ~ '^[0-9A-Z]{6,12}$');
create unique index profiles_referral_code_key on public.profiles (referral_code);
create index profiles_referred_by_idx on public.profiles (referred_by) where referred_by is not null;

-- ---------------------------------------------------------------------------
-- handle_new_user: as migration 17, and it resolves the typed code to its student
-- ---------------------------------------------------------------------------
-- A code that is nobody's leaves referred_by empty and never fails the sign-up: the
-- register form refuses an unknown code before this runs, but Supabase's own sign-up
-- endpoint can be called without the form (RISK-32). Only a student's code refers.
create or replace function public.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  typed text := upper(left(nullif(btrim(new.raw_user_meta_data ->> 'referral_code'), ''), 50));
  referrer uuid;
begin
  if typed is not null then
    select p.id into referrer
    from public.profiles p
    where p.referral_code = typed and p.role = 'student';
  end if;

  insert into public.profiles (
    id, full_name, mobile, referral_code_used, college_name, city, state, referred_by
  )
  values (
    new.id,
    left(coalesce(new.raw_user_meta_data ->> 'full_name', ''), 100),
    nullif(new.raw_user_meta_data ->> 'mobile', ''),
    left(nullif(btrim(new.raw_user_meta_data ->> 'referral_code'), ''), 50),
    left(nullif(btrim(new.raw_user_meta_data ->> 'college_name'), ''), 150),
    left(nullif(btrim(new.raw_user_meta_data ->> 'city'), ''), 80),
    left(nullif(btrim(new.raw_user_meta_data ->> 'state'), ''), 60),
    referrer
  );
  return new;
end;
$$;

-- ---------------------------------------------------------------------------
-- admin_referrals: every referred student with their referrer
-- ---------------------------------------------------------------------------
-- first_paid_at is the referred student's earliest payment that is paid now (a payment
-- marked refunded no longer counts). paid_rank numbers a referrer's referred students in
-- the order they first paid; the server counts the first REFERRAL_CAP. Null while the
-- student has not paid. Referrers by name, then their students by the day they joined.
create function public.admin_referrals(p_limit integer)
returns table (
  referrer_id uuid,
  referrer_name text,
  referrer_email text,
  referrer_mobile text,
  referrer_code text,
  student_id uuid,
  student_name text,
  student_email text,
  joined_at timestamptz,
  first_paid_at timestamptz,
  paid_rank bigint,
  cashback_paid_at timestamptz
)
language sql
stable
security definer
set search_path = ''
as $$
  with referred as (
    select s.id, s.referred_by, s.full_name, s.created_at, s.referral_cashback_paid_at,
           (select min(pay.paid_at) from public.payments pay
            where pay.user_id = s.id and pay.status = 'paid') as first_paid_at
    from public.profiles s
    where s.referred_by is not null
  ),
  ranked as (
    select d.*,
           case when d.first_paid_at is not null then
             row_number() over (
               partition by d.referred_by, (d.first_paid_at is not null)
               order by d.first_paid_at, d.id
             )
           end as paid_rank
    from referred d
  )
  select r.id, r.full_name, ru.email::text, r.mobile, r.referral_code,
         k.id, k.full_name, su.email::text, k.created_at, k.first_paid_at, k.paid_rank,
         k.referral_cashback_paid_at
  from ranked k
  join public.profiles r on r.id = k.referred_by
  left join auth.users ru on ru.id = r.id
  left join auth.users su on su.id = k.id
  order by lower(r.full_name), r.id, k.created_at, k.id
  limit greatest(coalesce(p_limit, 0), 0);
$$;

-- ---------------------------------------------------------------------------
-- admin_set_referral_cashback: the admin's mark, for a referral that counts
-- ---------------------------------------------------------------------------
-- Refusals: P0002 the student does not exist or was not referred; 22023 the cap is not
-- positive, the student has not paid, or the referral is past the cap. Clearing a mark
-- needs only the referral. The row is locked so two admins do not both set it.
create function public.admin_set_referral_cashback(
  p_student_id uuid,
  p_admin_id uuid,
  p_paid boolean,
  p_cap integer
)
returns void
language plpgsql
security invoker
set search_path = ''
as $$
declare
  referrer uuid;
  paid_at timestamptz;
  earlier bigint;
begin
  if coalesce(p_cap, 0) <= 0 or p_paid is null then
    raise exception 'a cap and a state are needed' using errcode = '22023';
  end if;
  select p.referred_by into referrer from public.profiles p where p.id = p_student_id for update;
  if referrer is null then
    raise exception 'referral not found' using errcode = 'P0002';
  end if;

  if not p_paid then
    update public.profiles
    set referral_cashback_paid_at = null, referral_cashback_paid_by = null
    where id = p_student_id;
    return;
  end if;

  select min(pay.paid_at) into paid_at
  from public.payments pay where pay.user_id = p_student_id and pay.status = 'paid';
  if paid_at is null then
    raise exception 'the referred student has not paid' using errcode = '22023';
  end if;
  -- The same order as admin_referrals: by first payment, then by id.
  select count(*) into earlier
  from public.profiles o
  cross join lateral (
    select min(pay.paid_at) as first_paid_at
    from public.payments pay where pay.user_id = o.id and pay.status = 'paid'
  ) f
  where o.referred_by = referrer and o.id <> p_student_id
    and f.first_paid_at is not null
    and (f.first_paid_at, o.id) < (paid_at, p_student_id);
  if earlier >= p_cap then
    raise exception 'the referral is past the cap' using errcode = '22023';
  end if;

  update public.profiles
  set referral_cashback_paid_at = coalesce(referral_cashback_paid_at, now()),
      referral_cashback_paid_by = coalesce(referral_cashback_paid_by, p_admin_id)
  where id = p_student_id;
end;
$$;

-- ---------------------------------------------------------------------------
-- referral_summary: a student's own code and what came of it
-- ---------------------------------------------------------------------------
create function public.referral_summary(p_user_id uuid)
returns jsonb
language sql
stable
security invoker
set search_path = ''
as $$
  select jsonb_build_object(
    'code', (select p.referral_code from public.profiles p where p.id = p_user_id),
    'joined', (select count(*) from public.profiles s where s.referred_by = p_user_id),
    'paid', (
      select count(*) from public.profiles s
      where s.referred_by = p_user_id
        and exists (select 1 from public.payments pay where pay.user_id = s.id and pay.status = 'paid')
    )
  );
$$;

revoke all on function public.admin_referrals(integer) from public, anon, authenticated;
grant execute on function public.admin_referrals(integer) to service_role;
revoke all on function public.admin_set_referral_cashback(uuid, uuid, boolean, integer) from public, anon, authenticated;
grant execute on function public.admin_set_referral_cashback(uuid, uuid, boolean, integer) to service_role;
revoke all on function public.referral_summary(uuid) from public, anon, authenticated;
grant execute on function public.referral_summary(uuid) to service_role;
