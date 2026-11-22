-- Migration 20: the student export reads once (DEC-75, from the independent review).
--
-- admin_export_students ran the matcher twice, once to count (for the 50,000 cap) and once
-- to build the rows, and each run joins profiles, auth.users and a lateral subscription
-- lookup. It now reads once, at most 50,001 rows in the same order, and the cap is checked
-- on what was read: more than 50,000 refuses the export, as before, without a log row (the
-- error rolls the call back). Everything else is migration 19's function: the admin check,
-- the validation, the fields, the log row written in the same call. create or replace keeps
-- the grants, which are stated again so the file is complete.

create or replace function public.admin_export_students(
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
  if p_admin_id is null
     or not exists (select 1 from public.profiles where id = p_admin_id and role = 'admin') then
    raise exception 'only an admin can export student data' using errcode = '42501';
  end if;
  perform public.admin_validate_student_filters(p_search, p_state, p_college, p_plan_state);

  select coalesce(jsonb_agg(x.row_json order by x.created_at desc, x.id), '[]'::jsonb)
    into v_rows
  from (
    select m.created_at,
           m.id,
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
           ) as row_json
    from public.admin_students_matching(p_search, p_state, p_college, p_plan_state) m
    order by m.created_at desc, m.id
    limit 50001
  ) x;

  v_count := jsonb_array_length(v_rows);
  if v_count > 50000 then
    raise exception 'too many students to export at once' using errcode = '22023';
  end if;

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

revoke all on function public.admin_export_students(uuid, text, text, text, text)
  from public, anon, authenticated;
grant execute on function public.admin_export_students(uuid, text, text, text, text)
  to service_role;
