-- RLS verification script (approach doc section 9, AC-QA-02, AC-AUTH-08).
--
-- Run after every migration that touches policies, grants or functions:
--   npx supabase db query --linked -f supabase/tests/rls.sql
--
-- It creates three students (A and B with subscriptions, D with an expired one),
-- one admin and some fixture rows, then acts as each role and checks what it
-- can and cannot see or change. Everything runs inside one DO block, and the
-- block always ends by raising an error so the transaction rolls back and no
-- test data is kept. Read the result from the error message:
--   "PASS: N RLS checks passed ..."   all good
--   "FAIL: <what went wrong>"         something is exposed or broken

do $$
declare
  a uuid := gen_random_uuid();   -- student A, active subscription
  b uuid := gen_random_uuid();   -- student B, active subscription
  d uuid := gen_random_uuid();   -- student D, subscription expired by date
  adm uuid := gen_random_uuid(); -- admin
  s uuid := gen_random_uuid();   -- subject
  c uuid := gen_random_uuid();   -- chapter
  q1 uuid := gen_random_uuid();  -- published question
  q2 uuid := gen_random_uuid();  -- draft question
  p uuid := gen_random_uuid();   -- plan
  pay_a uuid := gen_random_uuid();
  pay_b uuid := gen_random_uuid();
  pay_d uuid := gen_random_uuid();
  att_a uuid := gen_random_uuid();
  att_b uuid := gen_random_uuid();
  n integer := 0;                -- checks passed
  cnt bigint;
  rc integer;
  ok boolean;
  txt text;
  msg text;                      -- error message of an expected denial
  stmt text;
  e uuid := gen_random_uuid();   -- user whose signup metadata is oversized
  sd1 uuid := gen_random_uuid();  -- signup metadata with oversized student details
  sd2 uuid := gen_random_uuid();  -- signup metadata with empty or blank student details
  sd3 uuid := gen_random_uuid();  -- signup metadata with normal student details
  s_off uuid := gen_random_uuid();       -- retired (inactive) subject
  c_for_off uuid := gen_random_uuid();   -- chapter of the retired subject
  c_off uuid := gen_random_uuid();       -- retired chapter of the active subject
  q_off_s uuid := gen_random_uuid();     -- published question in the retired subject
  q_off_c uuid := gen_random_uuid();     -- published question in the retired chapter
  t_pub uuid := gen_random_uuid();       -- published test
  t_hid uuid := gen_random_uuid();       -- unpublished test
  qn uuid;                               -- question saved through admin_save_question
  bad text;                              -- one malformed options value at a time
  sqlstate_seen text;                    -- SQLSTATE of an expected failure
  r_ok jsonb;                            -- one valid import row
  bulk jsonb;                            -- a larger import payload
  imported integer;
  t0 timestamptz;
  pa uuid;                               -- practice attempts used by the checks
  pc uuid;
  pd uuid;
  pe uuid;
  pans uuid;                             -- the practice attempt A answered and finished
  prec record;
  psubmitted timestamptz;
begin
  -- ===== Setup as the database owner =====
  insert into auth.users (id, email, raw_user_meta_data) values
    (a, 'rls-a-' || a || '@example.test',
       jsonb_build_object('full_name', 'Student A', 'mobile', '+919000000001', 'referral_code', ' REF1 ')),
    (b, 'rls-b-' || b || '@example.test',
       jsonb_build_object('full_name', 'Student B', 'mobile', '+919000000002')),
    -- D tries to smuggle in role=admin through signup metadata.
    (d, 'rls-d-' || d || '@example.test',
       jsonb_build_object('full_name', 'Student D', 'mobile', '+919000000003', 'role', 'admin')),
    (adm, 'rls-admin-' || adm || '@example.test',
       jsonb_build_object('full_name', 'Admin', 'mobile', '+919000000004'));
  update public.profiles set role = 'admin' where id = adm;

  insert into public.subjects (id, name, slug) values (s, 'RLS Test ' || s, 'rls-test-' || s);
  insert into public.chapters (id, subject_id, name) values (c, s, 'Chapter 1');
  insert into public.questions (id, subject_id, chapter_id, stem, options, difficulty, status) values
    (q1, s, c, 'Published?', '[{"key":"A","text":"x"},{"key":"B","text":"y"}]', 'easy', 'published'),
    (q2, s, c, 'Draft?',     '[{"key":"A","text":"x"},{"key":"B","text":"y"}]', 'easy', 'draft');
  insert into public.question_solutions (question_id, correct_option, explanation) values
    (q1, 'A', 'because'), (q2, 'B', 'because');
  -- Retired content: deactivating a subject or chapter must hide its questions.
  insert into public.subjects (id, name, slug, is_active)
    values (s_off, 'RLS Retired ' || s_off, 'rls-retired-' || s_off, false);
  insert into public.chapters (id, subject_id, name) values (c_for_off, s_off, 'Chapter of a retired subject');
  insert into public.chapters (id, subject_id, name, is_active) values (c_off, s, 'Retired chapter', false);
  insert into public.questions (id, subject_id, chapter_id, stem, options, difficulty, status) values
    (q_off_s, s_off, c_for_off, 'In a retired subject', '[{"key":"A","text":"x"},{"key":"B","text":"y"}]', 'easy', 'published'),
    (q_off_c, s, c_off, 'In a retired chapter', '[{"key":"A","text":"x"},{"key":"B","text":"y"}]', 'easy', 'published');
  insert into public.tests (id, title, test_type, duration_minutes, question_count, is_published) values
    (t_pub, 'RLS published test', 'mock', 10, 5, true),
    (t_hid, 'RLS hidden test', 'mock', 10, 5, false);
  insert into public.plans (id, name, price_paise, duration_days) values (p, 'RLS test plan', 100, 30);
  insert into public.payments (id, user_id, plan_id, razorpay_order_id, amount_paise, status) values
    (pay_a, a, p, 'order_rls_' || pay_a, 100, 'paid'),
    (pay_b, b, p, 'order_rls_' || pay_b, 100, 'paid'),
    (pay_d, d, p, 'order_rls_' || pay_d, 100, 'paid');
  insert into public.subscriptions (user_id, plan_id, payment_id, status, starts_at, ends_at) values
    (a, p, pay_a, 'active', now() - interval '1 day', now() + interval '30 days'),
    (b, p, pay_b, 'active', now() - interval '1 day', now() + interval '30 days'),
    -- Flag says active but the dates have passed: must NOT count as active.
    (d, p, pay_d, 'active', now() - interval '60 days', now() - interval '1 day');
  insert into public.attempts (id, user_id, mode) values (att_a, a, 'practice'), (att_b, b, 'practice');
  insert into public.attempt_questions (attempt_id, question_id, position) values (att_a, q1, 1), (att_b, q1, 1);
  insert into public.bookmarks (user_id, question_id) values (a, q1), (b, q1);
  insert into public.question_reports (question_id, user_id, reason) values (q1, a, 'typo'), (q1, b, 'typo');
  insert into public.payment_events (razorpay_event_id, event_type, payload) values ('evt_rls_' || a, 'payment.captured', '{}');
  perform public.rotate_device_session(a, 'hash-a-1', 'test');
  perform public.rotate_device_session(b, 'hash-b-1', 'test');

  -- ===== Checks as the database owner: triggers, defaults, structure =====
  select role::text into txt from public.profiles where id = d;
  if txt is distinct from 'student' then raise exception 'FAIL: role from signup metadata was honoured (got %)', txt; end if;
  n := n + 1;

  select role::text into txt from public.profiles where id = a;
  if txt is distinct from 'student' then raise exception 'FAIL: new profile role is not student (got %)', txt; end if;
  n := n + 1;

  select count(*) into cnt from public.profiles
    where id = a and full_name = 'Student A' and mobile = '+919000000001' and referral_code_used = 'REF1';
  if cnt <> 1 then raise exception 'FAIL: signup trigger did not copy name, mobile and trimmed referral code'; end if;
  n := n + 1;

  select count(*) into cnt from pg_class cl join pg_namespace ns on ns.oid = cl.relnamespace
    where ns.nspname = 'public' and cl.relkind in ('r', 'p') and not cl.relrowsecurity;
  if cnt <> 0 then raise exception 'FAIL: % public table(s) have RLS disabled', cnt; end if;
  n := n + 1;

  -- Rotating again must leave exactly one active row (single-device lock).
  perform public.rotate_device_session(a, 'hash-a-2', 'test');
  select count(*) into cnt from public.device_sessions where user_id = a and revoked_at is null;
  if cnt <> 1 then raise exception 'FAIL: rotate_device_session left % active rows for A', cnt; end if;
  select count(*) into cnt from public.device_sessions where user_id = a;
  if cnt <> 2 then raise exception 'FAIL: rotate_device_session should keep the old row as revoked'; end if;
  n := n + 1;

  ok := false;
  begin
    insert into public.device_sessions (user_id, token_hash) values (a, 'second-active');
  exception when unique_violation then ok := true;
  end;
  if not ok then raise exception 'FAIL: database allowed two active device rows for one user'; end if;
  n := n + 1;

  -- No public function may be callable through the API unless it is on the allowlist
  -- (new functions are executable by PUBLIC by default, so this catches a forgotten revoke).
  select string_agg(pr.proname, ', ') into txt
  from pg_proc pr join pg_namespace ns on ns.oid = pr.pronamespace
  where ns.nspname = 'public'
    and (has_function_privilege('anon', pr.oid, 'execute')
      or (has_function_privilege('authenticated', pr.oid, 'execute')
          and pr.proname not in ('is_admin', 'current_user_has_active_subscription')));
  if txt is not null then
    raise exception 'FAIL: functions callable through the API outside the allowlist: %', txt;
  end if;
  n := n + 1;

  -- A table created later must start with no API access (the default privileges revoke).
  execute 'create table public.rls_probe_table (id integer)';
  if has_table_privilege('anon', 'public.rls_probe_table', 'select,insert,update,delete')
     or has_table_privilege('authenticated', 'public.rls_probe_table', 'select,insert,update,delete') then
    raise exception 'FAIL: a newly created public table is reachable by anon or authenticated';
  end if;
  n := n + 1;

  -- Length limits on user-writable text, and the signup trigger truncating instead of failing.
  ok := false;
  begin
    update public.profiles set full_name = repeat('x', 101) where id = a;
  exception when check_violation then ok := true;
  end;
  if not ok then raise exception 'FAIL: a 101-character full_name was accepted'; end if;

  insert into auth.users (id, email, raw_user_meta_data) values
    (e, 'rls-e-' || e || '@example.test',
       jsonb_build_object('full_name', repeat('n', 300), 'referral_code', repeat('r', 80)));
  select char_length(full_name)::text || '/' || char_length(referral_code_used)::text into txt
    from public.profiles where id = e;
  if txt is distinct from '100/50' then
    raise exception 'FAIL: signup trigger did not truncate oversized metadata (got %)', txt;
  end if;
  n := n + 2;

  -- Student details (migration 17, DEC-72): the signup trigger copies college_name, city
  -- and state, trims them, truncates to 150, 80 and 60 characters and turns an empty or
  -- blank value into null; a user made without them (e above) gets nulls; the length
  -- checks refuse an oversized or empty value; only the owner's own reads and no student
  -- writes are granted (the column grant stays update (full_name, mobile)).
  insert into auth.users (id, email, raw_user_meta_data) values
    (sd1, 'rls-sd1-' || sd1 || '@example.test',
       jsonb_build_object('college_name', '  ' || repeat('c', 200), 'city', repeat('y', 200), 'state', repeat('s', 100))),
    (sd2, 'rls-sd2-' || sd2 || '@example.test',
       jsonb_build_object('college_name', '', 'city', '   ', 'state', '')),
    (sd3, 'rls-sd3-' || sd3 || '@example.test',
       jsonb_build_object('college_name', ' Government College of Pharmacy ', 'city', 'Pune', 'state', 'Maharashtra'));
  select char_length(college_name)::text || '/' || char_length(city)::text || '/' || char_length(state)::text
    into txt from public.profiles where id = sd1;
  if txt is distinct from '150/80/60' then
    raise exception 'FAIL: signup trigger did not trim and truncate the student details (got %)', txt;
  end if;
  if not exists (select 1 from public.profiles where id = sd2
                 and college_name is null and city is null and state is null) then
    raise exception 'FAIL: empty or blank student details were not stored as null';
  end if;
  select college_name || '|' || city || '|' || state into txt from public.profiles where id = sd3;
  if txt is distinct from 'Government College of Pharmacy|Pune|Maharashtra' then
    raise exception 'FAIL: signup trigger did not copy the student details (got %)', txt;
  end if;
  if not exists (select 1 from public.profiles where id = e
                 and college_name is null and city is null and state is null) then
    raise exception 'FAIL: a signup without student details should leave them null';
  end if;
  n := n + 4;

  foreach stmt in array array[
    'update public.profiles set college_name = repeat(''x'', 151) where id = ' || quote_literal(a::text),
    'update public.profiles set city = repeat(''x'', 81) where id = ' || quote_literal(a::text),
    'update public.profiles set state = repeat(''x'', 61) where id = ' || quote_literal(a::text),
    'update public.profiles set college_name = '''' where id = ' || quote_literal(a::text),
    'update public.profiles set city = '''' where id = ' || quote_literal(a::text),
    'update public.profiles set state = '''' where id = ' || quote_literal(a::text)
  ] loop
    ok := false;
    begin
      execute stmt;
    exception when check_violation then ok := true;
    end;
    if not ok then raise exception 'FAIL: an oversized or empty student detail was accepted (%)', stmt; end if;
    n := n + 1;
  end loop;

  if has_column_privilege('authenticated', 'public.profiles', 'college_name', 'update')
     or has_column_privilege('authenticated', 'public.profiles', 'city', 'update')
     or has_column_privilege('authenticated', 'public.profiles', 'state', 'update')
     or has_column_privilege('anon', 'public.profiles', 'college_name', 'select')
     or has_column_privilege('anon', 'public.profiles', 'city', 'select')
     or has_column_privilege('anon', 'public.profiles', 'state', 'select') then
    raise exception 'FAIL: the student details can be changed by a student or read by anon';
  end if;
  if not (has_column_privilege('authenticated', 'public.profiles', 'college_name', 'select')
          and has_column_privilege('authenticated', 'public.profiles', 'city', 'select')
          and has_column_privilege('authenticated', 'public.profiles', 'state', 'select')) then
    raise exception 'FAIL: a student cannot read their own student details';
  end if;
  n := n + 2;

  -- Known values on student A, to read back as A and as the admin below (a null would
  -- prove nothing about who can read what).
  update public.profiles
    set college_name = 'College A', city = 'City A', state = 'Kerala' where id = a;

  -- ===== Student A =====
  perform set_config('request.jwt.claims', json_build_object('sub', a::text, 'role', 'authenticated')::text, true);
  set local role authenticated;

  select count(*) into cnt from public.profiles where id <> a;
  if cnt <> 0 then raise exception 'FAIL: A can read other users'' profiles'; end if;
  select count(*) into cnt from public.profiles where id = a;
  if cnt <> 1 then raise exception 'FAIL: A cannot read own profile'; end if;
  n := n + 2;

  select count(*) into cnt from public.attempts where user_id <> a;
  if cnt <> 0 then raise exception 'FAIL: A can read other users'' attempts'; end if;
  select count(*) into cnt from public.attempts where user_id = a;
  if cnt <> 1 then raise exception 'FAIL: A cannot read own attempts'; end if;
  n := n + 2;

  select count(*) into cnt from public.attempt_questions where attempt_id = att_b;
  if cnt <> 0 then raise exception 'FAIL: A can read B''s attempt questions'; end if;
  select count(*) into cnt from public.attempt_questions where attempt_id = att_a;
  if cnt <> 1 then raise exception 'FAIL: A cannot read own attempt questions'; end if;
  n := n + 2;

  select count(*) into cnt from public.bookmarks where user_id <> a;
  if cnt <> 0 then raise exception 'FAIL: A can read other users'' bookmarks'; end if;
  select count(*) into cnt from public.payments where user_id <> a;
  if cnt <> 0 then raise exception 'FAIL: A can read other users'' payments'; end if;
  select count(*) into cnt from public.subscriptions where user_id <> a;
  if cnt <> 0 then raise exception 'FAIL: A can read other users'' subscriptions'; end if;
  select count(*) into cnt from public.device_sessions where user_id <> a;
  if cnt <> 0 then raise exception 'FAIL: A can read other users'' device sessions'; end if;
  select count(*) into cnt from public.question_reports where user_id <> a;
  if cnt <> 0 then raise exception 'FAIL: A can read other users'' question reports'; end if;
  n := n + 5;

  select count(*) into cnt from public.payments where user_id = a;
  if cnt <> 1 then raise exception 'FAIL: A cannot read own payment'; end if;
  select count(*) into cnt from public.subscriptions where user_id = a;
  if cnt <> 1 then raise exception 'FAIL: A cannot read own subscription'; end if;
  n := n + 2;

  ok := false;
  begin
    perform count(*) from public.question_solutions;
  exception when insufficient_privilege then ok := true; msg := sqlerrm;
  end;
  if not ok then raise exception 'FAIL: A can read question_solutions'; end if;
  if msg not like 'permission denied%' then
    raise exception 'FAIL: question_solutions should be closed by privileges, got: %', msg;
  end if;
  select count(*) into cnt from public.payment_events;
  if cnt <> 0 then raise exception 'FAIL: A can read payment_events'; end if;
  -- A student must not see whether an answer was judged correct (DEC-07), but can
  -- still read the rest of their own attempt rows, including what they selected.
  ok := false;
  begin
    perform is_correct from public.attempt_questions;
  exception when insufficient_privilege then ok := true; msg := sqlerrm;
  end;
  if not ok then raise exception 'FAIL: A can read attempt_questions.is_correct'; end if;
  if msg not like 'permission denied%' then
    raise exception 'FAIL: is_correct should be closed by a column privilege, got: %', msg;
  end if;
  perform position, selected_option from public.attempt_questions where attempt_id = att_a;
  n := n + 6;

  -- Subscribed student sees published questions only.
  select count(*) into cnt from public.questions where id = q1;
  if cnt <> 1 then raise exception 'FAIL: A cannot see the published question'; end if;
  select count(*) into cnt from public.questions where id = q2;
  if cnt <> 0 then raise exception 'FAIL: A can see a draft question'; end if;
  -- Deactivating a subject or chapter hides its questions (and the content itself).
  select count(*) into cnt from public.questions where id in (q_off_s, q_off_c);
  if cnt <> 0 then raise exception 'FAIL: A can see questions of a deactivated subject or chapter'; end if;
  select count(*) into cnt from public.subjects where id = s_off;
  if cnt <> 0 then raise exception 'FAIL: A can see a deactivated subject'; end if;
  select count(*) into cnt from public.chapters where id = c_off;
  if cnt <> 0 then raise exception 'FAIL: A can see a deactivated chapter'; end if;
  -- Tests: published only.
  select count(*) into cnt from public.tests where id = t_pub;
  if cnt <> 1 then raise exception 'FAIL: A cannot see a published test'; end if;
  select count(*) into cnt from public.tests where id = t_hid;
  if cnt <> 0 then raise exception 'FAIL: A can see an unpublished test'; end if;
  n := n + 7;
  n := n + 1;

  -- A cannot change own role (column-level grant), but can change own name.
  ok := false;
  begin
    update public.profiles set role = 'admin' where id = a;
  exception when insufficient_privilege then ok := true; msg := sqlerrm;
  end;
  if not ok then raise exception 'FAIL: A could change own role'; end if;
  if msg not like 'permission denied%' then
    raise exception 'FAIL: role update should be closed by privileges, got: %', msg;
  end if;
  n := n + 1;

  update public.profiles set full_name = 'Student A2' where id = a;
  get diagnostics rc = row_count;
  if rc <> 1 then raise exception 'FAIL: A cannot update own full_name'; end if;

  select college_name || '|' || city || '|' || state into txt from public.profiles where id = a;
  if txt is distinct from 'College A|City A|Kerala' then
    raise exception 'FAIL: A cannot read own student details (got %)', txt;
  end if;
  foreach stmt in array array[
    'update public.profiles set college_name = ''x'' where id = ' || quote_literal(a::text),
    'update public.profiles set city = ''x'' where id = ' || quote_literal(a::text),
    'update public.profiles set state = ''x'' where id = ' || quote_literal(a::text)
  ] loop
    ok := false;
    begin
      execute stmt;
    exception when insufficient_privilege then ok := true; msg := sqlerrm;
    end;
    if not ok then raise exception 'FAIL: A could change own student details (%)', stmt; end if;
    if msg not like 'permission denied%' then
      raise exception 'FAIL: changing a student detail should be closed by privileges, got: %', msg;
    end if;
    n := n + 1;
  end loop;
  select college_name || '|' || city || '|' || state into txt from public.profiles where id = a;
  if txt is distinct from 'College A|City A|Kerala' then
    raise exception 'FAIL: A''s student details changed (got %)', txt;
  end if;
  n := n + 2;
  update public.profiles set full_name = 'hacked' where id = b;
  get diagnostics rc = row_count;
  if rc <> 0 then raise exception 'FAIL: A could update B''s profile'; end if;
  n := n + 2;

  -- The atomic question save is for service_role only.
  ok := false;
  begin
    perform public.admin_save_question(s, c, 'A forged question',
      '[{"key":"A","text":"x"},{"key":"B","text":"y"}]'::jsonb, 'easy', 'published', 'A', 'because', a);
  exception when insufficient_privilege then ok := true;
  end;
  if not ok then raise exception 'FAIL: a student can run admin_save_question'; end if;
  select count(*) into cnt from public.questions where stem = 'A forged question';
  if cnt <> 0 then raise exception 'FAIL: a student created a question through admin_save_question'; end if;
  n := n + 1;

  -- The bulk import and its helper are for service_role only, too.
  ok := false;
  begin
    perform public.admin_import_questions(jsonb_build_array(jsonb_build_object(
      'subject_id', s, 'chapter_id', c, 'stem', 'A forged import',
      'options', '[{"key":"A","text":"x"},{"key":"B","text":"y"}]'::jsonb,
      'difficulty', 'easy', 'status', 'published', 'correct_option', 'A', 'explanation', 'because')), a);
  exception when insufficient_privilege then ok := true;
  end;
  if not ok then raise exception 'FAIL: a student can run admin_import_questions'; end if;
  ok := false;
  begin
    perform public.options_are_valid('[]'::jsonb, 'A');
  exception when insufficient_privilege then ok := true;
  end;
  if not ok then raise exception 'FAIL: a student can run options_are_valid'; end if;
  select count(*) into cnt from public.questions where stem = 'A forged import';
  if cnt <> 0 then raise exception 'FAIL: a student imported a question'; end if;
  n := n + 3;

  -- The practice functions (migration 7) are for service_role only.
  foreach bad in array array[
    format('select public.start_practice_attempt(%L, 5, %L)', a, s),
    format('select * from public.record_practice_answer(%L, %L, %L, ''A'')', a, att_a, q1),
    format('select * from public.finish_practice_attempt(%L, %L)', a, att_a)
  ] loop
    ok := false;
    begin
      execute bad;
    exception when insufficient_privilege then ok := true;
    end;
    if not ok then raise exception 'FAIL: a student can run %', bad; end if;
  end loop;
  select count(*) into cnt from public.attempts where user_id = a and id <> att_a;
  if cnt <> 0 then raise exception 'FAIL: a student created an attempt through a practice function'; end if;
  n := n + 4;

  -- No direct writes to server-only tables.
  ok := false;
  begin
    insert into public.attempts (user_id, mode) values (a, 'practice');
  exception when insufficient_privilege then ok := true; msg := sqlerrm;
  end;
  if not ok then raise exception 'FAIL: A could insert into attempts directly'; end if;
  if msg not like 'permission denied%' then
    raise exception 'FAIL: attempts insert should be closed by privileges, got: %', msg;
  end if;

  ok := false;
  begin
    insert into public.subscriptions (user_id, plan_id, payment_id, starts_at, ends_at)
    values (a, p, pay_a, now(), now() + interval '1 year');
  exception when insufficient_privilege then ok := true; msg := sqlerrm;
  end;
  if not ok then raise exception 'FAIL: A could insert a subscription'; end if;
  if msg not like 'permission denied%' then
    raise exception 'FAIL: subscription insert should be closed by privileges, got: %', msg;
  end if;

  ok := false;
  begin
    insert into public.payments (user_id, plan_id, razorpay_order_id, amount_paise)
    values (a, p, 'forged', 1);
  exception when insufficient_privilege then ok := true; msg := sqlerrm;
  end;
  if not ok then raise exception 'FAIL: A could insert a payment'; end if;
  if msg not like 'permission denied%' then
    raise exception 'FAIL: payment insert should be closed by privileges, got: %', msg;
  end if;

  ok := false;
  begin
    perform public.rotate_device_session(a, 'forged', 'x');
  exception when insufficient_privilege then ok := true; msg := sqlerrm;
  end;
  if not ok then raise exception 'FAIL: A could call rotate_device_session'; end if;
  if msg not like 'permission denied%' then
    raise exception 'FAIL: rotate_device_session call should be closed by privileges, got: %', msg;
  end if;
  n := n + 4;

  -- Own writes allowed, someone else's not.
  ok := false;
  begin
    insert into public.bookmarks (user_id, question_id) values (b, q2);
  exception when insufficient_privilege then ok := true; msg := sqlerrm;
  end;
  if not ok then raise exception 'FAIL: A could bookmark as B'; end if;
  if msg not like '%row-level security%' then
    raise exception 'FAIL: bookmark as B should be stopped by a policy, got: %', msg;
  end if;
  insert into public.bookmarks (user_id, question_id) values (a, q2);
  delete from public.bookmarks where user_id = b;
  get diagnostics rc = row_count;
  if rc <> 0 then raise exception 'FAIL: A deleted B''s bookmark'; end if;
  delete from public.bookmarks where user_id = a and question_id = q2;
  get diagnostics rc = row_count;
  if rc <> 1 then raise exception 'FAIL: A cannot delete their own bookmark'; end if;
  -- Pressing Bookmark twice must not fail: ON CONFLICT DO NOTHING needs only the insert
  -- privilege students hold, and leaves one row.
  insert into public.bookmarks (user_id, question_id) values (a, q1)
    on conflict (user_id, question_id) do nothing;
  insert into public.bookmarks (user_id, question_id) values (a, q1)
    on conflict (user_id, question_id) do nothing;
  select count(*) into cnt from public.bookmarks where user_id = a and question_id = q1;
  if cnt <> 1 then raise exception 'FAIL: bookmarking twice left % rows', cnt; end if;
  n := n + 1;
  n := n + 4;

  ok := false;
  begin
    insert into public.subjects (name, slug) values ('Nope', 'nope-' || a);
  exception when insufficient_privilege then ok := true; msg := sqlerrm;
  end;
  if not ok then raise exception 'FAIL: A could create a subject'; end if;
  if msg not like '%row-level security%' then
    raise exception 'FAIL: subject insert should be stopped by a policy, got: %', msg;
  end if;
  n := n + 2;

  -- Content tables: a student holds table privileges (admins use them), so the
  -- policies are the barrier. Updates and deletes must touch nothing.
  update public.subjects set name = 'hacked' where id = s;
  get diagnostics rc = row_count;
  if rc <> 0 then raise exception 'FAIL: A could update a subject'; end if;
  delete from public.subjects where id = s;
  get diagnostics rc = row_count;
  if rc <> 0 then raise exception 'FAIL: A could delete a subject'; end if;
  update public.chapters set name = 'hacked' where id = c;
  get diagnostics rc = row_count;
  if rc <> 0 then raise exception 'FAIL: A could update a chapter'; end if;
  delete from public.chapters where id = c;
  get diagnostics rc = row_count;
  if rc <> 0 then raise exception 'FAIL: A could delete a chapter'; end if;
  update public.questions set stem = 'hacked' where id = q1;
  get diagnostics rc = row_count;
  if rc <> 0 then raise exception 'FAIL: A could update a question'; end if;
  delete from public.questions where id = q1;
  get diagnostics rc = row_count;
  if rc <> 0 then raise exception 'FAIL: A could delete a question'; end if;
  ok := false;
  begin
    insert into public.tests (title, test_type, duration_minutes, question_count)
    values ('x', 'mock', 10, 5);
  exception when insufficient_privilege then ok := true; msg := sqlerrm;
  end;
  if not ok then raise exception 'FAIL: A could create a test'; end if;
  if msg not like '%row-level security%' then
    raise exception 'FAIL: test insert should be stopped by a policy, got: %', msg;
  end if;
  n := n + 7;

  -- Tables with no user write privileges at all: closed by privileges, so the
  -- error must be a privilege denial and not a policy violation.
  foreach stmt in array array[
    'insert into public.device_sessions (user_id, token_hash) values (''' || a || ''', ''x'')',
    'update public.device_sessions set revoked_at = null',
    'delete from public.device_sessions',
    'insert into public.payment_events (razorpay_event_id, event_type, payload) values (''x'', ''x'', ''{}'')',
    'insert into public.plans (name, price_paise, duration_days) values (''x'', 1, 1)',
    'update public.plans set price_paise = 1',
    'update public.attempts set status = ''submitted''',
    'delete from public.attempt_questions',
    'update public.payments set status = ''paid''',
    'delete from public.subscriptions'
  ] loop
    ok := false;
    begin
      execute stmt;
    exception when insufficient_privilege then ok := true; msg := sqlerrm;
    end;
    if not ok then raise exception 'FAIL: a student statement was allowed: %', stmt; end if;
    if msg not like 'permission denied%' then
      raise exception 'FAIL: expected a privilege denial (not a policy) for: % (got: %)', stmt, msg;
    end if;
    n := n + 1;
  end loop;

  insert into public.question_reports (question_id, user_id, reason) values (q2, a, 'wrong answer');
  ok := false;
  begin
    insert into public.question_reports (question_id, user_id, reason) values (q2, a, 'again');
  exception when unique_violation then ok := true;
  end;
  if not ok then raise exception 'FAIL: A filed a second open report for the same question'; end if;
  ok := false;
  begin
    insert into public.question_reports (question_id, user_id, reason) values (q2, b, 'as B');
  exception when insufficient_privilege then ok := true; msg := sqlerrm;
  end;
  if not ok then raise exception 'FAIL: A filed a report as B'; end if;
  if msg not like '%row-level security%' then
    raise exception 'FAIL: a report as B should be stopped by a policy, got: %', msg;
  end if;
  n := n + 3;
  ok := false;
  begin
    insert into public.question_reports (question_id, user_id, reason, status) values (q2, a, 'x', 'resolved');
  exception when insufficient_privilege then ok := true; msg := sqlerrm;
  end;
  if not ok then raise exception 'FAIL: A could file a report that is already resolved'; end if;
  if msg not like '%row-level security%' then
    raise exception 'FAIL: resolved report should be stopped by a policy, got: %', msg;
  end if;
  update public.question_reports set status = 'dismissed' where user_id = a;
  get diagnostics rc = row_count;
  if rc <> 0 then raise exception 'FAIL: A could change a report''s status'; end if;
  n := n + 3;

  if not public.current_user_has_active_subscription() then raise exception 'FAIL: A should have an active subscription'; end if;
  n := n + 1;

  -- The parameterised check is server-only: A must not be able to probe B.
  ok := false;
  begin
    perform public.has_active_subscription(b);
  exception when insufficient_privilege then ok := true;
  end;
  if not ok then raise exception 'FAIL: A could call has_active_subscription for another user'; end if;
  n := n + 1;
  reset role;

  -- ===== Student D (subscription expired by date) =====
  perform set_config('request.jwt.claims', json_build_object('sub', d::text, 'role', 'authenticated')::text, true);
  set local role authenticated;

  if public.current_user_has_active_subscription() then raise exception 'FAIL: expired subscription counted as active'; end if;
  select count(*) into cnt from public.questions where id in (q1, q2, q_off_s, q_off_c);
  if cnt <> 0 then raise exception 'FAIL: D sees questions without an active subscription'; end if;
  select count(*) into cnt from public.subjects where id = s;
  if cnt <> 1 then raise exception 'FAIL: D cannot see active subjects'; end if;
  n := n + 3;
  reset role;

  -- ===== Anonymous visitor =====
  perform set_config('request.jwt.claims', '{"role":"anon"}', true);
  set local role anon;

  select count(*) into cnt from public.subjects where id = s;
  if cnt <> 1 then raise exception 'FAIL: anon cannot see active subjects'; end if;
  select count(*) into cnt from public.plans where id = p;
  if cnt <> 1 then raise exception 'FAIL: anon cannot see active plans'; end if;
  n := n + 2;

  ok := false;
  begin
    perform count(*) from public.questions;
  exception when insufficient_privilege then ok := true;
  end;
  if not ok then raise exception 'FAIL: anon can query questions'; end if;

  ok := false;
  begin
    perform count(*) from public.profiles;
  exception when insufficient_privilege then ok := true;
  end;
  if not ok then raise exception 'FAIL: anon can query profiles'; end if;

  ok := false;
  begin
    perform public.is_admin();
  exception when insufficient_privilege then ok := true;
  end;
  if not ok then raise exception 'FAIL: anon can call is_admin()'; end if;
  n := n + 3;

  -- Every table except subjects and plans is closed to anonymous visitors by privileges.
  foreach stmt in array array[
    'attempts', 'attempt_questions', 'bookmarks', 'payments', 'subscriptions',
    'payment_events', 'device_sessions', 'question_reports', 'tests', 'chapters',
    'question_solutions', 'profiles', 'questions'
  ] loop
    ok := false;
    begin
      execute format('select count(*) from public.%I', stmt);
    exception when insufficient_privilege then ok := true; msg := sqlerrm;
    end;
    if not ok then raise exception 'FAIL: anon can read public.%', stmt; end if;
    if msg not like 'permission denied%' then
      raise exception 'FAIL: anon access to public.% should be closed by privileges, got: %', stmt, msg;
    end if;
    n := n + 1;
  end loop;
  reset role;

  -- ===== Admin =====
  perform set_config('request.jwt.claims', json_build_object('sub', adm::text, 'role', 'authenticated')::text, true);
  set local role authenticated;

  select count(*) into cnt from public.profiles where id in (a, b, d, adm);
  if cnt <> 4 then raise exception 'FAIL: admin should read all 4 test profiles, saw %', cnt; end if;
  select college_name || '|' || city || '|' || state into txt from public.profiles where id = a;
  if txt is distinct from 'College A|City A|Kerala' then
    raise exception 'FAIL: admin cannot read a student''s details (got %)', txt;
  end if;
  n := n + 1;
  select count(*) into cnt from public.questions where id in (q1, q2, q_off_s, q_off_c);
  if cnt <> 4 then raise exception 'FAIL: admin should see draft, published and retired-content questions, saw %', cnt; end if;
  select count(*) into cnt from public.questions where id = q2;
  if cnt <> 1 then raise exception 'FAIL: admin cannot see a draft question'; end if;
  select count(*) into cnt from public.subjects where id = s_off;
  if cnt <> 1 then raise exception 'FAIL: admin cannot see a deactivated subject'; end if;
  select count(*) into cnt from public.tests where id in (t_pub, t_hid);
  if cnt <> 2 then raise exception 'FAIL: admin cannot see all tests'; end if;
  ok := false;
  begin
    perform is_correct from public.attempt_questions;
  exception when insufficient_privilege then ok := true;
  end;
  if not ok then raise exception 'FAIL: an admin JWT can read attempt_questions.is_correct'; end if;
  n := n + 4;
  ok := false;
  begin
    perform count(*) from public.question_solutions;
  exception when insufficient_privilege then ok := true;
  end;
  if not ok then
    raise exception 'FAIL: an admin JWT can read question_solutions (admins use the server admin client)';
  end if;
  select count(*) into cnt from public.payments where user_id in (a, b, d);
  if cnt <> 3 then raise exception 'FAIL: admin cannot read all payments'; end if;
  select count(*) into cnt from public.attempts where id in (att_a, att_b);
  if cnt <> 2 then raise exception 'FAIL: admin cannot read all attempts'; end if;
  select count(*) into cnt from public.payment_events where razorpay_event_id = 'evt_rls_' || a;
  if cnt <> 1 then raise exception 'FAIL: admin cannot read payment_events'; end if;
  n := n + 6;

  -- Even an admin's own JWT cannot run it: admins save questions through the server.
  ok := false;
  begin
    perform public.admin_save_question(s, c, 'An admin JWT question',
      '[{"key":"A","text":"x"},{"key":"B","text":"y"}]'::jsonb, 'easy', 'published', 'A', 'because', adm);
  exception when insufficient_privilege then ok := true;
  end;
  if not ok then raise exception 'FAIL: an admin JWT can run admin_save_question'; end if;
  ok := false;
  begin
    perform public.admin_import_questions(jsonb_build_array(jsonb_build_object(
      'subject_id', s, 'chapter_id', c, 'stem', 'An admin JWT import',
      'options', '[{"key":"A","text":"x"},{"key":"B","text":"y"}]'::jsonb,
      'difficulty', 'easy', 'status', 'published', 'correct_option', 'A', 'explanation', 'because')), adm);
  exception when insufficient_privilege then ok := true;
  end;
  if not ok then raise exception 'FAIL: an admin JWT can run admin_import_questions'; end if;
  ok := false;
  begin
    perform public.start_practice_attempt(adm, 5, s);
  exception when insufficient_privilege then ok := true;
  end;
  if not ok then raise exception 'FAIL: an admin JWT can run start_practice_attempt'; end if;
  n := n + 3;

  insert into public.subjects (name, slug) values ('Admin made ' || adm, 'admin-made-' || adm);
  update public.question_reports set status = 'resolved', resolved_by = adm, resolved_at = now() where user_id = a;
  get diagnostics rc = row_count;
  if rc < 1 then raise exception 'FAIL: admin cannot resolve reports'; end if;
  n := n + 2;
  reset role;

  -- ===== service_role (the server's admin client) =====
  perform set_config('request.jwt.claims', '{"role":"service_role"}', true);
  set local role service_role;

  select count(*) into cnt from public.question_solutions where question_id in (q1, q2);
  if cnt <> 2 then raise exception 'FAIL: service_role cannot read solutions'; end if;
  perform is_correct from public.attempt_questions;
  update public.question_solutions set explanation = 'edited' where question_id = q1;
  get diagnostics rc = row_count;
  if rc <> 1 then raise exception 'FAIL: service_role cannot edit solutions'; end if;
  perform public.rotate_device_session(b, 'hash-b-2', 'test');
  if not public.has_active_subscription(b) then raise exception 'FAIL: service_role should see B as subscribed'; end if;
  if public.has_active_subscription(d) then raise exception 'FAIL: service_role should see D as not subscribed'; end if;
  n := n + 5;

  -- ===== Practice mode (migration 7) =====
  -- Starting: only published questions of active subjects and chapters, in scope. In
  -- subject s that is q1 alone (q2 is a draft, q_off_c is in a retired chapter).
  pa := public.start_practice_attempt(a, 5, s);
  pans := pa;
  select count(*) into cnt from public.attempts
    where id = pa and user_id = a and mode = 'practice' and status = 'in_progress'
      and subject_id = s and chapter_id is null and test_id is null
      and deadline_at is null and total_questions = 1;
  if cnt <> 1 then raise exception 'FAIL: start_practice_attempt did not create a practice attempt of 1 question'; end if;
  select count(*) into cnt from public.attempt_questions
    where attempt_id = pa and question_id = q1 and position = 1 and selected_option is null and is_correct is null;
  if cnt <> 1 then raise exception 'FAIL: the practice snapshot is not q1 at position 1'; end if;
  select count(*) into cnt from public.attempt_questions where attempt_id = pa;
  if cnt <> 1 then raise exception 'FAIL: the snapshot holds % questions (a draft or retired question got in)', cnt; end if;
  n := n + 3;

  -- Every way a start must be refused, and the attempt row must not survive it.
  foreach bad in array array[
    '22023|' || format('select public.start_practice_attempt(%L, 0, %L)', a, s),
    '22023|' || format('select public.start_practice_attempt(%L, 5001, %L)', a, s),
    '22023|' || format('select public.start_practice_attempt(%L, null, %L)', a, s),
    '42501|' || format('select public.start_practice_attempt(%L, 5, %L)', d, s),
    '42501|' || format('select public.start_practice_attempt(%L, 5, %L)', gen_random_uuid(), s),
    'P0002|' || format('select public.start_practice_attempt(%L, 5, %L, null, ''hard'')', a, s),
    'P0002|' || format('select public.start_practice_attempt(%L, 5, %L)', a, s_off),
    'P0002|' || format('select public.start_practice_attempt(%L, 5, null, %L)', a, c_off),
    'P0002|' || format('select public.start_practice_attempt(%L, 5, null, %L)', a, gen_random_uuid()),
    '22023|' || format('select public.start_practice_attempt(%L, 5, %L, %L)', a, s_off, c)
  ] loop
    sqlstate_seen := null;
    begin
      execute split_part(bad, '|', 2);
    exception when others then sqlstate_seen := sqlstate;
    end;
    if sqlstate_seen is distinct from split_part(bad, '|', 1) then
      raise exception 'FAIL: % gave sqlstate %, expected %', split_part(bad, '|', 2), sqlstate_seen, split_part(bad, '|', 1);
    end if;
  end loop;
  select count(*) into cnt from public.attempts where user_id in (a, d) and id <> att_a;
  if cnt <> 1 then raise exception 'FAIL: refused starts left % attempt rows behind', cnt - 1; end if;
  n := n + 11;

  -- A chapter alone implies its subject.
  pc := public.start_practice_attempt(a, 5, null, c);
  select count(*) into cnt from public.attempts where id = pc and subject_id = s and chapter_id = c;
  if cnt <> 1 then raise exception 'FAIL: a chapter-only start did not record the chapter''s subject'; end if;
  n := n + 1;

  -- Answers: ownership, membership, validity, and the first answer wins.
  foreach bad in array array[
    'P0002|' || format('select * from public.record_practice_answer(%L, %L, %L, ''A'')', b, pa, q1),
    'P0002|' || format('select * from public.record_practice_answer(%L, %L, %L, ''A'')', a, pa, q2),
    'P0002|' || format('select * from public.record_practice_answer(%L, %L, %L, ''A'')', a, gen_random_uuid(), q1),
    '22023|' || format('select * from public.record_practice_answer(%L, %L, %L, ''Z'')', a, pa, q1),
    '22023|' || format('select * from public.record_practice_answer(%L, %L, %L, null)', a, pa, q1)
  ] loop
    sqlstate_seen := null;
    begin
      execute split_part(bad, '|', 2);
    exception when others then sqlstate_seen := sqlstate;
    end;
    if sqlstate_seen is distinct from split_part(bad, '|', 1) then
      raise exception 'FAIL: % gave sqlstate %, expected %', split_part(bad, '|', 2), sqlstate_seen, split_part(bad, '|', 1);
    end if;
  end loop;
  select count(*) into cnt from public.attempt_questions where attempt_id = pa and selected_option is not null;
  if cnt <> 0 then raise exception 'FAIL: a refused answer was stored'; end if;
  -- An expired subscription cannot answer, even in an attempt it owns.
  insert into public.attempts (user_id, mode) values (d, 'practice') returning id into pd;
  insert into public.attempt_questions (attempt_id, question_id, position) values (pd, q1, 1);
  sqlstate_seen := null;
  begin
    perform * from public.record_practice_answer(d, pd, q1, 'A');
  exception when others then sqlstate_seen := sqlstate;
  end;
  if sqlstate_seen is distinct from '42501' then
    raise exception 'FAIL: an expired subscription could answer (sqlstate %)', sqlstate_seen;
  end if;
  n := n + 7;

  -- q1's key is A. The right answer is judged and revealed; a second answer changes nothing.
  select * into prec from public.record_practice_answer(a, pa, q1, 'A');
  if prec.o_selected <> 'A' or prec.o_is_correct is not true or prec.o_correct_option <> 'A'
     or prec.o_explanation is distinct from (select explanation from public.question_solutions where question_id = q1) then
    raise exception 'FAIL: the correct answer was not judged and revealed properly: %', prec;
  end if;
  select * into prec from public.record_practice_answer(a, pa, q1, 'B');
  if prec.o_selected <> 'A' or prec.o_is_correct is not true then
    raise exception 'FAIL: a second answer changed the first (got %)', prec;
  end if;
  select count(*) into cnt from public.attempt_questions
    where attempt_id = pa and question_id = q1 and selected_option = 'A' and is_correct is true and answered_at is not null;
  if cnt <> 1 then raise exception 'FAIL: the answer was not stored once, as given'; end if;
  select * into prec from public.record_practice_answer(a, pc, q1, 'B');
  if prec.o_selected <> 'B' or prec.o_is_correct is not false or prec.o_correct_option <> 'A' then
    raise exception 'FAIL: a wrong answer was not judged wrong and revealed: %', prec;
  end if;
  n := n + 4;

  -- Finishing: ownership, counts, idempotence, and no answers afterwards.
  sqlstate_seen := null;
  begin
    perform * from public.finish_practice_attempt(b, pa);
  exception when others then sqlstate_seen := sqlstate;
  end;
  if sqlstate_seen is distinct from 'P0002' then
    raise exception 'FAIL: another student could finish the attempt (sqlstate %)', sqlstate_seen;
  end if;
  select * into prec from public.finish_practice_attempt(a, pa);
  if prec.o_total <> 1 or prec.o_correct <> 1 or prec.o_incorrect <> 0 or prec.o_skipped <> 0 then
    raise exception 'FAIL: wrong counts for a finished attempt: %', prec;
  end if;
  select submitted_at into psubmitted from public.attempts where id = pa and status = 'submitted';
  if psubmitted is null then raise exception 'FAIL: finishing did not close the attempt'; end if;
  select * into prec from public.finish_practice_attempt(a, pa);
  if prec.o_correct <> 1 then raise exception 'FAIL: finishing twice changed the counts'; end if;
  select count(*) into cnt from public.attempts where id = pa and submitted_at = psubmitted;
  if cnt <> 1 then raise exception 'FAIL: finishing twice moved submitted_at'; end if;
  sqlstate_seen := null;
  begin
    perform * from public.record_practice_answer(a, pa, q1, 'A');
  exception when others then sqlstate_seen := sqlstate;
  end;
  if sqlstate_seen is distinct from 'P0002' then
    raise exception 'FAIL: an answer was accepted after the attempt was finished (sqlstate %)', sqlstate_seen;
  end if;
  select * into prec from public.finish_practice_attempt(a, pc);
  if prec.o_correct <> 0 or prec.o_incorrect <> 1 or prec.o_skipped <> 0 then
    raise exception 'FAIL: wrong counts for an attempt with a wrong answer: %', prec;
  end if;
  pe := public.start_practice_attempt(a, 5, s);
  select * into prec from public.finish_practice_attempt(a, pe);
  if prec.o_correct <> 0 or prec.o_incorrect <> 0 or prec.o_skipped <> 1 then
    raise exception 'FAIL: an unanswered question was not counted as skipped: %', prec;
  end if;
  n := n + 8;

  -- admin_save_question: create, update, and every way it must refuse.
  qn := public.admin_save_question(s, c, 'RLS saved question',
    '[{"key":"A","text":"x"},{"key":"B","text":"y"}]'::jsonb, 'easy', 'draft', 'B', 'because', adm);
  select count(*) into cnt from public.questions
    where id = qn and created_by = adm and status = 'draft' and stem = 'RLS saved question';
  if cnt <> 1 then raise exception 'FAIL: admin_save_question did not create the question'; end if;
  select count(*) into cnt from public.question_solutions
    where question_id = qn and correct_option = 'B' and explanation = 'because';
  if cnt <> 1 then raise exception 'FAIL: admin_save_question did not store the answer key'; end if;
  n := n + 2;

  perform public.admin_save_question(s, c, 'RLS edited question',
    '[{"key":"A","text":"x"},{"key":"B","text":"y"},{"key":"C","text":"z"}]'::jsonb, 'hard', 'published', 'C', 'edited', null, qn);
  select count(*) into cnt from public.questions
    where id = qn and stem = 'RLS edited question' and status = 'published' and difficulty = 'hard'
      and created_by = adm and jsonb_array_length(options) = 3;
  if cnt <> 1 then raise exception 'FAIL: admin_save_question did not update the question (or changed its author)'; end if;
  select count(*) into cnt from public.question_solutions where question_id = qn;
  if cnt <> 1 then raise exception 'FAIL: an edit left % solution rows instead of 1', cnt; end if;
  select count(*) into cnt from public.question_solutions
    where question_id = qn and correct_option = 'C' and explanation = 'edited';
  if cnt <> 1 then raise exception 'FAIL: an edit did not update the answer key'; end if;
  n := n + 3;

  -- The correct option must be one of the options.
  sqlstate_seen := null;
  begin
    perform public.admin_save_question(s, c, 'RLS bad key',
      '[{"key":"A","text":"x"},{"key":"B","text":"y"}]'::jsonb, 'easy', 'draft', 'E', 'because', adm);
  exception when others then sqlstate_seen := sqlstate;
  end;
  if sqlstate_seen is distinct from '22023' then
    raise exception 'FAIL: a correct option outside the options was accepted (sqlstate %)', sqlstate_seen;
  end if;
  select count(*) into cnt from public.questions where stem = 'RLS bad key';
  if cnt <> 0 then raise exception 'FAIL: a question with a bad correct option was stored'; end if;
  n := n + 2;

  -- Malformed options: not an array, unknown key, blank text, repeated key, missing text.
  foreach bad in array array[
    '"not an array"',
    '[{"key":"F","text":"x"},{"key":"B","text":"y"}]',
    '[{"key":"A","text":"   "},{"key":"B","text":"y"}]',
    '[{"key":"A","text":"x"},{"key":"A","text":"y"}]',
    '[{"key":"A"},{"key":"B","text":"y"}]'
  ] loop
    sqlstate_seen := null;
    begin
      perform public.admin_save_question(s, c, 'RLS malformed options', bad::jsonb, 'easy', 'draft', 'A', 'because', adm);
    exception when others then sqlstate_seen := sqlstate;
    end;
    if sqlstate_seen is distinct from '22023' then
      raise exception 'FAIL: malformed options % were accepted (sqlstate %)', bad, sqlstate_seen;
    end if;
  end loop;
  select count(*) into cnt from public.questions where stem = 'RLS malformed options';
  if cnt <> 0 then raise exception 'FAIL: a question with malformed options was stored'; end if;
  n := n + 6;

  -- One transaction: a blank explanation fails the solution insert AFTER the question
  -- insert, and the question must not survive it.
  sqlstate_seen := null;
  begin
    perform public.admin_save_question(s, c, 'RLS atomic question',
      '[{"key":"A","text":"x"},{"key":"B","text":"y"}]'::jsonb, 'easy', 'draft', 'A', '   ', adm);
  exception when others then sqlstate_seen := sqlstate;
  end;
  if sqlstate_seen is distinct from '23514' then
    raise exception 'FAIL: a blank explanation was accepted (sqlstate %)', sqlstate_seen;
  end if;
  select count(*) into cnt from public.questions where stem = 'RLS atomic question';
  if cnt <> 0 then raise exception 'FAIL: a question was left behind without its answer key'; end if;
  n := n + 2;

  -- A chapter that belongs to a different subject is refused (composite foreign key).
  sqlstate_seen := null;
  begin
    perform public.admin_save_question(s, c_for_off, 'RLS wrong chapter',
      '[{"key":"A","text":"x"},{"key":"B","text":"y"}]'::jsonb, 'easy', 'draft', 'A', 'because', adm);
  exception when others then sqlstate_seen := sqlstate;
  end;
  if sqlstate_seen is distinct from '23503' then
    raise exception 'FAIL: a chapter from another subject was accepted (sqlstate %)', sqlstate_seen;
  end if;
  select count(*) into cnt from public.questions where stem = 'RLS wrong chapter';
  if cnt <> 0 then raise exception 'FAIL: a question with a mismatched chapter was stored'; end if;
  n := n + 2;

  -- Editing a question that does not exist.
  sqlstate_seen := null;
  begin
    perform public.admin_save_question(s, c, 'RLS ghost',
      '[{"key":"A","text":"x"},{"key":"B","text":"y"}]'::jsonb, 'easy', 'draft', 'A', 'because', adm, gen_random_uuid());
  exception when others then sqlstate_seen := sqlstate;
  end;
  if sqlstate_seen is distinct from 'P0002' then
    raise exception 'FAIL: editing a missing question did not report not found (sqlstate %)', sqlstate_seen;
  end if;
  n := n + 1;

  -- options_are_valid: the rules, one by one.
  if not public.options_are_valid('[{"key":"A","text":"x"},{"key":"C","text":"y"}]'::jsonb, 'C') then
    raise exception 'FAIL: options_are_valid refused a good options array';
  end if;
  foreach bad in array array[
    '[]', '"text"', '{"key":"A"}',
    '[{"key":"A","text":"x"}]',
    '[{"key":"A","text":"1"},{"key":"B","text":"2"},{"key":"C","text":"3"},{"key":"D","text":"4"},{"key":"E","text":"5"},{"key":"A","text":"6"}]',
    '[{"key":"A","text":"x"},{"key":"A","text":"y"}]',
    '[{"key":"F","text":"x"},{"key":"B","text":"y"}]',
    '[{"key":"A","text":""},{"key":"B","text":"y"}]',
    '[{"key":"A","text":"x"},"B"]'
  ] loop
    if public.options_are_valid(bad::jsonb, 'A') then
      raise exception 'FAIL: options_are_valid accepted %', bad;
    end if;
  end loop;
  if public.options_are_valid('[{"key":"A","text":"x"},{"key":"B","text":"y"}]'::jsonb, 'C')
     or public.options_are_valid('[{"key":"A","text":"x"},{"key":"B","text":"y"}]'::jsonb, null) then
    raise exception 'FAIL: options_are_valid accepted a correct option that is not among the options';
  end if;
  n := n + 3;

  -- admin_import_questions: success, with the answer keys attached.
  r_ok := jsonb_build_object(
    'subject_id', s, 'chapter_id', c, 'stem', '  RLS import A  ',
    'options', '[{"key":"A","text":"x"},{"key":"B","text":"y"}]'::jsonb,
    'difficulty', 'easy', 'status', 'published', 'correct_option', 'B', 'explanation', ' because ');
  imported := public.admin_import_questions(jsonb_build_array(
    r_ok,
    r_ok || jsonb_build_object('stem', 'RLS import B', 'status', 'draft', 'correct_option', 'A'),
    r_ok || jsonb_build_object('stem', 'RLS import C', 'difficulty', 'hard')), adm);
  if imported <> 3 then raise exception 'FAIL: import reported % rows instead of 3', imported; end if;
  select count(*) into cnt from public.questions
    where stem like 'RLS import _' and created_by = adm and subject_id = s and chapter_id = c;
  if cnt <> 3 then raise exception 'FAIL: import stored % questions instead of 3 (stems are stored trimmed)', cnt; end if;
  select count(*) into cnt from public.questions q join public.question_solutions k on k.question_id = q.id
    where q.stem = 'RLS import A' and q.status = 'published' and k.correct_option = 'B' and k.explanation = 'because';
  if cnt <> 1 then raise exception 'FAIL: import did not attach the right answer key to row A'; end if;
  select count(*) into cnt from public.questions q join public.question_solutions k on k.question_id = q.id
    where q.stem = 'RLS import B' and q.status = 'draft' and k.correct_option = 'A';
  if cnt <> 1 then raise exception 'FAIL: import did not keep the status and answer key of row B'; end if;
  n := n + 4;

  -- All or nothing: one bad row in the middle stores none of the others.
  sqlstate_seen := null;
  begin
    perform public.admin_import_questions(jsonb_build_array(
      r_ok || jsonb_build_object('stem', 'RLS all-or-nothing 1'),
      r_ok || jsonb_build_object('stem', 'RLS all-or-nothing 2', 'correct_option', 'D'),
      r_ok || jsonb_build_object('stem', 'RLS all-or-nothing 3')), adm);
  exception when others then sqlstate_seen := sqlstate; msg := sqlerrm;
  end;
  if sqlstate_seen is distinct from '22023' then
    raise exception 'FAIL: an import with a bad row was accepted (sqlstate %)', sqlstate_seen;
  end if;
  if msg not like 'row 2 %' then
    raise exception 'FAIL: the bad row was not named in the error: %', msg;
  end if;
  select count(*) into cnt from public.questions where stem like 'RLS all-or-nothing%';
  if cnt <> 0 then raise exception 'FAIL: an import with a bad row stored % other rows', cnt; end if;
  n := n + 3;

  -- A database-level failure on the LAST row (chapter of another subject) also stores nothing.
  sqlstate_seen := null;
  begin
    perform public.admin_import_questions(jsonb_build_array(
      r_ok || jsonb_build_object('stem', 'RLS late failure 1'),
      r_ok || jsonb_build_object('stem', 'RLS late failure 2', 'chapter_id', c_for_off)), adm);
  exception when others then sqlstate_seen := sqlstate;
  end;
  if sqlstate_seen is distinct from '23503' then
    raise exception 'FAIL: a chapter from another subject was imported (sqlstate %)', sqlstate_seen;
  end if;
  select count(*) into cnt from public.questions where stem like 'RLS late failure%';
  if cnt <> 0 then raise exception 'FAIL: a late failure left % rows behind', cnt; end if;
  select count(*) into cnt from public.question_solutions k
    where not exists (select 1 from public.questions q where q.id = k.question_id);
  if cnt <> 0 then raise exception 'FAIL: orphan answer keys after a failed import'; end if;
  n := n + 3;

  -- Other refusals: blank explanation, blank stem, empty, not an array, missing options.
  foreach bad in array array[
    '[{"subject_id":"%s","chapter_id":"%c","stem":"RLS refused","options":[{"key":"A","text":"x"},{"key":"B","text":"y"}],"difficulty":"easy","status":"draft","correct_option":"A","explanation":"   "}]',
    '[{"subject_id":"%s","chapter_id":"%c","stem":"  ","options":[{"key":"A","text":"x"},{"key":"B","text":"y"}],"difficulty":"easy","status":"draft","correct_option":"A","explanation":"e"}]',
    '[{"subject_id":"%s","chapter_id":"%c","stem":"RLS refused","difficulty":"easy","status":"draft","correct_option":"A","explanation":"e"}]',
    '[]', '{}', '"rows"', '[1]'
  ] loop
    sqlstate_seen := null;
    begin
      perform public.admin_import_questions(replace(replace(bad, '%s', s::text), '%c', c::text)::jsonb, adm);
    exception when others then sqlstate_seen := sqlstate;
    end;
    if sqlstate_seen is distinct from '22023' then
      raise exception 'FAIL: import accepted % (sqlstate %)', bad, sqlstate_seen;
    end if;
  end loop;
  select count(*) into cnt from public.questions where stem = 'RLS refused';
  if cnt <> 0 then raise exception 'FAIL: a refused import stored a question'; end if;
  n := n + 8;

  -- Duplicates (migration 8): the same text twice in one batch, or already stored in the
  -- chapter, refuses the whole import; case, spacing and Unicode form are ignored.
  sqlstate_seen := null;
  begin
    perform public.admin_import_questions(jsonb_build_array(
      r_ok || jsonb_build_object('stem', 'RLS dup X'),
      r_ok || jsonb_build_object('stem', '  rls   DUP x ')), adm);
  exception when others then sqlstate_seen := sqlstate;
  end;
  if sqlstate_seen is distinct from '23505' then
    raise exception 'FAIL: a batch holding the same question twice was accepted (sqlstate %)', sqlstate_seen;
  end if;
  select count(*) into cnt from public.questions where lower(stem) like 'rls dup%';
  if cnt <> 0 then raise exception 'FAIL: a refused batch stored % rows', cnt; end if;
  sqlstate_seen := null;
  begin
    perform public.admin_import_questions(jsonb_build_array(
      r_ok || jsonb_build_object('stem', 'RLS fresh question'),
      r_ok || jsonb_build_object('stem', '  rls IMPORT   a ')), adm);
  exception when others then sqlstate_seen := sqlstate;
  end;
  if sqlstate_seen is distinct from '23505' then
    raise exception 'FAIL: an import of an already stored question was accepted (sqlstate %)', sqlstate_seen;
  end if;
  select count(*) into cnt from public.questions where stem = 'RLS fresh question' or lower(stem) like 'rls import   a%';
  if cnt <> 0 then raise exception 'FAIL: a refused import left % rows behind', cnt; end if;
  select count(*) into cnt from public.questions where chapter_id = c and lower(stem) = 'rls import a';
  if cnt <> 1 then raise exception 'FAIL: the stored question was duplicated (% copies)', cnt; end if;
  -- The same text in ANOTHER chapter is not a duplicate.
  imported := public.admin_import_questions(jsonb_build_array(
    r_ok || jsonb_build_object('stem', 'RLS import A', 'chapter_id', c_off)), adm);
  if imported <> 1 then raise exception 'FAIL: the same text in another chapter was refused'; end if;
  -- Concurrency cannot be exercised inside one transaction, so check the mechanism is there.
  if pg_get_functiondef('public.admin_import_questions(jsonb, uuid)'::regprocedure) not like '%pg_advisory_xact_lock%' then
    raise exception 'FAIL: admin_import_questions no longer serialises imports with a lock';
  end if;
  if pg_get_functiondef('public.record_practice_answer(uuid, uuid, uuid, text)'::regprocedure) not like '%for share%' then
    raise exception 'FAIL: record_practice_answer no longer locks the attempt row against a concurrent finish';
  end if;
  n := n + 8;

  -- The size limit, and a full-size import that is quick and consistent.
  select jsonb_agg(r_ok || jsonb_build_object('stem', 'RLS bulk ' || g)) into bulk from generate_series(1, 5001) g;
  sqlstate_seen := null;
  begin
    perform public.admin_import_questions(bulk, adm);
  exception when others then sqlstate_seen := sqlstate;
  end;
  if sqlstate_seen is distinct from '22023' then
    raise exception 'FAIL: 5001 rows were accepted (sqlstate %)', sqlstate_seen;
  end if;
  select jsonb_agg(r_ok || jsonb_build_object('stem', 'RLS bulk ' || g)) into bulk from generate_series(1, 5000) g;
  t0 := clock_timestamp();
  imported := public.admin_import_questions(bulk, adm);
  if imported <> 5000 then raise exception 'FAIL: the full import reported % rows', imported; end if;
  if clock_timestamp() - t0 > interval '10 seconds' then
    raise exception 'FAIL: importing 5000 rows took %', clock_timestamp() - t0;
  end if;
  select count(*) into cnt from public.questions q join public.question_solutions k on k.question_id = q.id
    where q.stem like 'RLS bulk %';
  if cnt <> 5000 then raise exception 'FAIL: % of 5000 imported questions have an answer key', cnt; end if;
  n := n + 3;

  -- With a large pool a session is a random subset of exactly the size asked for,
  -- in positions 1..n, with no question twice, drawn only from published content.
  pa := public.start_practice_attempt(a, 20, s);
  select count(*) as total, count(distinct aq.question_id) as uniq, min(aq.position) as lo, max(aq.position) as hi
    into prec from public.attempt_questions aq where aq.attempt_id = pa;
  if prec.total <> 20 or prec.uniq <> 20 or prec.lo <> 1 or prec.hi <> 20 then
    raise exception 'FAIL: a 20-question session is not 20 distinct questions at positions 1 to 20: %', prec;
  end if;
  select count(*) into cnt from public.attempt_questions aq
    join public.questions q on q.id = aq.question_id
    where aq.attempt_id = pa and (q.status <> 'published' or q.subject_id <> s or q.chapter_id = c_off);
  if cnt <> 0 then raise exception 'FAIL: a session contains an unpublished or out-of-scope question'; end if;
  select count(*) into cnt from public.attempts where id = pa and total_questions = 20;
  if cnt <> 1 then raise exception 'FAIL: total_questions does not match the snapshot'; end if;
  -- Two sessions are not the same set of questions: the draw is random, so out of
  -- thousands of candidates two sessions of 20 will not share all 20.
  pe := public.start_practice_attempt(a, 20, s);
  select count(*) into cnt from public.attempt_questions x
    join public.attempt_questions y on y.question_id = x.question_id
    where x.attempt_id = pa and y.attempt_id = pe;
  if cnt = 20 then raise exception 'FAIL: two sessions drew the identical 20 questions (the draw is not random)'; end if;
  -- No scope at all draws from everything, and 50 is allowed.
  pe := public.start_practice_attempt(a, 50);
  select count(*) into cnt from public.attempt_questions where attempt_id = pe;
  if cnt <> 50 then raise exception 'FAIL: an unscoped 50-question session has % questions', cnt; end if;
  n := n + 6;
  reset role;

  -- ===== What a student sees of a practice session they just played =====
  perform set_config('request.jwt.claims', json_build_object('sub', a::text, 'role', 'authenticated')::text, true);
  set local role authenticated;
  select count(*) into cnt from public.attempt_questions where attempt_id = pans and selected_option = 'A';
  if cnt < 1 then raise exception 'FAIL: A cannot read the answers they gave'; end if;
  ok := false;
  begin
    perform is_correct from public.attempt_questions;
  exception when insufficient_privilege then ok := true;
  end;
  if not ok then raise exception 'FAIL: A can read is_correct after answering'; end if;
  ok := false;
  begin
    perform correct_option from public.question_solutions;
  exception when insufficient_privilege then ok := true;
  end;
  if not ok then raise exception 'FAIL: A can read the answer key after answering'; end if;
  reset role;
  perform set_config('request.jwt.claims', json_build_object('sub', b::text, 'role', 'authenticated')::text, true);
  set local role authenticated;
  select count(*) into cnt from public.attempt_questions where attempt_id = pans;
  if cnt <> 0 then raise exception 'FAIL: B can read A''s practice session'; end if;
  reset role;
  n := n + 4;

  -- ===== The timed test engine (migration 9) =====
  -- Fixtures in their own subject s2 so the exact snapshots can be asserted whatever
  -- else is in the database: four published questions in the active chapter (two hard,
  -- two easy), one draft, one published question in a retired chapter. All answers are A.
  declare
    s2 uuid := gen_random_uuid();
    c2 uuid := gen_random_uuid();
    c2_off uuid := gen_random_uuid();
    qh1 uuid := gen_random_uuid();
    qh2 uuid := gen_random_uuid();
    qe1 uuid := gen_random_uuid();
    qe2 uuid := gen_random_uuid();
    qdr uuid := gen_random_uuid();
    qof uuid := gen_random_uuid();
    t_sub uuid := gen_random_uuid();       -- subject test, 3 of 4
    t_big uuid := gen_random_uuid();       -- needs 5, only 4 exist
    t_hard uuid := gen_random_uuid();      -- hard only, 2
    t_hard3 uuid := gen_random_uuid();     -- hard only, needs 3, only 2 exist
    t_chap uuid := gen_random_uuid();      -- chapter test, all 4
    t_mock uuid := gen_random_uuid();      -- mock limited to s2, all 4
    t_unpub uuid := gen_random_uuid();     -- not published
    ta uuid;                               -- A's test attempt
    tb uuid;                               -- B's test attempts
    tr record;                             -- a submit or finalise result
    snap uuid[];
    before_ts timestamptz;
    got text;
    fn text;
    who uuid;
    a_att uuid;                            -- A's finished test attempt
  begin
    insert into public.subjects (id, name, slug) values (s2, 'RLS Engine ' || s2, 'rls-engine-' || s2);
    insert into public.chapters (id, subject_id, name) values (c2, s2, 'Engine chapter');
    insert into public.chapters (id, subject_id, name, is_active) values (c2_off, s2, 'Retired engine chapter', false);
    insert into public.questions (id, subject_id, chapter_id, stem, options, difficulty, status) values
      (qh1, s2, c2, 'Hard 1', '[{"key":"A","text":"x"},{"key":"B","text":"y"}]', 'hard', 'published'),
      (qh2, s2, c2, 'Hard 2', '[{"key":"A","text":"x"},{"key":"B","text":"y"}]', 'hard', 'published'),
      (qe1, s2, c2, 'Easy 1', '[{"key":"A","text":"x"},{"key":"B","text":"y"}]', 'easy', 'published'),
      (qe2, s2, c2, 'Easy 2', '[{"key":"A","text":"x"},{"key":"B","text":"y"}]', 'easy', 'published'),
      (qdr, s2, c2, 'Draft', '[{"key":"A","text":"x"},{"key":"B","text":"y"}]', 'hard', 'draft'),
      (qof, s2, c2_off, 'In a retired chapter', '[{"key":"A","text":"x"},{"key":"B","text":"y"}]', 'hard', 'published');
    insert into public.question_solutions (question_id, correct_option, explanation)
      select id, 'A', 'because' from public.questions where subject_id = s2;
    insert into public.tests (id, title, test_type, subject_id, chapter_id, duration_minutes, question_count, difficulty, is_published) values
      (t_sub, 'Engine subject test', 'subject', s2, null, 10, 3, null, true),
      (t_big, 'Engine too big', 'subject', s2, null, 10, 5, null, true),
      (t_hard, 'Engine hard only', 'subject', s2, null, 10, 2, 'hard', true),
      (t_hard3, 'Engine hard needs 3', 'subject', s2, null, 10, 3, 'hard', true),
      (t_chap, 'Engine chapter test', 'chapter', s2, c2, 10, 4, null, true),
      (t_mock, 'Engine mock', 'mock', s2, null, 10, 4, null, true),
      (t_unpub, 'Engine unpublished', 'subject', s2, null, 10, 2, null, false);

    -- Closed to users: neither a student's nor an admin's JWT can run any of them.
    foreach who in array array[a, adm] loop
      perform set_config('request.jwt.claims', json_build_object('sub', who::text, 'role', 'authenticated')::text, true);
      set local role authenticated;
      foreach bad in array array[
        format('select public.start_test_attempt(%L, %L)', who, t_sub),
        format('select public.save_test_answer(%L, %L, %L, ''A'', false)', who, gen_random_uuid(), q1),
        format('select * from public.submit_test_attempt(%L, %L, null)', who, gen_random_uuid()),
        format('select public.finalise_expired_attempts(%L)', who),
        format('select public.close_test_attempt(%L, ''submitted'')', gen_random_uuid())
      ] loop
        ok := false;
        begin
          execute bad;
        exception when insufficient_privilege then ok := true;
        end;
        if not ok then raise exception 'FAIL: a signed-in user can run %', bad; end if;
      end loop;
      reset role;
    end loop;
    n := n + 10;

    -- The grants themselves, not only what happens when a call is tried: a call to
    -- start_test_attempt as a user fails on has_active_subscription (also closed), so it
    -- would pass even if this function's own grant were widened.
    foreach fn in array array[
      'public.close_test_attempt(uuid, public.attempt_status)',
      'public.finalise_expired_attempts(uuid)',
      'public.start_test_attempt(uuid, uuid)',
      'public.save_test_answer(uuid, uuid, uuid, text, boolean)',
      'public.submit_test_attempt(uuid, uuid, jsonb)'
    ] loop
      if has_function_privilege('authenticated', fn, 'execute') or has_function_privilege('anon', fn, 'execute') then
        raise exception 'FAIL: % is executable by signed-in or anonymous users', fn;
      end if;
      if not has_function_privilege('service_role', fn, 'execute') then
        raise exception 'FAIL: service_role cannot execute %', fn;
      end if;
    end loop;
    n := n + 5;

    perform set_config('request.jwt.claims', '{"role":"service_role"}', true);
    set local role service_role;

    -- Every way a start must be refused, with no attempt row left behind.
    foreach bad in array array[
      '42501|' || format('select public.start_test_attempt(%L, %L)', d, t_sub),
      '42501|' || format('select public.start_test_attempt(%L, %L)', gen_random_uuid(), t_sub),
      'P0002|' || format('select public.start_test_attempt(%L, %L)', a, t_unpub),
      'P0002|' || format('select public.start_test_attempt(%L, %L)', a, gen_random_uuid()),
      'P0001|' || format('select public.start_test_attempt(%L, %L)', a, t_big),
      'P0001|' || format('select public.start_test_attempt(%L, %L)', a, t_hard3)
    ] loop
      sqlstate_seen := null;
      begin
        execute split_part(bad, '|', 2);
      exception when others then sqlstate_seen := sqlstate;
      end;
      if sqlstate_seen is distinct from split_part(bad, '|', 1) then
        raise exception 'FAIL: % gave sqlstate %, expected %', split_part(bad, '|', 2), sqlstate_seen, split_part(bad, '|', 1);
      end if;
    end loop;
    select count(*) into cnt from public.attempts where user_id in (a, d) and mode = 'test';
    if cnt <> 0 then raise exception 'FAIL: a refused test start left % attempt rows behind', cnt; end if;
    n := n + 7;

    -- A start: the deadline, the snapshot, and nothing judged.
    ta := public.start_test_attempt(a, t_sub);
    select count(*) into cnt from public.attempts
      where id = ta and user_id = a and mode = 'test' and test_id = t_sub and status = 'in_progress'
        and subject_id = s2 and chapter_id is null and total_questions = 3
        and deadline_at = now() + interval '10 minutes' and submitted_at is null
        and correct_count = 0 and incorrect_count = 0 and skipped_count = 0;
    if cnt <> 1 then raise exception 'FAIL: start_test_attempt did not create the expected attempt'; end if;
    select count(*) into cnt from public.attempt_questions aq
      join public.questions q on q.id = aq.question_id
      where aq.attempt_id = ta and q.subject_id = s2 and q.status = 'published' and q.chapter_id = c2
        and aq.selected_option is null and aq.is_correct is null and aq.marked_for_review = false;
    if cnt <> 3 then raise exception 'FAIL: the snapshot is not 3 published questions of the active chapter (%)', cnt; end if;
    select count(distinct position) into cnt from public.attempt_questions where attempt_id = ta and position between 1 and 3;
    if cnt <> 3 then raise exception 'FAIL: the snapshot positions are not 1 to 3'; end if;
    n := n + 3;

    -- One test at a time.
    sqlstate_seen := null;
    begin
      perform public.start_test_attempt(a, t_mock);
    exception when others then sqlstate_seen := sqlstate;
    end;
    if sqlstate_seen is distinct from '23505' then
      raise exception 'FAIL: a second test started while one is in progress (sqlstate %)', sqlstate_seen;
    end if;
    n := n + 1;

    -- Scope: a hard-only test holds exactly the two hard published questions (not the
    -- draft, not the one in the retired chapter); a chapter test and a mock test limited
    -- to the subject hold all four. B plays them one after another.
    tb := public.start_test_attempt(b, t_hard);
    select array_agg(question_id order by question_id) into snap from public.attempt_questions where attempt_id = tb;
    if snap is distinct from (select array_agg(x order by x) from unnest(array[qh1, qh2]) x) then
      raise exception 'FAIL: the hard-only test did not snapshot exactly the two hard published questions';
    end if;
    perform * from public.submit_test_attempt(b, tb, null);
    tb := public.start_test_attempt(b, t_chap);
    select array_agg(question_id order by question_id) into snap from public.attempt_questions where attempt_id = tb;
    if snap is distinct from (select array_agg(x order by x) from unnest(array[qh1, qh2, qe1, qe2]) x) then
      raise exception 'FAIL: the chapter test did not snapshot exactly the four published questions of the chapter';
    end if;
    perform * from public.submit_test_attempt(b, tb, null);
    tb := public.start_test_attempt(b, t_mock);
    select count(*) into cnt from public.attempt_questions where attempt_id = tb;
    if cnt <> 4 then raise exception 'FAIL: the mock test limited to a subject holds % questions', cnt; end if;
    perform * from public.submit_test_attempt(b, tb, null);
    n := n + 3;

    -- Autosave: refusals first. A question outside the attempt, another student's
    -- attempt, an option the question does not have, a missing mark.
    foreach bad in array array[
      'P0002|' || format('select public.save_test_answer(%L, %L, %L, ''A'', false)', a, ta, q1),
      'P0002|' || format('select public.save_test_answer(%L, %L, %L, ''A'', false)', b, ta, qh1),
      'P0002|' || format('select public.save_test_answer(%L, %L, %L, ''A'', false)', a, gen_random_uuid(), qh1),
      '22023|' || format('select public.save_test_answer(%L, %L, %L, ''Z'', false)', a, ta, (select question_id from public.attempt_questions where attempt_id = ta and position = 1)),
      '22023|' || format('select public.save_test_answer(%L, %L, %L, ''A'', null)', a, ta, (select question_id from public.attempt_questions where attempt_id = ta and position = 1))
    ] loop
      sqlstate_seen := null;
      begin
        execute split_part(bad, '|', 2);
      exception when others then sqlstate_seen := sqlstate;
      end;
      if sqlstate_seen is distinct from split_part(bad, '|', 1) then
        raise exception 'FAIL: % gave sqlstate %, expected %', split_part(bad, '|', 2), sqlstate_seen, split_part(bad, '|', 1);
      end if;
    end loop;
    n := n + 5;

    -- Autosave: the answer and the mark are stored, nothing is judged, re-saving the same
    -- choice keeps the time it was first answered, and a null clears it.
    declare
      p1 uuid := (select question_id from public.attempt_questions where attempt_id = ta and position = 1);
      p2 uuid := (select question_id from public.attempt_questions where attempt_id = ta and position = 2);
      p3 uuid := (select question_id from public.attempt_questions where attempt_id = ta and position = 3);
      first_time timestamptz;
    begin
      got := public.save_test_answer(a, ta, p1, 'A', true);
      if got <> 'saved' then raise exception 'FAIL: save_test_answer returned % for a valid save', got; end if;
      select count(*) into cnt from public.attempt_questions
        where attempt_id = ta and question_id = p1 and selected_option = 'A' and marked_for_review and answered_at is not null;
      if cnt <> 1 then raise exception 'FAIL: the autosaved answer and mark were not stored'; end if;
      select count(*) into cnt from public.attempt_questions where attempt_id = ta and is_correct is not null;
      if cnt <> 0 then raise exception 'FAIL: an answer was judged before the test was submitted'; end if;
      update public.attempt_questions set answered_at = now() - interval '1 hour' where attempt_id = ta and question_id = p1;
      select answered_at into first_time from public.attempt_questions where attempt_id = ta and question_id = p1;
      perform public.save_test_answer(a, ta, p1, 'A', false);
      select count(*) into cnt from public.attempt_questions
        where attempt_id = ta and question_id = p1 and answered_at = first_time and not marked_for_review;
      if cnt <> 1 then raise exception 'FAIL: saving the same choice again reset its answer time or ignored the mark'; end if;
      perform public.save_test_answer(a, ta, p2, 'B', false);
      perform public.save_test_answer(a, ta, p2, null, true);
      select count(*) into cnt from public.attempt_questions
        where attempt_id = ta and question_id = p2 and selected_option is null and answered_at is null and marked_for_review;
      if cnt <> 1 then raise exception 'FAIL: a null selection did not clear the answer'; end if;
      n := n + 4;

      -- The grace boundary. The deadline moves with the clock frozen at now(): five
      -- seconds past it is still accepted, a millisecond more is not.
      reset role;
      update public.attempts set deadline_at = now() - interval '5 seconds' where id = ta;
      perform set_config('request.jwt.claims', '{"role":"service_role"}', true);
      set local role service_role;
      got := public.save_test_answer(a, ta, p3, 'A', false);
      if got <> 'saved' then raise exception 'FAIL: a save exactly at the end of the grace period returned %', got; end if;
      reset role;
      update public.attempts set deadline_at = now() - interval '5 seconds 1 millisecond' where id = ta;
      perform set_config('request.jwt.claims', '{"role":"service_role"}', true);
      set local role service_role;
      got := public.save_test_answer(a, ta, p3, 'B', false);
      if got <> 'late' then raise exception 'FAIL: a save after the grace period returned %', got; end if;
      select count(*) into cnt from public.attempt_questions where attempt_id = ta and question_id = p3 and selected_option = 'A';
      if cnt <> 1 then raise exception 'FAIL: a late save changed the stored answer'; end if;
      n := n + 3;

      -- Not yet expired inside the grace period: finalise leaves it open.
      reset role;
      update public.attempts set deadline_at = now() - interval '4 seconds' where id = ta;
      perform set_config('request.jwt.claims', '{"role":"service_role"}', true);
      set local role service_role;
      if public.finalise_expired_attempts(a) is null then raise exception 'FAIL: finalise_expired_attempts returned no time'; end if;
      select count(*) into cnt from public.attempts where id = ta and status = 'in_progress';
      if cnt <> 1 then raise exception 'FAIL: finalise closed an attempt still inside its grace period'; end if;
      n := n + 1;

      -- Submit: bad payloads are refused and leave the attempt open.
      foreach bad in array array[
        '22023|' || format('select * from public.submit_test_attempt(%L, %L, %L::jsonb)', a, ta, '{"question_id":"x"}'),
        '22023|' || format('select * from public.submit_test_attempt(%L, %L, %L::jsonb)', a, ta, jsonb_build_array(jsonb_build_object('question_id', q1, 'selected', 'A', 'marked', false))),
        '22023|' || format('select * from public.submit_test_attempt(%L, %L, %L::jsonb)', a, ta, jsonb_build_array(jsonb_build_object('question_id', p1, 'selected', 'Z', 'marked', false))),
        '22023|' || format('select * from public.submit_test_attempt(%L, %L, %L::jsonb)', a, ta, jsonb_build_array(jsonb_build_object('question_id', p1, 'selected', 'A', 'marked', 'yes'))),
        '22023|' || format('select * from public.submit_test_attempt(%L, %L, %L::jsonb)', a, ta, jsonb_build_array(jsonb_build_object('question_id', p1, 'selected', 'A', 'marked', false), jsonb_build_object('question_id', p1, 'selected', 'B', 'marked', false))),
        'P0002|' || format('select * from public.submit_test_attempt(%L, %L, null)', b, ta),
        'P0002|' || format('select * from public.submit_test_attempt(%L, %L, null)', a, gen_random_uuid())
      ] loop
        sqlstate_seen := null;
        begin
          execute split_part(bad, '|', 2);
        exception when others then sqlstate_seen := sqlstate;
        end;
        if sqlstate_seen is distinct from split_part(bad, '|', 1) then
          raise exception 'FAIL: % gave sqlstate %, expected %', split_part(bad, '|', 2), sqlstate_seen, split_part(bad, '|', 1);
        end if;
      end loop;
      select count(*) into cnt from public.attempts where id = ta and status = 'in_progress';
      if cnt <> 1 then raise exception 'FAIL: a refused submit closed the attempt'; end if;
      select count(*) into cnt from public.attempt_questions
        where attempt_id = ta and question_id = p1 and selected_option = 'A' and not marked_for_review;
      if cnt <> 1 then raise exception 'FAIL: a refused submit changed the stored answers'; end if;
      n := n + 8;

      -- Submit with the page's current answers (the last ones never saved): p1 correct,
      -- p2 wrong, p3 left as saved (A, correct, so it is not touched by this payload).
      -- The plan ends mid-test: the submit must still work.
      reset role;
      update public.subscriptions set ends_at = now() - interval '1 minute' where user_id = a;
      perform set_config('request.jwt.claims', '{"role":"service_role"}', true);
      set local role service_role;
      select * into tr from public.submit_test_attempt(a, ta, jsonb_build_array(
        jsonb_build_object('question_id', p1, 'selected', 'A', 'marked', true),
        jsonb_build_object('question_id', p2, 'selected', 'B', 'marked', false)));
      if tr.o_status <> 'submitted' or tr.o_total <> 3 or tr.o_correct <> 2 or tr.o_incorrect <> 1 or tr.o_skipped <> 0 then
        raise exception 'FAIL: submit gave %/%/%/% (status/correct/incorrect/skipped), expected submitted 2/1/0', tr.o_status, tr.o_correct, tr.o_incorrect, tr.o_skipped;
      end if;
      select count(*) into cnt from public.attempts
        where id = ta and status = 'submitted' and submitted_at = now() and correct_count = 2 and incorrect_count = 1 and skipped_count = 0;
      if cnt <> 1 then raise exception 'FAIL: the submitted attempt row does not hold the counts'; end if;
      select count(*) into cnt from public.attempt_questions
        where attempt_id = ta and (
          (question_id = p1 and selected_option = 'A' and is_correct is true and marked_for_review)
          or (question_id = p2 and selected_option = 'B' and is_correct is false and not marked_for_review)
          or (question_id = p3 and selected_option = 'A' and is_correct is true));
      if cnt <> 3 then raise exception 'FAIL: the submitted answers were not judged as expected (%)', cnt; end if;
      n := n + 3;

      -- Submitting again, or saving after it, changes nothing.
      select * into tr from public.submit_test_attempt(a, ta, jsonb_build_array(
        jsonb_build_object('question_id', p2, 'selected', 'A', 'marked', false)));
      if tr.o_status <> 'submitted' or tr.o_correct <> 2 or tr.o_incorrect <> 1 then
        raise exception 'FAIL: submitting twice changed the result';
      end if;
      select count(*) into cnt from public.attempt_questions where attempt_id = ta and question_id = p2 and selected_option = 'B' and is_correct is false;
      if cnt <> 1 then raise exception 'FAIL: the answers of a second submit were applied'; end if;
      got := public.save_test_answer(a, ta, p2, 'A', false);
      if got <> 'closed' then raise exception 'FAIL: a save after the submit returned %', got; end if;
      n := n + 3;
    end;

    -- Expiry. A's plan has ended, so A cannot start another test (that is the start rule);
    -- B has a plan: B's attempt is the one left to run out. One answer saved before.
    tb := public.start_test_attempt(b, t_sub);
    perform public.save_test_answer(b, tb, (select question_id from public.attempt_questions where attempt_id = tb and position = 1), 'A', false);
    reset role;
    update public.attempts set deadline_at = now() - interval '6 seconds' where id = tb;
    perform set_config('request.jwt.claims', '{"role":"service_role"}', true);
    set local role service_role;
    -- A late submit does not apply its answers: the attempt is closed as expired, on what was saved.
    select * into tr from public.submit_test_attempt(b, tb, jsonb_build_array(
      jsonb_build_object('question_id', (select question_id from public.attempt_questions where attempt_id = tb and position = 2), 'selected', 'A', 'marked', false)));
    if tr.o_status <> 'expired' or tr.o_correct <> 1 or tr.o_incorrect <> 0 or tr.o_skipped <> 2 then
      raise exception 'FAIL: a submit past the grace period gave %/%/%/%, expected expired 1/0/2', tr.o_status, tr.o_correct, tr.o_incorrect, tr.o_skipped;
    end if;
    select count(*) into cnt from public.attempts where id = tb and status = 'expired' and submitted_at = deadline_at;
    if cnt <> 1 then raise exception 'FAIL: an expired attempt is not stamped with its deadline'; end if;
    select count(*) into cnt from public.attempt_questions where attempt_id = tb and selected_option is not null;
    if cnt <> 1 then raise exception 'FAIL: a late submit stored answers'; end if;
    n := n + 3;

    -- Lazy finalise: an attempt left open past its grace period is closed and judged on
    -- what was saved, and it does not block the next start.
    tb := public.start_test_attempt(b, t_sub);
    perform public.save_test_answer(b, tb, (select question_id from public.attempt_questions where attempt_id = tb and position = 1), 'B', false);
    reset role;
    update public.attempts set deadline_at = now() - interval '6 seconds' where id = tb;
    perform set_config('request.jwt.claims', '{"role":"service_role"}', true);
    set local role service_role;
    -- B starts another test: the open one is finalised first.
    begin
      ta := public.start_test_attempt(b, t_mock);
    exception when unique_violation then
      raise exception 'FAIL: an expired test blocked the next start (it was not finalised first)';
    end;
    select count(*) into cnt from public.attempts
      where id = tb and status = 'expired' and correct_count = 0 and incorrect_count = 1 and skipped_count = 2;
    if cnt <> 1 then raise exception 'FAIL: starting a test did not finalise the expired one first'; end if;
    -- And finalise_expired_attempts on its own.
    reset role;
    update public.attempts set deadline_at = now() - interval '6 seconds' where id = ta;
    perform set_config('request.jwt.claims', '{"role":"service_role"}', true);
    set local role service_role;
    perform public.finalise_expired_attempts(b);
    select count(*) into cnt from public.attempts where id = ta and status = 'expired' and skipped_count = 4;
    if cnt <> 1 then raise exception 'FAIL: finalise_expired_attempts did not close the expired attempt'; end if;
    -- Finalising again, or another student's finalise, changes nothing.
    perform public.finalise_expired_attempts(b);
    perform public.finalise_expired_attempts(a);
    select count(*) into cnt from public.attempts where id in (ta, tb) and status = 'expired';
    if cnt <> 2 then raise exception 'FAIL: a second finalise changed an attempt'; end if;
    n := n + 3;

    -- An answer that was cleared again is a skipped question.
    tb := public.start_test_attempt(b, t_sub);
    perform public.save_test_answer(b, tb, (select question_id from public.attempt_questions where attempt_id = tb and position = 1), 'A', false);
    perform public.save_test_answer(b, tb, (select question_id from public.attempt_questions where attempt_id = tb and position = 1), null, false);
    select * into tr from public.submit_test_attempt(b, tb, null);
    if tr.o_status <> 'submitted' or tr.o_correct <> 0 or tr.o_incorrect <> 0 or tr.o_skipped <> 3 then
      raise exception 'FAIL: an answer cleared again was not counted as skipped (%/%/%)', tr.o_correct, tr.o_incorrect, tr.o_skipped;
    end if;
    n := n + 1;

    -- The mechanisms that cannot be raced inside one transaction.
    if pg_get_functiondef('public.save_test_answer(uuid, uuid, uuid, text, boolean)'::regprocedure) not like '%for share%' then
      raise exception 'FAIL: save_test_answer no longer locks the attempt row against a concurrent submit';
    end if;
    foreach fn in array array[
      'public.submit_test_attempt(uuid, uuid, jsonb)',
      'public.finalise_expired_attempts(uuid)'
    ] loop
      if pg_get_functiondef(fn::regprocedure) not like '%for update%' then
        raise exception 'FAIL: % no longer locks the attempt row', fn;
      end if;
    end loop;
    n := n + 3;
    reset role;

    select id into a_att from public.attempts where user_id = a and mode = 'test' order by id limit 1;

    -- What a student sees of a test attempt: their own rows, with the choices and the
    -- marks but not is_correct, and not another student's.
    perform set_config('request.jwt.claims', json_build_object('sub', a::text, 'role', 'authenticated')::text, true);
    set local role authenticated;
    select count(*) into cnt from public.attempt_questions
      where attempt_id = a_att and selected_option is not null and marked_for_review is not null;
    if cnt < 1 then raise exception 'FAIL: A cannot read the answers and marks of their own test'; end if;
    select count(*) into cnt from public.attempt_questions where attempt_id = ta;
    -- ta now belongs to B: A must see nothing of it.
    if cnt <> 0 then raise exception 'FAIL: A can read B''s test attempt'; end if;
    select count(*) into cnt from public.attempts where mode = 'test' and user_id = b;
    if cnt <> 0 then raise exception 'FAIL: A can read B''s test attempt rows'; end if;
    ok := false;
    begin
      perform is_correct from public.attempt_questions where attempt_id = tb;
    exception when insufficient_privilege then ok := true;
    end;
    if not ok then raise exception 'FAIL: a student can read is_correct of a test attempt'; end if;
    reset role;
    n := n + 4;
  end;

  -- ===== The student dashboard numbers (migration 10) =====
  -- Its own students and subject so the exact figures can be asserted whatever else is
  -- in the database. u1 has an active plan; u2 an expired one (by date); u3 never had
  -- one; u4 a cancelled one that would still be in date. The subject s3 has four
  -- published questions in an active chapter (p1 to p4), one draft and one published
  -- question in a retired chapter.
  declare
    u1 uuid := gen_random_uuid();
    u2 uuid := gen_random_uuid();
    u3 uuid := gen_random_uuid();
    u4 uuid := gen_random_uuid();
    s3 uuid := gen_random_uuid();
    c3 uuid := gen_random_uuid();
    c3_off uuid := gen_random_uuid();
    p1 uuid := gen_random_uuid();
    p2 uuid := gen_random_uuid();
    p3 uuid := gen_random_uuid();
    p4 uuid := gen_random_uuid();
    p_draft uuid := gen_random_uuid();
    p_off uuid := gen_random_uuid();
    t3 uuid := gen_random_uuid();
    at1 uuid := gen_random_uuid();   -- finished practice session
    at2 uuid := gen_random_uuid();   -- expired test
    at3 uuid := gen_random_uuid();   -- practice session still running
    at4 uuid := gen_random_uuid();   -- another student's finished session
    u5 uuid := gen_random_uuid();    -- a plan that has not started yet
    s3b uuid := gen_random_uuid();   -- a second subject, to see the order
    at5 uuid := gen_random_uuid();   -- u4's finished session with an answer never judged
    stats jsonb;
    subj jsonb;
    pay uuid;
    base_open bigint;                -- open questions before the fixtures
    pos_a integer;
    pos_b integer;
  begin
    -- Counted before the fixtures, by a path of its own, so the total can be asserted
    -- exactly (a draft or a retired subject slipping in would move it).
    select count(*) into base_open
    from public.questions q, public.chapters ch, public.subjects sj
    where ch.id = q.chapter_id and sj.id = q.subject_id
      and q.status = 'published' and ch.is_active and sj.is_active;

    insert into auth.users (id, email, raw_user_meta_data) values
      (u1, 'rls-dash1-' || u1 || '@example.test', jsonb_build_object('full_name', 'Dash 1', 'mobile', '+919100000011')),
      (u2, 'rls-dash2-' || u2 || '@example.test', jsonb_build_object('full_name', 'Dash 2', 'mobile', '+919100000012')),
      (u3, 'rls-dash3-' || u3 || '@example.test', jsonb_build_object('full_name', 'Dash 3', 'mobile', '+919100000013')),
      (u4, 'rls-dash4-' || u4 || '@example.test', jsonb_build_object('full_name', 'Dash 4', 'mobile', '+919100000014')),
      (u5, 'rls-dash5-' || u5 || '@example.test', jsonb_build_object('full_name', 'Dash 5', 'mobile', '+919100000015'));
    -- display_order far past the real subjects: s3b comes before s3 although its name
    -- sorts after, so only the display order puts them right.
    insert into public.subjects (id, name, slug, display_order) values
      (s3, 'RLS Dash a ' || s3, 'rls-dash-' || s3, 1000001),
      (s3b, 'RLS Dash b ' || s3b, 'rls-dash-' || s3b, 1000000);
    insert into public.chapters (id, subject_id, name) values (c3, s3, 'Dash chapter');
    insert into public.chapters (id, subject_id, name, is_active) values (c3_off, s3, 'Dash retired chapter', false);
    insert into public.questions (id, subject_id, chapter_id, stem, options, difficulty, status) values
      (p1, s3, c3, 'Dash 1', '[{"key":"A","text":"x"},{"key":"B","text":"y"}]', 'easy', 'published'),
      (p2, s3, c3, 'Dash 2', '[{"key":"A","text":"x"},{"key":"B","text":"y"}]', 'easy', 'published'),
      (p3, s3, c3, 'Dash 3', '[{"key":"A","text":"x"},{"key":"B","text":"y"}]', 'easy', 'published'),
      (p4, s3, c3, 'Dash 4', '[{"key":"A","text":"x"},{"key":"B","text":"y"}]', 'easy', 'published'),
      (p_draft, s3, c3, 'Dash draft', '[{"key":"A","text":"x"},{"key":"B","text":"y"}]', 'easy', 'draft'),
      (p_off, s3, c3_off, 'Dash retired', '[{"key":"A","text":"x"},{"key":"B","text":"y"}]', 'easy', 'published');
    insert into public.question_solutions (question_id, correct_option, explanation)
      select id, 'A', 'because' from public.questions where subject_id = s3;
    insert into public.tests (id, title, test_type, subject_id, duration_minutes, question_count, is_published)
      values (t3, 'Dash test', 'subject', s3, 10, 2, true);

    -- subscriptions: active, expired by date (the flag still says active), cancelled in date
    insert into public.payments (user_id, plan_id, razorpay_order_id, amount_paise, status)
      values (u1, p, 'order_rls_dash1_' || u1, 100, 'paid') returning id into pay;
    insert into public.subscriptions (user_id, plan_id, payment_id, status, starts_at, ends_at)
      values (u1, p, pay, 'active', now() - interval '1 day', now() + interval '20 days');
    -- A renewal: a second active plan that ends later. The end date shown is the later.
    insert into public.payments (user_id, plan_id, razorpay_order_id, amount_paise, status)
      values (u1, p, 'order_rls_dash1b_' || u1, 100, 'paid') returning id into pay;
    insert into public.subscriptions (user_id, plan_id, payment_id, status, starts_at, ends_at)
      values (u1, p, pay, 'active', now() - interval '1 day', now() + interval '50 days');
    -- Active by flag but starting in the future: not active yet.
    insert into public.payments (user_id, plan_id, razorpay_order_id, amount_paise, status)
      values (u5, p, 'order_rls_dash5_' || u5, 100, 'paid') returning id into pay;
    insert into public.subscriptions (user_id, plan_id, payment_id, status, starts_at, ends_at)
      values (u5, p, pay, 'active', now() + interval '2 days', now() + interval '32 days');
    insert into public.payments (user_id, plan_id, razorpay_order_id, amount_paise, status)
      values (u2, p, 'order_rls_dash2_' || u2, 100, 'paid') returning id into pay;
    insert into public.subscriptions (user_id, plan_id, payment_id, status, starts_at, ends_at)
      values (u2, p, pay, 'active', now() - interval '60 days', now() - interval '2 days');
    insert into public.payments (user_id, plan_id, razorpay_order_id, amount_paise, status)
      values (u4, p, 'order_rls_dash4_' || u4, 100, 'paid') returning id into pay;
    insert into public.subscriptions (user_id, plan_id, payment_id, status, starts_at, ends_at)
      values (u4, p, pay, 'cancelled', now() - interval '1 day', now() + interval '20 days');

    -- u1's attempts. A finished practice session: p1 right, p2 wrong, p3 skipped, the
    -- draft and the retired-chapter question right (they count as attempted, but no
    -- longer as progress). An expired test: p1 right again, p3 right. A practice session
    -- still running: p4 right (ignored: it is not finished).
    insert into public.attempts (id, user_id, mode, status, total_questions, correct_count, incorrect_count, skipped_count, submitted_at)
      values (at1, u1, 'practice', 'submitted', 5, 3, 1, 1, now());
    insert into public.attempt_questions (attempt_id, question_id, position, selected_option, is_correct) values
      (at1, p1, 1, 'A', true), (at1, p2, 2, 'B', false), (at1, p3, 3, null, null),
      (at1, p_draft, 4, 'A', true), (at1, p_off, 5, 'A', true);
    insert into public.attempts (id, user_id, mode, test_id, deadline_at, status, total_questions, correct_count, incorrect_count, skipped_count, submitted_at)
      values (at2, u1, 'test', t3, now() - interval '1 hour', 'expired', 2, 2, 0, 0, now() - interval '1 hour');
    insert into public.attempt_questions (attempt_id, question_id, position, selected_option, is_correct) values
      (at2, p1, 1, 'A', true), (at2, p3, 2, 'A', true);
    insert into public.attempts (id, user_id, mode, status, total_questions)
      values (at3, u1, 'practice', 'in_progress', 1);
    insert into public.attempt_questions (attempt_id, question_id, position, selected_option, is_correct)
      values (at3, p4, 1, 'A', true);
    -- u4: a finished session with one answer that was never judged (is_correct null):
    -- it is attempted, and neither correct nor incorrect.
    insert into public.attempts (id, user_id, mode, status, total_questions, submitted_at)
      values (at5, u4, 'practice', 'submitted', 1, now());
    insert into public.attempt_questions (attempt_id, question_id, position, selected_option, is_correct)
      values (at5, p1, 1, 'A', null);
    -- Another student's finished session on p4 must not leak into u1's figures.
    insert into public.attempts (id, user_id, mode, status, total_questions, correct_count, submitted_at)
      values (at4, u2, 'practice', 'submitted', 1, 1, now());
    insert into public.attempt_questions (attempt_id, question_id, position, selected_option, is_correct)
      values (at4, p4, 1, 'A', true);

    -- Closed to users: the grant itself, and a call as a signed-in student.
    if has_function_privilege('authenticated', 'public.student_dashboard_stats(uuid)', 'execute')
       or has_function_privilege('anon', 'public.student_dashboard_stats(uuid)', 'execute') then
      raise exception 'FAIL: student_dashboard_stats is executable by signed-in or anonymous users';
    end if;
    if not has_function_privilege('service_role', 'public.student_dashboard_stats(uuid)', 'execute') then
      raise exception 'FAIL: service_role cannot execute student_dashboard_stats';
    end if;
    perform set_config('request.jwt.claims', json_build_object('sub', u1::text, 'role', 'authenticated')::text, true);
    set local role authenticated;
    ok := false;
    begin
      perform public.student_dashboard_stats(u2);
    exception when insufficient_privilege then ok := true;
    end;
    reset role;
    if not ok then raise exception 'FAIL: a student can run student_dashboard_stats for another student'; end if;
    n := n + 3;

    perform set_config('request.jwt.claims', '{"role":"service_role"}', true);
    set local role service_role;

    -- u1: 6 answered in finished attempts (4 + 2; the running one and the skipped
    -- question are not), 5 right and 1 wrong, 3 distinct open questions seen (p1, p2,
    -- p3: the draft and the retired-chapter one drop out, p4 was only in a running
    -- session, and p1 answered twice counts once).
    stats := public.student_dashboard_stats(u1);
    if (stats->>'attempted')::int <> 6 then raise exception 'FAIL: attempted is %, expected 6', stats->>'attempted'; end if;
    if (stats->>'correct')::int <> 5 or (stats->>'incorrect')::int <> 1 then
      raise exception 'FAIL: correct/incorrect are %/%, expected 5/1', stats->>'correct', stats->>'incorrect';
    end if;
    if (stats->>'answered_questions')::int <> 3 then raise exception 'FAIL: answered_questions is %, expected 3', stats->>'answered_questions'; end if;
    if (stats->>'published_questions')::bigint <> base_open + 4 then
      raise exception 'FAIL: published_questions is %, expected % (the bank before the fixtures) + 4', stats->>'published_questions', base_open;
    end if;
    n := n + 4;

    -- Per subject: the subject has 4 open questions (not the draft, not the retired
    -- chapter's), 3 of them answered; an inactive subject is not listed.
    select el into subj from jsonb_array_elements(stats->'subjects') el where el->>'id' = s3::text;
    if subj is null then raise exception 'FAIL: the subject is missing from the dashboard'; end if;
    if (subj->>'total')::int <> 4 or (subj->>'answered')::int <> 2 + 1 then
      raise exception 'FAIL: subject progress is %/%, expected 3/4', subj->>'answered', subj->>'total';
    end if;
    if exists (select 1 from jsonb_array_elements(stats->'subjects') el where el->>'id' = s_off::text) then
      raise exception 'FAIL: an inactive subject is listed on the dashboard';
    end if;
    n := n + 3;

    -- Subscription states.
    if stats->'subscription'->>'state' <> 'active'
       or (stats->'subscription'->>'ends_at')::timestamptz <> now() + interval '50 days' then
      raise exception 'FAIL: u1 subscription is %', stats->'subscription';
    end if;
    if public.student_dashboard_stats(u2)->'subscription'->>'state' <> 'expired' then
      raise exception 'FAIL: a plan past its dates (flag still active) is not shown as expired';
    end if;
    if public.student_dashboard_stats(u4)->'subscription'->>'state' <> 'expired' then
      raise exception 'FAIL: a cancelled plan is shown as active';
    end if;
    stats := public.student_dashboard_stats(u3);
    if stats->'subscription'->>'state' <> 'none' or stats->'subscription'->'ends_at' <> 'null'::jsonb then
      raise exception 'FAIL: a student who never had a plan is %', stats->'subscription';
    end if;
    n := n + 4;

    -- A plan that has not started is not active; the same for the cancelled one.
    if public.student_dashboard_stats(u5)->'subscription'->>'state' <> 'expired' then
      raise exception 'FAIL: a plan that has not started yet is shown as active';
    end if;
    -- An answer that was never judged is attempted, and neither correct nor incorrect.
    stats := public.student_dashboard_stats(u4);
    if (stats->>'attempted')::int <> 1 or (stats->>'correct')::int <> 0 or (stats->>'incorrect')::int <> 0 then
      raise exception 'FAIL: an unjudged answer gave %/%/% (attempted/correct/incorrect), expected 1/0/0', stats->>'attempted', stats->>'correct', stats->>'incorrect';
    end if;
    -- Subjects come in display order, then name.
    stats := public.student_dashboard_stats(u3);
    select ord into pos_a from jsonb_array_elements(stats->'subjects') with ordinality as t(el, ord) where el->>'id' = s3b::text;
    select ord into pos_b from jsonb_array_elements(stats->'subjects') with ordinality as t(el, ord) where el->>'id' = s3::text;
    if pos_a is null or pos_b is null or pos_a >= pos_b or pos_b <> jsonb_array_length(stats->'subjects') then
      raise exception 'FAIL: the subjects are not in display order (positions % and % of %)', pos_a, pos_b, jsonb_array_length(stats->'subjects');
    end if;
    n := n + 3;

    -- A student with no attempts: zeros, and the other student's p4 is not theirs.
    if (stats->>'attempted')::int <> 0 or (stats->>'answered_questions')::int <> 0 then
      raise exception 'FAIL: a student with no attempts has figures: %', stats;
    end if;
    -- u2 answered p4 once, in one finished session.
    stats := public.student_dashboard_stats(u2);
    if (stats->>'attempted')::int <> 1 or (stats->>'answered_questions')::int <> 1 then
      raise exception 'FAIL: u2 figures are %, expected 1 attempted and 1 seen', stats;
    end if;
    n := n + 2;
    reset role;
  end;

  -- ===== Activating a paid order (migration 11) =====
  -- Its own students, plans and orders, so every date and count is exact. The function
  -- takes its time from clock_timestamp() (migration 12), which is not frozen like now():
  -- a new plan starts within a few seconds after the transaction began, and ends a whole
  -- number of days after its own start, or after the end of the plan it extends. pm_u1 buys twice (a renewal); pm_u2 had a plan that ended; pm_u3 a cancelled
  -- one that is still in date; pm_u4 one that has not started; pm_u5 buys the long plan;
  -- pm_u6 retries a failed order; pm_u7 has a refunded one; pm_u8 goes through events.
  declare
    pm_u1 uuid := gen_random_uuid();
    pm_u2 uuid := gen_random_uuid();
    pm_u3 uuid := gen_random_uuid();
    pm_u4 uuid := gen_random_uuid();
    pm_u5 uuid := gen_random_uuid();
    pm_u6 uuid := gen_random_uuid();
    pm_u7 uuid := gen_random_uuid();
    pm_u8 uuid := gen_random_uuid();
    pm_plan30 uuid := gen_random_uuid();
    pm_plan90 uuid := gen_random_uuid();
    pm_sfx text := replace(gen_random_uuid()::text, '-', '');
    pm_pay uuid;
    pm_sub uuid;
    pm_r jsonb;
    pm_r2 jsonb;
    pm_n bigint;
    pm_row public.payments%rowtype;
    pm_end timestamptz;
    pm_state text;
    pm_first_end timestamptz;      -- the end date of the first purchase, which a renewal extends
    pm_start timestamptz;
  begin
    insert into auth.users (id, email, raw_user_meta_data)
      select u, 'rls-pm' || i || '-' || u || '@example.test',
             jsonb_build_object('full_name', 'Pay ' || i, 'mobile', '+9192000000' || lpad(i::text, 2, '0'))
      from (values (1, pm_u1), (2, pm_u2), (3, pm_u3), (4, pm_u4), (5, pm_u5), (6, pm_u6), (7, pm_u7), (8, pm_u8)) v(i, u);
    insert into public.plans (id, name, price_paise, duration_days) values
      (pm_plan30, 'RLS pay plan 30', 500, 30),
      (pm_plan90, 'RLS pay plan 90', 1200, 90);

    -- Orders (all created, unless said): the order id is the one the checkout returns.
    insert into public.payments (user_id, plan_id, razorpay_order_id, amount_paise, status) values
      (pm_u1, pm_plan30, 'order_pm_a1_' || pm_sfx, 500, 'created'),
      (pm_u1, pm_plan30, 'order_pm_a2_' || pm_sfx, 500, 'created'),
      (pm_u2, pm_plan30, 'order_pm_b_' || pm_sfx, 500, 'created'),
      (pm_u3, pm_plan30, 'order_pm_c_' || pm_sfx, 500, 'created'),
      (pm_u4, pm_plan30, 'order_pm_d_' || pm_sfx, 500, 'created'),
      (pm_u5, pm_plan90, 'order_pm_e_' || pm_sfx, 1200, 'created'),
      (pm_u6, pm_plan30, 'order_pm_f_' || pm_sfx, 500, 'failed'),
      (pm_u7, pm_plan30, 'order_pm_g_' || pm_sfx, 500, 'refunded'),
      (pm_u8, pm_plan30, 'order_pm_h_' || pm_sfx, 500, 'created'),
      (pm_u8, pm_plan30, 'order_pm_i_' || pm_sfx, 500, 'created'),
      (pm_u8, pm_plan30, 'order_pm_j_' || pm_sfx, 500, 'created');

    -- Earlier plans: u2's ended 5 days ago, u3's was cancelled but is still in date, u4's
    -- starts in two days. None of them may be the base of the new end date.
    insert into public.payments (user_id, plan_id, razorpay_order_id, razorpay_payment_id, amount_paise, status, paid_at)
      values (pm_u2, pm_plan30, 'order_pm_old2_' || pm_sfx, 'pay_pm_old2_' || pm_sfx, 500, 'paid', now() - interval '35 days')
      returning id into pm_pay;
    insert into public.subscriptions (user_id, plan_id, payment_id, status, starts_at, ends_at)
      values (pm_u2, pm_plan30, pm_pay, 'active', now() - interval '35 days', now() - interval '5 days');
    insert into public.payments (user_id, plan_id, razorpay_order_id, razorpay_payment_id, amount_paise, status, paid_at)
      values (pm_u3, pm_plan30, 'order_pm_old3_' || pm_sfx, 'pay_pm_old3_' || pm_sfx, 500, 'paid', now() - interval '10 days')
      returning id into pm_pay;
    insert into public.subscriptions (user_id, plan_id, payment_id, status, starts_at, ends_at)
      values (pm_u3, pm_plan30, pm_pay, 'cancelled', now() - interval '10 days', now() + interval '20 days');
    insert into public.payments (user_id, plan_id, razorpay_order_id, razorpay_payment_id, amount_paise, status, paid_at)
      values (pm_u4, pm_plan30, 'order_pm_old4_' || pm_sfx, 'pay_pm_old4_' || pm_sfx, 500, 'paid', now())
      returning id into pm_pay;
    insert into public.subscriptions (user_id, plan_id, payment_id, status, starts_at, ends_at)
      values (pm_u4, pm_plan30, pm_pay, 'active', now() + interval '2 days', now() + interval '32 days');

    -- Closed to users: the grants, and a call as a signed-in student, an admin and a visitor.
    if has_function_privilege('authenticated', 'public.activate_payment(text, text, integer, text, text, text, jsonb)', 'execute')
       or has_function_privilege('anon', 'public.activate_payment(text, text, integer, text, text, text, jsonb)', 'execute') then
      raise exception 'FAIL: activate_payment is executable by signed-in or anonymous users';
    end if;
    if not has_function_privilege('service_role', 'public.activate_payment(text, text, integer, text, text, text, jsonb)', 'execute') then
      raise exception 'FAIL: service_role cannot execute activate_payment';
    end if;
    n := n + 2;
    perform set_config('request.jwt.claims', json_build_object('sub', pm_u1::text, 'role', 'authenticated')::text, true);
    set local role authenticated;
    ok := false;
    begin
      perform public.activate_payment('order_pm_a1_' || pm_sfx, 'pay_pm_x_' || pm_sfx);
    exception when insufficient_privilege then ok := true;
    end;
    reset role;
    if not ok then raise exception 'FAIL: a student can activate a payment'; end if;
    perform set_config('request.jwt.claims', json_build_object('sub', adm::text, 'role', 'authenticated')::text, true);
    set local role authenticated;
    ok := false;
    begin
      perform public.activate_payment('order_pm_a1_' || pm_sfx, 'pay_pm_x_' || pm_sfx);
    exception when insufficient_privilege then ok := true;
    end;
    reset role;
    if not ok then raise exception 'FAIL: an admin JWT can activate a payment'; end if;
    perform set_config('request.jwt.claims', '{"role":"anon"}', true);
    set local role anon;
    ok := false;
    begin
      perform public.activate_payment('order_pm_a1_' || pm_sfx, 'pay_pm_x_' || pm_sfx);
    exception when insufficient_privilege then ok := true;
    end;
    reset role;
    if not ok then raise exception 'FAIL: a visitor can activate a payment'; end if;
    n := n + 3;

    perform set_config('request.jwt.claims', '{"role":"service_role"}', true);
    set local role service_role;

    -- Bad input is refused with 22023 and changes nothing.
    foreach pm_state in array array['empty order', 'null payment', 'event without type'] loop
      ok := false;
      sqlstate_seen := null;
      begin
        if pm_state = 'empty order' then
          perform public.activate_payment('', 'pay_pm_x_' || pm_sfx);
        elsif pm_state = 'null payment' then
          perform public.activate_payment('order_pm_a1_' || pm_sfx, null);
        else
          perform public.activate_payment('order_pm_a1_' || pm_sfx, 'pay_pm_x_' || pm_sfx, null, null, 'evt_pm_bad_' || pm_sfx, null, null);
        end if;
      exception when others then ok := true; sqlstate_seen := sqlstate;
      end;
      if not ok or sqlstate_seen <> '22023' then
        raise exception 'FAIL: activate_payment (%) gave SQLSTATE %, expected 22023', pm_state, sqlstate_seen;
      end if;
    end loop;
    n := n + 3;

    -- An order we never made, and an amount or currency that is not the order's: nothing
    -- is activated and the order is left as it was.
    if public.activate_payment('order_pm_nope_' || pm_sfx, 'pay_pm_x_' || pm_sfx)->>'result' <> 'unknown_order' then
      raise exception 'FAIL: an unknown order was not reported as unknown';
    end if;
    if public.activate_payment('order_pm_a1_' || pm_sfx, 'pay_pm_x_' || pm_sfx, 499)->>'result' <> 'amount_mismatch'
       or public.activate_payment('order_pm_a1_' || pm_sfx, 'pay_pm_x_' || pm_sfx, 501)->>'result' <> 'amount_mismatch'
       or public.activate_payment('order_pm_a1_' || pm_sfx, 'pay_pm_x_' || pm_sfx, 500, 'USD')->>'result' <> 'amount_mismatch' then
      raise exception 'FAIL: a wrong amount or currency was not refused';
    end if;
    select * into pm_row from public.payments where razorpay_order_id = 'order_pm_a1_' || pm_sfx;
    select count(*) into pm_n from public.subscriptions where user_id = pm_u1;
    if pm_row.status <> 'created' or pm_row.razorpay_payment_id is not null or pm_row.paid_at is not null or pm_n <> 0 then
      raise exception 'FAIL: a refused activation changed the order (%) or created % subscriptions', pm_row.status, pm_n;
    end if;
    n := n + 3;

    -- The first purchase: the order is paid, one subscription starts now and ends 30
    -- days later. With the amount given, or without (the verify path).
    pm_r := public.activate_payment('order_pm_a1_' || pm_sfx, 'pay_pm_a1_' || pm_sfx, 500, 'INR');
    if pm_r->>'result' <> 'activated' then raise exception 'FAIL: a paid order was not activated: %', pm_r; end if;
    select * into pm_row from public.payments where razorpay_order_id = 'order_pm_a1_' || pm_sfx;
    if pm_row.status <> 'paid' or pm_row.razorpay_payment_id <> 'pay_pm_a1_' || pm_sfx
       or pm_row.paid_at not between now() and now() + interval '30 seconds' then
      raise exception 'FAIL: the activated order is %, payment id %, paid_at %', pm_row.status, pm_row.razorpay_payment_id, pm_row.paid_at;
    end if;
    select count(*), max(starts_at) into pm_n, pm_start from public.subscriptions
      where user_id = pm_u1 and payment_id = pm_row.id and status = 'active'
        and starts_at between now() and now() + interval '30 seconds'
        and ends_at = starts_at + interval '30 days' and plan_id = pm_plan30;
    pm_first_end := (pm_r->>'ends_at')::timestamptz;
    if pm_n <> 1 or pm_first_end <> pm_start + interval '30 days' then
      raise exception 'FAIL: the first purchase did not make one subscription of 30 days from its start';
    end if;
    n := n + 3;

    -- A replay (the webhook after the browser, or the browser twice) does nothing: the same
    -- answer, still one subscription, the payment id is not replaced by another.
    pm_r2 := public.activate_payment('order_pm_a1_' || pm_sfx, 'pay_pm_a1_' || pm_sfx);
    if pm_r2->>'result' <> 'already_active' or (pm_r2->>'ends_at')::timestamptz <> (pm_r->>'ends_at')::timestamptz then
      raise exception 'FAIL: a replay gave %, expected already_active with the same end date', pm_r2;
    end if;
    if public.activate_payment('order_pm_a1_' || pm_sfx, 'pay_pm_other_' || pm_sfx)->>'result' <> 'already_active' then
      raise exception 'FAIL: a second payment id for a paid order was accepted';
    end if;
    select count(*) into pm_n from public.subscriptions where user_id = pm_u1;
    select * into pm_row from public.payments where razorpay_order_id = 'order_pm_a1_' || pm_sfx;
    if pm_n <> 1 or pm_row.razorpay_payment_id <> 'pay_pm_a1_' || pm_sfx then
      raise exception 'FAIL: replays left % subscriptions and payment id %', pm_n, pm_row.razorpay_payment_id;
    end if;
    n := n + 3;

    -- Buying again while subscribed extends the end date: 30 + 30 days, not an overlap.
    pm_r := public.activate_payment('order_pm_a2_' || pm_sfx, 'pay_pm_a2_' || pm_sfx);
    if pm_r->>'result' <> 'activated' or (pm_r->>'ends_at')::timestamptz <> pm_first_end + interval '30 days' then
      raise exception 'FAIL: a renewal gave %, expected the first end date plus 30 days (%)', pm_r, pm_first_end;
    end if;
    select count(*) into pm_n from public.subscriptions where user_id = pm_u1 and status = 'active';
    if pm_n <> 2 then raise exception 'FAIL: a renewal left % subscriptions, expected 2', pm_n; end if;
    n := n + 2;

    -- A plan that ended is no base: 30 days from now. A cancelled one and one that has not
    -- started do not extend either.
    pm_r := public.activate_payment('order_pm_b_' || pm_sfx, 'pay_pm_b_' || pm_sfx);
    if (pm_r->>'ends_at')::timestamptz not between now() + interval '30 days' and now() + interval '30 days 30 seconds' then
      raise exception 'FAIL: a student whose plan ended got an end date counted from the past';
    end if;
    pm_r := public.activate_payment('order_pm_c_' || pm_sfx, 'pay_pm_c_' || pm_sfx);
    if (pm_r->>'ends_at')::timestamptz not between now() + interval '30 days' and now() + interval '30 days 30 seconds' then
      raise exception 'FAIL: a cancelled plan was used as the base of a new end date';
    end if;
    pm_r := public.activate_payment('order_pm_d_' || pm_sfx, 'pay_pm_d_' || pm_sfx);
    if (pm_r->>'ends_at')::timestamptz not between now() + interval '30 days' and now() + interval '30 days 30 seconds' then
      raise exception 'FAIL: a plan that has not started was used as the base of a new end date';
    end if;
    n := n + 3;

    -- The length comes from the plan the order was made for.
    pm_r := public.activate_payment('order_pm_e_' || pm_sfx, 'pay_pm_e_' || pm_sfx, 1200, 'INR');
    if (pm_r->>'ends_at')::timestamptz not between now() + interval '90 days' and now() + interval '90 days 30 seconds' then
      raise exception 'FAIL: the 90 day plan did not give 90 days';
    end if;
    n := n + 1;

    -- A failed attempt does not close the order (Checkout lets the student retry on it);
    -- a refunded payment is never activated.
    if public.activate_payment('order_pm_f_' || pm_sfx, 'pay_pm_f_' || pm_sfx)->>'result' <> 'activated' then
      raise exception 'FAIL: an order marked failed could not be paid on a retry';
    end if;
    if public.activate_payment('order_pm_g_' || pm_sfx, 'pay_pm_g_' || pm_sfx)->>'result' <> 'not_payable' then
      raise exception 'FAIL: a refunded payment was activated';
    end if;
    select count(*) into pm_n from public.subscriptions where user_id = pm_u7;
    select * into pm_row from public.payments where razorpay_order_id = 'order_pm_g_' || pm_sfx;
    if pm_n <> 0 or pm_row.status <> 'refunded' or pm_row.razorpay_payment_id is not null then
      raise exception 'FAIL: a refused refunded payment changed something (% subscriptions, %)', pm_n, pm_row.status;
    end if;
    n := n + 3;

    -- The same payment id cannot belong to two orders: 23505, and the whole call is undone.
    ok := false;
    sqlstate_seen := null;
    begin
      perform public.activate_payment('order_pm_h_' || pm_sfx, 'pay_pm_a1_' || pm_sfx);
    exception when others then ok := true; sqlstate_seen := sqlstate;
    end;
    select * into pm_row from public.payments where razorpay_order_id = 'order_pm_h_' || pm_sfx;
    if not ok or sqlstate_seen <> '23505' or pm_row.status <> 'created' then
      raise exception 'FAIL: a payment id used twice gave SQLSTATE %, order %', sqlstate_seen, pm_row.status;
    end if;
    n := n + 1;

    -- Events (the webhook path). The event is recorded in the same transaction as the
    -- activation; a second delivery of the same event does nothing.
    pm_r := public.activate_payment('order_pm_h_' || pm_sfx, 'pay_pm_h_' || pm_sfx, 500, 'INR',
      'evt_pm_1_' || pm_sfx, 'payment.captured', '{"event":"payment.captured"}'::jsonb);
    select count(*) into pm_n from public.payment_events where razorpay_event_id = 'evt_pm_1_' || pm_sfx;
    if pm_r->>'result' <> 'activated' or pm_n <> 1 then
      raise exception 'FAIL: an event activated % and left % event rows, expected activated and 1', pm_r->>'result', pm_n;
    end if;
    pm_r2 := public.activate_payment('order_pm_h_' || pm_sfx, 'pay_pm_h_' || pm_sfx, 500, 'INR',
      'evt_pm_1_' || pm_sfx, 'payment.captured', '{"event":"payment.captured"}'::jsonb);
    select count(*) into pm_n from public.subscriptions where user_id = pm_u8;
    if pm_r2->>'result' <> 'duplicate_event' or pm_n <> 1 then
      raise exception 'FAIL: a duplicate event gave % with % subscriptions, expected duplicate_event and 1', pm_r2->>'result', pm_n;
    end if;
    n := n + 2;

    -- A second, different event for the same order (order.paid after payment.captured) is
    -- recorded and extends nothing.
    pm_r := public.activate_payment('order_pm_h_' || pm_sfx, 'pay_pm_h_' || pm_sfx, 500, 'INR',
      'evt_pm_2_' || pm_sfx, 'order.paid', '{"event":"order.paid"}'::jsonb);
    select count(*) into pm_n from public.subscriptions where user_id = pm_u8;
    select count(*) into cnt from public.payment_events where razorpay_event_id in ('evt_pm_1_' || pm_sfx, 'evt_pm_2_' || pm_sfx);
    if pm_r->>'result' <> 'already_active' or pm_n <> 1 or cnt <> 2 then
      raise exception 'FAIL: a second event gave %, % subscriptions and % event rows, expected already_active, 1 and 2', pm_r->>'result', pm_n, cnt;
    end if;
    n := n + 1;

    -- An event for an order we do not know, or with the wrong amount, is recorded and
    -- activates nothing.
    pm_r := public.activate_payment('order_pm_nope_' || pm_sfx, 'pay_pm_n_' || pm_sfx, 500, 'INR',
      'evt_pm_3_' || pm_sfx, 'payment.captured', '{}'::jsonb);
    pm_r2 := public.activate_payment('order_pm_i_' || pm_sfx, 'pay_pm_i_' || pm_sfx, 1, 'INR',
      'evt_pm_4_' || pm_sfx, 'payment.captured', '{}'::jsonb);
    select * into pm_row from public.payments where razorpay_order_id = 'order_pm_i_' || pm_sfx;
    select count(*) into cnt from public.payment_events where razorpay_event_id in ('evt_pm_3_' || pm_sfx, 'evt_pm_4_' || pm_sfx);
    if pm_r->>'result' <> 'unknown_order' or pm_r2->>'result' <> 'amount_mismatch' or pm_row.status <> 'created' or cnt <> 2 then
      raise exception 'FAIL: events for an unknown order or a wrong amount gave %, %, order %, % event rows', pm_r->>'result', pm_r2->>'result', pm_row.status, cnt;
    end if;
    n := n + 1;

    -- If the activation fails, the event is not kept: Razorpay's retry is processed, not
    -- dropped as a duplicate. (The payment id already belongs to another order: 23505.)
    ok := false;
    sqlstate_seen := null;
    begin
      perform public.activate_payment('order_pm_j_' || pm_sfx, 'pay_pm_a1_' || pm_sfx, 500, 'INR',
        'evt_pm_5_' || pm_sfx, 'payment.captured', '{}'::jsonb);
    exception when others then ok := true; sqlstate_seen := sqlstate;
    end;
    select count(*) into cnt from public.payment_events where razorpay_event_id = 'evt_pm_5_' || pm_sfx;
    select * into pm_row from public.payments where razorpay_order_id = 'order_pm_j_' || pm_sfx;
    if not ok or sqlstate_seen <> '23505' or cnt <> 0 or pm_row.status <> 'created' then
      raise exception 'FAIL: a failed activation (SQLSTATE %) kept its event (% rows) or changed the order (%)', sqlstate_seen, cnt, pm_row.status;
    end if;
    n := n + 1;

    -- Exactly what was made: u1 two subscriptions, u8 one, the refunded and the refused
    -- orders none, and the money rows are theirs (the user comes from the order).
    select count(*) into pm_n from public.subscriptions
      where user_id in (pm_u1, pm_u2, pm_u3, pm_u4, pm_u5, pm_u6, pm_u7, pm_u8)
        and starts_at between now() and now() + interval '1 minute';
    if pm_n <> 2 + 1 + 1 + 1 + 1 + 1 + 0 + 1 then
      raise exception 'FAIL: % subscriptions were made by the checks above, expected 8', pm_n;
    end if;
    n := n + 1;

    reset role;
  end;

  -- ===== Noting a failed payment attempt (migration 13) =====
  -- One student with an order in each state: wf_open (created, will fail), wf_late (created,
  -- paid first and then a failure event arrives out of order), wf_paid, wf_refunded, and
  -- wf_retry (failed, then paid on a retry through activate_payment).
  declare
    wf_u uuid := gen_random_uuid();
    wf_plan uuid := gen_random_uuid();
    wf_sfx text := replace(gen_random_uuid()::text, '-', '');
    wf_r jsonb;
    wf_row public.payments%rowtype;
    wf_n bigint;
    wf_state text;
    wf_expected text;
  begin
    insert into auth.users (id, email, raw_user_meta_data)
      values (wf_u, 'rls-wf-' || wf_u || '@example.test',
              jsonb_build_object('full_name', 'Fail 1', 'mobile', '+919300000001'));
    insert into public.plans (id, name, price_paise, duration_days) values (wf_plan, 'RLS fail plan', 500, 30);
    insert into public.payments (user_id, plan_id, razorpay_order_id, razorpay_payment_id, amount_paise, status, paid_at) values
      (wf_u, wf_plan, 'order_wf_open_' || wf_sfx, null, 500, 'created', null),
      (wf_u, wf_plan, 'order_wf_late_' || wf_sfx, null, 500, 'created', null),
      (wf_u, wf_plan, 'order_wf_paid_' || wf_sfx, 'pay_wf_paid_' || wf_sfx, 500, 'paid', now()),
      (wf_u, wf_plan, 'order_wf_ref_' || wf_sfx, null, 500, 'refunded', null),
      (wf_u, wf_plan, 'order_wf_retry_' || wf_sfx, null, 500, 'failed', null);

    -- Closed to users: the grants, and a call as a signed-in student, an admin and a visitor.
    if has_function_privilege('authenticated', 'public.record_payment_failure(text, text, text, jsonb)', 'execute')
       or has_function_privilege('anon', 'public.record_payment_failure(text, text, text, jsonb)', 'execute') then
      raise exception 'FAIL: record_payment_failure is executable by signed-in or anonymous users';
    end if;
    if not has_function_privilege('service_role', 'public.record_payment_failure(text, text, text, jsonb)', 'execute') then
      raise exception 'FAIL: service_role cannot execute record_payment_failure';
    end if;
    n := n + 2;
    foreach wf_state in array array['student', 'admin', 'visitor'] loop
      if wf_state = 'student' then
        perform set_config('request.jwt.claims', json_build_object('sub', wf_u::text, 'role', 'authenticated')::text, true);
        set local role authenticated;
      elsif wf_state = 'admin' then
        perform set_config('request.jwt.claims', json_build_object('sub', adm::text, 'role', 'authenticated')::text, true);
        set local role authenticated;
      else
        perform set_config('request.jwt.claims', '{"role":"anon"}', true);
        set local role anon;
      end if;
      ok := false;
      begin
        perform public.record_payment_failure('order_wf_open_' || wf_sfx, 'evt_wf_x_' || wf_sfx, 'payment.failed', '{}'::jsonb);
      exception when insufficient_privilege then ok := true;
      end;
      reset role;
      if not ok then raise exception 'FAIL: a % can note a failed payment', wf_state; end if;
    end loop;
    n := n + 3;

    perform set_config('request.jwt.claims', '{"role":"service_role"}', true);
    set local role service_role;

    -- Bad input is refused with 22023 and records nothing.
    foreach wf_state in array array['empty order', 'empty event', 'null payload', 'null type'] loop
      ok := false;
      sqlstate_seen := null;
      begin
        if wf_state = 'empty order' then
          perform public.record_payment_failure('', 'evt_wf_b_' || wf_sfx, 'payment.failed', '{}'::jsonb);
        elsif wf_state = 'empty event' then
          perform public.record_payment_failure('order_wf_open_' || wf_sfx, '', 'payment.failed', '{}'::jsonb);
        elsif wf_state = 'null payload' then
          perform public.record_payment_failure('order_wf_open_' || wf_sfx, 'evt_wf_b_' || wf_sfx, 'payment.failed', null);
        else
          perform public.record_payment_failure('order_wf_open_' || wf_sfx, 'evt_wf_b_' || wf_sfx, null, '{}'::jsonb);
        end if;
      exception when others then ok := true; sqlstate_seen := sqlstate;
      end;
      if not ok or sqlstate_seen <> '22023' then
        raise exception 'FAIL: record_payment_failure (%) gave SQLSTATE %, expected 22023', wf_state, sqlstate_seen;
      end if;
    end loop;
    select count(*) into wf_n from public.payment_events where razorpay_event_id = 'evt_wf_b_' || wf_sfx;
    if wf_n <> 0 then raise exception 'FAIL: refused input left % event rows', wf_n; end if;
    n := n + 5;

    -- An order we never made: reported, and the event is still recorded.
    wf_r := public.record_payment_failure('order_wf_nope_' || wf_sfx, 'evt_wf_1_' || wf_sfx, 'payment.failed', '{"event":"payment.failed"}'::jsonb);
    select count(*) into wf_n from public.payment_events where razorpay_event_id = 'evt_wf_1_' || wf_sfx;
    if wf_r->>'result' <> 'unknown_order' or wf_n <> 1 then
      raise exception 'FAIL: an unknown order gave % with % event rows', wf_r->>'result', wf_n;
    end if;
    n := n + 1;

    -- A created order is marked failed, with nothing else changed: no payment id, no paid
    -- date, no subscription; the event is recorded with its payload.
    wf_r := public.record_payment_failure('order_wf_open_' || wf_sfx, 'evt_wf_2_' || wf_sfx, 'payment.failed', '{"event":"payment.failed","marker":"wf2"}'::jsonb);
    select * into wf_row from public.payments where razorpay_order_id = 'order_wf_open_' || wf_sfx;
    select count(*) into wf_n from public.subscriptions where user_id = wf_u;
    if wf_r->>'result' <> 'marked_failed' or wf_row.status <> 'failed'
       or wf_row.razorpay_payment_id is not null or wf_row.paid_at is not null or wf_n <> 0 then
      raise exception 'FAIL: a failed attempt gave %, order %, payment id %, % subscriptions', wf_r->>'result', wf_row.status, wf_row.razorpay_payment_id, wf_n;
    end if;
    select count(*) into wf_n from public.payment_events
      where razorpay_event_id = 'evt_wf_2_' || wf_sfx and event_type = 'payment.failed' and payload->>'marker' = 'wf2';
    if wf_n <> 1 then raise exception 'FAIL: the failure event was not recorded with its payload'; end if;
    n := n + 2;

    -- The same event again does nothing; another event for an order that already failed is
    -- recorded and leaves it as it is.
    wf_r := public.record_payment_failure('order_wf_open_' || wf_sfx, 'evt_wf_2_' || wf_sfx, 'payment.failed', '{}'::jsonb);
    select count(*) into wf_n from public.payment_events where razorpay_event_id = 'evt_wf_2_' || wf_sfx;
    if wf_r->>'result' <> 'duplicate_event' or wf_n <> 1 then
      raise exception 'FAIL: a duplicate failure event gave % with % event rows', wf_r->>'result', wf_n;
    end if;
    wf_r := public.record_payment_failure('order_wf_open_' || wf_sfx, 'evt_wf_3_' || wf_sfx, 'payment.failed', '{}'::jsonb);
    select count(*) into wf_n from public.payment_events where razorpay_event_id = 'evt_wf_3_' || wf_sfx;
    if wf_r->>'result' <> 'ignored' or wf_r->>'status' <> 'failed' or wf_n <> 1 then
      raise exception 'FAIL: a second failure event gave % (%) with % event rows', wf_r->>'result', wf_r->>'status', wf_n;
    end if;
    n := n + 2;

    -- A failure event after the payment was captured (events arrive out of order) never
    -- undoes it; neither does one for a paid or a refunded order.
    perform public.activate_payment('order_wf_late_' || wf_sfx, 'pay_wf_late_' || wf_sfx);
    foreach wf_state in array array['late', 'paid', 'ref'] loop
      wf_r := public.record_payment_failure('order_wf_' || wf_state || '_' || wf_sfx, 'evt_wf_4' || wf_state || '_' || wf_sfx, 'payment.failed', '{}'::jsonb);
      select * into wf_row from public.payments where razorpay_order_id = 'order_wf_' || wf_state || '_' || wf_sfx;
      wf_expected := case wf_state when 'ref' then 'refunded' else 'paid' end;
      if wf_r->>'result' <> 'ignored' or wf_row.status::text <> wf_expected then
        raise exception 'FAIL: a failure event for the % order gave % and left it %', wf_state, wf_r->>'result', wf_row.status;
      end if;
    end loop;
    select * into wf_row from public.payments where razorpay_order_id = 'order_wf_paid_' || wf_sfx;
    if wf_row.razorpay_payment_id <> 'pay_wf_paid_' || wf_sfx then
      raise exception 'FAIL: a failure event changed the payment id of a paid order';
    end if;
    n := n + 4;

    -- A failed order can still be paid on a retry, and then has its subscription.
    wf_r := public.activate_payment('order_wf_retry_' || wf_sfx, 'pay_wf_retry_' || wf_sfx);
    select * into wf_row from public.payments where razorpay_order_id = 'order_wf_retry_' || wf_sfx;
    select count(*) into wf_n from public.subscriptions where payment_id = wf_row.id;
    if wf_r->>'result' <> 'activated' or wf_row.status <> 'paid' or wf_n <> 1 then
      raise exception 'FAIL: an order marked failed could not be paid on a retry (%, %, % subscriptions)', wf_r->>'result', wf_row.status, wf_n;
    end if;
    n := n + 1;

    reset role;
  end;

  -- ===== The admin lists and the mobile change (migration 14) =====
  -- Five students in every state of a plan (active, ended by date, cancelled in date, not
  -- started, none) and an admin, all with the fixture tag in their name and email so a
  -- search isolates them from whatever else is in the database. Created newest first in
  -- that order of states: none, future, cancelled, ended, active.
  declare
    ad_tag text := replace(gen_random_uuid()::text, '-', '');
    ad_act uuid := gen_random_uuid();
    ad_end uuid := gen_random_uuid();
    ad_can uuid := gen_random_uuid();
    ad_fut uuid := gen_random_uuid();
    ad_non uuid := gen_random_uuid();
    ad_adm uuid := gen_random_uuid();
    ad_order uuid[];
    ad_ids uuid[];
    ad_r jsonb;
    ad_r2 jsonb;
    ad_row jsonb;
    ad_n bigint;
    ad_state text;
    ad_pay uuid;
    ad_total bigint;
    ad_base bigint;
    ad_expect integer;
    ad_act_rows jsonb;
    ad_end_rows jsonb;
    ad_pct bigint;                 -- how many students really contain a % or an _, counted here as the
                                   -- database owner, because the list function is what is being tested
    ad_und bigint;
  begin
    insert into auth.users (id, email, raw_user_meta_data) values
      (ad_act, 'rls-ad-' || ad_tag || '-1@example.test', jsonb_build_object('full_name', 'Zed ' || ad_tag || ' Active', 'mobile', '+919330000101')),
      (ad_end, 'rls-ad-' || ad_tag || '-2@example.test', jsonb_build_object('full_name', 'Zed ' || ad_tag || ' Ended', 'mobile', '+919330000102')),
      (ad_can, 'rls-ad-' || ad_tag || '-3@example.test', jsonb_build_object('full_name', 'Zed ' || ad_tag || ' Cancelled', 'mobile', '+919330000103')),
      (ad_fut, 'rls-ad-' || ad_tag || '-4@example.test', jsonb_build_object('full_name', 'Zed ' || ad_tag || ' Future', 'mobile', '+919330000104')),
      (ad_non, 'rls-ad-' || ad_tag || '-5@example.test', jsonb_build_object('full_name', 'Zed ' || ad_tag || ' None', 'mobile', '+919330000105')),
      (ad_adm, 'rls-ad-' || ad_tag || '-6@example.test', jsonb_build_object('full_name', 'Zed ' || ad_tag || ' Admin', 'mobile', '+919330000106'));
    update public.profiles set role = 'admin' where id = ad_adm;
    -- Newest first: none, future, cancelled, ended, active.
    update public.profiles set created_at = now() - interval '5 hours' where id = ad_act;
    update public.profiles set created_at = now() - interval '4 hours' where id = ad_end;
    update public.profiles set created_at = now() - interval '3 hours' where id = ad_can;
    update public.profiles set created_at = now() - interval '2 hours' where id = ad_fut;
    update public.profiles set created_at = now() - interval '1 hours' where id = ad_non;
    ad_order := array[ad_non, ad_fut, ad_can, ad_end, ad_act];

    -- Plans: active has an old ended one as well as its current one.
    insert into public.payments (user_id, plan_id, razorpay_order_id, razorpay_payment_id, amount_paise, status, paid_at)
      values (ad_act, p, 'order_ad_act_' || ad_tag, 'pay_ad_act_' || ad_tag, 100, 'paid', now()) returning id into ad_pay;
    insert into public.subscriptions (user_id, plan_id, payment_id, status, starts_at, ends_at)
      values (ad_act, p, ad_pay, 'active', now() - interval '1 day', now() + interval '20 days');
    insert into public.payments (user_id, plan_id, razorpay_order_id, razorpay_payment_id, amount_paise, status, paid_at)
      values (ad_act, p, 'order_ad_old_' || ad_tag, 'pay_ad_old_' || ad_tag, 100, 'paid', now() - interval '90 days') returning id into ad_pay;
    insert into public.subscriptions (user_id, plan_id, payment_id, status, starts_at, ends_at)
      values (ad_act, p, ad_pay, 'active', now() - interval '120 days', now() - interval '90 days');
    insert into public.payments (user_id, plan_id, razorpay_order_id, razorpay_payment_id, amount_paise, status, paid_at)
      values (ad_end, p, 'order_ad_end_' || ad_tag, 'pay_ad_end_' || ad_tag, 100, 'paid', now() - interval '40 days') returning id into ad_pay;
    insert into public.subscriptions (user_id, plan_id, payment_id, status, starts_at, ends_at)
      values (ad_end, p, ad_pay, 'active', now() - interval '40 days', now() - interval '3 days');
    insert into public.payments (user_id, plan_id, razorpay_order_id, razorpay_payment_id, amount_paise, status, paid_at)
      values (ad_can, p, 'order_ad_can_' || ad_tag, 'pay_ad_can_' || ad_tag, 100, 'paid', now() - interval '1 day') returning id into ad_pay;
    insert into public.subscriptions (user_id, plan_id, payment_id, status, starts_at, ends_at)
      values (ad_can, p, ad_pay, 'cancelled', now() - interval '1 day', now() + interval '30 days');
    insert into public.payments (user_id, plan_id, razorpay_order_id, razorpay_payment_id, amount_paise, status, paid_at)
      values (ad_fut, p, 'order_ad_fut_' || ad_tag, 'pay_ad_fut_' || ad_tag, 100, 'paid', now()) returning id into ad_pay;
    insert into public.subscriptions (user_id, plan_id, payment_id, status, starts_at, ends_at)
      values (ad_fut, p, ad_pay, 'active', now() + interval '2 days', now() + interval '32 days');

    -- What a search for a wildcard character must find: only people who really have one.
    select count(*) into ad_pct from public.profiles p join auth.users u on u.id = p.id
      where p.role = 'student' and (strpos(lower(p.full_name), '%') > 0 or strpos(lower(u.email::text), '%') > 0 or strpos(coalesce(p.mobile, ''), '%') > 0);
    select count(*) into ad_und from public.profiles p join auth.users u on u.id = p.id
      where p.role = 'student' and (strpos(lower(p.full_name), '_') > 0 or strpos(lower(u.email::text), '_') > 0 or strpos(coalesce(p.mobile, ''), '_') > 0);

    -- Closed to users: the grants, and a call as a signed-in student, an admin and a visitor.
    foreach ad_state in array array[
      'public.admin_list_students(text, integer, integer, text, text, text)',
      'public.admin_students_matching(text, text, text, text)',
      'public.admin_validate_student_filters(text, text, text, text)',
      'public.admin_export_students(uuid, text, text, text, text)',
      'public.admin_list_subscriptions(text, integer, integer)',
      'public.admin_set_mobile(uuid, text)'] loop
      if has_function_privilege('authenticated', ad_state, 'execute')
         or has_function_privilege('anon', ad_state, 'execute') then
        raise exception 'FAIL: % is executable by signed-in or anonymous users', ad_state;
      end if;
      if not has_function_privilege('service_role', ad_state, 'execute') then
        raise exception 'FAIL: service_role cannot execute %', ad_state;
      end if;
    end loop;
    n := n + 6;
    foreach ad_state in array array['student', 'admin', 'visitor'] loop
      if ad_state = 'student' then
        perform set_config('request.jwt.claims', json_build_object('sub', ad_act::text, 'role', 'authenticated')::text, true);
        set local role authenticated;
      elsif ad_state = 'admin' then
        perform set_config('request.jwt.claims', json_build_object('sub', adm::text, 'role', 'authenticated')::text, true);
        set local role authenticated;
      else
        perform set_config('request.jwt.claims', '{"role":"anon"}', true);
        set local role anon;
      end if;
      ok := false;
      begin
        perform public.admin_list_students(null, 5, 0);
      exception when insufficient_privilege then ok := true;
      end;
      if not ok then reset role; raise exception 'FAIL: a % can list students', ad_state; end if;
      ok := false;
      begin
        perform public.admin_list_subscriptions('all', 5, 0);
      exception when insufficient_privilege then ok := true;
      end;
      if not ok then reset role; raise exception 'FAIL: a % can list subscriptions', ad_state; end if;
      ok := false;
      begin
        perform public.admin_set_mobile(ad_non, null);
      exception when insufficient_privilege then ok := true;
      end;
      reset role;
      if not ok then raise exception 'FAIL: a % can change a mobile number', ad_state; end if;
    end loop;
    n := n + 3;

    perform set_config('request.jwt.claims', '{"role":"service_role"}', true);
    set local role service_role;

    -- The students of this fixture, found by their tag: five (the admin is not a student),
    -- newest first, each in the right state with an email and a mobile number.
    ad_r := public.admin_list_students(ad_tag, 25, 0);
    if (ad_r->>'total')::int <> 5 or jsonb_array_length(ad_r->'rows') <> 5 then
      raise exception 'FAIL: the search for the fixture tag gave total % and % rows, expected 5', ad_r->>'total', jsonb_array_length(ad_r->'rows');
    end if;
    select array_agg((el->>'id')::uuid order by ord) into ad_ids from jsonb_array_elements(ad_r->'rows') with ordinality t(el, ord);
    if ad_ids <> ad_order then raise exception 'FAIL: the students are not newest first'; end if;
    -- Exactly these fields and no more (migration 19 added the college, city, home state, referral code and
    -- plan name): the email is the only thing taken from auth.users.
    if (select array_agg(k order by k) from jsonb_object_keys(ad_r->'rows'->0) k)
       is distinct from array['city', 'college_name', 'email', 'ends_at', 'full_name', 'home_state', 'id', 'joined', 'mobile', 'plan_name', 'referral_code_used', 'state'] then
      raise exception 'FAIL: a student row has other fields than expected: %', ad_r->'rows'->0;
    end if;
    n := n + 1;
    if exists (select 1 from jsonb_array_elements(ad_r->'rows') el where (el->>'id')::uuid = ad_adm) then
      raise exception 'FAIL: an admin is listed among the students';
    end if;
    n := n + 3;
    for i in 1..5 loop
      ad_row := ad_r->'rows'->(i - 1);
      if ad_row->>'state' <> (array['none', 'ended', 'ended', 'ended', 'active'])[i] then
        raise exception 'FAIL: student % is in state %, expected %', i, ad_row->>'state', (array['none', 'ended', 'ended', 'ended', 'active'])[i];
      end if;
      if ad_row->>'email' not like 'rls-ad-' || ad_tag || '-%@example.test' or ad_row->>'mobile' is null or ad_row->>'full_name' is null or (ad_row->>'joined') is null then
        raise exception 'FAIL: student % is missing a field: %', i, ad_row;
      end if;
    end loop;
    n := n + 5;
    -- The end date shown: the active plan's own end, the last end for the others, null for none.
    if (ad_r->'rows'->4->>'ends_at')::timestamptz <> (select max(ends_at) from public.subscriptions where user_id = ad_act and starts_at <= now() and ends_at > now())
       or (ad_r->'rows'->3->>'ends_at')::timestamptz <> (select max(ends_at) from public.subscriptions where user_id = ad_end)
       or (ad_r->'rows'->2->>'ends_at')::timestamptz <> (select max(ends_at) from public.subscriptions where user_id = ad_can)
       or (ad_r->'rows'->1->>'ends_at')::timestamptz <> (select max(ends_at) from public.subscriptions where user_id = ad_fut)
       or ad_r->'rows'->0->'ends_at' <> 'null'::jsonb then
      raise exception 'FAIL: the end dates of the students are wrong: %', ad_r->'rows';
    end if;
    n := n + 1;

    -- Paging: pages of 2 give 2, 2 and 1 rows of the same five, and a page past the end is
    -- empty with the same total.
    ad_ids := array[]::uuid[];
    for i in 0..2 loop
      ad_r2 := public.admin_list_students(ad_tag, 2, i * 2);
      ad_expect := case when i = 2 then 1 else 2 end;
      if (ad_r2->>'total')::int <> 5 or jsonb_array_length(ad_r2->'rows') <> ad_expect then
        raise exception 'FAIL: page % has % rows of total %', i, jsonb_array_length(ad_r2->'rows'), ad_r2->>'total';
      end if;
      ad_ids := ad_ids || (select array_agg((el->>'id')::uuid order by ord) from jsonb_array_elements(ad_r2->'rows') with ordinality t(el, ord));
    end loop;
    if ad_ids <> ad_order then raise exception 'FAIL: the pages do not add up to the same list in the same order'; end if;
    ad_r2 := public.admin_list_students(ad_tag, 2, 10);
    if (ad_r2->>'total')::int <> 5 or jsonb_array_length(ad_r2->'rows') <> 0 then
      raise exception 'FAIL: a page past the end is not empty with the total';
    end if;
    n := n + 3;

    -- Search: by name (case-insensitive), by email, by mobile however typed; no search and a
    -- blank search list everyone; a wildcard is a plain character.
    if (public.admin_list_students('zED ' || upper(ad_tag) || ' active', 25, 0)->>'total')::int <> 1
       or (public.admin_list_students('rls-ad-' || ad_tag || '-3@', 25, 0)->>'total')::int <> 1
       or (public.admin_list_students('9330000103', 25, 0)->>'total')::int <> 1
       or (public.admin_list_students('93300 00103', 25, 0)->>'total')::int <> 1
       or (public.admin_list_students('+91 93300-00103', 25, 0)->>'total')::int <> 1 then
      raise exception 'FAIL: a search by name, email or mobile did not find exactly its student';
    end if;
    n := n + 5;
    select count(*) into ad_base from public.profiles where role = 'student';
    if (public.admin_list_students(null, 1, 0)->>'total')::bigint <> ad_base
       or (public.admin_list_students('', 1, 0)->>'total')::bigint <> ad_base
       or (public.admin_list_students('   ', 1, 0)->>'total')::bigint <> ad_base then
      raise exception 'FAIL: no search, an empty one and a blank one do not list every student (%)', ad_base;
    end if;
    n := n + 1;
    if (public.admin_list_students('%', 1, 0)->>'total')::bigint <> ad_pct
       or (public.admin_list_students('_', 1, 0)->>'total')::bigint <> ad_und then
      raise exception 'FAIL: % or _ in a search is treated as a wildcard', '%';
    end if;
    n := n + 1;

    -- Bad arguments are refused with 22023 and return nothing.
    foreach ad_state in array array['limit 0', 'limit 101', 'limit null', 'offset -1', 'search 201'] loop
      ok := false;
      sqlstate_seen := null;
      begin
        if ad_state = 'limit 0' then perform public.admin_list_students(null, 0, 0);
        elsif ad_state = 'limit 101' then perform public.admin_list_students(null, 101, 0);
        elsif ad_state = 'limit null' then perform public.admin_list_students(null, null, 0);
        elsif ad_state = 'offset -1' then perform public.admin_list_students(null, 5, -1);
        else perform public.admin_list_students(repeat('x', 201), 5, 0);
        end if;
      exception when others then ok := true; sqlstate_seen := sqlstate;
      end;
      if not ok or sqlstate_seen <> '22023' then
        raise exception 'FAIL: admin_list_students (%) gave SQLSTATE %, expected 22023', ad_state, sqlstate_seen;
      end if;
    end loop;
    n := n + 5;

    -- Subscriptions: the totals are what a direct query counts, for each filter.
    select count(*) into ad_base from public.subscriptions;
    select count(*) into ad_total from public.subscriptions where status = 'active' and starts_at <= now() and ends_at > now();
    if (public.admin_list_subscriptions('all', 1, 0)->>'total')::bigint <> ad_base
       or (public.admin_list_subscriptions('active', 1, 0)->>'total')::bigint <> ad_total
       or (public.admin_list_subscriptions('ended', 1, 0)->>'total')::bigint <> ad_base - ad_total then
      raise exception 'FAIL: the subscription totals (all, active, ended) do not match a direct count (% / % active)', ad_base, ad_total;
    end if;
    n := n + 3;

    -- The fixture's rows: every page of the active list and of the ended list is read (the
    -- database may hold more than one page of plans), so nothing here depends on its size.
    ad_act_rows := '[]'::jsonb;
    ad_end_rows := '[]'::jsonb;
    for k in 0..((public.admin_list_subscriptions('active', 1, 0)->>'total')::int / 100) loop
      ad_act_rows := ad_act_rows || (public.admin_list_subscriptions('active', 100, k * 100)->'rows');
    end loop;
    for k in 0..((public.admin_list_subscriptions('ended', 1, 0)->>'total')::int / 100) loop
      ad_end_rows := ad_end_rows || (public.admin_list_subscriptions('ended', 100, k * 100)->'rows');
    end loop;
    if jsonb_array_length(ad_act_rows) <> (public.admin_list_subscriptions('active', 1, 0)->>'total')::int
       or jsonb_array_length(ad_end_rows) <> (public.admin_list_subscriptions('ended', 1, 0)->>'total')::int then
      raise exception 'FAIL: the pages of the active or ended list do not add up to their totals';
    end if;
    select el into ad_row from jsonb_array_elements(ad_act_rows) el where el->>'order_id' = 'order_ad_act_' || ad_tag;
    if ad_row is null or (ad_row->>'student_id')::uuid <> ad_act or ad_row->>'is_active' <> 'true' or ad_row->>'status' <> 'active'
       or ad_row->>'payment_id' <> 'pay_ad_act_' || ad_tag or ad_row->>'plan_name' <> 'RLS test plan'
       or ad_row->>'email' <> 'rls-ad-' || ad_tag || '-1@example.test' or ad_row->>'full_name' <> 'Zed ' || ad_tag || ' Active' then
      raise exception 'FAIL: the active fixture plan is wrong or missing from the active list: %', ad_row;
    end if;
    if (select array_agg(k order by k) from jsonb_object_keys(ad_row) k)
       is distinct from array['email', 'ends_at', 'full_name', 'id', 'is_active', 'order_id', 'payment_id', 'plan_name', 'starts_at', 'status', 'student_id'] then
      raise exception 'FAIL: a subscription row has other fields than expected: %', ad_row;
    end if;
    n := n + 3;
    -- The active list holds the one active plan of the fixture and none of the other four;
    -- the ended list holds those four (ended by date, cancelled in date, not started, and
    -- the old one of the active student) and each says it is not active.
    select count(*) into ad_n from jsonb_array_elements(ad_act_rows) el where el->>'order_id' like '%\_ad\_%' || ad_tag;
    select count(*) into ad_total from jsonb_array_elements(ad_end_rows) el where el->>'order_id' like '%\_ad\_%' || ad_tag and el->>'is_active' = 'false';
    if ad_n <> 1 then raise exception 'FAIL: the active list has % plans of the fixture, expected 1', ad_n; end if;
    if ad_total <> 4 then raise exception 'FAIL: the ended list has % plans of the fixture, expected 4', ad_total; end if;
    n := n + 2;
    if not exists (select 1 from jsonb_array_elements(ad_end_rows) el where el->>'order_id' = 'order_ad_can_' || ad_tag and el->>'status' = 'cancelled')
       or not exists (select 1 from jsonb_array_elements(ad_end_rows) el where el->>'order_id' = 'order_ad_fut_' || ad_tag and el->>'status' = 'active' and el->>'is_active' = 'false') then
      raise exception 'FAIL: a cancelled plan in date or one not started yet is not in the ended list';
    end if;
    n := n + 1;

    -- Order: latest end first, and the pages are consecutive slices of one list.
    ad_r  := public.admin_list_subscriptions('all', 3, 0);
    ad_r2 := public.admin_list_subscriptions('all', 3, 3);
    select array_agg((el->>'id')::uuid order by ord) into ad_ids from (
      select el, ord from jsonb_array_elements(ad_r->'rows') with ordinality t(el, ord)
      union all
      select el, ord + 3 from jsonb_array_elements(ad_r2->'rows') with ordinality t(el, ord)
    ) x;
    if ad_ids is distinct from (
      select array_agg(id order by ends_at desc, id) from (
        select s.id, s.ends_at from public.subscriptions s order by s.ends_at desc, s.id limit 6) y
    ) then
      raise exception 'FAIL: the subscription pages are not consecutive slices of the list ordered by latest end';
    end if;
    n := n + 1;
    -- Bad arguments.
    foreach ad_state in array array['filter expired', 'filter null', 'limit 0', 'limit 101', 'offset -1'] loop
      ok := false;
      sqlstate_seen := null;
      begin
        if ad_state = 'filter expired' then perform public.admin_list_subscriptions('expired', 5, 0);
        elsif ad_state = 'filter null' then perform public.admin_list_subscriptions(null, 5, 0);
        elsif ad_state = 'limit 0' then perform public.admin_list_subscriptions('all', 0, 0);
        elsif ad_state = 'limit 101' then perform public.admin_list_subscriptions('all', 101, 0);
        else perform public.admin_list_subscriptions('all', 5, -1);
        end if;
      exception when others then ok := true; sqlstate_seen := sqlstate;
      end;
      if not ok or sqlstate_seen <> '22023' then
        raise exception 'FAIL: admin_list_subscriptions (%) gave SQLSTATE %, expected 22023', ad_state, sqlstate_seen;
      end if;
    end loop;
    n := n + 5;

    -- The mobile change: a new number, then released; only that student's mobile changes.
    ad_r := public.admin_set_mobile(ad_act, '+919330000199');
    if ad_r->>'result' <> 'updated'
       or (select mobile from public.profiles where id = ad_act) <> '+919330000199'
       or (select full_name from public.profiles where id = ad_act) <> 'Zed ' || ad_tag || ' Active'
       or (select mobile from public.profiles where id = ad_end) <> '+919330000102' then
      raise exception 'FAIL: changing a mobile number gave % or changed something else', ad_r;
    end if;
    ad_r := public.admin_set_mobile(ad_act, null);
    if ad_r->>'result' <> 'released' or (select mobile from public.profiles where id = ad_act) is not null then
      raise exception 'FAIL: releasing a mobile number gave %', ad_r;
    end if;
    n := n + 2;
    -- A released number can be taken by another student at once; a number another account
    -- holds is refused (23505), a malformed one is refused (23514), and nothing changes.
    perform public.admin_set_mobile(ad_end, null);
    perform public.admin_set_mobile(ad_non, '+919330000102');
    if (select mobile from public.profiles where id = ad_non) <> '+919330000102' then
      raise exception 'FAIL: a released number could not be given to another student';
    end if;
    n := n + 1;
    foreach ad_state in array array['taken', 'short', 'prefix', 'letters'] loop
      ok := false;
      sqlstate_seen := null;
      begin
        if ad_state = 'taken' then perform public.admin_set_mobile(ad_fut, '+919330000102');
        elsif ad_state = 'short' then perform public.admin_set_mobile(ad_fut, '12345');
        elsif ad_state = 'prefix' then perform public.admin_set_mobile(ad_fut, '+915330000199');
        else perform public.admin_set_mobile(ad_fut, '+91abcdefghij');
        end if;
      exception when others then ok := true; sqlstate_seen := sqlstate;
      end;
      if not ok or sqlstate_seen is distinct from (case when ad_state = 'taken' then '23505' else '23514' end)::text then
        raise exception 'FAIL: admin_set_mobile (%) gave SQLSTATE %', ad_state, sqlstate_seen;
      end if;
    end loop;
    if (select mobile from public.profiles where id = ad_fut) <> '+919330000104' then
      raise exception 'FAIL: a refused change altered the mobile number';
    end if;
    n := n + 5;
    -- Only a student's row: an admin's, and an id nobody has, are P0002 and untouched.
    foreach ad_state in array array['admin', 'nobody'] loop
      ok := false;
      sqlstate_seen := null;
      begin
        perform public.admin_set_mobile(case ad_state when 'admin' then ad_adm else gen_random_uuid() end, null);
      exception when others then ok := true; sqlstate_seen := sqlstate;
      end;
      if not ok or sqlstate_seen <> 'P0002' then
        raise exception 'FAIL: admin_set_mobile for % gave SQLSTATE %, expected P0002', ad_state, sqlstate_seen;
      end if;
    end loop;
    if (select mobile from public.profiles where id = ad_adm) <> '+919330000106' then
      raise exception 'FAIL: the mobile number of an admin was changed through admin_set_mobile';
    end if;
    n := n + 3;

    reset role;
  end;

  -- ===== The admin dashboard figures (migration 15) =====
  -- The figures are measured before and after known fixtures, so the change must be exact
  -- whatever else the database holds, and every figure is compared with a direct query
  -- written another way (AC-ADM-07). Fixtures: four students and a plan held by the admin
  -- (which must not be counted as a student's); s1 renews (two overlapping plans, two paid
  -- payments), s2 has an ended plan and a refunded payment, s3 a created and a failed
  -- payment, s4 nothing. One test with two handed-in attempts, one that timed out and one
  -- still running; a test nobody took; a finished practice session; and two tests that
  -- report their own counts (one attempt missing a single question of 2000, one with everything right; migration 24).
  declare
    dh_tag text := replace(gen_random_uuid()::text, '-', '');
    dh_s1 uuid := gen_random_uuid();
    dh_s2 uuid := gen_random_uuid();
    dh_s3 uuid := gen_random_uuid();
    dh_s4 uuid := gen_random_uuid();
    dh_t1 uuid := gen_random_uuid();
    dh_t2 uuid := gen_random_uuid();
    dh_t3 uuid := gen_random_uuid();       -- one attempt that missed 1 of 2000 (its averages are its own counts)
    dh_t4 uuid := gen_random_uuid();       -- one perfect attempt: 100
    dh_q uuid[] := array[gen_random_uuid(), gen_random_uuid(), gen_random_uuid()];
    dh_a uuid;
    dh_pay uuid;
    dh_before jsonb;
    dh_after jsonb;
    dh_row jsonb;
    dh_n bigint;
    dh_state text;
    dh_k text;
    dh_expect bigint;
  begin
    -- Closed to users: the grant, and a call as a signed-in student, an admin and a visitor.
    if has_function_privilege('authenticated', 'public.admin_dashboard_stats()', 'execute')
       or has_function_privilege('anon', 'public.admin_dashboard_stats()', 'execute') then
      raise exception 'FAIL: admin_dashboard_stats is executable by signed-in or anonymous users';
    end if;
    if not has_function_privilege('service_role', 'public.admin_dashboard_stats()', 'execute') then
      raise exception 'FAIL: service_role cannot execute admin_dashboard_stats';
    end if;
    n := n + 2;
    foreach dh_state in array array['student', 'admin', 'visitor'] loop
      if dh_state = 'student' then
        perform set_config('request.jwt.claims', json_build_object('sub', a::text, 'role', 'authenticated')::text, true);
        set local role authenticated;
      elsif dh_state = 'admin' then
        perform set_config('request.jwt.claims', json_build_object('sub', adm::text, 'role', 'authenticated')::text, true);
        set local role authenticated;
      else
        perform set_config('request.jwt.claims', '{"role":"anon"}', true);
        set local role anon;
      end if;
      ok := false;
      begin
        perform public.admin_dashboard_stats();
      exception when insufficient_privilege then ok := true;
      end;
      reset role;
      if not ok then raise exception 'FAIL: a % can read the admin dashboard figures', dh_state; end if;
    end loop;
    n := n + 3;

    -- The figures before the fixtures.
    perform set_config('request.jwt.claims', '{"role":"service_role"}', true);
    set local role service_role;
    dh_before := public.admin_dashboard_stats();
    reset role;

    -- Fixtures.
    insert into auth.users (id, email, raw_user_meta_data) values
      (dh_s1, 'rls-dh1-' || dh_tag || '@example.test', jsonb_build_object('full_name', 'Dash S1', 'mobile', '+919400000011')),
      (dh_s2, 'rls-dh2-' || dh_tag || '@example.test', jsonb_build_object('full_name', 'Dash S2', 'mobile', '+919400000012')),
      (dh_s3, 'rls-dh3-' || dh_tag || '@example.test', jsonb_build_object('full_name', 'Dash S3', 'mobile', '+919400000013')),
      (dh_s4, 'rls-dh4-' || dh_tag || '@example.test', jsonb_build_object('full_name', 'Dash S4', 'mobile', '+919400000014'));
    -- s1 renews: two paid payments (500 each) and two plans running at once.
    insert into public.payments (user_id, plan_id, razorpay_order_id, razorpay_payment_id, amount_paise, status, paid_at)
      values (dh_s1, p, 'order_dh_1a_' || dh_tag, 'pay_dh_1a_' || dh_tag, 500, 'paid', now()) returning id into dh_pay;
    insert into public.subscriptions (user_id, plan_id, payment_id, status, starts_at, ends_at)
      values (dh_s1, p, dh_pay, 'active', now() - interval '1 day', now() + interval '20 days');
    insert into public.payments (user_id, plan_id, razorpay_order_id, razorpay_payment_id, amount_paise, status, paid_at)
      values (dh_s1, p, 'order_dh_1b_' || dh_tag, 'pay_dh_1b_' || dh_tag, 500, 'paid', now()) returning id into dh_pay;
    insert into public.subscriptions (user_id, plan_id, payment_id, status, starts_at, ends_at)
      values (dh_s1, p, dh_pay, 'active', now() - interval '1 day', now() + interval '50 days');
    -- s2: a paid payment (1200) whose plan ended, and a refunded one (700): not revenue.
    insert into public.payments (user_id, plan_id, razorpay_order_id, razorpay_payment_id, amount_paise, status, paid_at)
      values (dh_s2, p, 'order_dh_2a_' || dh_tag, 'pay_dh_2a_' || dh_tag, 1200, 'paid', now() - interval '40 days') returning id into dh_pay;
    insert into public.subscriptions (user_id, plan_id, payment_id, status, starts_at, ends_at)
      values (dh_s2, p, dh_pay, 'active', now() - interval '40 days', now() - interval '3 days');
    insert into public.payments (user_id, plan_id, razorpay_order_id, amount_paise, status)
      values (dh_s2, p, 'order_dh_2b_' || dh_tag, 700, 'refunded');
    -- s3: a created and a failed payment: neither is revenue, neither makes a paid user.
    insert into public.payments (user_id, plan_id, razorpay_order_id, amount_paise, status) values
      (dh_s3, p, 'order_dh_3a_' || dh_tag, 300, 'created'),
      (dh_s3, p, 'order_dh_3b_' || dh_tag, 400, 'failed');

    -- The admin holds an active plan (their payment is only created, so it is no revenue):
    -- neither a paid user nor an active student, because neither is a student.
    insert into public.payments (user_id, plan_id, razorpay_order_id, amount_paise, status)
      values (adm, p, 'order_dh_adm_' || dh_tag, 100, 'created') returning id into dh_pay;
    insert into public.subscriptions (user_id, plan_id, payment_id, status, starts_at, ends_at)
      values (adm, p, dh_pay, 'active', now() - interval '1 day', now() + interval '20 days');
    insert into public.payments (user_id, plan_id, razorpay_order_id, razorpay_payment_id, amount_paise, status, paid_at)
      values (adm, p, 'order_dh_adm2_' || dh_tag, 'pay_dh_adm2_' || dh_tag, 100, 'paid', now()) returning id into dh_pay;

    -- Questions and tests.
    insert into public.questions (id, subject_id, chapter_id, stem, options, difficulty, status)
      select qid, s, c, 'Dash question ' || i, '[{"key":"A","text":"x"},{"key":"B","text":"y"}]', 'easy', 'published'
      from unnest(dh_q) with ordinality t(qid, i);
    insert into public.tests (id, title, test_type, subject_id, duration_minutes, question_count, is_published) values
      (dh_t1, 'Dash test ' || dh_tag, 'subject', s, 10, 3, true),
      (dh_t2, 'Dash untaken ' || dh_tag, 'subject', s, 10, 3, false),
      (dh_t3, 'Dash almost ' || dh_tag, 'subject', s, 10, 3, true),
      (dh_t4, 'Dash perfect ' || dh_tag, 'subject', s, 10, 3, true);
    -- One attempt each (no answers needed: only the stored counts are averaged).
    insert into public.attempts (user_id, mode, test_id, status, total_questions, correct_count, incorrect_count, skipped_count, started_at, deadline_at, submitted_at) values
      (dh_s4, 'test', dh_t3, 'submitted', 2000, 1999, 1, 0, now() - interval '3 hours', now() - interval '2 hours', now() - interval '170 minutes'),
      (dh_s2, 'test', dh_t4, 'submitted', 3, 3, 0, 0, now() - interval '3 hours', now() - interval '2 hours', now() - interval '170 minutes');

    -- a1 (s1): handed in, 2 of 3 right, 1 wrong; took 600 seconds.
    insert into public.attempts (user_id, mode, test_id, status, total_questions, correct_count, incorrect_count, skipped_count, started_at, deadline_at, submitted_at)
      values (dh_s1, 'test', dh_t1, 'submitted', 3, 2, 1, 0, now() - interval '40 minutes', now() - interval '30 minutes', now() - interval '30 minutes') returning id into dh_a;
    insert into public.attempt_questions (attempt_id, question_id, position, selected_option, is_correct) values
      (dh_a, dh_q[1], 1, 'A', true), (dh_a, dh_q[2], 2, 'A', true), (dh_a, dh_q[3], 3, 'B', false);
    -- a2 (s2): handed in, 1 right, 1 wrong, 1 skipped; took 180 seconds.
    insert into public.attempts (user_id, mode, test_id, status, total_questions, correct_count, incorrect_count, skipped_count, started_at, deadline_at, submitted_at)
      values (dh_s2, 'test', dh_t1, 'submitted', 3, 1, 1, 1, now() - interval '20 minutes', now() - interval '10 minutes', now() - interval '17 minutes') returning id into dh_a;
    insert into public.attempt_questions (attempt_id, question_id, position, selected_option, is_correct) values
      (dh_a, dh_q[1], 1, 'A', true), (dh_a, dh_q[2], 2, 'B', false), (dh_a, dh_q[3], 3, null, null);
    -- a3 (s3): timed out, 0 right, 2 wrong, 1 skipped.
    insert into public.attempts (user_id, mode, test_id, status, total_questions, correct_count, incorrect_count, skipped_count, started_at, deadline_at, submitted_at)
      values (dh_s3, 'test', dh_t1, 'expired', 3, 0, 2, 1, now() - interval '2 hours', now() - interval '110 minutes', now() - interval '110 minutes') returning id into dh_a;
    insert into public.attempt_questions (attempt_id, question_id, position, selected_option, is_correct) values
      (dh_a, dh_q[1], 1, 'B', false), (dh_a, dh_q[2], 2, 'B', false), (dh_a, dh_q[3], 3, null, null);
    -- a4 (s4): still running with two answers: counted nowhere.
    insert into public.attempts (user_id, mode, test_id, status, total_questions, started_at, deadline_at)
      values (dh_s4, 'test', dh_t1, 'in_progress', 3, now() - interval '1 minute', now() + interval '9 minutes') returning id into dh_a;
    insert into public.attempt_questions (attempt_id, question_id, position, selected_option, is_correct) values
      (dh_a, dh_q[1], 1, 'A', null), (dh_a, dh_q[2], 2, 'A', null);
    -- A finished practice session of s1: two answers, one right: counts as attempted, not as a test.
    insert into public.attempts (user_id, mode, status, total_questions, correct_count, incorrect_count, skipped_count, submitted_at)
      values (dh_s1, 'practice', 'submitted', 2, 1, 1, 0, now()) returning id into dh_a;
    insert into public.attempt_questions (attempt_id, question_id, position, selected_option, is_correct) values
      (dh_a, dh_q[1], 1, 'A', true), (dh_a, dh_q[2], 2, 'B', false);

    perform set_config('request.jwt.claims', '{"role":"service_role"}', true);
    set local role service_role;
    dh_after := public.admin_dashboard_stats();
    reset role;

    -- The change is exactly what the fixtures hold: 4 students; 2 paid users (s1, s2; the
    -- created and failed payments of s3 do not make one); 1 active student (s1, who has two
    -- plans running; s2's ended; the admin's plan is not a student's); revenue 500 + 500 +
    -- 1200 + 100 (the admin's paid payment is money received; the refunded 700, the created
    -- 300 and 100 and the failed 400 are not); 9 answered questions in finished attempts (3 + 2 + 2
    -- + 2; the running attempt's two do not count), 4 right and 5 wrong.
    foreach dh_k in array array['registered_students', 'paid_students', 'active_students', 'revenue_paise', 'questions_attempted', 'correct', 'incorrect'] loop
      dh_n := (dh_after->>dh_k)::bigint - (dh_before->>dh_k)::bigint;
      dh_expect := case dh_k when 'registered_students' then 4 when 'paid_students' then 2 when 'active_students' then 1
                             when 'revenue_paise' then 2300 when 'questions_attempted' then 9 when 'correct' then 4 else 5 end;
      if dh_n <> dh_expect then
        raise exception 'FAIL: % changed by %, expected % for the fixtures', dh_k, dh_n, dh_expect;
      end if;
    end loop;
    n := n + 7;

    -- Every figure equals a direct query written another way (AC-ADM-07).
    if (dh_after->>'registered_students')::bigint <> (select count(*) from public.profiles pr where pr.role::text = 'student')
       or (dh_after->>'paid_students')::bigint <> (select count(*) from (select pay.user_id from public.payments pay join public.profiles pr on pr.id = pay.user_id where pay.status = 'paid' and pr.role::text = 'student' group by pay.user_id) g)
       or (dh_after->>'active_students')::bigint <> (select count(*) from public.profiles pr where pr.role::text = 'student' and public.has_active_subscription(pr.id))
       or (dh_after->>'revenue_paise')::bigint <> (select coalesce(sum(pay.amount_paise), 0) from public.payments pay where pay.status::text = 'paid')
       or (dh_after->>'questions_attempted')::bigint <> (select count(*) from public.attempt_questions aq where aq.selected_option is not null and exists (select 1 from public.attempts at where at.id = aq.attempt_id and at.status::text in ('submitted', 'expired')))
       or (dh_after->>'correct')::bigint <> (select count(*) from public.attempt_questions aq where aq.is_correct and exists (select 1 from public.attempts at where at.id = aq.attempt_id and at.status::text in ('submitted', 'expired')))
       or (dh_after->>'incorrect')::bigint <> (select count(*) from public.attempt_questions aq where aq.is_correct = false and exists (select 1 from public.attempts at where at.id = aq.attempt_id and at.status::text in ('submitted', 'expired'))) then
      raise exception 'FAIL: a dashboard figure does not match a direct query: %', dh_after - 'tests';
    end if;
    n := n + 1;

    -- The test with attempts: 3 finished (the running one is not), 1 timed out, the means
    -- the marking rule needs (migration 24, DEC-80): 1 correct (2, 1 and 0), 1.3333
    -- incorrect (1, 1 and 2) and 3 questions; and 390 seconds (600 and 180 of the two
    -- handed in).
    select el into dh_row from jsonb_array_elements(dh_after->'tests') el where (el->>'id')::uuid = dh_t1;
    if dh_row is null or (dh_row->>'attempts')::int <> 3 or (dh_row->>'timed_out')::int <> 1
       or (dh_row->>'avg_correct')::numeric <> 1 or (dh_row->>'avg_incorrect')::numeric <> 1.3333
       or (dh_row->>'avg_questions')::numeric <> 3 or (dh_row->>'avg_seconds')::numeric <> 390
       or dh_row->>'title' <> 'Dash test ' || dh_tag or (dh_row->>'is_published')::boolean is not true then
      raise exception 'FAIL: the figures of the test with attempts are %', dh_row;
    end if;
    n := n + 1;
    -- The test nobody took has no averages, and is listed after the one that was taken.
    select el into dh_row from jsonb_array_elements(dh_after->'tests') el where (el->>'id')::uuid = dh_t2;
    if dh_row is null or (dh_row->>'attempts')::int <> 0 or (dh_row->>'timed_out')::int <> 0
       or dh_row->'avg_correct' <> 'null'::jsonb or dh_row->'avg_incorrect' <> 'null'::jsonb
       or dh_row->'avg_questions' <> 'null'::jsonb or dh_row->'avg_seconds' <> 'null'::jsonb
       or (dh_row->>'is_published')::boolean is not false then
      raise exception 'FAIL: the figures of the untaken test are %', dh_row;
    end if;
    if (select ord from jsonb_array_elements(dh_after->'tests') with ordinality t(el, ord) where (el->>'id')::uuid = dh_t1)
       >= (select ord from jsonb_array_elements(dh_after->'tests') with ordinality t(el, ord) where (el->>'id')::uuid = dh_t2) then
      raise exception 'FAIL: the tests are not ordered by attempts, most first';
    end if;
    n := n + 2;
    -- The practice session is in "questions attempted" (the +9 above) and in no test's row:
    -- the tests' attempts grew by the five finished test attempts (three here, one each on
    -- the two cap tests), and not by the running one or the practice session.
    if (select coalesce(sum((el->>'attempts')::int), 0) from jsonb_array_elements(dh_after->'tests') el)
       <> (select coalesce(sum((el->>'attempts')::int), 0) from jsonb_array_elements(dh_before->'tests') el) + 5 then
      raise exception 'FAIL: the attempts per test changed by something other than the five finished test attempts';
    end if;
    n := n + 1;
    -- One attempt each: the averages are that attempt's own counts, and each of the three
    -- comes from its own column (1999 right, 1 wrong of 2000; 3 right, 0 wrong of 3).
    if (select array[(el->>'avg_correct')::numeric, (el->>'avg_incorrect')::numeric, (el->>'avg_questions')::numeric] from jsonb_array_elements(dh_after->'tests') el where (el->>'id')::uuid = dh_t3)
         is distinct from array[1999, 1, 2000]::numeric[]
       or (select array[(el->>'avg_correct')::numeric, (el->>'avg_incorrect')::numeric, (el->>'avg_questions')::numeric] from jsonb_array_elements(dh_after->'tests') el where (el->>'id')::uuid = dh_t4)
         is distinct from array[3, 0, 3]::numeric[] then
      raise exception 'FAIL: the average counts of the one-attempt tests are wrong (1999, 1, 2000 and 3, 0, 3 expected)';
    end if;
    n := n + 1;
    -- Exactly these fields, no more.
    if (select array_agg(k order by k) from jsonb_object_keys(dh_after) k)
       is distinct from array['active_students', 'correct', 'incorrect', 'paid_students', 'questions_attempted', 'registered_students', 'revenue_paise', 'tests']
       or (select array_agg(k order by k) from jsonb_object_keys(dh_row) k)
       is distinct from array['attempts', 'avg_correct', 'avg_incorrect', 'avg_questions', 'avg_seconds', 'id', 'is_published', 'timed_out', 'title'] then
      raise exception 'FAIL: the dashboard has other fields than expected';
    end if;
    n := n + 1;
  end;

  -- ===== One purchase per plan (migration 18, DEC-74) =====
  declare
    op1 uuid := gen_random_uuid();  -- the person who buys first (a Gmail address with dots)
    op2 uuid := gen_random_uuid();  -- the same person: the same mailbox spelled another way
    op3 uuid := gen_random_uuid();  -- a different person
    op4 uuid := gen_random_uuid();  -- outside Gmail: capitals, bought first
    op5 uuid := gen_random_uuid();  -- the same person as op4: a plus tag, other capitals
    op6 uuid := gen_random_uuid();  -- outside Gmail: a dot is a different mailbox
    op7 uuid := gen_random_uuid();  -- an account with no email at all
    pl_once uuid := gen_random_uuid();   -- a plan that can be bought once per person
    pl_free uuid := gen_random_uuid();   -- a plan that can be bought again
    op_sfx text := substr(md5(random()::text), 1, 8);
    op_r jsonb;
    op_row public.payments%rowtype;
    op_cnt bigint;
    op_def text;
    op_stmts text[];
  begin
    -- The pure rule.
    if public.normalised_email('A.B+c@Gmail.com') is distinct from 'ab@gmail.com'
       or public.normalised_email('a.b@googlemail.com') is distinct from 'ab@gmail.com'
       or public.normalised_email('  Spaces@Gmail.com ') is distinct from 'spaces@gmail.com' then
      raise exception 'FAIL: normalised_email does not reduce Gmail spellings to one mailbox';
    end if;
    if public.normalised_email('First.Last+x@Example.TEST') is distinct from 'first.last@example.test'
       or public.normalised_email('a.b@x.com') is not distinct from public.normalised_email('ab@x.com') then
      raise exception 'FAIL: normalised_email must drop a plus tag and capitals outside Gmail but keep a dot';
    end if;
    if public.normalised_email(null) is not null then
      raise exception 'FAIL: normalised_email of null should be null';
    end if;
    n := n + 3;

    -- Closed to users; open to service_role only.
    if has_function_privilege('authenticated', 'public.plan_bought_by_same_person(uuid, uuid)', 'execute')
       or has_function_privilege('anon', 'public.plan_bought_by_same_person(uuid, uuid)', 'execute')
       or has_function_privilege('authenticated', 'public.person_key(uuid)', 'execute')
       or has_function_privilege('anon', 'public.person_key(uuid)', 'execute')
       or has_function_privilege('authenticated', 'public.normalised_email(text)', 'execute')
       or has_function_privilege('anon', 'public.normalised_email(text)', 'execute') then
      raise exception 'FAIL: a one-purchase function is executable by signed-in or anonymous users';
    end if;
    if not (has_function_privilege('service_role', 'public.plan_bought_by_same_person(uuid, uuid)', 'execute')
            and has_function_privilege('service_role', 'public.person_key(uuid)', 'execute')
            and has_function_privilege('service_role', 'public.normalised_email(text)', 'execute')) then
      raise exception 'FAIL: service_role cannot execute a one-purchase function';
    end if;
    n := n + 2;

    insert into auth.users (id, email) values
      (op1, 'rls.once.person@gmail.com'),
      (op2, 'rlsonceperson+promo@googlemail.com'),
      (op3, 'rls.once.other@gmail.com'),
      (op4, 'Rls.Once@Example.TEST'),
      (op5, 'rls.once+tag@example.test'),
      (op6, 'rlsonce@example.test');
    insert into auth.users (id) values (op7);
    insert into public.plans (id, name, price_paise, duration_days, one_per_student) values
      (pl_once, 'RLS once plan', 100, 7, true),
      (pl_free, 'RLS renewable plan', 100, 7, false);
    insert into public.payments (user_id, plan_id, razorpay_order_id, amount_paise, status) values
      (op1, pl_once, 'order_op_1_' || op_sfx, 100, 'created'),
      (op1, pl_free, 'order_op_1f_a_' || op_sfx, 100, 'created'),
      (op1, pl_free, 'order_op_1f_b_' || op_sfx, 100, 'created'),
      (op2, pl_once, 'order_op_2_' || op_sfx, 100, 'created'),
      (op2, pl_once, 'order_op_2b_' || op_sfx, 100, 'created'),
      (op3, pl_once, 'order_op_3_' || op_sfx, 100, 'created'),
      (op4, pl_once, 'order_op_4_' || op_sfx, 100, 'created'),
      (op5, pl_once, 'order_op_5_' || op_sfx, 100, 'created'),
      (op6, pl_once, 'order_op_6_' || op_sfx, 100, 'created'),
      (op7, pl_once, 'order_op_7a_' || op_sfx, 100, 'created'),
      (op7, pl_once, 'order_op_7b_' || op_sfx, 100, 'created');

    -- A signed-in student, even for their own id, cannot call them.
    perform set_config('request.jwt.claims', json_build_object('sub', op1::text, 'role', 'authenticated')::text, true);
    set local role authenticated;
    op_stmts := array[
      'select public.plan_bought_by_same_person(' || quote_literal(op1::text) || '::uuid, ' || quote_literal(pl_once::text) || '::uuid)',
      'select public.person_key(' || quote_literal(op1::text) || '::uuid)',
      'select public.normalised_email(''a@b.c'')'
    ];
    foreach stmt in array op_stmts loop
      ok := false;
      begin
        execute stmt;
      exception when insufficient_privilege then ok := true;
      end;
      if not ok then raise exception 'FAIL: a student could call a one-purchase function (%)', stmt; end if;
      n := n + 1;
    end loop;
    reset role;

    -- Nobody has bought anything yet.
    if public.plan_bought_by_same_person(op1, pl_once) or public.plan_bought_by_same_person(op2, pl_once) then
      raise exception 'FAIL: a plan nobody has bought is reported as bought';
    end if;
    n := n + 1;

    -- The first purchase of a bought-once plan activates.
    op_r := public.activate_payment('order_op_1_' || op_sfx, 'pay_op_1_' || op_sfx);
    if op_r->>'result' <> 'activated' then
      raise exception 'FAIL: the first purchase of a bought-once plan did not activate (%)', op_r;
    end if;
    -- The same call again is a repeat of an activation, not a second purchase.
    op_r := public.activate_payment('order_op_1_' || op_sfx, 'pay_op_1_' || op_sfx);
    if op_r->>'result' <> 'already_active' then
      raise exception 'FAIL: repeating the first activation of a bought-once plan gave % instead of already_active', op_r;
    end if;
    n := n + 2;

    -- The same account, and the same mailbox spelled another way, have it; a different person does not;
    -- the same person does not have a plan they did not buy.
    if not public.plan_bought_by_same_person(op1, pl_once) then
      raise exception 'FAIL: the buyer is not reported as having the plan';
    end if;
    if not public.plan_bought_by_same_person(op2, pl_once) then
      raise exception 'FAIL: the same mailbox spelled another way (dots, a plus tag, googlemail.com) is not recognised';
    end if;
    if public.plan_bought_by_same_person(op3, pl_once) then
      raise exception 'FAIL: a different person is reported as having the plan';
    end if;
    if public.plan_bought_by_same_person(op1, pl_free) then
      raise exception 'FAIL: a plan the person did not buy is reported as bought';
    end if;
    n := n + 4;

    -- The second purchase by the same person: the money is recorded, no plan is made, and
    -- the answer is the same when it is asked again.
    op_r := public.activate_payment('order_op_2_' || op_sfx, 'pay_op_2_' || op_sfx);
    if op_r->>'result' <> 'duplicate_plan' then
      raise exception 'FAIL: a second purchase of a bought-once plan by the same person activated (%)', op_r;
    end if;
    select * into op_row from public.payments where razorpay_order_id = 'order_op_2_' || op_sfx;
    if op_row.status <> 'paid' or op_row.paid_at is null or op_row.razorpay_payment_id is distinct from 'pay_op_2_' || op_sfx then
      raise exception 'FAIL: the duplicate payment was not recorded as paid with its payment id';
    end if;
    select count(*) into op_cnt from public.subscriptions where user_id = op2;
    if op_cnt <> 0 then
      raise exception 'FAIL: the duplicate payment made a subscription';
    end if;
    op_r := public.activate_payment('order_op_2_' || op_sfx, 'pay_op_2_' || op_sfx);
    if op_r->>'result' <> 'duplicate_plan' then
      raise exception 'FAIL: repeating a duplicate payment gave % instead of duplicate_plan', op_r;
    end if;
    select count(*) into op_cnt from public.subscriptions where user_id = op2;
    if op_cnt <> 0 then
      raise exception 'FAIL: repeating the duplicate payment made a subscription';
    end if;
    n := n + 5;

    -- Controls: a plan that is not bought-once can be bought again (a renewal), and a
    -- different person can buy the bought-once plan.
    op_r := public.activate_payment('order_op_1f_a_' || op_sfx, 'pay_op_1f_a_' || op_sfx);
    if op_r->>'result' <> 'activated' then raise exception 'FAIL: a renewable plan was refused (%)', op_r; end if;
    op_r := public.activate_payment('order_op_1f_b_' || op_sfx, 'pay_op_1f_b_' || op_sfx);
    if op_r->>'result' <> 'activated' then raise exception 'FAIL: a renewable plan could not be bought a second time (%)', op_r; end if;
    select count(*) into op_cnt from public.subscriptions where user_id = op1 and plan_id = pl_free;
    if op_cnt <> 2 then raise exception 'FAIL: the two purchases of a renewable plan made % subscriptions', op_cnt; end if;
    op_r := public.activate_payment('order_op_3_' || op_sfx, 'pay_op_3_' || op_sfx);
    if op_r->>'result' <> 'activated' then raise exception 'FAIL: a different person could not buy the bought-once plan (%)', op_r; end if;
    set local role service_role;
    ok := false;
    begin
      ok := public.plan_bought_by_same_person(op3, pl_once);
    exception when others then ok := false;
    end;
    reset role;
    if not ok then raise exception 'FAIL: service_role could not ask whether a person has a plan'; end if;
    n := n + 5;

    -- Outside Gmail: capitals and a plus tag are the same person; a dot is not.
    op_r := public.activate_payment('order_op_4_' || op_sfx, 'pay_op_4_' || op_sfx);
    if op_r->>'result' <> 'activated' then raise exception 'FAIL: the first non-Gmail purchase did not activate (%)', op_r; end if;
    op_r := public.activate_payment('order_op_5_' || op_sfx, 'pay_op_5_' || op_sfx);
    if op_r->>'result' <> 'duplicate_plan' then raise exception 'FAIL: capitals and a plus tag were not recognised as the same person (%)', op_r; end if;
    op_r := public.activate_payment('order_op_6_' || op_sfx, 'pay_op_6_' || op_sfx);
    if op_r->>'result' <> 'activated' then raise exception 'FAIL: a dot outside Gmail wrongly made two people one (%)', op_r; end if;
    n := n + 3;

    -- An account with no email (none exists in this app today) is found by its own id: it
    -- cannot buy a bought-once plan twice.
    op_r := public.activate_payment('order_op_7a_' || op_sfx, 'pay_op_7a_' || op_sfx);
    if op_r->>'result' <> 'activated' then raise exception 'FAIL: the first purchase by an account with no email did not activate (%)', op_r; end if;
    op_r := public.activate_payment('order_op_7b_' || op_sfx, 'pay_op_7b_' || op_sfx);
    if op_r->>'result' <> 'duplicate_plan' then raise exception 'FAIL: an account with no email bought a bought-once plan twice (%)', op_r; end if;
    n := n + 2;

    -- A purchase the admin cancelled by hand (refunded) does not count: the person can buy again.
    update public.subscriptions set status = 'cancelled' where user_id = op1 and plan_id = pl_once;
    if public.plan_bought_by_same_person(op2, pl_once) then
      raise exception 'FAIL: a cancelled subscription still counts as bought';
    end if;
    op_r := public.activate_payment('order_op_2b_' || op_sfx, 'pay_op_2b_' || op_sfx);
    if op_r->>'result' <> 'activated' then
      raise exception 'FAIL: after the first purchase was cancelled the person could not buy again (%)', op_r;
    end if;
    n := n + 2;

    -- The locks (a race cannot be run inside one transaction, so the function text is read, as
    -- for the other locks): the per-user lock first, then the per-person lock, and a lock name
    -- that includes the plan and the person.
    select pg_get_functiondef('public.activate_payment(text, text, integer, text, text, text, jsonb)'::regprocedure)
      into op_def;
    if position('activate_payment:' in op_def) = 0
       or position('one_per_plan:' in op_def) = 0
       or position('activate_payment:' in op_def) > position('one_per_plan:' in op_def)
       or position('pg_advisory_xact_lock' in op_def) = 0 then
      raise exception 'FAIL: activate_payment must take the per-user lock before the per-person lock';
    end if;
    -- The person lock is keyed by the person (the normalised email), not by the account:
    -- two accounts of one person have different user locks, so only this one stops both
    -- of their purchases passing the check.
    if position('v_person := public.person_key(v_pay.user_id)' in op_def) = 0
       or position('coalesce(v_person' in op_def) = 0 then
      raise exception 'FAIL: the per-person lock of activate_payment is not keyed by the person';
    end if;
    n := n + 1;
  end;

  -- ===== Student data and its download (migration 19, DEC-75) =====
  declare
    ex1 uuid := gen_random_uuid();   -- Alpha: Maharashtra, an active plan
    ex2 uuid := gen_random_uuid();   -- Beta: Maharashtra, no plan
    ex3 uuid := gen_random_uuid();   -- Gamma: Kerala, a plan that ended
    ex4 uuid := gen_random_uuid();   -- Delta: no college, city or state, no plan
    exadm uuid := gen_random_uuid(); -- an admin
    ex_plan uuid := gen_random_uuid();
    ex_plan2 uuid := gen_random_uuid();
    ex5 uuid := gen_random_uuid();   -- an active plan that ends BEFORE a cancelled one and a future one
    ex6 uuid := gen_random_uuid();   -- two plans that tie exactly
    ex_tag2 text := substr(md5(random()::text), 1, 8);
    ex_sub1 uuid;
    ex_sub2 uuid;
    ex_want text;
    ex_tag text := substr(md5(random()::text), 1, 8);
    ex_pay uuid;
    ex_r jsonb;
    ex_row jsonb;
    ex_cnt bigint;
    ex_logs bigint;
    ex_keys text;
  begin
    insert into auth.users (id, email, raw_user_meta_data) values
      (ex1, 'rls-ex1-' || ex_tag || '@example.test', jsonb_build_object('full_name', 'Exp ' || ex_tag || ' Alpha', 'mobile', '+919350000001',
         'college_name', 'Govt College of Pharmacy', 'city', 'Pune', 'state', 'Maharashtra', 'referral_code', 'REF' || ex_tag)),
      (ex2, 'rls-ex2-' || ex_tag || '@example.test', jsonb_build_object('full_name', 'Exp ' || ex_tag || ' Beta', 'mobile', '+919350000002',
         'college_name', 'City Institute of Pharmacy', 'city', 'Mumbai', 'state', 'Maharashtra')),
      (ex3, 'rls-ex3-' || ex_tag || '@example.test', jsonb_build_object('full_name', 'Exp ' || ex_tag || ' Gamma', 'mobile', '+919350000003',
         'college_name', 'govt college of pharmacy', 'city', 'Kochi', 'state', 'Kerala')),
      (ex4, 'rls-ex4-' || ex_tag || '@example.test', jsonb_build_object('full_name', 'Exp ' || ex_tag || ' Delta', 'mobile', '+919350000004')),
      (exadm, 'rls-exadm-' || ex_tag || '@example.test', jsonb_build_object('full_name', 'Exp ' || ex_tag || ' Admin'));
    update public.profiles set role = 'admin' where id = exadm;
    insert into public.plans (id, name, price_paise, duration_days) values (ex_plan, 'RLS export plan', 100, 30);
    insert into public.payments (user_id, plan_id, razorpay_order_id, razorpay_payment_id, amount_paise, status, paid_at)
      values (ex1, ex_plan, 'order_ex1_' || ex_tag, 'pay_ex1_' || ex_tag, 100, 'paid', now()) returning id into ex_pay;
    insert into public.subscriptions (user_id, plan_id, payment_id, status, starts_at, ends_at)
      values (ex1, ex_plan, ex_pay, 'active', now() - interval '1 day', now() + interval '29 days');
    insert into public.payments (user_id, plan_id, razorpay_order_id, razorpay_payment_id, amount_paise, status, paid_at)
      values (ex3, ex_plan, 'order_ex3_' || ex_tag, 'pay_ex3_' || ex_tag, 100, 'paid', now() - interval '35 days') returning id into ex_pay;
    insert into public.subscriptions (user_id, plan_id, payment_id, status, starts_at, ends_at)
      values (ex3, ex_plan, ex_pay, 'active', now() - interval '35 days', now() - interval '5 days');

    -- The matching rule: each filter against the number the fixtures make it, the tag in
    -- the search keeping every count to these four students.
    if (select count(*) from public.admin_students_matching(ex_tag)) <> 4 then
      raise exception 'FAIL: the search by the tag should match the four fixture students';
    end if;
    if (select count(*) from public.admin_students_matching(ex_tag, 'Maharashtra')) <> 2
       or (select count(*) from public.admin_students_matching(ex_tag, 'Kerala')) <> 1
       or (select count(*) from public.admin_students_matching(ex_tag, '  Kerala  ')) <> 1
       or (select count(*) from public.admin_students_matching(ex_tag, 'Atlantis')) <> 0 then
      raise exception 'FAIL: the state filter does not match exactly';
    end if;
    if (select count(*) from public.admin_students_matching(ex_tag, null, 'govt college')) <> 2
       or (select count(*) from public.admin_students_matching(ex_tag, null, 'PHARMACY')) <> 3
       or (select count(*) from public.admin_students_matching(ex_tag, null, '   ')) <> 4 then
      raise exception 'FAIL: the college filter is not a case-insensitive part of the name (or a blank one is not ignored)';
    end if;
    if (select count(*) from public.admin_students_matching(ex_tag, null, null, 'active')) <> 1
       or (select count(*) from public.admin_students_matching(ex_tag, null, null, 'none')) <> 2
       or (select count(*) from public.admin_students_matching(ex_tag, null, null, 'ended')) <> 1 then
      raise exception 'FAIL: the plan state filter does not follow the date rule';
    end if;
    if (select count(*) from public.admin_students_matching(ex_tag, 'Maharashtra', null, 'none')) <> 1
       or (select count(*) from public.admin_students_matching(ex_tag, 'Maharashtra', 'govt', 'active')) <> 1
       or (select count(*) from public.admin_students_matching(ex_tag, 'Kerala', 'govt', 'active')) <> 0 then
      raise exception 'FAIL: the filters do not combine';
    end if;
    if (select count(*) from public.admin_students_matching('Exp ' || upper(ex_tag) || ' ALPHA')) <> 1
       or (select count(*) from public.admin_students_matching('rls-ex2-' || ex_tag || '@')) <> 1
       or (select count(*) from public.admin_students_matching('9350000003')) <> 1 then
      raise exception 'FAIL: the search by name, email and mobile is not as before';
    end if;
    -- An admin is never listed.
    if exists (select 1 from public.admin_students_matching(ex_tag) where id = exadm) then
      raise exception 'FAIL: an admin is listed as a student';
    end if;
    n := n + 6;

    -- The current plan is the ACTIVE one even when another plan ends later (a cancelled one, one
    -- that has not started), and two plans that tie are chosen the same way every time (the
    -- earlier subscription id). Their own tag keeps the counts above to the four students.
    insert into public.plans (id, name, price_paise, duration_days) values (ex_plan2, 'RLS export plan 2', 100, 30);
    insert into auth.users (id, email, raw_user_meta_data) values
      (ex5, 'rls-ex5-' || ex_tag2 || '@example.test', jsonb_build_object('full_name', 'Cur ' || ex_tag2 || ' Epsilon', 'mobile', '+919350000005')),
      (ex6, 'rls-ex6-' || ex_tag2 || '@example.test', jsonb_build_object('full_name', 'Cur ' || ex_tag2 || ' Zeta', 'mobile', '+919350000006'));
    insert into public.payments (user_id, plan_id, razorpay_order_id, razorpay_payment_id, amount_paise, status, paid_at)
      values (ex5, ex_plan, 'order_ex5a_' || ex_tag2, 'pay_ex5a_' || ex_tag2, 100, 'paid', now()) returning id into ex_pay;
    insert into public.subscriptions (user_id, plan_id, payment_id, status, starts_at, ends_at)
      values (ex5, ex_plan, ex_pay, 'active', now() - interval '1 day', now() + interval '10 days');
    insert into public.payments (user_id, plan_id, razorpay_order_id, razorpay_payment_id, amount_paise, status, paid_at)
      values (ex5, ex_plan2, 'order_ex5b_' || ex_tag2, 'pay_ex5b_' || ex_tag2, 100, 'paid', now()) returning id into ex_pay;
    insert into public.subscriptions (user_id, plan_id, payment_id, status, starts_at, ends_at)
      values (ex5, ex_plan2, ex_pay, 'cancelled', now() - interval '1 day', now() + interval '60 days');
    insert into public.payments (user_id, plan_id, razorpay_order_id, razorpay_payment_id, amount_paise, status, paid_at)
      values (ex5, ex_plan2, 'order_ex5c_' || ex_tag2, 'pay_ex5c_' || ex_tag2, 100, 'paid', now()) returning id into ex_pay;
    insert into public.subscriptions (user_id, plan_id, payment_id, status, starts_at, ends_at)
      values (ex5, ex_plan2, ex_pay, 'active', now() + interval '2 days', now() + interval '90 days');
    if (select (plan_state || '|' || plan_name) from public.admin_students_matching(ex_tag2) where id = ex5)
       is distinct from 'active|RLS export plan' then
      raise exception 'FAIL: the current plan is not the active one when a cancelled or a future plan ends later (got %)',
        (select (plan_state || '|' || plan_name) from public.admin_students_matching(ex_tag2) where id = ex5);
    end if;
    n := n + 1;

    insert into public.payments (user_id, plan_id, razorpay_order_id, razorpay_payment_id, amount_paise, status, paid_at)
      values (ex6, ex_plan, 'order_ex6a_' || ex_tag2, 'pay_ex6a_' || ex_tag2, 100, 'paid', now()) returning id into ex_pay;
    -- The larger id is inserted first, so only a real tie-break (the smaller id) picks the other.
    insert into public.subscriptions (id, user_id, plan_id, payment_id, status, starts_at, ends_at)
      values ('ffffffff-ffff-4fff-8fff-ffffffffffff', ex6, ex_plan, ex_pay, 'active', date_trunc('second', now()) - interval '1 day', date_trunc('second', now()) + interval '20 days')
      returning id into ex_sub1;
    insert into public.payments (user_id, plan_id, razorpay_order_id, razorpay_payment_id, amount_paise, status, paid_at)
      values (ex6, ex_plan2, 'order_ex6b_' || ex_tag2, 'pay_ex6b_' || ex_tag2, 100, 'paid', now()) returning id into ex_pay;
    insert into public.subscriptions (id, user_id, plan_id, payment_id, status, starts_at, ends_at)
      values ('00000000-0000-4000-8000-000000000000', ex6, ex_plan2, ex_pay, 'active', date_trunc('second', now()) - interval '1 day', date_trunc('second', now()) + interval '20 days')
      returning id into ex_sub2;
    select pl.name into ex_want
      from public.subscriptions sb join public.plans pl on pl.id = sb.plan_id
      where sb.id = least(ex_sub1, ex_sub2);
    if (select plan_name from public.admin_students_matching(ex_tag2) where id = ex6) is distinct from ex_want then
      raise exception 'FAIL: two plans that tie are not chosen by the earlier subscription id (wanted %)', ex_want;
    end if;
    n := n + 1;

    -- Bad filters are refused by the list and by the export (the matcher behind them is internal),
    -- not turned into an empty list.
    foreach stmt in array array[
      'select public.admin_list_students(null, 5, 0, null, null, ' || quote_literal('bogus') || ')',
      'select public.admin_list_students(null, 5, 0, null, ' || quote_literal(repeat('c', 151)) || ', null)',
      'select public.admin_list_students(null, 5, 0, ' || quote_literal(repeat('s', 61)) || ', null, null)',
      'select public.admin_list_students(' || quote_literal(repeat('x', 201)) || ', 5, 0)'
    ] loop
      ok := false;
      begin
        execute stmt;
      exception when invalid_parameter_value then ok := true;
      end;
      if not ok then raise exception 'FAIL: a bad filter was accepted (%)', stmt; end if;
      n := n + 1;
    end loop;

    -- The list: the new fields, the old keys, and the total follows the filters.
    ex_r := public.admin_list_students(ex_tag, 25, 0, 'Maharashtra');
    if (ex_r->>'total')::int <> 2 or jsonb_array_length(ex_r->'rows') <> 2 then
      raise exception 'FAIL: the list with a state filter shows % of % rows', jsonb_array_length(ex_r->'rows'), ex_r->>'total';
    end if;
    select r into ex_row from jsonb_array_elements(ex_r->'rows') r where (r->>'id')::uuid = ex1;
    if ex_row->>'college_name' is distinct from 'Govt College of Pharmacy' or ex_row->>'city' is distinct from 'Pune'
       or ex_row->>'home_state' is distinct from 'Maharashtra' or ex_row->>'referral_code_used' is distinct from 'REF' || ex_tag
       or ex_row->>'plan_name' is distinct from 'RLS export plan' or ex_row->>'state' is distinct from 'active' then
      raise exception 'FAIL: the list row of a student lacks the new fields (%)', ex_row;
    end if;
    select string_agg(k, ',' order by k) into ex_keys from jsonb_object_keys(ex_row) k;
    if ex_keys is distinct from 'city,college_name,email,ends_at,full_name,home_state,id,joined,mobile,plan_name,referral_code_used,state' then
      raise exception 'FAIL: the list row has other keys than expected (%)', ex_keys;
    end if;
    n := n + 3;

    -- The download: exactly the matching students, with the fields of the file, and one log
    -- row per successful call.
    select count(*) into ex_logs from public.student_exports where admin_id = exadm;
    if ex_logs <> 0 then raise exception 'FAIL: the export log should start empty for the fixture admin'; end if;
    ex_r := public.admin_export_students(exadm, ex_tag, 'Maharashtra');
    if (ex_r->>'count')::int <> 2 or jsonb_array_length(ex_r->'rows') <> 2 then
      raise exception 'FAIL: the export of a state returned % rows, count %', jsonb_array_length(ex_r->'rows'), ex_r->>'count';
    end if;
    select r into ex_row from jsonb_array_elements(ex_r->'rows') r where r->>'email' = 'rls-ex1-' || ex_tag || '@example.test';
    select string_agg(k, ',' order by k) into ex_keys from jsonb_object_keys(ex_row) k;
    if ex_keys is distinct from 'city,college_name,email,full_name,home_state,joined,mobile,plan_ends_at,plan_name,plan_starts_at,plan_state,referral_code_used'
       or ex_row->>'mobile' is distinct from '+919350000001' or ex_row->>'plan_state' is distinct from 'active' then
      raise exception 'FAIL: an export row has other fields than expected (%)', ex_row;
    end if;
    -- It is the same set the list shows.
    if (public.admin_list_students(ex_tag, 25, 0, 'Maharashtra')->>'total')::int <> (ex_r->>'count')::int then
      raise exception 'FAIL: the export and the list disagree on how many students match';
    end if;
    n := n + 3;

    select count(*), min(row_count), (array_agg(filters))[1] into ex_cnt, ex_logs, ex_row
      from public.student_exports where admin_id = exadm;
    if ex_cnt <> 1 or ex_logs <> 2 or ex_row is distinct from jsonb_build_object('search_used', true, 'state', 'Maharashtra') then
      raise exception 'FAIL: the export log row is wrong (% rows, row_count %, filters %)', ex_cnt, ex_logs, ex_row;
    end if;
    -- The text of a search is never kept (it can be an email or a number).
    if exists (select 1 from public.student_exports where filters::text like '%' || ex_tag || '%') then
      raise exception 'FAIL: the export log holds the text of a search';
    end if;
    n := n + 2;

    perform public.admin_export_students(exadm, null, null, 'pharmacy', 'none');
    select count(*) into ex_cnt from public.student_exports where admin_id = exadm;
    if ex_cnt <> 2 or not exists (
         select 1 from public.student_exports
         where admin_id = exadm
           and filters = jsonb_build_object('search_used', false, 'college', 'pharmacy', 'plan_state', 'none')) then
      raise exception 'FAIL: the second export was not logged with its own filters (% rows)', ex_cnt;
    end if;
    n := n + 1;

    -- A call that fails writes nothing, and only an admin can export.
    foreach stmt in array array[
      'select public.admin_export_students(' || quote_literal(exadm::text) || '::uuid, null, null, null, ' || quote_literal('bogus') || ')'
    ] loop
      ok := false;
      begin
        execute stmt;
      exception when invalid_parameter_value then ok := true;
      end;
      if not ok then raise exception 'FAIL: an export with a bad filter was accepted'; end if;
    end loop;
    ok := false;
    begin
      perform public.admin_export_students(ex1);
    exception when insufficient_privilege then ok := true;
    end;
    if not ok then raise exception 'FAIL: a student id was allowed to export'; end if;
    ok := false;
    begin
      perform public.admin_export_students(null);
    exception when insufficient_privilege then ok := true;
    end;
    if not ok then raise exception 'FAIL: a null id was allowed to export'; end if;
    select count(*) into ex_cnt from public.student_exports where admin_id = exadm;
    if ex_cnt <> 2 then raise exception 'FAIL: a refused export left a log row (% rows)', ex_cnt; end if;
    n := n + 4;

    -- The log table: RLS on, nothing written through the API, read only by an admin.
    if not (select relrowsecurity from pg_class where oid = 'public.student_exports'::regclass) then
      raise exception 'FAIL: student_exports has no row level security';
    end if;
    if has_table_privilege('authenticated', 'public.student_exports', 'insert')
       or has_table_privilege('authenticated', 'public.student_exports', 'update')
       or has_table_privilege('authenticated', 'public.student_exports', 'delete')
       or has_table_privilege('anon', 'public.student_exports', 'select')
       or has_table_privilege('anon', 'public.student_exports', 'insert') then
      raise exception 'FAIL: student_exports is writable through the API or readable by anon';
    end if;
    n := n + 2;
    perform set_config('request.jwt.claims', json_build_object('sub', ex1::text, 'role', 'authenticated')::text, true);
    set local role authenticated;
    select count(*) into ex_cnt from public.student_exports;
    if ex_cnt <> 0 then raise exception 'FAIL: a student can read the export log (% rows)', ex_cnt; end if;
    ok := false;
    begin
      insert into public.student_exports (admin_id, row_count) values (ex1, 1);
    exception when insufficient_privilege then ok := true;
    end;
    if not ok then raise exception 'FAIL: a student could write the export log'; end if;
    reset role;
    perform set_config('request.jwt.claims', json_build_object('sub', exadm::text, 'role', 'authenticated')::text, true);
    set local role authenticated;
    select count(*) into ex_cnt from public.student_exports where admin_id = exadm;
    if ex_cnt <> 2 then raise exception 'FAIL: an admin cannot read the export log (% rows)', ex_cnt; end if;
    ok := false;
    begin
      insert into public.student_exports (admin_id, row_count) values (exadm, 1);
    exception when insufficient_privilege then ok := true;
    end;
    if not ok then raise exception 'FAIL: an admin could write the export log through the API'; end if;
    reset role;
    n := n + 4;
  end;

  -- ===== Blogs (migration 23, DEC-78) =====
  -- Visitors and students read published posts only and never created_by; an admin does
  -- everything the content needs and nothing to slug, created_by or the dates the database
  -- keeps; every limit and the date rule refuse with their own SQLSTATE.
  declare
    bg_tag text := replace(gen_random_uuid()::text, '-', '');
    bg_pub uuid := gen_random_uuid();       -- a published post
    bg_draft uuid := gen_random_uuid();     -- a draft
    bg_new uuid;                            -- a post an admin inserts through the API
    bg_case text[];
    bg_stmt text;
    bg_code text;
    bg_rows integer;
    bg_cnt bigint;
  begin
    insert into public.blog_posts (id, title, slug, summary, body, is_published, published_at, created_by)
    values
      (bg_pub, 'RLS published', 'rls-pub-' || bg_tag, 'S', 'B', true, now(), adm),
      (bg_draft, 'RLS draft', 'rls-draft-' || bg_tag, 'S', 'B', false, null, adm);

    -- The table itself: RLS on, the trigger, the five policies, the column lists.
    if not (select relrowsecurity from pg_class where oid = 'public.blog_posts'::regclass) then
      raise exception 'FAIL: blog_posts has no row level security';
    end if;
    if not exists (
      select 1 from pg_trigger
      where tgrelid = 'public.blog_posts'::regclass
        and tgname = 'blog_posts_set_updated_at' and not tgisinternal
    ) then
      raise exception 'FAIL: blog_posts does not keep updated_at';
    end if;
    select count(*) into bg_cnt from pg_policies
      where schemaname = 'public' and tablename = 'blog_posts';
    if bg_cnt <> 5 then raise exception 'FAIL: blog_posts has % policies, expected 5', bg_cnt; end if;
    if has_table_privilege('anon', 'public.blog_posts', 'insert')
       or has_table_privilege('anon', 'public.blog_posts', 'update')
       or has_table_privilege('anon', 'public.blog_posts', 'delete')
       or has_column_privilege('anon', 'public.blog_posts', 'created_by', 'select')
       or has_column_privilege('anon', 'public.blog_posts', 'created_at', 'select')
       or has_column_privilege('authenticated', 'public.blog_posts', 'created_by', 'select')
       or has_column_privilege('authenticated', 'public.blog_posts', 'slug', 'update')
       or has_column_privilege('authenticated', 'public.blog_posts', 'created_by', 'update')
       or has_column_privilege('authenticated', 'public.blog_posts', 'created_at', 'update')
       or has_column_privilege('authenticated', 'public.blog_posts', 'id', 'insert')
       or not has_column_privilege('anon', 'public.blog_posts', 'body', 'select')
       or not has_column_privilege('authenticated', 'public.blog_posts', 'is_published', 'update') then
      raise exception 'FAIL: the blog_posts column privileges are not as designed';
    end if;
    n := n + 5;

    -- A visitor: published only, no created_by, no writes.
    set local role anon;
    select count(*) into bg_cnt from public.blog_posts where id in (bg_pub, bg_draft);
    if bg_cnt <> 1 then raise exception 'FAIL: a visitor sees % of the two posts, expected 1', bg_cnt; end if;
    select count(*) into bg_cnt from public.blog_posts where id = bg_draft;
    if bg_cnt <> 0 then raise exception 'FAIL: a visitor can see a draft'; end if;
    select count(*) into bg_cnt from public.blog_posts where id = bg_pub and title = 'RLS published';
    if bg_cnt <> 1 then raise exception 'FAIL: a visitor cannot read a published post'; end if;
    n := n + 3;
    foreach bg_stmt in array array[
      'select created_by from public.blog_posts',
      'select created_at from public.blog_posts',
      'select * from public.blog_posts',
      format('insert into public.blog_posts (title, slug, summary, body) values (''T'', %L, ''S'', ''B'')', 'rls-anon-' || bg_tag),
      format('update public.blog_posts set title = ''x'' where id = %L', bg_pub),
      format('delete from public.blog_posts where id = %L', bg_pub)
    ] loop
      bg_code := null;
      begin
        execute bg_stmt;
      exception when others then bg_code := sqlstate;
      end;
      if bg_code is distinct from '42501' then
        raise exception 'FAIL: a visitor was not refused (%): %', coalesce(bg_code, 'no error'), bg_stmt;
      end if;
      n := n + 1;
    end loop;
    reset role;

    -- A student: the same rows as a visitor, no created_by, no writes (an update or delete of a
    -- row they can see matches no policy: no error, no row).
    perform set_config('request.jwt.claims', json_build_object('sub', a::text, 'role', 'authenticated')::text, true);
    set local role authenticated;
    select count(*) into bg_cnt from public.blog_posts where id in (bg_pub, bg_draft);
    if bg_cnt <> 1 then raise exception 'FAIL: a student sees % of the two posts, expected 1', bg_cnt; end if;
    select count(*) into bg_cnt from public.blog_posts where id = bg_draft;
    if bg_cnt <> 0 then raise exception 'FAIL: a student can see a draft'; end if;
    n := n + 2;
    foreach bg_stmt in array array[
      'select created_by from public.blog_posts',
      format('insert into public.blog_posts (title, slug, summary, body, created_by) values (''T'', %L, ''S'', ''B'', %L)', 'rls-stu-' || bg_tag, a)
    ] loop
      bg_code := null;
      begin
        execute bg_stmt;
      exception when others then bg_code := sqlstate;
      end;
      if bg_code is distinct from '42501' then
        raise exception 'FAIL: a student was not refused (%): %', coalesce(bg_code, 'no error'), bg_stmt;
      end if;
      n := n + 1;
    end loop;
    update public.blog_posts set title = 'changed by a student' where id in (bg_pub, bg_draft);
    get diagnostics bg_rows = row_count;
    if bg_rows <> 0 then raise exception 'FAIL: a student updated % posts', bg_rows; end if;
    delete from public.blog_posts where id in (bg_pub, bg_draft);
    get diagnostics bg_rows = row_count;
    if bg_rows <> 0 then raise exception 'FAIL: a student deleted % posts', bg_rows; end if;
    reset role;
    if (select title from public.blog_posts where id = bg_pub) <> 'RLS published'
       or not exists (select 1 from public.blog_posts where id = bg_draft) then
      raise exception 'FAIL: a student changed or removed a post';
    end if;
    n := n + 3;

    -- An admin: reads both, inserts as themselves, changes only the content columns.
    perform set_config('request.jwt.claims', json_build_object('sub', adm::text, 'role', 'authenticated')::text, true);
    set local role authenticated;
    select count(*) into bg_cnt from public.blog_posts where id in (bg_pub, bg_draft);
    if bg_cnt <> 2 then raise exception 'FAIL: an admin sees % of the two posts, expected 2', bg_cnt; end if;
    insert into public.blog_posts (title, slug, summary, body, created_by)
      values ('Admin post', 'rls-adm-' || bg_tag, 'S', 'B', adm)
      returning id into bg_new;
    if bg_new is null then raise exception 'FAIL: an admin could not insert a post'; end if;
    n := n + 2;

    -- Each refusal has its own SQLSTATE: 23514 a check, 23505 the slug, 42501 a policy or a grant.
    -- Columns: title, slug, summary, body, is_published, published_at, created_by (a SQL fragment).
    foreach bg_case slice 1 in array array[
      array['a slug with a space', 'T', 'rls bad', 'S', 'B', 'false', 'null', 'adm', '23514'],
      array['a slug with capitals', 'T', 'Rls-Bad', 'S', 'B', 'false', 'null', 'adm', '23514'],
      array['a slug with a double hyphen', 'T', 'rls--bad', 'S', 'B', 'false', 'null', 'adm', '23514'],
      array['a slug that starts with a hyphen', 'T', '-rls', 'S', 'B', 'false', 'null', 'adm', '23514'],
      array['a slug of 101 characters', 'T', repeat('a', 101), 'S', 'B', 'false', 'null', 'adm', '23514'],
      array['a title of 151 characters', repeat('a', 151), 'rls-t-' || bg_tag, 'S', 'B', 'false', 'null', 'adm', '23514'],
      array['a title of spaces and a tab', E'  \t', 'rls-t2-' || bg_tag, 'S', 'B', 'false', 'null', 'adm', '23514'],
      array['a summary of 301 characters', 'T', 'rls-s-' || bg_tag, repeat('a', 301), 'B', 'false', 'null', 'adm', '23514'],
      array['an empty summary', 'T', 'rls-s2-' || bg_tag, '', 'B', 'false', 'null', 'adm', '23514'],
      array['a body of 60001 characters', 'T', 'rls-b-' || bg_tag, 'S', repeat('a', 60001), 'false', 'null', 'adm', '23514'],
      array['an empty body', 'T', 'rls-b2-' || bg_tag, 'S', '', 'false', 'null', 'adm', '23514'],
      array['a published post without a date', 'T', 'rls-p-' || bg_tag, 'S', 'B', 'true', 'null', 'adm', '23514'],
      array['a slug that is taken', 'T', 'rls-pub-' || bg_tag, 'S', 'B', 'false', 'null', 'adm', '23505'],
      array['created_by of another user', 'T', 'rls-o-' || bg_tag, 'S', 'B', 'false', 'null', 'a', '42501'],
      array['created_by empty', 'T', 'rls-n-' || bg_tag, 'S', 'B', 'false', 'null', 'null', '42501']
    ] loop
      bg_stmt := format(
        'insert into public.blog_posts (title, slug, summary, body, is_published, published_at, created_by) values (%L, %L, %L, %L, %s, %s, %s)',
        bg_case[2], bg_case[3], bg_case[4], bg_case[5], bg_case[6], bg_case[7],
        case bg_case[8] when 'adm' then quote_literal(adm::text) when 'a' then quote_literal(a::text) else 'null' end);
      bg_code := null;
      begin
        execute bg_stmt;
      exception when others then bg_code := sqlstate;
      end;
      if bg_code is distinct from bg_case[9] then
        raise exception 'FAIL: an admin insert with % gave % (expected %)', bg_case[1], coalesce(bg_code, 'no error'), bg_case[9];
      end if;
      n := n + 1;
    end loop;

    -- The limits themselves are allowed (150, 100, 300 and 60,000 characters).
    insert into public.blog_posts (title, slug, summary, body, created_by)
      values (repeat('a', 150), repeat('a', 100), repeat('a', 300), repeat('a', 60000), adm);
    n := n + 1;

    foreach bg_stmt in array array[
      format('update public.blog_posts set slug = ''changed'' where id = %L', bg_pub),
      format('update public.blog_posts set created_by = %L where id = %L', a, bg_pub),
      format('update public.blog_posts set created_at = now() where id = %L', bg_pub),
      format('update public.blog_posts set id = gen_random_uuid() where id = %L', bg_pub)
    ] loop
      bg_code := null;
      begin
        execute bg_stmt;
      exception when others then bg_code := sqlstate;
      end;
      if bg_code is distinct from '42501' then
        raise exception 'FAIL: an admin was not refused (%): %', coalesce(bg_code, 'no error'), bg_stmt;
      end if;
      n := n + 1;
    end loop;
    foreach bg_case slice 1 in array array[
      array['publishing without a date', 'update public.blog_posts set is_published = true, published_at = null where id = %L'],
      array['a title of 151 characters', 'update public.blog_posts set title = repeat(''a'', 151) where id = %L'],
      array['an empty body', 'update public.blog_posts set body = '''' where id = %L']
    ] loop
      bg_code := null;
      begin
        execute format(bg_case[2], bg_draft);
      exception when others then bg_code := sqlstate;
      end;
      if bg_code is distinct from '23514' then
        raise exception 'FAIL: an admin update with % gave % (expected 23514)', bg_case[1], coalesce(bg_code, 'no error');
      end if;
      n := n + 1;
    end loop;

    update public.blog_posts
      set title = 'Edited', summary = 'S2', body = 'B2', is_published = true, published_at = now()
      where id = bg_draft;
    get diagnostics bg_rows = row_count;
    if bg_rows <> 1 then raise exception 'FAIL: an admin could not edit and publish a post'; end if;
    update public.blog_posts set is_published = false where id = bg_draft;
    get diagnostics bg_rows = row_count;
    if bg_rows <> 1 then raise exception 'FAIL: an admin could not unpublish a post'; end if;
    delete from public.blog_posts where id = bg_new;
    get diagnostics bg_rows = row_count;
    if bg_rows <> 1 then raise exception 'FAIL: an admin could not delete a post'; end if;
    reset role;
    if exists (select 1 from public.blog_posts where id = bg_new) then
      raise exception 'FAIL: a deleted post is still there';
    end if;
    if (select slug from public.blog_posts where id = bg_pub) <> 'rls-pub-' || bg_tag then
      raise exception 'FAIL: an admin changed a slug';
    end if;
    n := n + 6;

    -- A post that is unpublished stops being public at once, and the one that was published is
    -- public with its edit.
    set local role anon;
    select count(*) into bg_cnt from public.blog_posts where id = bg_draft;
    if bg_cnt <> 0 then raise exception 'FAIL: an unpublished post is still public'; end if;
    reset role;
    n := n + 1;
  end;

  -- ===== Previous year papers (migrations 25 and 26, DEC-81) =====
  -- One subject is the previous-year subject. Its questions have a place in their paper
  -- and no difficulty (a trigger keeps the two kinds apart whatever writes the row); a
  -- chapter test on one of its chapters is the whole paper in the paper's order; no other
  -- test and no practice session draws its questions, except a mock test of the whole bank.
  declare
    py_tag text := replace(gen_random_uuid()::text, '-', '');
    py_s uuid;                               -- the previous-year subject (the real one if it exists)
    py_made boolean := false;                -- whether this block made it
    py_c uuid := gen_random_uuid();          -- a paper: four published questions and a draft
    py_q uuid[] := array[gen_random_uuid(), gen_random_uuid(), gen_random_uuid(), gen_random_uuid(), gen_random_uuid()];
    py_u1 uuid := gen_random_uuid();
    py_u2 uuid := gen_random_uuid();
    py_pay uuid;
    py_t uuid := gen_random_uuid();          -- the paper's test
    py_t_subject uuid := gen_random_uuid();  -- a subject test on the previous-year subject
    py_t_mock uuid := gen_random_uuid();     -- a mock test narrowed to the previous-year subject
    py_t_cross uuid := gen_random_uuid();    -- a chapter test that names another subject
    py_t_bank uuid := gen_random_uuid();     -- a mock test of the whole bank
    py_att uuid;
    py_order uuid[];
    py_id uuid;
    py_n bigint;
    py_state text;
    py_code text;
    py_opts jsonb := '[{"key":"A","text":"one"},{"key":"B","text":"two"}]'::jsonb;
  begin
    -- The trigger functions are not callable through the API.
    if has_function_privilege('authenticated', 'public.questions_check_kind()', 'execute')
       or has_function_privilege('anon', 'public.questions_check_kind()', 'execute')
       or has_function_privilege('authenticated', 'public.subjects_keep_previous_year()', 'execute')
       or has_function_privilege('anon', 'public.subjects_keep_previous_year()', 'execute') then
      raise exception 'FAIL: a previous-year trigger function is executable by signed-in or anonymous users';
    end if;
    n := n + 1;

    -- Fixtures. The project may already hold the real previous-year subject (there can be
    -- only one): the paper of this block is then a chapter of it.
    select id into py_s from public.subjects where is_previous_year;
    if py_s is null then
      py_s := gen_random_uuid();
      py_made := true;
      insert into public.subjects (id, name, slug, is_previous_year)
        values (py_s, 'RLS papers ' || py_tag, 'rls-papers-' || py_tag, true);
    end if;
    insert into public.chapters (id, subject_id, name) values (py_c, py_s, 'RLS paper ' || py_tag);
    -- Stored out of order: the paper's order is paper_position, not the order of arrival.
    insert into public.questions (id, subject_id, chapter_id, stem, options, difficulty, status, paper_position) values
      (py_q[3], py_s, py_c, 'RLS paper third ' || py_tag, py_opts, null, 'published', 3),
      (py_q[1], py_s, py_c, 'RLS paper first ' || py_tag, py_opts, null, 'published', 1),
      (py_q[4], py_s, py_c, 'RLS paper fourth ' || py_tag, py_opts, null, 'published', 4),
      (py_q[2], py_s, py_c, 'RLS paper second ' || py_tag, py_opts, null, 'published', 2),
      (py_q[5], py_s, py_c, 'RLS paper draft ' || py_tag, py_opts, null, 'draft', 5);
    insert into public.question_solutions (question_id, correct_option, explanation)
      select unnest(py_q), 'A', 'because';
    insert into auth.users (id, email, raw_user_meta_data) values
      (py_u1, 'rls-py1-' || py_tag || '@example.test', jsonb_build_object('full_name', 'Paper S1', 'mobile', '+919400000031')),
      (py_u2, 'rls-py2-' || py_tag || '@example.test', jsonb_build_object('full_name', 'Paper S2', 'mobile', '+919400000032'));
    insert into public.payments (user_id, plan_id, razorpay_order_id, razorpay_payment_id, amount_paise, status, paid_at)
      values (py_u1, p, 'order_py_1_' || py_tag, 'pay_py_1_' || py_tag, 500, 'paid', now()) returning id into py_pay;
    insert into public.subscriptions (user_id, plan_id, payment_id, status, starts_at, ends_at)
      values (py_u1, p, py_pay, 'active', now() - interval '1 day', now() + interval '20 days');
    insert into public.payments (user_id, plan_id, razorpay_order_id, razorpay_payment_id, amount_paise, status, paid_at)
      values (py_u2, p, 'order_py_2_' || py_tag, 'pay_py_2_' || py_tag, 500, 'paid', now()) returning id into py_pay;
    insert into public.subscriptions (user_id, plan_id, payment_id, status, starts_at, ends_at)
      values (py_u2, p, py_pay, 'active', now() - interval '1 day', now() + interval '20 days');
    insert into public.tests (id, title, test_type, subject_id, chapter_id, duration_minutes, question_count, is_published) values
      (py_t, 'RLS paper ' || py_tag, 'chapter', py_s, py_c, 7, 4, true),
      (py_t_subject, 'RLS paper subject ' || py_tag, 'subject', py_s, null, 7, 1, true),
      (py_t_mock, 'RLS paper mock ' || py_tag, 'mock', py_s, null, 7, 1, true),
      (py_t_cross, 'RLS paper cross ' || py_tag, 'chapter', s, py_c, 7, 1, true);

    -- There is one previous-year subject at most.
    ok := false;
    begin
      insert into public.subjects (name, slug, is_previous_year)
        values ('RLS papers two ' || py_tag, 'rls-papers-two-' || py_tag, true);
    exception when unique_violation then ok := true;
    end;
    if not ok then raise exception 'FAIL: a second previous-year subject can be made'; end if;
    n := n + 1;

    -- A subject cannot become or stop being it (the rules of its questions hang on it),
    -- and its other columns still change.
    foreach py_id in array array[py_s, s] loop
      ok := false;
      begin
        update public.subjects set is_previous_year = not is_previous_year where id = py_id;
      exception when sqlstate '22023' then ok := true;
      end;
      if not ok then raise exception 'FAIL: the previous-year flag of a subject can be changed'; end if;
    end loop;
    update public.subjects set description = 'RLS ' || py_tag where id = s;
    n := n + 2;

    -- The trigger: each wrong kind of row is refused with its own code, by insert and by update.
    foreach py_state in array array['paper question with a difficulty', 'paper question without a place',
                                    'question with a place', 'question without a difficulty',
                                    'question moved into the papers', 'paper question moved out',
                                    'paper question given a difficulty', 'paper question losing its place'] loop
      py_code := null;
      begin
        case py_state
          when 'paper question with a difficulty' then
            insert into public.questions (subject_id, chapter_id, stem, options, difficulty, status, paper_position)
              values (py_s, py_c, 'RLS bad 1 ' || py_tag, py_opts, 'easy', 'draft', 9);
          when 'paper question without a place' then
            insert into public.questions (subject_id, chapter_id, stem, options, difficulty, status)
              values (py_s, py_c, 'RLS bad 2 ' || py_tag, py_opts, null, 'draft');
          when 'question with a place' then
            insert into public.questions (subject_id, chapter_id, stem, options, difficulty, status, paper_position)
              values (s, c, 'RLS bad 3 ' || py_tag, py_opts, 'easy', 'draft', 1);
          when 'question without a difficulty' then
            insert into public.questions (subject_id, chapter_id, stem, options, difficulty, status)
              values (s, c, 'RLS bad 4 ' || py_tag, py_opts, null, 'draft');
          when 'question moved into the papers' then
            update public.questions set subject_id = py_s, chapter_id = py_c where id = q1;
          when 'paper question moved out' then
            update public.questions set subject_id = s, chapter_id = c where id = py_q[1];
          when 'paper question given a difficulty' then
            update public.questions set difficulty = 'hard' where id = py_q[1];
          else
            update public.questions set paper_position = null where id = py_q[1];
        end case;
      exception when others then get stacked diagnostics py_code = returned_sqlstate;
      end;
      if py_code is distinct from 'PY001' then
        raise exception 'FAIL: a % was not refused with PY001 (got %)', py_state, coalesce(py_code, 'no error');
      end if;
    end loop;
    n := n + 8;
    -- A place in a paper is a positive number (the column's own check).
    ok := false;
    begin
      update public.questions set paper_position = 0 where id = py_q[1];
    exception when check_violation then ok := true;
    end;
    if not ok then raise exception 'FAIL: a paper position of 0 is accepted'; end if;
    -- An ordinary edit of either kind still works.
    update public.questions set stem = stem where id in (py_q[1], q1);
    n := n + 2;

    perform set_config('request.jwt.claims', '{"role":"service_role"}', true);
    set local role service_role;

    -- The save function: a paper's question is saved with no difficulty and keeps its
    -- place; a new question cannot be added to a paper; a difficulty is refused.
    perform public.admin_save_question(py_s, py_c, 'RLS paper first, edited ' || py_tag, py_opts, null, 'published', 'B', 'edited', adm, py_q[1]);
    if (select paper_position from public.questions where id = py_q[1]) <> 1
       or (select difficulty from public.questions where id = py_q[1]) is not null
       or (select correct_option from public.question_solutions where question_id = py_q[1]) <> 'B' then
      raise exception 'FAIL: saving a paper question changed its place or difficulty, or lost the key';
    end if;
    foreach py_state in array array['new', 'difficulty'] loop
      py_code := null;
      begin
        if py_state = 'new' then
          perform public.admin_save_question(py_s, py_c, 'RLS paper new ' || py_tag, py_opts, null, 'draft', 'A', 'x', adm);
        else
          perform public.admin_save_question(py_s, py_c, 'RLS paper first ' || py_tag, py_opts, 'easy', 'published', 'A', 'x', adm, py_q[1]);
        end if;
      exception when others then get stacked diagnostics py_code = returned_sqlstate;
      end;
      if py_code is distinct from 'PY001' then
        raise exception 'FAIL: admin_save_question (%) on a paper was not refused with PY001 (got %)', py_state, coalesce(py_code, 'no error');
      end if;
    end loop;
    n := n + 3;

    -- The import function stores the place when a row has one, and a row for a paper
    -- without one refuses the whole import (the app's upload never offers the subject).
    select public.admin_import_questions(jsonb_build_array(
      jsonb_build_object('subject_id', py_s, 'chapter_id', py_c, 'stem', 'RLS paper imported ' || py_tag, 'options', py_opts,
                         'status', 'draft', 'correct_option', 'A', 'explanation', 'x', 'paper_position', 6)), adm) into imported;
    if imported <> 1 or (select paper_position from public.questions where stem = 'RLS paper imported ' || py_tag) <> 6
       or (select difficulty from public.questions where stem = 'RLS paper imported ' || py_tag) is not null then
      raise exception 'FAIL: an imported paper question lost its place or got a difficulty';
    end if;
    py_code := null;
    begin
      perform public.admin_import_questions(jsonb_build_array(
        jsonb_build_object('subject_id', py_s, 'chapter_id', py_c, 'stem', 'RLS paper imported bare ' || py_tag, 'options', py_opts,
                           'difficulty', 'easy', 'status', 'draft', 'correct_option', 'A', 'explanation', 'x')), adm);
    exception when others then get stacked diagnostics py_code = returned_sqlstate;
    end;
    if py_code is distinct from 'PY001' then
      raise exception 'FAIL: an ordinary import row into a paper was not refused with PY001 (got %)', coalesce(py_code, 'no error');
    end if;
    -- An ordinary import is as it was: a difficulty and no place.
    select public.admin_import_questions(jsonb_build_array(
      jsonb_build_object('subject_id', s, 'chapter_id', c, 'stem', 'RLS ordinary imported ' || py_tag, 'options', py_opts,
                         'difficulty', 'hard', 'status', 'draft', 'correct_option', 'A', 'explanation', 'x')), adm) into imported;
    if imported <> 1 or (select paper_position from public.questions where stem = 'RLS ordinary imported ' || py_tag) is not null
       or (select difficulty::text from public.questions where stem = 'RLS ordinary imported ' || py_tag) <> 'hard' then
      raise exception 'FAIL: an ordinary imported question is not stored as before';
    end if;
    n := n + 3;

    -- The paper: every published question of the chapter, in the paper's order (the draft
    -- and its place 5, and the imported draft at 6, are not in it), its own length and time.
    py_att := public.start_test_attempt(py_u1, py_t);
    select array_agg(question_id order by position) into py_order from public.attempt_questions where attempt_id = py_att;
    if py_order is distinct from array[py_q[1], py_q[2], py_q[3], py_q[4]] then
      raise exception 'FAIL: the paper is not its four published questions in paper order: %', py_order;
    end if;
    if (select total_questions from public.attempts where id = py_att) <> 4
       or (select round(extract(epoch from (deadline_at - started_at))) from public.attempts where id = py_att) <> 420 then
      raise exception 'FAIL: the paper attempt does not have 4 questions and 7 minutes';
    end if;
    -- Another student gets the same paper: nothing is drawn at random.
    py_att := public.start_test_attempt(py_u2, py_t);
    select array_agg(question_id order by position) into py_order from public.attempt_questions where attempt_id = py_att;
    if py_order is distinct from array[py_q[1], py_q[2], py_q[3], py_q[4]] then
      raise exception 'FAIL: a second student got a different paper: %', py_order;
    end if;
    n := n + 3;
    reset role;
    -- Both attempts are closed so that the students can start the tests below.
    update public.attempts set status = 'submitted', submitted_at = now() where user_id in (py_u1, py_u2) and status = 'in_progress';

    perform set_config('request.jwt.claims', '{"role":"service_role"}', true);
    set local role service_role;
    -- No other test draws a paper's questions: a subject test and a mock test of the
    -- previous-year subject, and a chapter test that names another subject, find none.
    foreach py_id in array array[py_t_subject, py_t_mock, py_t_cross] loop
      py_code := null;
      begin
        perform public.start_test_attempt(py_u1, py_id);
      exception when others then get stacked diagnostics py_code = returned_sqlstate;
      end;
      if py_code is distinct from 'P0001' then
        raise exception 'FAIL: a test that is not the paper drew previous year questions (got %)', coalesce(py_code, 'an attempt');
      end if;
    end loop;
    n := n + 3;
    -- Nor does practice: by the subject, by the chapter.
    foreach py_state in array array['subject', 'chapter'] loop
      py_code := null;
      begin
        if py_state = 'subject' then
          perform public.start_practice_attempt(py_u1, 5, py_s);
        else
          perform public.start_practice_attempt(py_u1, 5, null, py_c);
        end if;
      exception when others then get stacked diagnostics py_code = returned_sqlstate;
      end;
      if py_code is distinct from 'P0002' then
        raise exception 'FAIL: a practice session by the previous-year % drew questions (got %)', py_state, coalesce(py_code, 'a session');
      end if;
    end loop;
    n := n + 2;
    reset role;

    -- A mock test of the whole bank does draw them: one that asks for every published
    -- question of an active subject and chapter can only be filled with the papers' too.
    select count(*) into py_n
    from public.questions q
    join public.chapters ch on ch.id = q.chapter_id
    join public.subjects su on su.id = q.subject_id
    where q.status = 'published' and ch.is_active and su.is_active;
    insert into public.tests (id, title, test_type, duration_minutes, question_count, is_published)
      values (py_t_bank, 'RLS whole bank ' || py_tag, 'mock', 7, py_n, true);
    perform set_config('request.jwt.claims', '{"role":"service_role"}', true);
    set local role service_role;
    py_att := public.start_test_attempt(py_u1, py_t_bank);
    reset role;
    if (select count(*) from public.attempt_questions where attempt_id = py_att and question_id = any (py_q[1:4])) <> 4
       or (select count(*) from public.attempt_questions where attempt_id = py_att) <> py_n then
      raise exception 'FAIL: a mock test of the whole bank did not draw the previous year questions';
    end if;
    n := n + 1;
    update public.attempts set status = 'submitted', submitted_at = now() where id = py_att;

    -- A paper with a question taken out of publication cannot be started: it would not
    -- be the paper the page describes.
    update public.questions set status = 'draft' where id = py_q[2];
    perform set_config('request.jwt.claims', '{"role":"service_role"}', true);
    set local role service_role;
    py_code := null;
    begin
      perform public.start_test_attempt(py_u1, py_t);
    exception when others then get stacked diagnostics py_code = returned_sqlstate;
    end;
    reset role;
    if py_code is distinct from 'P0001' then
      raise exception 'FAIL: a paper short of a question was started (got %)', coalesce(py_code, 'an attempt');
    end if;
    n := n + 1;
  end;

  -- ===== A student's own test (migration 27, DEC-82) =====
  -- start_own_test makes a test that belongs to one student and starts it, all or nothing:
  -- the plan, the scope, the daily limit; the test is the owner's alone and is taken once.
  declare
    ot_tag text := replace(gen_random_uuid()::text, '-', '');
    ot_s uuid := gen_random_uuid();
    ot_s2 uuid := gen_random_uuid();          -- another subject, for a chapter that does not belong
    ot_c uuid := gen_random_uuid();           -- six easy questions
    ot_c2 uuid := gen_random_uuid();          -- two hard questions
    ot_c_other uuid := gen_random_uuid();     -- a chapter of the other subject
    ot_py uuid;                               -- the previous-year subject
    ot_u1 uuid := gen_random_uuid();
    ot_u2 uuid := gen_random_uuid();
    ot_u3 uuid := gen_random_uuid();          -- no plan
    ot_pay uuid;
    ot_att uuid;
    ot_test uuid;
    ot_first uuid;                            -- u1's first own test
    ot_row public.tests%rowtype;
    ot_n bigint;
    ot_code text;
    ot_state text;
    ot_stats jsonb;
    ot_opts jsonb := '[{"key":"A","text":"one"},{"key":"B","text":"two"}]'::jsonb;
    ot_sig text := 'public.start_own_test(uuid, text, uuid, uuid, public.difficulty, integer, integer, integer)';
  begin
    if has_function_privilege('authenticated', ot_sig, 'execute') or has_function_privilege('anon', ot_sig, 'execute') then
      raise exception 'FAIL: start_own_test is executable by signed-in or anonymous users';
    end if;
    if not has_function_privilege('service_role', ot_sig, 'execute') then
      raise exception 'FAIL: service_role cannot execute start_own_test';
    end if;
    n := n + 2;

    -- Fixtures.
    insert into public.subjects (id, name, slug) values
      (ot_s, 'RLS own ' || ot_tag, 'rls-own-' || ot_tag), (ot_s2, 'RLS own two ' || ot_tag, 'rls-own-two-' || ot_tag);
    insert into public.chapters (id, subject_id, name) values
      (ot_c, ot_s, 'RLS own A ' || ot_tag), (ot_c2, ot_s, 'RLS own B ' || ot_tag), (ot_c_other, ot_s2, 'RLS own C ' || ot_tag);
    with made as (
      insert into public.questions (subject_id, chapter_id, stem, options, difficulty, status)
      select ot_s, case when g <= 6 then ot_c else ot_c2 end, 'RLS own q' || g || ' ' || ot_tag, ot_opts,
             (case when g <= 6 then 'easy' else 'hard' end)::public.difficulty, 'published'
      from generate_series(1, 8) g
      returning id
    )
    insert into public.question_solutions (question_id, correct_option, explanation) select id, 'A', 'because' from made;
    insert into auth.users (id, email, raw_user_meta_data) values
      (ot_u1, 'rls-ot1-' || ot_tag || '@example.test', jsonb_build_object('full_name', 'Own S1', 'mobile', '+919400000041')),
      (ot_u2, 'rls-ot2-' || ot_tag || '@example.test', jsonb_build_object('full_name', 'Own S2', 'mobile', '+919400000042')),
      (ot_u3, 'rls-ot3-' || ot_tag || '@example.test', jsonb_build_object('full_name', 'Own S3', 'mobile', '+919400000043'));
    insert into public.payments (user_id, plan_id, razorpay_order_id, razorpay_payment_id, amount_paise, status, paid_at)
      values (ot_u1, p, 'order_ot_1_' || ot_tag, 'pay_ot_1_' || ot_tag, 500, 'paid', now()) returning id into ot_pay;
    insert into public.subscriptions (user_id, plan_id, payment_id, status, starts_at, ends_at)
      values (ot_u1, p, ot_pay, 'active', now() - interval '1 day', now() + interval '20 days');
    insert into public.payments (user_id, plan_id, razorpay_order_id, razorpay_payment_id, amount_paise, status, paid_at)
      values (ot_u2, p, 'order_ot_2_' || ot_tag, 'pay_ot_2_' || ot_tag, 500, 'paid', now()) returning id into ot_pay;
    insert into public.subscriptions (user_id, plan_id, payment_id, status, starts_at, ends_at)
      values (ot_u2, p, ot_pay, 'active', now() - interval '1 day', now() + interval '20 days');
    -- An own test of u2 that was never started (the function always starts the test it
    -- makes; this row stands for one made another way). Older than a day: not in a count.
    ot_test := gen_random_uuid();
    insert into public.tests (id, title, test_type, subject_id, duration_minutes, question_count, is_published, owner_id, created_at)
      values (ot_test, 'RLS own bare ' || ot_tag, 'subject', ot_s, 9, 4, true, ot_u2, now() - interval '30 hours');
    select id into ot_py from public.subjects where is_previous_year;
    if ot_py is null then raise exception 'FAIL: the papers block left no previous-year subject for this block'; end if;

    -- A signed-in student cannot call it.
    perform set_config('request.jwt.claims', json_build_object('sub', ot_u1::text, 'role', 'authenticated')::text, true);
    set local role authenticated;
    ok := false;
    begin
      perform public.start_own_test(ot_u1, 'x', ot_s, null, null, 4, 9, 2);
    exception when insufficient_privilege then ok := true;
    end;
    -- Nor make a test of their own by writing the row.
    ot_code := null;
    begin
      insert into public.tests (title, test_type, subject_id, duration_minutes, question_count, is_published, owner_id)
        values ('RLS own forged ' || ot_tag, 'subject', ot_s, 9, 4, true, ot_u1);
    exception when others then get stacked diagnostics ot_code = returned_sqlstate;
    end;
    reset role;
    if not ok then raise exception 'FAIL: a student can call start_own_test'; end if;
    if ot_code is distinct from '42501' then
      raise exception 'FAIL: a student can insert a test row of their own (got %)', coalesce(ot_code, 'no error');
    end if;
    n := n + 2;

    perform set_config('request.jwt.claims', '{"role":"service_role"}', true);
    set local role service_role;

    -- A subject test of the student's own: the row and its one attempt.
    ot_att := public.start_own_test(ot_u1, '  My test: RLS own  ', ot_s, null, null, 4, 9, 2);
    select t.* into ot_row from public.tests t join public.attempts a on a.test_id = t.id where a.id = ot_att;
    ot_first := ot_row.id;
    if ot_row.owner_id is distinct from ot_u1 or ot_row.created_by is distinct from ot_u1 or ot_row.title <> 'My test: RLS own'
       or ot_row.test_type::text <> 'subject' or ot_row.subject_id <> ot_s or ot_row.chapter_id is not null
       or ot_row.question_count <> 4 or ot_row.duration_minutes <> 9 or not ot_row.is_published or ot_row.difficulty is not null then
      raise exception 'FAIL: the own test row is not what was asked for: %', to_jsonb(ot_row);
    end if;
    if (select count(*) from public.attempt_questions aq join public.questions q on q.id = aq.question_id
        where aq.attempt_id = ot_att and q.subject_id = ot_s) <> 4
       or (select count(*) from public.attempt_questions where attempt_id = ot_att) <> 4
       or (select user_id from public.attempts where id = ot_att) <> ot_u1
       or (select round(extract(epoch from (deadline_at - started_at))) from public.attempts where id = ot_att) <> 540 then
      raise exception 'FAIL: the own test attempt is not 4 questions of the subject, 9 minutes, the student''s';
    end if;
    n := n + 2;

    -- While it runs, another own test is refused (one test at a time) and leaves no row.
    ot_code := null;
    begin
      perform public.start_own_test(ot_u1, 'My test: second', ot_s, null, null, 4, 9, 2);
    exception when others then get stacked diagnostics ot_code = returned_sqlstate;
    end;
    if ot_code is distinct from '23505' or (select count(*) from public.tests where owner_id = ot_u1) <> 1 then
      raise exception 'FAIL: a second own test while one runs was not refused cleanly (got %)', coalesce(ot_code, 'an attempt');
    end if;
    n := n + 1;
    reset role;
    update public.attempts set status = 'submitted', submitted_at = now() where id = ot_att;

    -- The owner's alone: another student does not see it and cannot start it; the owner
    -- sees it; a visitor sees nothing; an admin sees it.
    perform set_config('request.jwt.claims', json_build_object('sub', ot_u2::text, 'role', 'authenticated')::text, true);
    set local role authenticated;
    select count(*) into ot_n from public.tests where id = ot_first;
    reset role;
    if ot_n <> 0 then raise exception 'FAIL: a student can read another student''s own test'; end if;
    perform set_config('request.jwt.claims', json_build_object('sub', ot_u1::text, 'role', 'authenticated')::text, true);
    set local role authenticated;
    select count(*) into ot_n from public.tests where id = ot_first;
    reset role;
    if ot_n <> 1 then raise exception 'FAIL: a student cannot read their own test'; end if;
    perform set_config('request.jwt.claims', json_build_object('sub', adm::text, 'role', 'authenticated')::text, true);
    set local role authenticated;
    select count(*) into ot_n from public.tests where id = ot_first;
    reset role;
    if ot_n <> 1 then raise exception 'FAIL: an admin cannot read a student''s own test'; end if;
    n := n + 3;

    perform set_config('request.jwt.claims', '{"role":"service_role"}', true);
    set local role service_role;
    -- Another student cannot start it, and the owner cannot start it a second time; nor
    -- can another student start an own test that nobody has taken yet.
    foreach ot_state in array array['another student', 'the owner again', 'another student before its owner'] loop
      ot_code := null;
      begin
        if ot_state = 'another student before its owner' then
          perform public.start_test_attempt(ot_u1, ot_test);
        else
          perform public.start_test_attempt(case when ot_state = 'another student' then ot_u2 else ot_u1 end, ot_first);
        end if;
      exception when others then get stacked diagnostics ot_code = returned_sqlstate;
      end;
      if ot_code is distinct from 'P0002' then
        raise exception 'FAIL: an own test was started by % (got %)', ot_state, coalesce(ot_code, 'an attempt');
      end if;
    end loop;
    n := n + 3;

    -- A chapter test with a difficulty: the chapter implies its subject.
    ot_att := public.start_own_test(ot_u1, 'My test: chapter', null, ot_c2, 'hard', 2, 9, 2);
    select t.* into ot_row from public.tests t join public.attempts a on a.test_id = t.id where a.id = ot_att;
    if ot_row.test_type::text <> 'chapter' or ot_row.subject_id <> ot_s or ot_row.chapter_id <> ot_c2 or ot_row.difficulty::text <> 'hard'
       or (select count(*) from public.attempt_questions aq join public.questions q on q.id = aq.question_id
           where aq.attempt_id = ot_att and q.chapter_id = ot_c2 and q.difficulty = 'hard') <> 2 then
      raise exception 'FAIL: the own chapter test is not two hard questions of its chapter: %', to_jsonb(ot_row);
    end if;
    n := n + 1;
    reset role;
    update public.attempts set status = 'submitted', submitted_at = now() where id = ot_att;

    perform set_config('request.jwt.claims', '{"role":"service_role"}', true);
    set local role service_role;
    -- The limit (2 here): the third in 24 hours is refused and leaves no row.
    ot_code := null;
    begin
      perform public.start_own_test(ot_u1, 'My test: third', ot_s, null, null, 4, 9, 2);
    exception when others then get stacked diagnostics ot_code = returned_sqlstate;
    end;
    if ot_code is distinct from 'OT001' or (select count(*) from public.tests where owner_id = ot_u1) <> 2 then
      raise exception 'FAIL: the third own test in a day was not refused with OT001 (got %)', coalesce(ot_code, 'an attempt');
    end if;
    -- Another student has their own count.
    ot_att := public.start_own_test(ot_u2, 'My test: other', ot_s, null, null, 4, 9, 2);
    n := n + 2;
    reset role;
    update public.attempts set status = 'submitted', submitted_at = now() where id = ot_att;
    -- A test made more than 24 hours ago no longer counts.
    update public.tests set created_at = now() - interval '25 hours' where id = ot_first;

    perform set_config('request.jwt.claims', '{"role":"service_role"}', true);
    set local role service_role;
    -- Too few questions (the subject has 8, the test asks for 9): refused, nothing kept,
    -- and it did not use up the place the old test freed.
    ot_code := null;
    begin
      perform public.start_own_test(ot_u1, 'My test: too big', ot_s, null, null, 9, 9, 2);
    exception when others then get stacked diagnostics ot_code = returned_sqlstate;
    end;
    if ot_code is distinct from 'P0001' or (select count(*) from public.tests where owner_id = ot_u1) <> 2 then
      raise exception 'FAIL: an own test that cannot be filled was not refused cleanly (got %)', coalesce(ot_code, 'an attempt');
    end if;
    ot_att := public.start_own_test(ot_u1, 'My test: after a day', ot_s, null, null, 4, 9, 2);
    n := n + 2;

    -- Refusals of the choices and the caller.
    foreach ot_state in array array['no plan', 'chapter of another subject', 'unknown chapter', 'unknown subject',
                                    'previous-year subject', 'no length', 'no time', 'no limit', 'empty title'] loop
      ot_code := null;
      begin
        case ot_state
          when 'no plan' then perform public.start_own_test(ot_u3, 'x', ot_s, null, null, 4, 9, 2);
          when 'chapter of another subject' then perform public.start_own_test(ot_u2, 'x', ot_s, ot_c_other, null, 4, 9, 9);
          when 'unknown chapter' then perform public.start_own_test(ot_u2, 'x', null, gen_random_uuid(), null, 4, 9, 9);
          when 'unknown subject' then perform public.start_own_test(ot_u2, 'x', gen_random_uuid(), null, null, 4, 9, 9);
          when 'previous-year subject' then perform public.start_own_test(ot_u2, 'x', ot_py, null, null, 1, 9, 9);
          when 'no length' then perform public.start_own_test(ot_u2, 'x', ot_s, null, null, 0, 9, 9);
          when 'no time' then perform public.start_own_test(ot_u2, 'x', ot_s, null, null, 4, 0, 9);
          when 'no limit' then perform public.start_own_test(ot_u2, 'x', ot_s, null, null, 4, 9, 0);
          else perform public.start_own_test(ot_u2, '   ', ot_s, null, null, 4, 9, 9);
        end case;
      exception when others then get stacked diagnostics ot_code = returned_sqlstate;
      end;
      if ot_code is distinct from (case ot_state when 'no plan' then '42501' when 'unknown chapter' then 'P0002'
                                                 when 'unknown subject' then 'P0002' else '22023' end) then
        raise exception 'FAIL: an own test with % was not refused as expected (got %)', ot_state, coalesce(ot_code, 'an attempt');
      end if;
    end loop;
    n := n + 9;

    -- The admin overview lists the admin's tests, not the students' own.
    ot_stats := public.admin_dashboard_stats();
    reset role;
    if exists (select 1 from jsonb_array_elements(ot_stats->'tests') el
               where (el->>'id')::uuid in (select id from public.tests where owner_id is not null)) then
      raise exception 'FAIL: the admin overview lists a student''s own test';
    end if;
    n := n + 1;
  end;

  -- ===== Referrals (migration 29, DEC-83) =====
  -- Every profile has a code; the sign-up trigger records whose code a new student typed;
  -- the admin's list says who has paid and in what order; the cashback mark is for a
  -- referral that counts. Nothing rewards anyone and the payment path is untouched.
  declare
    rf_tag text := replace(gen_random_uuid()::text, '-', '');
    rf_r uuid := gen_random_uuid();     -- the referrer
    rf_f1 uuid := gen_random_uuid();    -- joined with the code, pays first
    rf_f2 uuid := gen_random_uuid();    -- joined with the code, pays second
    rf_f3 uuid := gen_random_uuid();    -- joined with the code, never pays
    rf_x uuid := gen_random_uuid();     -- typed a code that is nobody's
    rf_y uuid := gen_random_uuid();     -- typed the admin's code
    rf_code text;
    rf_pay1 uuid;
    rf_row record;
    rf_j jsonb;
    rf_n bigint;
    rf_code_err text;
    rf_state text;
    rf_fn text;
    rf_stamp timestamptz;
  begin
    foreach rf_fn in array array['public.admin_referrals(integer)', 'public.admin_set_referral_cashback(uuid, uuid, boolean, integer)',
                                 'public.referral_summary(uuid)', 'public.new_referral_code()'] loop
      if has_function_privilege('authenticated', rf_fn, 'execute') or has_function_privilege('anon', rf_fn, 'execute') then
        raise exception 'FAIL: % is executable by signed-in or anonymous users', rf_fn;
      end if;
      if rf_fn <> 'public.new_referral_code()' and not has_function_privilege('service_role', rf_fn, 'execute') then
        raise exception 'FAIL: service_role cannot execute %', rf_fn;
      end if;
    end loop;
    n := n + 2;

    -- Every profile has its own code, in capitals and digits.
    if exists (select 1 from public.profiles where referral_code is null or referral_code !~ '^[0-9A-Z]{8}$')
       or (select count(*) from public.profiles) <> (select count(distinct referral_code) from public.profiles) then
      raise exception 'FAIL: a profile has no referral code, a malformed one or a shared one';
    end if;
    n := n + 1;

    -- The referrer signs up and gets a code; friends type it (in small letters, with
    -- spaces), a code that is nobody's, and the admin's code.
    insert into auth.users (id, email, raw_user_meta_data) values
      (rf_r, 'rls-rf-r-' || rf_tag || '@example.test', jsonb_build_object('full_name', 'Ref Errer', 'mobile', '+919400000051'));
    select referral_code into rf_code from public.profiles where id = rf_r;
    insert into auth.users (id, email, raw_user_meta_data) values
      (rf_f1, 'rls-rf-1-' || rf_tag || '@example.test', jsonb_build_object('full_name', 'Friend One', 'mobile', '+919400000052', 'referral_code', '  ' || lower(rf_code) || ' ')),
      (rf_f2, 'rls-rf-2-' || rf_tag || '@example.test', jsonb_build_object('full_name', 'Friend Two', 'mobile', '+919400000053', 'referral_code', rf_code)),
      (rf_f3, 'rls-rf-3-' || rf_tag || '@example.test', jsonb_build_object('full_name', 'Friend Three', 'mobile', '+919400000054', 'referral_code', rf_code)),
      (rf_x, 'rls-rf-x-' || rf_tag || '@example.test', jsonb_build_object('full_name', 'No Friend', 'mobile', '+919400000055', 'referral_code', 'NOBODY99')),
      (rf_y, 'rls-rf-y-' || rf_tag || '@example.test', jsonb_build_object('full_name', 'Admin Friend', 'mobile', '+919400000056',
                                                                         'referral_code', (select referral_code from public.profiles where id = adm)));
    if (select count(*) from public.profiles where id in (rf_f1, rf_f2, rf_f3) and referred_by = rf_r) <> 3 then
      raise exception 'FAIL: a student who typed a student''s code is not recorded as referred by them';
    end if;
    if (select referral_code_used from public.profiles where id = rf_f1) <> lower(rf_code) then
      raise exception 'FAIL: the typed referral code is not kept as typed (trimmed)';
    end if;
    if (select referred_by from public.profiles where id = rf_x) is not null
       or (select referral_code_used from public.profiles where id = rf_x) <> 'NOBODY99'
       or (select referred_by from public.profiles where id = rf_y) is not null then
      raise exception 'FAIL: a code that is nobody''s, or an admin''s code, made a referral (or lost the sign-up)';
    end if;
    n := n + 3;

    -- A student cannot give themselves a referrer, a code or a cashback mark.
    perform set_config('request.jwt.claims', json_build_object('sub', rf_x::text, 'role', 'authenticated')::text, true);
    set local role authenticated;
    foreach rf_state in array array['referred_by', 'referral_code', 'referral_cashback_paid_at'] loop
      ok := false;
      begin
        if rf_state = 'referred_by' then update public.profiles set referred_by = rf_r where id = rf_x;
        elsif rf_state = 'referral_code' then update public.profiles set referral_code = 'AAAAAAAA' where id = rf_x;
        else update public.profiles set referral_cashback_paid_at = now() where id = rf_x;
        end if;
      exception when insufficient_privilege then ok := true;
      end;
      if not ok then reset role; raise exception 'FAIL: a student can change their own %', rf_state; end if;
    end loop;
    -- Nor call the functions, nor read another student's code.
    ok := false;
    begin
      perform public.referral_summary(rf_x);
    exception when insufficient_privilege then ok := true;
    end;
    select count(*) into rf_n from public.profiles where id = rf_r;
    reset role;
    if not ok then raise exception 'FAIL: a student can call referral_summary'; end if;
    if rf_n <> 0 then raise exception 'FAIL: a student can read another student''s profile and code'; end if;
    n := n + 5;

    -- The row's own rules: no self-referral, no cashback mark without a referrer.
    foreach rf_state in array array['self', 'mark'] loop
      ok := false;
      begin
        if rf_state = 'self' then update public.profiles set referred_by = id where id = rf_x;
        else update public.profiles set referral_cashback_paid_at = now() where id = rf_x;
        end if;
      exception when check_violation then ok := true;
      end;
      if not ok then raise exception 'FAIL: the profiles table accepts a referral that is wrong (%)', rf_state; end if;
    end loop;
    n := n + 2;

    perform set_config('request.jwt.claims', '{"role":"service_role"}', true);
    set local role service_role;
    -- Before anyone pays: three joined, none paid; nothing counts; no mark can be set.
    rf_j := public.referral_summary(rf_r);
    if rf_j <> jsonb_build_object('code', rf_code, 'joined', 3, 'paid', 0) then
      raise exception 'FAIL: the referral summary before any payment is %', rf_j;
    end if;
    if (select count(*) from public.admin_referrals(1000) where referrer_id = rf_r) <> 3
       or exists (select 1 from public.admin_referrals(1000) where referrer_id = rf_r and (first_paid_at is not null or paid_rank is not null)) then
      raise exception 'FAIL: the admin list before any payment is not three unpaid referrals';
    end if;
    rf_code_err := null;
    begin
      perform public.admin_set_referral_cashback(rf_f1, adm, true, 10);
    exception when others then get stacked diagnostics rf_code_err = returned_sqlstate;
    end;
    if rf_code_err is distinct from '22023' then
      raise exception 'FAIL: a cashback was marked for a student who has not paid (got %)', coalesce(rf_code_err, 'no error');
    end if;
    n := n + 3;
    reset role;

    -- f1 pays, then f2 (a created order and a failed one of f3 are not payments).
    insert into public.payments (user_id, plan_id, razorpay_order_id, razorpay_payment_id, amount_paise, status, paid_at)
      values (rf_f1, p, 'order_rf_1_' || rf_tag, 'pay_rf_1_' || rf_tag, 500, 'paid', now() - interval '2 hours') returning id into rf_pay1;
    insert into public.payments (user_id, plan_id, razorpay_order_id, razorpay_payment_id, amount_paise, status, paid_at) values
      (rf_f1, p, 'order_rf_1b_' || rf_tag, 'pay_rf_1b_' || rf_tag, 500, 'paid', now() - interval '1 hour'),
      (rf_f2, p, 'order_rf_2_' || rf_tag, 'pay_rf_2_' || rf_tag, 500, 'paid', now() - interval '30 minutes');
    insert into public.payments (user_id, plan_id, razorpay_order_id, amount_paise, status) values
      (rf_f3, p, 'order_rf_3_' || rf_tag, 500, 'created'), (rf_f3, p, 'order_rf_3b_' || rf_tag, 500, 'failed');

    perform set_config('request.jwt.claims', '{"role":"service_role"}', true);
    set local role service_role;
    rf_j := public.referral_summary(rf_r);
    if (rf_j->>'joined')::int <> 3 or (rf_j->>'paid')::int <> 2 then
      raise exception 'FAIL: the referral summary after two friends paid is %', rf_j;
    end if;
    -- The list: f1 first (by the first of its two payments), f2 second, f3 unpaid; with
    -- the referrer's name, email and code and the friend's email.
    select * into rf_row from public.admin_referrals(1000) where student_id = rf_f1;
    if rf_row.paid_rank <> 1 or rf_row.first_paid_at > now() - interval '110 minutes' or rf_row.referrer_code <> rf_code
       or rf_row.referrer_name <> 'Ref Errer' or rf_row.referrer_email <> 'rls-rf-r-' || rf_tag || '@example.test'
       or rf_row.student_email <> 'rls-rf-1-' || rf_tag || '@example.test' or rf_row.cashback_paid_at is not null then
      raise exception 'FAIL: the first friend''s row in the admin list is %', to_jsonb(rf_row);
    end if;
    if (select paid_rank from public.admin_referrals(1000) where student_id = rf_f2) <> 2
       or (select paid_rank from public.admin_referrals(1000) where student_id = rf_f3) is not null
       or (select first_paid_at from public.admin_referrals(1000) where student_id = rf_f3) is not null then
      raise exception 'FAIL: the second and the unpaid friend are not ranked 2 and not at all';
    end if;
    if (select count(*) from public.admin_referrals(2)) <> 2 or (select count(*) from public.admin_referrals(0)) <> 0 then
      raise exception 'FAIL: admin_referrals does not keep to its limit';
    end if;
    n := n + 4;

    -- The mark: set for a referral that counts, kept as first set, cleared, and refused
    -- past the cap, for a student who was not referred and for one who does not exist.
    perform public.admin_set_referral_cashback(rf_f1, adm, true, 10);
    select referral_cashback_paid_at into rf_stamp from public.profiles where id = rf_f1;
    if rf_stamp is null or (select referral_cashback_paid_by from public.profiles where id = rf_f1) <> adm then
      raise exception 'FAIL: the cashback mark was not stored with the admin';
    end if;
    perform public.admin_set_referral_cashback(rf_f1, adm, true, 10);
    if (select referral_cashback_paid_at from public.profiles where id = rf_f1) <> rf_stamp then
      raise exception 'FAIL: marking a cashback twice changed when it was paid';
    end if;
    if (select cashback_paid_at from public.admin_referrals(1000) where student_id = rf_f1) is null then
      raise exception 'FAIL: the admin list does not show the cashback mark';
    end if;
    perform public.admin_set_referral_cashback(rf_f1, adm, false, 10);
    if (select referral_cashback_paid_at from public.profiles where id = rf_f1) is not null
       or (select referral_cashback_paid_by from public.profiles where id = rf_f1) is not null then
      raise exception 'FAIL: clearing a cashback mark left it';
    end if;
    foreach rf_state in array array['past the cap', 'within the cap', 'not referred', 'unknown', 'no cap'] loop
      rf_code_err := null;
      begin
        case rf_state
          when 'past the cap' then perform public.admin_set_referral_cashback(rf_f2, adm, true, 1);
          when 'within the cap' then perform public.admin_set_referral_cashback(rf_f2, adm, true, 2);
          when 'not referred' then perform public.admin_set_referral_cashback(rf_x, adm, true, 10);
          when 'unknown' then perform public.admin_set_referral_cashback(gen_random_uuid(), adm, true, 10);
          else perform public.admin_set_referral_cashback(rf_f1, adm, true, 0);
        end case;
      exception when others then get stacked diagnostics rf_code_err = returned_sqlstate;
      end;
      if rf_code_err is distinct from (case rf_state when 'past the cap' then '22023' when 'no cap' then '22023'
                                                     when 'within the cap' then null else 'P0002' end) then
        raise exception 'FAIL: a cashback mark (%) was not handled as expected (got %)', rf_state, coalesce(rf_code_err, 'no error');
      end if;
    end loop;
    n := n + 9;
    reset role;

    -- A refund marked on both of f1's payments: f1 no longer counts, f2 moves up to first,
    -- and f1's cashback can no longer be marked.
    update public.payments set status = 'refunded' where user_id = rf_f1;
    perform set_config('request.jwt.claims', '{"role":"service_role"}', true);
    set local role service_role;
    if (select paid_rank from public.admin_referrals(1000) where student_id = rf_f1) is not null
       or (select paid_rank from public.admin_referrals(1000) where student_id = rf_f2) <> 1
       or (public.referral_summary(rf_r)->>'paid')::int <> 1 then
      raise exception 'FAIL: a refunded friend still counts as a paid referral';
    end if;
    rf_code_err := null;
    begin
      perform public.admin_set_referral_cashback(rf_f1, adm, true, 10);
    exception when others then get stacked diagnostics rf_code_err = returned_sqlstate;
    end;
    reset role;
    if rf_code_err is distinct from '22023' then
      raise exception 'FAIL: a cashback was marked for a refunded friend (got %)', coalesce(rf_code_err, 'no error');
    end if;
    n := n + 2;
  end;

  -- ===== Free chapters and free papers (migrations 31 and 32, DEC-87) =====
  -- A student WITHOUT a plan practises a chapter that is marked free, takes the paper of a
  -- free chapter of the previous-year subject, and reads the published questions of free
  -- chapters. Nothing wider: not a subject, not another test, not a test of their own.
  declare
    ft_tag text := replace(gen_random_uuid()::text, '-', '');
    ft_s uuid := gen_random_uuid();
    ft_c_free uuid := gen_random_uuid();     -- free chapter, two published questions and a draft
    ft_c_paid uuid := gen_random_uuid();     -- paid chapter, two published questions
    ft_py uuid;                              -- the previous-year subject
    ft_p_free uuid := gen_random_uuid();     -- a free paper (a chapter of it)
    ft_p_paid uuid := gen_random_uuid();     -- a paid paper
    ft_u uuid := gen_random_uuid();          -- a student with no plan
    ft_t_free uuid := gen_random_uuid();
    ft_t_paid uuid := gen_random_uuid();
    ft_t_chapter uuid := gen_random_uuid();  -- an ordinary chapter test on the free chapter
    ft_t_mock uuid := gen_random_uuid();
    ft_att uuid;
    ft_q uuid;
    ft_n bigint;
    ft_code text;
    ft_state text;
    ft_rec record;
    ft_opts jsonb := '[{"key":"A","text":"one"},{"key":"B","text":"two"}]'::jsonb;
  begin
    if has_function_privilege('authenticated', 'public.chapter_is_free(uuid)', 'execute')
       or has_function_privilege('anon', 'public.chapter_is_free(uuid)', 'execute') then
      raise exception 'FAIL: chapter_is_free is executable by signed-in or anonymous users';
    end if;
    n := n + 1;

    -- Fixtures.
    select id into ft_py from public.subjects where is_previous_year;
    if ft_py is null then raise exception 'FAIL: no previous-year subject for the free tier block'; end if;
    insert into public.subjects (id, name, slug) values (ft_s, 'RLS free ' || ft_tag, 'rls-free-' || ft_tag);
    insert into public.chapters (id, subject_id, name, is_free) values
      (ft_c_free, ft_s, 'RLS free chapter ' || ft_tag, true), (ft_c_paid, ft_s, 'RLS paid chapter ' || ft_tag, false),
      (ft_p_free, ft_py, 'RLS free paper ' || ft_tag, true), (ft_p_paid, ft_py, 'RLS paid paper ' || ft_tag, false);
    with made as (
      insert into public.questions (subject_id, chapter_id, stem, options, difficulty, status, paper_position)
      select x.subject_id, x.chapter_id, 'RLS free q ' || x.label || ' ' || ft_tag, ft_opts, x.difficulty::public.difficulty, x.status::public.question_status, x.pos
      from (values
        (ft_s, ft_c_free, 'f1', 'easy', 'published', null::int), (ft_s, ft_c_free, 'f2', 'easy', 'published', null), (ft_s, ft_c_free, 'f3', 'easy', 'draft', null),
        (ft_s, ft_c_paid, 'p1', 'easy', 'published', null), (ft_s, ft_c_paid, 'p2', 'easy', 'published', null),
        (ft_py, ft_p_free, 'fp1', null, 'published', 1), (ft_py, ft_p_free, 'fp2', null, 'published', 2),
        (ft_py, ft_p_paid, 'pp1', null, 'published', 1)
      ) as x(subject_id, chapter_id, label, difficulty, status, pos)
      returning id
    )
    insert into public.question_solutions (question_id, correct_option, explanation) select id, 'A', 'because' from made;
    insert into auth.users (id, email, raw_user_meta_data) values
      (ft_u, 'rls-ft-' || ft_tag || '@example.test', jsonb_build_object('full_name', 'Free Student', 'mobile', '+919400000061'));
    insert into public.tests (id, title, test_type, subject_id, chapter_id, duration_minutes, question_count, is_published) values
      (ft_t_free, 'RLS free paper ' || ft_tag, 'chapter', ft_py, ft_p_free, 7, 2, true),
      (ft_t_paid, 'RLS paid paper ' || ft_tag, 'chapter', ft_py, ft_p_paid, 7, 1, true),
      (ft_t_chapter, 'RLS free chapter test ' || ft_tag, 'chapter', ft_s, ft_c_free, 7, 1, true);
    insert into public.tests (id, title, test_type, duration_minutes, question_count, is_published)
      values (ft_t_mock, 'RLS free mock ' || ft_tag, 'mock', 7, 1, true);

    -- What the student without a plan reads: the published questions of the free chapter
    -- and the free paper, none of the paid ones, no draft, and never an answer key.
    perform set_config('request.jwt.claims', json_build_object('sub', ft_u::text, 'role', 'authenticated')::text, true);
    set local role authenticated;
    select count(*) into ft_n from public.questions where chapter_id in (ft_c_free, ft_p_free);
    if ft_n <> 4 then reset role; raise exception 'FAIL: a student without a plan reads % questions of the free chapter and paper, not 4', ft_n; end if;
    select count(*) into ft_n from public.questions where chapter_id in (ft_c_paid, ft_p_paid);
    if ft_n <> 0 then reset role; raise exception 'FAIL: a student without a plan reads questions of a paid chapter or paper'; end if;
    ok := false;
    begin
      select count(*) into ft_n from public.question_solutions;
      ok := ft_n = 0;
    exception when insufficient_privilege then ok := true;
    end;
    -- Nor can a student mark a chapter free.
    update public.chapters set is_free = true where id = ft_c_paid;
    get diagnostics rc = row_count;
    reset role;
    if not ok then raise exception 'FAIL: a student without a plan reads answer keys'; end if;
    if rc <> 0 or (select is_free from public.chapters where id = ft_c_paid) then
      raise exception 'FAIL: a student can mark a chapter free';
    end if;
    n := n + 4;
    -- A visitor who is not signed in reads no question at all.
    perform set_config('request.jwt.claims', '{"role":"anon"}', true);
    set local role anon;
    ok := false;
    begin
      select count(*) into ft_n from public.questions where chapter_id = ft_c_free;
      ok := ft_n = 0;
    exception when insufficient_privilege then ok := true;
    end;
    reset role;
    if not ok then raise exception 'FAIL: a visitor reads the questions of a free chapter'; end if;
    n := n + 1;

    perform set_config('request.jwt.claims', '{"role":"service_role"}', true);
    set local role service_role;

    -- Practice: the free chapter, and only its published questions; nothing wider.
    ft_att := public.start_practice_attempt(ft_u, 2500, null, ft_c_free);
    if (select count(*) from public.attempt_questions where attempt_id = ft_att) <> 2
       or exists (select 1 from public.attempt_questions aq join public.questions q on q.id = aq.question_id
                  where aq.attempt_id = ft_att and q.chapter_id <> ft_c_free) then
      raise exception 'FAIL: free practice is not the two published questions of the free chapter';
    end if;
    foreach ft_state in array array['paid chapter', 'subject', 'whole bank', 'unknown chapter'] loop
      ft_code := null;
      begin
        case ft_state
          when 'paid chapter' then perform public.start_practice_attempt(ft_u, 2500, null, ft_c_paid);
          when 'subject' then perform public.start_practice_attempt(ft_u, 2500, ft_s, null);
          when 'whole bank' then perform public.start_practice_attempt(ft_u, 10);
          else perform public.start_practice_attempt(ft_u, 10, null, gen_random_uuid());
        end case;
      exception when others then get stacked diagnostics ft_code = returned_sqlstate;
      end;
      if ft_code is distinct from '42501' then
        raise exception 'FAIL: practice of a % without a plan was not refused with 42501 (got %)', ft_state, coalesce(ft_code, 'a session');
      end if;
    end loop;
    n := n + 5;

    -- An answer in the free session is judged and its key returned; the same call for a
    -- session that is not of a free chapter is refused (the paid chapter made free for a
    -- moment to open a session there, then paid again).
    select aq.question_id into ft_q from public.attempt_questions aq where aq.attempt_id = ft_att order by aq.position limit 1;
    select * into ft_rec from public.record_practice_answer(ft_u, ft_att, ft_q, 'A');
    if ft_rec.o_is_correct is not true or ft_rec.o_explanation <> 'because' then
      raise exception 'FAIL: an answer in a free practice session was not judged: %', to_jsonb(ft_rec);
    end if;
    reset role;
    update public.attempts set status = 'submitted', submitted_at = now() where id = ft_att;
    update public.chapters set is_free = true where id = ft_c_paid;
    perform set_config('request.jwt.claims', '{"role":"service_role"}', true);
    set local role service_role;
    ft_att := public.start_practice_attempt(ft_u, 2500, null, ft_c_paid);
    reset role;
    update public.chapters set is_free = false where id = ft_c_paid;
    perform set_config('request.jwt.claims', '{"role":"service_role"}', true);
    set local role service_role;
    select aq.question_id into ft_q from public.attempt_questions aq where aq.attempt_id = ft_att order by aq.position limit 1;
    ft_code := null;
    begin
      perform public.record_practice_answer(ft_u, ft_att, ft_q, 'A');
    exception when others then get stacked diagnostics ft_code = returned_sqlstate;
    end;
    if ft_code is distinct from '42501' then
      raise exception 'FAIL: an answer in a session of a chapter that is no longer free was accepted (got %)', coalesce(ft_code, 'an answer');
    end if;
    n := n + 2;
    reset role;
    update public.attempts set status = 'submitted', submitted_at = now() where id = ft_att;

    perform set_config('request.jwt.claims', '{"role":"service_role"}', true);
    set local role service_role;
    -- Tests: the free paper starts; a paid paper, an ordinary chapter test on the free
    -- chapter, a mock test and a test of the student's own all need a plan.
    ft_att := public.start_test_attempt(ft_u, ft_t_free);
    if (select count(*) from public.attempt_questions where attempt_id = ft_att) <> 2 then
      raise exception 'FAIL: the free paper did not start with its two questions';
    end if;
    reset role;
    update public.attempts set status = 'submitted', submitted_at = now() where id = ft_att;
    perform set_config('request.jwt.claims', '{"role":"service_role"}', true);
    set local role service_role;
    foreach ft_state in array array['paid paper', 'chapter test on the free chapter', 'mock test', 'own test'] loop
      ft_code := null;
      begin
        case ft_state
          when 'paid paper' then perform public.start_test_attempt(ft_u, ft_t_paid);
          when 'chapter test on the free chapter' then perform public.start_test_attempt(ft_u, ft_t_chapter);
          when 'mock test' then perform public.start_test_attempt(ft_u, ft_t_mock);
          else perform public.start_own_test(ft_u, 'x', null, ft_c_free, null, 1, 9, 5);
        end case;
      exception when others then get stacked diagnostics ft_code = returned_sqlstate;
      end;
      if ft_code is distinct from '42501' then
        raise exception 'FAIL: a % without a plan was not refused with 42501 (got %)', ft_state, coalesce(ft_code, 'an attempt');
      end if;
    end loop;
    n := n + 5;
    reset role;

    -- A free chapter that is deactivated, or whose subject is, is not free any more.
    update public.chapters set is_active = false where id = ft_c_free;
    perform set_config('request.jwt.claims', '{"role":"service_role"}', true);
    set local role service_role;
    ft_code := null;
    begin
      perform public.start_practice_attempt(ft_u, 2500, null, ft_c_free);
    exception when others then get stacked diagnostics ft_code = returned_sqlstate;
    end;
    reset role;
    if ft_code is distinct from '42501' then
      raise exception 'FAIL: a deactivated free chapter can still be practised without a plan (got %)', coalesce(ft_code, 'a session');
    end if;
    perform set_config('request.jwt.claims', json_build_object('sub', ft_u::text, 'role', 'authenticated')::text, true);
    set local role authenticated;
    select count(*) into ft_n from public.questions where chapter_id = ft_c_free;
    reset role;
    if ft_n <> 0 then raise exception 'FAIL: the questions of a deactivated free chapter are still readable without a plan'; end if;
    n := n + 2;
  end;

  -- Migration 34 (release 2, D8): without a plan a student practises the whole of a
  -- subject whose active chapters are all free; an inactive chapter does not count and
  -- is never drawn. One paid active chapter makes the subject paid, also for a session
  -- already open. A subject with no active chapter, and the previous-year subject, are
  -- never free this way.
  declare
    fs_tag text := replace(gen_random_uuid()::text, '-', '');
    fs_s uuid := gen_random_uuid();          -- every active chapter free
    fs_c1 uuid := gen_random_uuid();
    fs_c2 uuid := gen_random_uuid();
    fs_c_off uuid := gen_random_uuid();      -- inactive and paid: does not count, not drawn
    fs_empty uuid := gen_random_uuid();      -- a subject with no chapter
    fs_u uuid := gen_random_uuid();          -- a student with no plan
    fs_att uuid;
    fs_q uuid;
    fs_code text;
    fs_rec record;
    fs_opts jsonb := '[{"key":"A","text":"one"},{"key":"B","text":"two"}]'::jsonb;
  begin
    if has_function_privilege('authenticated', 'public.subject_is_free(uuid)', 'execute')
       or has_function_privilege('anon', 'public.subject_is_free(uuid)', 'execute') then
      raise exception 'FAIL: subject_is_free is executable by signed-in or anonymous users';
    end if;
    n := n + 1;

    insert into public.subjects (id, name, slug) values
      (fs_s, 'RLS free subject ' || fs_tag, 'rls-free-subject-' || fs_tag),
      (fs_empty, 'RLS empty subject ' || fs_tag, 'rls-empty-subject-' || fs_tag);
    insert into public.chapters (id, subject_id, name, is_free, is_active) values
      (fs_c1, fs_s, 'RLS fs one ' || fs_tag, true, true),
      (fs_c2, fs_s, 'RLS fs two ' || fs_tag, true, true),
      (fs_c_off, fs_s, 'RLS fs off ' || fs_tag, false, false);
    with made as (
      insert into public.questions (subject_id, chapter_id, stem, options, difficulty, status)
      select fs_s, x.chapter_id, 'RLS fs q ' || x.label || ' ' || fs_tag, fs_opts, 'easy', x.status::public.question_status
      from (values (fs_c1, '1', 'published'), (fs_c1, 'd', 'draft'), (fs_c2, '2', 'published'), (fs_c_off, 'off', 'published'))
        as x(chapter_id, label, status)
      returning id
    )
    insert into public.question_solutions (question_id, correct_option, explanation) select id, 'A', 'because' from made;
    insert into auth.users (id, email, raw_user_meta_data) values
      (fs_u, 'rls-fs-' || fs_tag || '@example.test', jsonb_build_object('full_name', 'Free Subject Student', 'mobile', '+919400000062'));

    perform set_config('request.jwt.claims', '{"role":"service_role"}', true);
    set local role service_role;
    if not public.subject_is_free(fs_s) or public.subject_is_free(fs_empty) or public.subject_is_free(null)
       or exists (select 1 from public.subjects where is_previous_year and public.subject_is_free(id)) then
      raise exception 'FAIL: subject_is_free is wrong for a free, an empty, a null or the previous-year subject';
    end if;
    n := n + 1;

    -- The whole subject: its two published questions of active chapters, nothing else.
    fs_att := public.start_practice_attempt(fs_u, 2500, fs_s, null);
    if (select count(*) from public.attempt_questions where attempt_id = fs_att) <> 2
       or exists (select 1 from public.attempt_questions aq join public.questions q on q.id = aq.question_id
                  where aq.attempt_id = fs_att and q.chapter_id not in (fs_c1, fs_c2)) then
      raise exception 'FAIL: whole free subject practice is not the two published questions of its active chapters';
    end if;
    select aq.question_id into fs_q from public.attempt_questions aq where aq.attempt_id = fs_att order by aq.position limit 1;
    select * into fs_rec from public.record_practice_answer(fs_u, fs_att, fs_q, 'A');
    if fs_rec.o_is_correct is not true or fs_rec.o_explanation <> 'because' then
      raise exception 'FAIL: an answer in a whole free subject session was not judged: %', to_jsonb(fs_rec);
    end if;
    n := n + 2;
    -- A subject with no chapter is not free.
    fs_code := null;
    begin
      perform public.start_practice_attempt(fs_u, 10, fs_empty, null);
    exception when others then get stacked diagnostics fs_code = returned_sqlstate;
    end;
    if fs_code is distinct from '42501' then
      raise exception 'FAIL: practice of a subject with no chapter was not refused with 42501 (got %)', coalesce(fs_code, 'a session');
    end if;
    n := n + 1;
    reset role;

    -- One active chapter made paid: the open session's answers are refused, and the
    -- subject cannot be started; one of its free chapters still can.
    update public.chapters set is_free = false where id = fs_c2;
    perform set_config('request.jwt.claims', '{"role":"service_role"}', true);
    set local role service_role;
    select aq.question_id into fs_q from public.attempt_questions aq where aq.attempt_id = fs_att order by aq.position desc limit 1;
    fs_code := null;
    begin
      perform public.record_practice_answer(fs_u, fs_att, fs_q, 'A');
    exception when others then get stacked diagnostics fs_code = returned_sqlstate;
    end;
    if fs_code is distinct from '42501' then
      raise exception 'FAIL: an answer in a session of a subject that is no longer free was accepted (got %)', coalesce(fs_code, 'an answer');
    end if;
    fs_code := null;
    begin
      perform public.start_practice_attempt(fs_u, 2500, fs_s, null);
    exception when others then get stacked diagnostics fs_code = returned_sqlstate;
    end;
    if fs_code is distinct from '42501' then
      raise exception 'FAIL: a subject with a paid chapter was practised whole without a plan (got %)', coalesce(fs_code, 'a session');
    end if;
    fs_att := public.start_practice_attempt(fs_u, 2500, null, fs_c1);
    if (select count(*) from public.attempt_questions where attempt_id = fs_att) <> 1 then
      raise exception 'FAIL: a free chapter of a partly paid subject did not start with its one question';
    end if;
    n := n + 3;
    reset role;

    -- Free again, but the subject deactivated: not free.
    update public.chapters set is_free = true where id = fs_c2;
    update public.subjects set is_active = false where id = fs_s;
    perform set_config('request.jwt.claims', '{"role":"service_role"}', true);
    set local role service_role;
    fs_code := null;
    begin
      perform public.start_practice_attempt(fs_u, 2500, fs_s, null);
    exception when others then get stacked diagnostics fs_code = returned_sqlstate;
    end;
    reset role;
    if fs_code is distinct from '42501' then
      raise exception 'FAIL: a deactivated free subject was practised without a plan (got %)', coalesce(fs_code, 'a session');
    end if;
    n := n + 1;
  end;

  raise exception 'PASS: % RLS checks passed (transaction rolled back, no data kept)', n;
end;
$$;
