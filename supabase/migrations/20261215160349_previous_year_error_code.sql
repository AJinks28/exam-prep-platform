-- Migration 26: the trigger that keeps previous year questions apart answers with its own
-- error code (DEC-81).
--
-- Migration 25 raised 23514 (a check violation), which the questions table can raise for
-- other reasons too (the number of options, the place in a paper being positive). The app
-- has to tell this refusal apart to explain it ("a paper is loaded as a whole: a question
-- cannot be added to one here, or moved into or out of one"), so the trigger now raises
-- PY001. The rule itself is unchanged.

create or replace function public.questions_check_kind()
returns trigger
language plpgsql
set search_path = ''
as $$
declare
  previous_year boolean;
begin
  select s.is_previous_year into previous_year
  from public.subjects s where s.id = new.subject_id;
  if coalesce(previous_year, false) then
    if new.paper_position is null or new.difficulty is not null then
      raise exception 'a previous year question has a place in its paper and no difficulty'
        using errcode = 'PY001';
    end if;
  elsif new.paper_position is not null or new.difficulty is null then
    raise exception 'a question has a difficulty and no place in a paper'
      using errcode = 'PY001';
  end if;
  return new;
end;
$$;
revoke all on function public.questions_check_kind() from public, anon, authenticated;
