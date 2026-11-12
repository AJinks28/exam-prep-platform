-- Migration 14: the admin lists of students and subscriptions, and the mobile-number
-- change (W4-05, AC-ADM-06, OQ-18, section 13).
--
-- Three functions, all server-only: revoked from public, anon and authenticated, granted
-- to service_role. The admin pages call them with the admin client after requireAdmin();
-- nothing here is reachable by a student or through a user's JWT. No table changes.
--
-- The two LISTS are SECURITY DEFINER, unlike the other server-only functions (which are
-- SECURITY INVOKER): they return each person's email, which lives in auth.users, and
-- service_role has no privilege on that table (checked: "permission denied for table
-- users"). They run as their owner instead, with search_path = '' and every object
-- schema-qualified, and return exactly the columns the pages show. A page at a time
-- (limit and offset) with the total, so a page never loads everyone and never needs a
-- lookup per row.
--
-- "Active" is the one date rule everywhere (DEC-11): status 'active' and
-- starts_at <= now() < ends_at. A student's state is 'active' when any of their plans is,
-- 'ended' when they have had one that is not active now (ended by date, cancelled, not
-- started yet), 'none' when never. Search is a plain substring match on name, email or
-- mobile, case-insensitive, with no wildcards (a search for "%" finds a "%", not everyone).
--
-- admin_set_mobile changes or releases a student's mobile number (OQ-18): a number makes
-- the signup form refuse anyone else, and nothing verifies who typed it, so an admin must
-- be able to free it or give it to its rightful owner. A null number releases it. The
-- column's own constraints do the checking (format: 23514, already held: 23505), and
-- only a student's row can be changed through it. It records nothing itself: the server
-- action logs the kind of change with ids and no numbers.

-- ---------------------------------------------------------------------------
-- admin_list_students
-- ---------------------------------------------------------------------------
create function public.admin_list_students(
  p_search text default null,
  p_limit integer default 25,
  p_offset integer default 0
)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_search text := nullif(btrim(coalesce(p_search, '')), '');
  v_digits text;
  v_result jsonb;
begin
  if p_limit is null or p_limit not between 1 and 100 then
    raise exception 'limit must be 1 to 100' using errcode = '22023';
  end if;
  if p_offset is null or p_offset < 0 then
    raise exception 'offset must not be negative' using errcode = '22023';
  end if;
  if v_search is not null and char_length(v_search) > 200 then
    raise exception 'search is too long' using errcode = '22023';
  end if;
  -- A mobile number is stored as +91 and ten digits; people type spaces and dashes.
  v_digits := nullif(regexp_replace(coalesce(v_search, ''), '[[:space:]-]', '', 'g'), '');

  with plan_state as (
    select s.user_id,
           bool_or(s.status = 'active' and s.starts_at <= now() and s.ends_at > now()) as is_active,
           max(s.ends_at) filter (
             where s.status = 'active' and s.starts_at <= now() and s.ends_at > now()
           ) as active_end,
           max(s.ends_at) as last_end
    from public.subscriptions s
    group by s.user_id
  ),
  matched as (
    select p.id,
           p.full_name,
           u.email::text as email,
           p.mobile,
           p.created_at,
           case when ps.user_id is null then 'none'
                when ps.is_active then 'active'
                else 'ended' end as state,
           coalesce(ps.active_end, ps.last_end) as ends_at
    from public.profiles p
    join auth.users u on u.id = p.id
    left join plan_state ps on ps.user_id = p.id
    where p.role = 'student'
      and (
        v_search is null
        or strpos(lower(p.full_name), lower(v_search)) > 0
        or strpos(lower(u.email::text), lower(v_search)) > 0
        or (v_digits is not null and strpos(coalesce(p.mobile, ''), v_digits) > 0)
      )
  )
  select jsonb_build_object(
           'total', (select count(*) from matched),
           'rows', coalesce((
             select jsonb_agg(
                      jsonb_build_object(
                        'id', m.id,
                        'full_name', m.full_name,
                        'email', m.email,
                        'mobile', m.mobile,
                        'joined', m.created_at,
                        'state', m.state,
                        'ends_at', m.ends_at
                      ) order by m.created_at desc, m.id)
             from (
               select * from matched order by created_at desc, id
               limit p_limit offset p_offset
             ) m
           ), '[]'::jsonb)
         )
    into v_result;

  return v_result;
end;
$$;

-- ---------------------------------------------------------------------------
-- admin_list_subscriptions
-- ---------------------------------------------------------------------------
create function public.admin_list_subscriptions(
  p_filter text default 'all',
  p_limit integer default 25,
  p_offset integer default 0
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
  if p_filter is null or p_filter not in ('all', 'active', 'ended') then
    raise exception 'filter must be all, active or ended' using errcode = '22023';
  end if;
  if p_limit is null or p_limit not between 1 and 100 then
    raise exception 'limit must be 1 to 100' using errcode = '22023';
  end if;
  if p_offset is null or p_offset < 0 then
    raise exception 'offset must not be negative' using errcode = '22023';
  end if;

  with matched as (
    select s.id,
           s.user_id,
           p.full_name,
           u.email::text as email,
           pl.name as plan_name,
           s.status::text as status,
           s.starts_at,
           s.ends_at,
           (s.status = 'active' and s.starts_at <= now() and s.ends_at > now()) as is_active,
           pay.razorpay_order_id as order_id,
           pay.razorpay_payment_id as payment_id
    from public.subscriptions s
    join public.profiles p on p.id = s.user_id
    join auth.users u on u.id = s.user_id
    join public.plans pl on pl.id = s.plan_id
    join public.payments pay on pay.id = s.payment_id
    where p_filter = 'all'
       or (p_filter = 'active' and s.status = 'active' and s.starts_at <= now() and s.ends_at > now())
       or (p_filter = 'ended' and not (s.status = 'active' and s.starts_at <= now() and s.ends_at > now()))
  )
  select jsonb_build_object(
           'total', (select count(*) from matched),
           'rows', coalesce((
             select jsonb_agg(
                      jsonb_build_object(
                        'id', m.id,
                        'student_id', m.user_id,
                        'full_name', m.full_name,
                        'email', m.email,
                        'plan_name', m.plan_name,
                        'status', m.status,
                        'starts_at', m.starts_at,
                        'ends_at', m.ends_at,
                        'is_active', m.is_active,
                        'order_id', m.order_id,
                        'payment_id', m.payment_id
                      ) order by m.ends_at desc, m.id)
             from (
               select * from matched order by ends_at desc, id
               limit p_limit offset p_offset
             ) m
           ), '[]'::jsonb)
         )
    into v_result;

  return v_result;
end;
$$;

-- ---------------------------------------------------------------------------
-- admin_set_mobile
-- ---------------------------------------------------------------------------
-- Results: updated (a new number), released (null). Exceptions: 23514 not a valid number,
-- 23505 another account holds it, P0002 no such student (an admin's row is not touched).
create function public.admin_set_mobile(p_user_id uuid, p_mobile text)
returns jsonb
language plpgsql
security invoker
set search_path = ''
as $$
begin
  update public.profiles
  set mobile = p_mobile
  where id = p_user_id and role = 'student';
  if not found then
    raise exception 'student not found' using errcode = 'P0002';
  end if;
  return jsonb_build_object('result', case when p_mobile is null then 'released' else 'updated' end);
end;
$$;

-- New functions are executable by PUBLIC by default.
revoke all on function public.admin_list_students(text, integer, integer)
  from public, anon, authenticated;
revoke all on function public.admin_list_subscriptions(text, integer, integer)
  from public, anon, authenticated;
revoke all on function public.admin_set_mobile(uuid, text)
  from public, anon, authenticated;
grant execute on function public.admin_list_students(text, integer, integer) to service_role;
grant execute on function public.admin_list_subscriptions(text, integer, integer) to service_role;
grant execute on function public.admin_set_mobile(uuid, text) to service_role;
