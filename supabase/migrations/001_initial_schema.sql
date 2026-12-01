-- ==============================================================================
-- RaSoR AI/ML Cohort Quiz Platform - Initial Database Schema & RLS Policies
-- Run this migration in your Supabase SQL Editor (or via Supabase CLI).
-- ==============================================================================

-- Enable required extensions
create extension if not exists pgcrypto;

-- ==============================================================================
-- 1. ADMIN ALLOWLIST
-- Emails in this table are automatically granted the 'admin' role on signup
-- (or via sync trigger). Never exposed to students.
-- ==============================================================================
create table if not exists public.admin_allowlist (
  email text primary key,
  note text,
  created_at timestamptz not null default now(),
  constraint admin_allowlist_email_lowercase check (email = lower(trim(email)))
);

-- ==============================================================================
-- 2. PROFILES
-- Linked 1-to-1 with auth.users. Stores full_name, unique student_id, and role.
-- ==============================================================================
create table if not exists public.profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  email text not null unique,
  full_name text,
  student_id text,
  role text not null default 'student' check (role in ('student', 'admin')),
  avatar_url text,
  profile_completed boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- Enforce case-insensitive uniqueness on non-null student_id
create unique index if not exists idx_profiles_student_id_unique
  on public.profiles (upper(trim(student_id)))
  where student_id is not null and length(trim(student_id)) > 0;

-- Helper: check if current authenticated user is an admin
create or replace function public.is_admin()
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (
    select 1
    from public.profiles
    where id = auth.uid()
      and role = 'admin'
  );
$$;

-- Trigger: update updated_at timestamp
create or replace function public.set_updated_at()
returns trigger
language plpgsql
as $$
begin
  new.updated_at = now();
  return new;
end;
$$;

drop trigger if exists trg_profiles_updated_at on public.profiles;
create trigger trg_profiles_updated_at
  before update on public.profiles
  for each row execute function public.set_updated_at();

-- Trigger: prevent non-service-role clients from changing their own role
create or replace function public.prevent_role_escalation()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  if current_setting('request.jwt.claim.role', true) is distinct from 'service_role' then
    if new.role is distinct from old.role then
      raise exception 'Forbidden: role cannot be modified by client';
    end if;
  end if;
  return new;
end;
$$;

drop trigger if exists trg_profiles_prevent_role_escalation on public.profiles;
create trigger trg_profiles_prevent_role_escalation
  before update on public.profiles
  for each row execute function public.prevent_role_escalation();

-- Trigger: auto-create profile on auth.users signup and check admin_allowlist
create or replace function public.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  v_email text;
  v_is_admin boolean;
  v_name text;
  v_avatar text;
begin
  v_email := lower(trim(coalesce(new.email, '')));
  select exists(
    select 1 from public.admin_allowlist where email = v_email
  ) into v_is_admin;

  v_name := coalesce(
    new.raw_user_meta_data ->> 'full_name',
    new.raw_user_meta_data ->> 'name',
    ''
  );
  v_avatar := coalesce(
    new.raw_user_meta_data ->> 'avatar_url',
    new.raw_user_meta_data ->> 'picture',
    null
  );

  insert into public.profiles (id, email, full_name, role, avatar_url, profile_completed)
  values (
    new.id,
    v_email,
    nullif(trim(v_name), ''),
    case when v_is_admin then 'admin' else 'student' end,
    v_avatar,
    v_is_admin
  )
  on conflict (id) do update
    set email = excluded.email,
        avatar_url = coalesce(excluded.avatar_url, public.profiles.avatar_url),
        role = case when v_is_admin then 'admin' else public.profiles.role end;

  return new;
end;
$$;

drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created
  after insert on auth.users
  for each row execute function public.handle_new_user();

-- Trigger: promote existing user if their email is later added to admin_allowlist
create or replace function public.sync_admin_allowlist_insert()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  update public.profiles
  set role = 'admin',
      profile_completed = true
  where lower(trim(email)) = lower(trim(new.email));
  return new;
end;
$$;

drop trigger if exists trg_admin_allowlist_sync on public.admin_allowlist;
create trigger trg_admin_allowlist_sync
  after insert on public.admin_allowlist
  for each row execute function public.sync_admin_allowlist_insert();

-- ==============================================================================
-- 3. QUIZZES
-- ==============================================================================
create table if not exists public.quizzes (
  id uuid primary key default gen_random_uuid(),
  title text not null,
  description text not null default '',
  instructions text not null default '',
  opens_at timestamptz not null,
  closes_at timestamptz not null,
  duration_minutes integer not null check (duration_minutes > 0 and duration_minutes <= 600),
  total_marks numeric(8,2) not null default 0,
  negative_marking_enabled boolean not null default false,
  negative_marking_ratio numeric(4,2) not null default 0.25
    check (negative_marking_ratio >= 0 and negative_marking_ratio <= 1),
  is_published boolean not null default false,
  randomize_questions boolean not null default true,
  randomize_options boolean not null default true,
  show_results_immediately boolean not null default true,
  created_by uuid references public.profiles(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint quizzes_window_valid check (closes_at > opens_at)
);

create index if not exists idx_quizzes_published_window
  on public.quizzes (is_published, opens_at, closes_at);

drop trigger if exists trg_quizzes_updated_at on public.quizzes;
create trigger trg_quizzes_updated_at
  before update on public.quizzes
  for each row execute function public.set_updated_at();

-- ==============================================================================
-- 4. QUESTIONS (Student-safe prompt & option data ONLY)
-- Answer keys and rubrics live in public.question_grading_keys (Admin-only).
-- ==============================================================================
create table if not exists public.questions (
  id uuid primary key default gen_random_uuid(),
  quiz_id uuid not null references public.quizzes(id) on delete cascade,
  order_index integer not null default 0,
  question_type text not null check (
    question_type in ('single_choice', 'multiple_select', 'short_text', 'descriptive_text', 'code')
  ),
  prompt text not null,
  code_snippet text,
  code_language text,
  options jsonb not null default '[]'::jsonb,
  marks numeric(6,2) not null default 1 check (marks > 0),
  negative_marks numeric(6,2) check (negative_marks is null or negative_marks >= 0),
  allow_partial_marking boolean not null default false,
  randomize_options boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists idx_questions_quiz_order
  on public.questions (quiz_id, order_index);

drop trigger if exists trg_questions_updated_at on public.questions;
create trigger trg_questions_updated_at
  before update on public.questions
  for each row execute function public.set_updated_at();

-- Trigger: keep quizzes.total_marks synchronized with sum of question marks
create or replace function public.recalculate_quiz_total_marks()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  v_quiz_id uuid;
begin
  v_quiz_id := coalesce(new.quiz_id, old.quiz_id);
  update public.quizzes
  set total_marks = coalesce((
    select sum(marks) from public.questions where quiz_id = v_quiz_id
  ), 0)
  where id = v_quiz_id;
  return null;
end;
$$;

drop trigger if exists trg_questions_recalc_total on public.questions;
create trigger trg_questions_recalc_total
  after insert or update of marks or delete on public.questions
  for each row execute function public.recalculate_quiz_total_marks();

-- ==============================================================================
-- 5. QUESTION GRADING KEYS (ADMIN-ONLY — NEVER EXPOSED TO STUDENTS)
-- ==============================================================================
create table if not exists public.question_grading_keys (
  question_id uuid primary key references public.questions(id) on delete cascade,
  correct_option_ids text[] not null default '{}',
  expected_answer text,
  accepted_alternatives text[] not null default '{}',
  grading_rubric text,
  ai_grading_enabled boolean not null default true,
  updated_at timestamptz not null default now()
);

drop trigger if exists trg_grading_keys_updated_at on public.question_grading_keys;
create trigger trg_grading_keys_updated_at
  before update on public.question_grading_keys
  for each row execute function public.set_updated_at();

-- ==============================================================================
-- 6. ATTEMPTS
-- Server-authoritative start time & deadline. Unique per (quiz_id, student_id).
-- ==============================================================================
create table if not exists public.attempts (
  id uuid primary key default gen_random_uuid(),
  quiz_id uuid not null references public.quizzes(id) on delete cascade,
  student_id uuid not null references public.profiles(id) on delete cascade,
  status text not null default 'in_progress' check (
    status in ('in_progress', 'submitted', 'auto_submitted', 'grading', 'graded')
  ),
  started_at timestamptz not null default now(),
  deadline_at timestamptz not null,
  submitted_at timestamptz,
  question_order uuid[] not null default '{}',
  option_orders jsonb not null default '{}'::jsonb,
  total_score numeric(8,2) not null default 0,
  max_score numeric(8,2) not null default 0,
  tab_switch_count integer not null default 0,
  needs_manual_review boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint attempts_unique_student_quiz unique (quiz_id, student_id)
);

create index if not exists idx_attempts_quiz_status on public.attempts (quiz_id, status);
create index if not exists idx_attempts_student on public.attempts (student_id);

drop trigger if exists trg_attempts_updated_at on public.attempts;
create trigger trg_attempts_updated_at
  before update on public.attempts
  for each row execute function public.set_updated_at();

-- ==============================================================================
-- 7. ATTEMPT ANSWERS
-- ==============================================================================
create table if not exists public.attempt_answers (
  id uuid primary key default gen_random_uuid(),
  attempt_id uuid not null references public.attempts(id) on delete cascade,
  question_id uuid not null references public.questions(id) on delete cascade,
  selected_option_ids text[] not null default '{}',
  text_answer text,
  marked_for_review boolean not null default false,
  awarded_marks numeric(6,2),
  is_correct boolean,
  grading_method text check (
    grading_method in (
      'deterministic',
      'exact_alias',
      'ai_semantic',
      'manual_override',
      'unanswered',
      'pending_manual'
    )
  ),
  ai_confidence numeric(4,3),
  ai_explanation text,
  needs_manual_review boolean not null default false,
  manual_override_marks numeric(6,2),
  manual_feedback text,
  reviewed_by uuid references public.profiles(id) on delete set null,
  reviewed_at timestamptz,
  saved_at timestamptz not null default now(),
  constraint attempt_answers_unique unique (attempt_id, question_id)
);

create index if not exists idx_attempt_answers_attempt on public.attempt_answers (attempt_id);
create index if not exists idx_attempt_answers_review
  on public.attempt_answers (needs_manual_review)
  where needs_manual_review = true;

-- ==============================================================================
-- 8. ATTEMPT EVENTS (Proctoring / Integrity Telemetry)
-- ==============================================================================
create table if not exists public.attempt_events (
  id uuid primary key default gen_random_uuid(),
  attempt_id uuid not null references public.attempts(id) on delete cascade,
  student_id uuid not null references public.profiles(id) on delete cascade,
  event_type text not null check (
    event_type in (
      'tab_switch',
      'window_blur',
      'copy_attempt',
      'paste_attempt',
      'context_menu',
      'shortcut_blocked',
      'auto_submit',
      'reconnect'
    )
  ),
  metadata jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now()
);

create index if not exists idx_attempt_events_attempt on public.attempt_events (attempt_id, created_at);

-- ==============================================================================
-- 9. ROW LEVEL SECURITY (RLS) POLICIES
-- ==============================================================================
alter table public.admin_allowlist enable row level security;
alter table public.profiles enable row level security;
alter table public.quizzes enable row level security;
alter table public.questions enable row level security;
alter table public.question_grading_keys enable row level security;
alter table public.attempts enable row level security;
alter table public.attempt_answers enable row level security;
alter table public.attempt_events enable row level security;

-- admin_allowlist: Admins only
drop policy if exists "Admins manage allowlist" on public.admin_allowlist;
create policy "Admins manage allowlist"
  on public.admin_allowlist
  for all
  using (public.is_admin())
  with check (public.is_admin());

-- profiles: Users read/update own profile; admins read all
drop policy if exists "Users read own profile" on public.profiles;
create policy "Users read own profile"
  on public.profiles
  for select
  using (auth.uid() = id or public.is_admin());

drop policy if exists "Users update own profile" on public.profiles;
create policy "Users update own profile"
  on public.profiles
  for update
  using (auth.uid() = id)
  with check (auth.uid() = id);

-- quizzes: Students read published quizzes; admins have full access
drop policy if exists "Read published quizzes" on public.quizzes;
create policy "Read published quizzes"
  on public.quizzes
  for select
  using (is_published = true or public.is_admin());

drop policy if exists "Admins manage quizzes" on public.quizzes;
create policy "Admins manage quizzes"
  on public.quizzes
  for all
  using (public.is_admin())
  with check (public.is_admin());

-- questions: Admins have full access; students only read questions for quizzes they have an attempt on
drop policy if exists "Students read questions for own attempts" on public.questions;
create policy "Students read questions for own attempts"
  on public.questions
  for select
  using (
    public.is_admin()
    or exists (
      select 1 from public.attempts a
      where a.quiz_id = questions.quiz_id
        and a.student_id = auth.uid()
    )
  );

drop policy if exists "Admins manage questions" on public.questions;
create policy "Admins manage questions"
  on public.questions
  for all
  using (public.is_admin())
  with check (public.is_admin());

-- question_grading_keys: STRICTLY ADMIN-ONLY
drop policy if exists "Admins manage grading keys" on public.question_grading_keys;
create policy "Admins manage grading keys"
  on public.question_grading_keys
  for all
  using (public.is_admin())
  with check (public.is_admin());

-- attempts: Students read only their own attempts; admins read/manage all
-- (Creation & state transitions are executed via validated server Route Handlers)
drop policy if exists "Students read own attempts" on public.attempts;
create policy "Students read own attempts"
  on public.attempts
  for select
  using (student_id = auth.uid() or public.is_admin());

drop policy if exists "Admins manage attempts" on public.attempts;
create policy "Admins manage attempts"
  on public.attempts
  for all
  using (public.is_admin())
  with check (public.is_admin());

-- attempt_answers: Students read only answers belonging to their own attempts; admins manage all
drop policy if exists "Students read own attempt answers" on public.attempt_answers;
create policy "Students read own attempt answers"
  on public.attempt_answers
  for select
  using (
    public.is_admin()
    or exists (
      select 1 from public.attempts a
      where a.id = attempt_answers.attempt_id
        and a.student_id = auth.uid()
    )
  );

drop policy if exists "Admins manage attempt answers" on public.attempt_answers;
create policy "Admins manage attempt answers"
  on public.attempt_answers
  for all
  using (public.is_admin())
  with check (public.is_admin());

-- attempt_events: Students read own events; admins read all
drop policy if exists "Students read own attempt events" on public.attempt_events;
create policy "Students read own attempt events"
  on public.attempt_events
  for select
  using (student_id = auth.uid() or public.is_admin());

drop policy if exists "Admins manage attempt events" on public.attempt_events;
create policy "Admins manage attempt events"
  on public.attempt_events
  for all
  using (public.is_admin())
  with check (public.is_admin());

-- ==============================================================================
-- 10. HELPER RPC: AUTHORITATIVE SERVER TIME
-- ==============================================================================
create or replace function public.get_server_now()
returns timestamptz
language sql
stable
as $$
  select now();
$$;
