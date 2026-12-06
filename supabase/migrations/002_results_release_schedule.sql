-- ==============================================================================
-- Migration 002: Scheduled Result Release & Correct Answer Visibility
-- Run this in your Supabase SQL Editor.
-- ==============================================================================

alter table public.quizzes
  add column if not exists results_release_at timestamptz,
  add column if not exists show_correct_answers boolean not null default false;
