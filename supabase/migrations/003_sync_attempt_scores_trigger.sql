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
    -- If manual_override_marks was edited, mirror it into awarded_marks
    if new.manual_override_marks is distinct from old.manual_override_marks
       and new.manual_override_marks is not null then
      new.awarded_marks := new.manual_override_marks;
    -- Else if awarded_marks was edited directly (e.g. in Supabase Table Editor),
    -- mirror it into manual_override_marks so both stay in sync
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
  v_attempt_id uuid;
  v_total numeric(8,2);
  v_needs_review boolean;
begin
  v_attempt_id := coalesce(new.attempt_id, old.attempt_id);

  select
    coalesce(round(sum(coalesce(awarded_marks, manual_override_marks, 0))::numeric, 2), 0),
    coalesce(bool_or(needs_manual_review), false)
  into v_total, v_needs_review
  from public.attempt_answers
  where attempt_id = v_attempt_id;

  update public.attempts
  set total_score = v_total,
      needs_manual_review = v_needs_review,
      status = case when status = 'in_progress' then status else 'graded' end
  where id = v_attempt_id;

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
