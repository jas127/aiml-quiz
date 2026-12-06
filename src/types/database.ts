export type UserRole = "student" | "admin";

export type QuestionType =
  | "single_choice"
  | "multiple_select"
  | "short_text"
  | "descriptive_text"
  | "code";

export type AttemptStatus =
  | "in_progress"
  | "submitted"
  | "auto_submitted"
  | "grading"
  | "graded";

export type GradingMethod =
  | "deterministic"
  | "exact_alias"
  | "ai_semantic"
  | "manual_override"
  | "unanswered"
  | "pending_manual";

export type AttemptEventType =
  | "tab_switch"
  | "window_blur"
  | "copy_attempt"
  | "paste_attempt"
  | "context_menu"
  | "shortcut_blocked"
  | "auto_submit"
  | "reconnect";

export interface Profile {
  id: string;
  email: string;
  full_name: string | null;
  student_id: string | null;
  role: UserRole;
  avatar_url: string | null;
  profile_completed: boolean;
  created_at: string;
  updated_at: string;
}

export interface Quiz {
  id: string;
  title: string;
  description: string;
  instructions: string;
  opens_at: string;
  closes_at: string;
  duration_minutes: number;
  total_marks: number;
  negative_marking_enabled: boolean;
  negative_marking_ratio: number;
  is_published: boolean;
  randomize_questions: boolean;
  randomize_options: boolean;
  show_results_immediately: boolean;
  results_release_at: string | null;
  show_correct_answers: boolean;
  created_by: string | null;
  created_at: string;
  updated_at: string;
}

export interface QuestionOption {
  id: string;
  text: string;
}

export interface Question {
  id: string;
  quiz_id: string;
  order_index: number;
  question_type: QuestionType;
  prompt: string;
  code_snippet: string | null;
  code_language: string | null;
  options: QuestionOption[];
  marks: number;
  negative_marks: number | null;
  allow_partial_marking: boolean;
  randomize_options: boolean;
  created_at: string;
  updated_at: string;
}

export interface QuestionGradingKey {
  question_id: string;
  correct_option_ids: string[];
  expected_answer: string | null;
  accepted_alternatives: string[];
  grading_rubric: string | null;
  ai_grading_enabled: boolean;
  updated_at: string;
}

export interface AdminQuestion extends Question {
  grading_key: QuestionGradingKey | null;
}

export interface Attempt {
  id: string;
  quiz_id: string;
  student_id: string;
  status: AttemptStatus;
  started_at: string;
  deadline_at: string;
  submitted_at: string | null;
  question_order: string[];
  option_orders: Record<string, string[]>;
  total_score: number;
  max_score: number;
  tab_switch_count: number;
  needs_manual_review: boolean;
  created_at: string;
  updated_at: string;
}

export interface AttemptAnswer {
  id: string;
  attempt_id: string;
  question_id: string;
  selected_option_ids: string[];
  text_answer: string | null;
  marked_for_review: boolean;
  awarded_marks: number | null;
  is_correct: boolean | null;
  grading_method: GradingMethod | null;
  ai_confidence: number | null;
  ai_explanation: string | null;
  needs_manual_review: boolean;
  manual_override_marks: number | null;
  manual_feedback: string | null;
  reviewed_by: string | null;
  reviewed_at: string | null;
  saved_at: string;
}

export interface AttemptEvent {
  id: string;
  attempt_id: string;
  student_id: string;
  event_type: AttemptEventType;
  metadata: Record<string, unknown>;
  created_at: string;
}
