import { NextResponse } from "next/server";
import { requireApiUser } from "@/lib/auth";
import { createAdminClient } from "@/lib/supabase/admin";
import { gradeAttemptServerSide } from "@/lib/grading";
import { isResultsReleasedForStudent } from "@/lib/utils";
import type { AttemptAnswer, Question, QuestionOption } from "@/types/database";

export async function GET(
  _request: Request,
  context: { params: Promise<{ attemptId: string }> }
) {
  const { session, errorResponse } = await requireApiUser();
  if (errorResponse || !session) return errorResponse;

  const { attemptId } = await context.params;
  const admin = createAdminClient();

  const { data: attempt, error } = await admin
    .from("attempts")
    .select("*")
    .eq("id", attemptId)
    .maybeSingle();

  if (error || !attempt) {
    return NextResponse.json({ error: "Attempt not found." }, { status: 404 });
  }

  if (attempt.student_id !== session.userId && session.profile.role !== "admin") {
    return NextResponse.json({ error: "Forbidden." }, { status: 403 });
  }

  const serverNowMs = Date.now();
  const serverNowIso = new Date(serverNowMs).toISOString();

  let currentAttempt = attempt;

  // Enforce server-side deadline expiry on page load / refresh
  if (
    currentAttempt.status === "in_progress" &&
    serverNowMs >= new Date(currentAttempt.deadline_at).getTime()
  ) {
    await admin
      .from("attempts")
      .update({
        status: "auto_submitted",
        submitted_at: currentAttempt.deadline_at,
      })
      .eq("id", attemptId);

    await admin.from("attempt_events").insert({
      attempt_id: attemptId,
      student_id: currentAttempt.student_id,
      event_type: "auto_submit",
      metadata: { reason: "server_deadline_expired_on_load" },
    });

    await gradeAttemptServerSide(attemptId);

    const { data: refreshed } = await admin
      .from("attempts")
      .select("*")
      .eq("id", attemptId)
      .single();
    if (refreshed) currentAttempt = refreshed;
  }

  const [{ data: quiz }, { data: rawQuestions }, { data: rawAnswers }] =
    await Promise.all([
      admin
        .from("quizzes")
        .select(
          "id, title, description, instructions, opens_at, closes_at, duration_minutes, total_marks, negative_marking_enabled, negative_marking_ratio, show_results_immediately, results_release_at, show_correct_answers"
        )
        .eq("id", currentAttempt.quiz_id)
        .single(),
      admin
        .from("questions")
        .select(
          "id, quiz_id, order_index, question_type, prompt, code_snippet, code_language, options, marks, negative_marks, allow_partial_marking"
        )
        .eq("quiz_id", currentAttempt.quiz_id),
      admin
        .from("attempt_answers")
        .select("*")
        .eq("attempt_id", attemptId),
    ]);

  // Order questions & options strictly according to persisted attempt order
  const qMap = new Map<string, Question>();
  for (const q of (rawQuestions ?? []) as Question[]) {
    qMap.set(q.id, q);
  }

  const orderedIds: string[] =
    Array.isArray(currentAttempt.question_order) &&
    currentAttempt.question_order.length > 0
      ? currentAttempt.question_order
      : (rawQuestions ?? []).map((q) => q.id);

  const optionOrders = (currentAttempt.option_orders ?? {}) as Record<string, string[]>;

  const orderedQuestions = orderedIds
    .map((id) => qMap.get(id))
    .filter((q): q is Question => Boolean(q))
    .map((q) => {
      const optOrder = optionOrders[q.id];
      let orderedOptions = (q.options ?? []) as QuestionOption[];
      if (Array.isArray(optOrder) && optOrder.length > 0) {
        const optMap = new Map(orderedOptions.map((o) => [o.id, o]));
        const sorted = optOrder
          .map((oid) => optMap.get(oid))
          .filter((o): o is QuestionOption => Boolean(o));
        if (sorted.length === orderedOptions.length) {
          orderedOptions = sorted;
        }
      }
      return {
        ...q,
        options: orderedOptions,
      };
    });

  // Sanitize answers for students (never leak internal grading keys/rubrics)
  const isFinal = currentAttempt.status === "graded";
  const showResults =
    session.profile.role === "admin" ||
    (quiz ? isResultsReleasedForStudent(quiz, serverNowMs) : false);

  const safeAnswers = ((rawAnswers ?? []) as AttemptAnswer[]).map((a) => ({
    question_id: a.question_id,
    selected_option_ids: a.selected_option_ids ?? [],
    text_answer: a.text_answer ?? "",
    marked_for_review: Boolean(a.marked_for_review),
    saved_at: a.saved_at,
    ...(isFinal && showResults
      ? {
          awarded_marks:
            a.manual_override_marks !== null && a.manual_override_marks !== undefined
              ? Number(a.manual_override_marks)
              : a.awarded_marks !== null
                ? Number(a.awarded_marks)
                : null,
          is_correct: a.is_correct,
          grading_method: a.grading_method,
          ai_explanation: a.ai_explanation,
          manual_feedback: a.manual_feedback,
          needs_manual_review: a.needs_manual_review,
        }
      : {}),
  }));

  return NextResponse.json({
    attempt: currentAttempt,
    quiz,
    questions: orderedQuestions,
    answers: safeAnswers,
    server_now: serverNowIso,
  });
}
