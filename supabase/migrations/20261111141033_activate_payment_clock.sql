-- Migration 12: activate_payment takes its time after the per-user lock (W4-02 review).
--
-- Found by the independent review and reproduced with two database sessions: now() is the
-- start of the transaction. Purchase B starts first and sleeps; purchase A starts later,
-- takes the lock and commits with starts_at = A's start; B then takes the lock, reads A's
-- row, and its filter "starts_at <= now()" uses B's earlier start, so A's plan is not seen
-- and B ends on the same date as A: the student paid twice and got one plan length. The
-- window is milliseconds, but it is the exact failure the per-user lock exists to prevent.
--
-- The fix is one change: the date logic runs on clock_timestamp() read after the lock is
-- held. A second small change: a payment that is already paid keeps its payment id (the
-- migration 11 comment said so; the update did not). Everything else is migration 11's
-- function unchanged (create or replace keeps the grants; they are repeated below so the
-- file states them).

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
    -- Paid without a subscription cannot happen through this function; if it ever
    -- does, the subscription is made below and the payment keeps its payment id.
  end if;

  select p.duration_days into v_days from public.plans p where p.id = v_pay.plan_id;

  perform pg_advisory_xact_lock(hashtextextended('activate_payment:' || v_pay.user_id::text, 0));

  -- The time is taken only now, after the lock. now() is the start of the transaction:
  -- a purchase whose transaction began before another's commit would compare against
  -- a moment earlier than the other's starts_at, not see it, and overlap instead of
  -- extending (reproduced with two sessions). clock_timestamp() after the lock is
  -- later than the commit of whichever purchase held the lock before.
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

-- create or replace keeps the privileges; stated again so this file is complete.
revoke all on function public.activate_payment(text, text, integer, text, text, text, jsonb)
  from public, anon, authenticated;
grant execute on function public.activate_payment(text, text, integer, text, text, text, jsonb)
  to service_role;
