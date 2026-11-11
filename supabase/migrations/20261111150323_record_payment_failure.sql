-- Migration 13: noting a failed payment attempt from the webhook (W4-03, section 12).
--
-- One function, record_payment_failure, server-only like activate_payment: SECURITY
-- INVOKER, search_path = '', revoked from public, anon and authenticated, granted to
-- service_role. The webhook route calls it with the admin client after checking the
-- signature, for a payment.failed event. The money tables have no client writes, so even
-- this small update goes through a function.
--
-- It does what activate_payment does around the event: the payment_events row is inserted
-- FIRST in the same transaction (a repeated delivery of the same event inserts nothing
-- and the call does nothing; a failure rolls the row back so Razorpay's retry is
-- processed), then the order row is locked FOR UPDATE.
--
-- Only an order that is still 'created' is marked 'failed'. A failed attempt does not
-- close an order: Checkout lets the student retry on the same order, so a later paid
-- attempt can still activate it (activate_payment accepts a failed order). And a failure
-- event that arrives after the payment was captured (events can arrive out of order)
-- must never undo a paid or refunded order, so those are left alone. The payment id of
-- the failed attempt is not stored: razorpay_payment_id is the payment that paid.
--
-- Results (jsonb {result, ...}):
--   marked_failed    the order was created and is now failed
--   ignored          the order was already paid, failed or refunded; status returned
--   duplicate_event  this event id was seen before; nothing done
--   unknown_order    no payments row for this order id (the event is still recorded)
-- Exceptions: 22023 bad input.

create function public.record_payment_failure(
  p_order_id text,
  p_event_id text,
  p_event_type text,
  p_payload jsonb
)
returns jsonb
language plpgsql
security invoker
set search_path = ''
as $$
declare
  v_pay public.payments%rowtype;
begin
  if coalesce(p_order_id, '') = '' or coalesce(p_event_id, '') = ''
     or p_event_type is null or p_payload is null then
    raise exception 'an order id, an event id, a type and a payload are required' using errcode = '22023';
  end if;

  insert into public.payment_events (razorpay_event_id, event_type, payload)
  values (p_event_id, p_event_type, p_payload)
  on conflict (razorpay_event_id) do nothing;
  if not found then
    return jsonb_build_object('result', 'duplicate_event');
  end if;

  select * into v_pay
  from public.payments
  where razorpay_order_id = p_order_id
  for update;
  if not found then
    return jsonb_build_object('result', 'unknown_order');
  end if;

  if v_pay.status <> 'created' then
    return jsonb_build_object('result', 'ignored', 'status', v_pay.status);
  end if;

  update public.payments set status = 'failed' where id = v_pay.id;
  return jsonb_build_object('result', 'marked_failed');
end;
$$;

-- New functions are executable by PUBLIC by default.
revoke all on function public.record_payment_failure(text, text, text, jsonb)
  from public, anon, authenticated;
grant execute on function public.record_payment_failure(text, text, text, jsonb)
  to service_role;
