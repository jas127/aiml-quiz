-- ==============================================================================
-- Migration 003: Automatic Score Sync Trigger & Default Accepted Answers Display
-- Keeps attempts.total_score and needs_manual_review ALWAYS synchronized whenever
-- attempt_answers is edited (via Admin UI OR directly in Supabase Table Editor).
-- Also backfills all existing attempts immediately.
-- ==============================================================================

-- 1. Keep awarded_marks and manual_override_marks consistent on direct edits
create or replace function public.sync_attempt_answer_marks()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  if tg_op = 'UPDATE' then
    if new.manual_override_marks is distinct from old.manual_override_marks
       and new.manual_override_marks is not null then
      new.awarded_marks := new.manual_override_marks;
    elsif new.awarded_marks is distinct from old.awarded_marks
          and new.awarded_marks is not null then
      if old.manual_override_marks is not null or new.grading_method = 'manual_override' then
        new.manual_override_marks := new.awarded_marks;
      end if;
    end if;
  end if;
  return new;
end;
$$;

drop trigger if exists trg_attempt_answers_sync_marks on public.attempt_answers;
create trigger trg_attempt_answers_sync_marks
  before update on public.attempt_answers
  for each row execute function public.sync_attempt_answer_marks();

-- 2. Automatically recalculate attempts.total_score & needs_manual_review
create or replace function public.recalc_attempt_score_from_answers()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  v_attempt_id uuid := coalesce(new.attempt_id, old.attempt_id);
begin
  update public.attempts a
  set
    total_score = coalesce((
      select round(sum(coalesce(aa.awarded_marks, aa.manual_override_marks, 0))::numeric, 2)
      from public.attempt_answers aa
      where aa.attempt_id = v_attempt_id
    ), 0),
    needs_manual_review = coalesce((
      select bool_or(aa.needs_manual_review)
      from public.attempt_answers aa
      where aa.attempt_id = v_attempt_id
    ), false),
    status = case when a.status = 'in_progress' then a.status else 'graded' end
  where a.id = v_attempt_id;

  return null;
end;
$$;

drop trigger if exists trg_attempt_answers_recalc_attempt on public.attempt_answers;
create trigger trg_attempt_answers_recalc_attempt
  after insert or update or delete on public.attempt_answers
  for each row execute function public.recalc_attempt_score_from_answers();

-- 3. Backfill all existing submitted/graded attempts right now
update public.attempts a
set
  total_score = coalesce((
    select round(sum(coalesce(aa.awarded_marks, aa.manual_override_marks, 0))::numeric, 2)
    from public.attempt_answers aa
    where aa.attempt_id = a.id
  ), 0),
  needs_manual_review = coalesce((
    select bool_or(aa.needs_manual_review)
    from public.attempt_answers aa
    where aa.attempt_id = a.id
  ), false)
where a.status <> 'in_progress';

-- 4. Default show_correct_answers to true so students see accepted answers once results release
alter table public.quizzes
  alter column show_correct_answers set default true;

update public.quizzes
set show_correct_answers = true
where show_correct_answers = false;

notify pgrst, 'reload schema';
