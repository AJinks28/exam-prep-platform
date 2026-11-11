-- Migration 11: activating a paid order (W4-02, section 12).
--
-- One function, activate_payment, server-only: SECURITY INVOKER, search_path = '',
-- revoked from public, anon and authenticated, granted to service_role. The verify route
-- (and, in W4-03, the webhook) calls it with the admin client after checking a Razorpay
-- signature; the money tables have no client writes at all. No table changes.
--
-- It is idempotent and one transaction, so the verify route and the webhook can race, a
-- delivery can repeat, and a retry after a failure is processed:
--   * With an event id (the webhook), the payment_events row is inserted FIRST in the same
--     transaction. A second delivery of the same event inserts nothing and the call does
--     nothing (duplicate_event). If anything below raises, the event row rolls back with
--     it, so Razorpay's retry is processed, not dropped as a duplicate.
--   * The payments row is locked FOR UPDATE: two requests for one order are serialised, and
--     the second finds the first one's subscription (already_active).
--   * A per-user advisory lock serialises two different orders of one user, so the second
--     sees the first's end date and extends it instead of overlapping (AC-PAY-07).
--   * subscriptions.payment_id is unique: one payment can never activate two plans.
--
-- Results (jsonb {result, ...}); a refusal is a normal result, an error is an exception:
--   activated        subscription created; subscription_id and ends_at
--   already_active   the order was already paid and has its subscription; ends_at
--   duplicate_event  this event id was seen before; nothing done
--   unknown_order    no payments row for this order id (the event is still recorded)
--   amount_mismatch  the amount or currency given is not the row's; nothing activated
--   not_payable      the payment was refunded; nothing activated
-- A failed payment CAN still be activated: Checkout lets a student retry on the same
-- order, so a payment.failed for one attempt may be followed by a paid attempt.
-- Exceptions: 22023 bad input; 23505 the payment id already belongs to another order.
--
-- p_amount_paise and p_currency are null on the verify path (the browser supplies no
-- amount; the order was created for the plan's price, and the signature proves it was
-- paid) and come from the Razorpay payload on the webhook path.
--
-- The new end date is greatest(now(), the user's latest active end) + the plan's days,
-- in 24-hour days (time-zone independent). The plan is the one the order was made for,
-- even if it has been deactivated since.

create function public.activate_payment(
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
  v_now timestamptz := now();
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
    -- does, the subscription is made below and the payment is left as it is.
  end if;

  select p.duration_days into v_days from public.plans p where p.id = v_pay.plan_id;

  perform pg_advisory_xact_lock(hashtextextended('activate_payment:' || v_pay.user_id::text, 0));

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
      razorpay_payment_id = p_payment_id
  where id = v_pay.id;

  insert into public.subscriptions (user_id, plan_id, payment_id, status, starts_at, ends_at)
  values (v_pay.user_id, v_pay.plan_id, v_pay.id, 'active', v_now, v_end)
  returning id into v_sub;

  return jsonb_build_object('result', 'activated', 'subscription_id', v_sub, 'ends_at', v_end);
end;
$$;

-- New functions are executable by PUBLIC by default.
revoke all on function public.activate_payment(text, text, integer, text, text, text, jsonb)
  from public, anon, authenticated;
grant execute on function public.activate_payment(text, text, integer, text, text, text, jsonb)
  to service_role;
