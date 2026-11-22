-- Migration 18: a plan that can be bought once per person (DEC-74, item 9 of the client's
-- revision list: the same person kept buying the short plan again every week).
--
-- plans.one_per_student (default false): a plan with it set can be bought once per PERSON.
-- A person is a normalised email, not an account: Gmail ignores dots and anything after a
-- plus sign, and most providers ignore the plus part, so a.b+x@gmail.com and ab@gmail.com
-- are one mailbox. (A mobile number can only belong to one account already, migration 1.)
-- A new email and a new mobile number cannot be told apart from a new student: nothing here
-- claims otherwise.
--
-- Three small functions, all closed to users (service_role only):
--   * normalised_email(text): the pure rule above.
--   * person_key(user id): the normalised email of an account. SECURITY DEFINER with
--     search_path '' because service_role cannot read auth.users (the same reason as
--     admin_list_students, migration 14).
--   * plan_bought_by_same_person(user id, plan id): is there a subscription to the plan,
--     not cancelled, belonging to any account with the same person_key? An admin who
--     refunds a purchase and cancels its subscription by hand frees the person to buy it
--     again.
--
-- activate_payment is migration 12's function with one block added after the per-user lock:
-- for a plan with the flag, a second per-person lock (always taken after the per-user lock,
-- so two purchases cannot wait for each other), then the check. If the person already has
-- the plan, the payment is recorded as paid (the money was taken: the record must say so)
-- but NO subscription is made, and the answer is 'duplicate_plan': the webhook logs it for
-- a person to refund by hand, and the verify route tells the student. A repeat of the same
-- call gives the same answer. Everything else is unchanged; create or replace keeps the
-- grants, which are stated again so the file is complete.

alter table public.plans
  add column one_per_student boolean not null default false;

create function public.normalised_email(p_email text)
returns text
language sql
immutable
set search_path = ''
as $$
  select case
    when p_email is null then null
    when split_part(lower(btrim(p_email)), '@', 2) in ('gmail.com', 'googlemail.com') then
      replace(split_part(split_part(lower(btrim(p_email)), '@', 1), '+', 1), '.', '') || '@gmail.com'
    else
      split_part(split_part(lower(btrim(p_email)), '@', 1), '+', 1)
        || '@' || split_part(lower(btrim(p_email)), '@', 2)
  end
$$;

create function public.person_key(p_user_id uuid)
returns text
language sql
stable
security definer
set search_path = ''
as $$
  select public.normalised_email(u.email) from auth.users u where u.id = p_user_id
$$;

create function public.plan_bought_by_same_person(p_user_id uuid, p_plan_id uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1
    from public.subscriptions s
    join auth.users u on u.id = s.user_id
    where s.plan_id = p_plan_id
      and s.status <> 'cancelled'
      and public.normalised_email(u.email) = public.person_key(p_user_id)
  )
$$;

revoke all on function public.normalised_email(text) from public, anon, authenticated;
revoke all on function public.person_key(uuid) from public, anon, authenticated;
revoke all on function public.plan_bought_by_same_person(uuid, uuid) from public, anon, authenticated;
grant execute on function public.normalised_email(text) to service_role;
grant execute on function public.person_key(uuid) to service_role;
grant execute on function public.plan_bought_by_same_person(uuid, uuid) to service_role;

create or replace function public.activate_payment(
  p_order_id text,
  p_payment_id text,
  p_amount_paise integer default null,
  p_currency text default null,
  p_event_id text default null,
  p_event_type text default null,
  p_payload jsonb default null
)
returns jsonb
language plpgsql
security invoker
set search_path = ''
as $$
declare
  v_pay public.payments%rowtype;
  v_days integer;
  v_once boolean;
  v_person text;
  v_now timestamptz;
  v_current_end timestamptz;
  v_end timestamptz;
  v_sub uuid;
begin
  if coalesce(p_order_id, '') = '' or coalesce(p_payment_id, '') = '' then
    raise exception 'an order id and a payment id are required' using errcode = '22023';
  end if;
  if p_event_id is not null
     and (coalesce(p_event_id, '') = '' or p_event_type is null or p_payload is null) then
    raise exception 'an event needs an id, a type and a payload' using errcode = '22023';
  end if;

  if p_event_id is not null then
    insert into public.payment_events (razorpay_event_id, event_type, payload)
    values (p_event_id, p_event_type, p_payload)
    on conflict (razorpay_event_id) do nothing;
    if not found then
      return jsonb_build_object('result', 'duplicate_event');
    end if;
  end if;

  select * into v_pay
  from public.payments
  where razorpay_order_id = p_order_id
  for update;
  if not found then
    return jsonb_build_object('result', 'unknown_order');
  end if;

  if (p_amount_paise is not null and p_amount_paise <> v_pay.amount_paise)
     or (p_currency is not null and p_currency <> v_pay.currency) then
    return jsonb_build_object('result', 'amount_mismatch');
  end if;

  if v_pay.status = 'refunded' then
    return jsonb_build_object('result', 'not_payable');
  end if;

  if v_pay.status = 'paid' then
    select s.ends_at into v_end from public.subscriptions s where s.payment_id = v_pay.id;
    if found then
      return jsonb_build_object('result', 'already_active', 'ends_at', v_end);
    end if;
    -- Paid without a subscription: a payment that was a duplicate of a plan bought once
    -- (below), or one that cannot happen through this function. It is looked at again
    -- below, so the answer for a repeat is the same.
  end if;

  select p.duration_days, p.one_per_student into v_days, v_once
  from public.plans p where p.id = v_pay.plan_id;

  perform pg_advisory_xact_lock(hashtextextended('activate_payment:' || v_pay.user_id::text, 0));

  -- A plan that can be bought once per person (migration 18). The person lock comes after
  -- the user lock, always in that order. Two accounts of one person (a.b@gmail.com and
  -- ab@gmail.com) have different user locks, so only this lock keeps their two purchases
  -- from both passing the check below.
  if v_once then
    v_person := public.person_key(v_pay.user_id);
    perform pg_advisory_xact_lock(
      hashtextextended('one_per_plan:' || v_pay.plan_id::text || ':' || coalesce(v_person, ''), 0)
    );
    if public.plan_bought_by_same_person(v_pay.user_id, v_pay.plan_id) then
      -- The money was taken, so the payment is recorded as paid; no second plan is made.
      update public.payments
      set status = 'paid',
          paid_at = coalesce(paid_at, clock_timestamp()),
          razorpay_payment_id = case
            when v_pay.status = 'paid' then coalesce(v_pay.razorpay_payment_id, p_payment_id)
            else p_payment_id
          end
      where id = v_pay.id;
      return jsonb_build_object('result', 'duplicate_plan');
    end if;
  end if;

  -- The time is taken only now, after the locks. now() is the start of the transaction:
  -- a purchase whose transaction began before another's commit would compare against
  -- a moment earlier than the other's starts_at, not see it, and overlap instead of
  -- extending (reproduced with two sessions, migration 12). clock_timestamp() after the
  -- lock is later than the commit of whichever purchase held the lock before.
  v_now := clock_timestamp();

  -- The same date rule as has_active_subscription (DEC-11).
  select max(s.ends_at) into v_current_end
  from public.subscriptions s
  where s.user_id = v_pay.user_id
    and s.status = 'active'
    and s.starts_at <= v_now
    and s.ends_at > v_now;
  v_end := greatest(v_now, coalesce(v_current_end, v_now)) + v_days * interval '24 hours';

  update public.payments
  set status = 'paid',
      paid_at = coalesce(paid_at, v_now),
      razorpay_payment_id = case
        when v_pay.status = 'paid' then coalesce(v_pay.razorpay_payment_id, p_payment_id)
        else p_payment_id
      end
  where id = v_pay.id;

  insert into public.subscriptions (user_id, plan_id, payment_id, status, starts_at, ends_at)
  values (v_pay.user_id, v_pay.plan_id, v_pay.id, 'active', v_now, v_end)
  returning id into v_sub;

  return jsonb_build_object('result', 'activated', 'subscription_id', v_sub, 'ends_at', v_end);
end;
$$;

revoke all on function public.activate_payment(text, text, integer, text, text, text, jsonb)
  from public, anon, authenticated;
grant execute on function public.activate_payment(text, text, integer, text, text, text, jsonb)
  to service_role;
