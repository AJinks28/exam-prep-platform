-- Migration 17: student details at sign-up (DEC-72, item 4 of the client's revision list).
--
-- Three new columns on profiles: college_name, city and state. They are nullable like
-- mobile: a user made outside the register form (the first admin, a script, the browser
-- suite's helpers) must still get a profile from the signup trigger. That the three are
-- required for a NEW sign-up is checked in the register action (zod), not here.
--
-- Length checks match what the action allows and what the trigger truncates to (150, 80,
-- 60), so a long value in the sign-up data can never make the trigger fail and block an
-- account (the same rule as full_name and referral_code_used, migration 3).
--
-- Access is unchanged and deliberately so: the table-level SELECT and the RLS policies
-- already cover new columns (a student reads their own row, an admin reads all), and the
-- column grant stays UPDATE (full_name, mobile), so a student cannot change the three
-- fields (OQ-29: the client has not said whether they may).
--
-- handle_new_user is replaced with create or replace, so its privileges (revoked from
-- public, anon and authenticated) are kept; only the three columns are added, with the
-- body of migration 3's version otherwise unchanged.

alter table public.profiles
  add column college_name text,
  add column city text,
  add column state text,
  add constraint profiles_college_name_length
    check (college_name is null or char_length(college_name) between 1 and 150),
  add constraint profiles_city_length
    check (city is null or char_length(city) between 1 and 80),
  add constraint profiles_state_length
    check (state is null or char_length(state) between 1 and 60);

create or replace function public.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  insert into public.profiles (
    id, full_name, mobile, referral_code_used, college_name, city, state
  )
  values (
    new.id,
    left(coalesce(new.raw_user_meta_data ->> 'full_name', ''), 100),
    nullif(new.raw_user_meta_data ->> 'mobile', ''),
    left(nullif(btrim(new.raw_user_meta_data ->> 'referral_code'), ''), 50),
    left(nullif(btrim(new.raw_user_meta_data ->> 'college_name'), ''), 150),
    left(nullif(btrim(new.raw_user_meta_data ->> 'city'), ''), 80),
    left(nullif(btrim(new.raw_user_meta_data ->> 'state'), ''), 60)
  );
  return new;
end;
$$;
