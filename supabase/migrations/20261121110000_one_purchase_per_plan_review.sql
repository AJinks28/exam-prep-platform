-- Migration 18b: fixes from the independent review of migration 18 (DEC-74).
--
-- plan_bought_by_same_person is replaced (create or replace keeps its grants):
--   * The same ACCOUNT always counts. Before, only a matching normalised email counted, so
--     an account whose email is null (none exists in this app today: sign-up asks for an
--     email and confirms it) would never be found and could buy a bought-once plan over and
--     over. Now a subscription of this account to the plan is enough.
--   * The person's key is worked out once, not once per subscription row: the old version
--     called the SECURITY DEFINER person_key inside the join, so its cost grew with the
--     number of buyers of the plan, on every /subscribe page load and every create-order.
-- Nothing else changes: the plan, the cancelled-subscription rule and the grants are as in
-- migration 18.

create or replace function public.plan_bought_by_same_person(p_user_id uuid, p_plan_id uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  with me as (
    select public.normalised_email(u.email) as key
    from auth.users u
    where u.id = p_user_id
  )
  select exists (
    select 1
    from public.subscriptions s
    join auth.users u on u.id = s.user_id
    where s.plan_id = p_plan_id
      and s.status <> 'cancelled'
      and (
        s.user_id = p_user_id
        or public.normalised_email(u.email) = (select key from me)
      )
  )
$$;

revoke all on function public.plan_bought_by_same_person(uuid, uuid) from public, anon, authenticated;
grant execute on function public.plan_bought_by_same_person(uuid, uuid) to service_role;
