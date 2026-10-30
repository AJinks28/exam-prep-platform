-- Sample data for development and demos (W1-05).
-- Subjects, chapters and questions are generic SAMPLES until the client supplies
-- real content (OQ-01). Plan names and prices are PLACEHOLDERS (OQ-02); production
-- plans are created by a migration after the client confirms them (W4-01).
--
-- Not applied automatically to the remote project. Run it with:
--   npx supabase db query --linked -f supabase/seed.sql
-- Safe to run twice: it does nothing if the sample subjects already exist.

do $$
begin
  if exists (select 1 from public.subjects where slug = 'mathematics') then
    raise notice 'Seed already applied; nothing to do.';
    return;
  end if;

  insert into public.subjects (name, slug, description, display_order) values
    ('Mathematics', 'mathematics', 'Sample subject: algebra and percentages.', 1),
    ('Physics', 'physics', 'Sample subject: motion and electricity.', 2),
    ('General Knowledge', 'general-knowledge', 'Sample subject: Indian geography and the Constitution.', 3);

  insert into public.chapters (subject_id, name, display_order)
  select s.id, v.chapter, v.ord
  from (values
    ('mathematics', 'Algebra', 1),
    ('mathematics', 'Percentages', 2),
    ('physics', 'Motion', 1),
    ('physics', 'Electricity', 2),
    ('general-knowledge', 'Indian Geography', 1),
    ('general-knowledge', 'The Constitution', 2)
  ) as v(subject_slug, chapter, ord)
  join public.subjects s on s.slug = v.subject_slug;

  create temporary table seed_questions on commit drop as
  select
    gen_random_uuid() as id,
    v.*
  from (values
    ('mathematics', 'Algebra', 'What is the value of x if 2x + 6 = 14?', '2', '4', '6', '8', 'B', 'Subtract 6 from both sides: 2x = 8, so x = 4.', 'easy'),
    ('mathematics', 'Algebra', 'Which of these is a root of x^2 - 5x + 6 = 0?', '1', '2', '4', '5', 'B', 'The equation factors as (x - 2)(x - 3) = 0, so the roots are 2 and 3.', 'medium'),
    ('mathematics', 'Algebra', 'If a + b = 10 and a - b = 4, what is a?', '3', '5', '7', '14', 'C', 'Adding the two equations gives 2a = 14, so a = 7.', 'easy'),
    ('mathematics', 'Percentages', 'What is 15% of 200?', '15', '20', '30', '45', 'C', '15/100 x 200 = 30.', 'easy'),
    ('mathematics', 'Percentages', 'A price rises from 80 to 100. What is the percentage increase?', '20%', '25%', '30%', '12.5%', 'B', 'The increase is 20. 20 / 80 x 100 = 25%.', 'medium'),
    ('mathematics', 'Percentages', 'A shirt costs 500 after a 20% discount. What was the original price?', '600', '625', '650', '700', 'B', 'Original x 0.8 = 500, so the original price is 500 / 0.8 = 625.', 'hard'),
    ('physics', 'Motion', 'What is the SI unit of force?', 'Joule', 'Newton', 'Watt', 'Pascal', 'B', 'Force is measured in newtons (N). 1 N = 1 kg m/s^2.', 'easy'),
    ('physics', 'Motion', 'A car travels 120 km in 2 hours. What is its average speed?', '40 km/h', '60 km/h', '80 km/h', '240 km/h', 'B', 'Average speed = distance / time = 120 / 2 = 60 km/h.', 'easy'),
    ('physics', 'Motion', 'An object starts from rest and accelerates at 2 m/s^2 for 5 s. What is its final velocity?', '5 m/s', '7 m/s', '10 m/s', '25 m/s', 'C', 'v = u + at = 0 + 2 x 5 = 10 m/s.', 'medium'),
    ('physics', 'Electricity', 'Which law relates voltage, current and resistance?', 'Newton''s law', 'Ohm''s law', 'Boyle''s law', 'Hooke''s law', 'B', 'Ohm''s law states V = IR.', 'easy'),
    ('physics', 'Electricity', 'A 10 ohm resistor carries a current of 2 A. What is the voltage across it?', '5 V', '12 V', '20 V', '0.2 V', 'C', 'V = IR = 10 x 2 = 20 V.', 'medium'),
    ('physics', 'Electricity', 'Two 4 ohm resistors are connected in parallel. What is the equivalent resistance?', '8 ohm', '4 ohm', '2 ohm', '1 ohm', 'C', '1/R = 1/4 + 1/4 = 1/2, so R = 2 ohm.', 'hard'),
    ('general-knowledge', 'Indian Geography', 'Which river is generally cited as the longest within India?', 'Yamuna', 'Ganga', 'Godavari', 'Krishna', 'B', 'The Ganga, about 2,500 km long, is the longest river flowing through India. The Indus and Brahmaputra are longer overall but flow partly outside India.', 'medium'),
    ('general-knowledge', 'Indian Geography', 'What is the capital of Rajasthan?', 'Jodhpur', 'Udaipur', 'Jaipur', 'Ajmer', 'C', 'Jaipur, the Pink City, is the capital of Rajasthan.', 'easy'),
    ('general-knowledge', 'Indian Geography', 'Which Indian state has the longest coastline?', 'Tamil Nadu', 'Gujarat', 'Maharashtra', 'Andhra Pradesh', 'B', 'Gujarat has the longest coastline of any Indian state, about 1,600 km.', 'medium'),
    ('general-knowledge', 'The Constitution', 'In which year did the Constitution of India come into effect?', '1947', '1949', '1950', '1952', 'C', 'It was adopted on 26 November 1949 and came into effect on 26 January 1950.', 'easy'),
    ('general-knowledge', 'The Constitution', 'Who chaired the Drafting Committee of the Constitution?', 'Jawaharlal Nehru', 'B. R. Ambedkar', 'Rajendra Prasad', 'Vallabhbhai Patel', 'B', 'Dr B. R. Ambedkar was the chairman of the Drafting Committee.', 'easy'),
    ('general-knowledge', 'The Constitution', 'How many Fundamental Rights does the Constitution currently recognise?', '5', '6', '7', '8', 'B', 'Six. The Right to Property was removed from the list by the 44th Amendment in 1978.', 'medium')
  ) as v(subject_slug, chapter, stem, opt_a, opt_b, opt_c, opt_d, correct, explanation, difficulty);

  insert into public.questions (id, subject_id, chapter_id, stem, options, difficulty, status)
  select
    q.id,
    s.id,
    c.id,
    q.stem,
    jsonb_build_array(
      jsonb_build_object('key', 'A', 'text', q.opt_a),
      jsonb_build_object('key', 'B', 'text', q.opt_b),
      jsonb_build_object('key', 'C', 'text', q.opt_c),
      jsonb_build_object('key', 'D', 'text', q.opt_d)
    ),
    q.difficulty::public.difficulty,
    'published'
  from seed_questions q
  join public.subjects s on s.slug = q.subject_slug
  join public.chapters c on c.subject_id = s.id and c.name = q.chapter;

  insert into public.question_solutions (question_id, correct_option, explanation)
  select id, correct, explanation from seed_questions;

  insert into public.plans (name, description, price_paise, duration_days, display_order) values
    ('1 Month (placeholder)', 'Placeholder plan until the client confirms pricing.', 29900, 30, 1),
    ('3 Months (placeholder)', 'Placeholder plan until the client confirms pricing.', 79900, 90, 2),
    ('12 Months (placeholder)', 'Placeholder plan until the client confirms pricing.', 249900, 365, 3);
end;
$$;
