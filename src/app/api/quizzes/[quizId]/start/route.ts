import { NextResponse } from "next/server";
import { requireApiUser } from "@/lib/auth";
import { createAdminClient } from "@/lib/supabase/admin";
import { fisherYatesShuffle } from "@/lib/utils";
import { gradeAttemptServerSide } from "@/lib/grading";
import type { Question, QuestionOption } from "@/types/database";

export async function POST(
  _request: Request,
  context: { params: Promise<{ quizId: string }> }
) {
  const { session, errorResponse } = await requireApiUser();
  if (errorResponse || !session) return errorResponse;

  if (session.profile.role === "student" && !session.profile.profile_completed) {
    return NextResponse.json(
      { error: "Please complete your student profile before starting a quiz." },
      { status: 403 }
    );
  }

  const { quizId } = await context.params;
  const admin = createAdminClient();

  const { data: quiz, error: quizError } = await admin
    .from("quizzes")
    .select("*")
    .eq("id", quizId)
    .maybeSingle();

  if (quizError || !quiz) {
    return NextResponse.json({ error: "Quiz not found." }, { status: 404 });
  }

  if (!quiz.is_published && session.profile.role !== "admin") {
    return NextResponse.json(
      { error: "This quiz is not currently published." },
      { status: 403 }
    );
  }

  const serverNowMs = Date.now();
  const serverNowIso = new Date(serverNowMs).toISOString();

  // Check for existing attempt (prevent duplicates & support refresh recovery)
  const { data: existingAttempt } = await admin
    .from("attempts")
    .select("*")
    .eq("quiz_id", quizId)
    .eq("student_id", session.userId)
    .maybeSingle();

  if (existingAttempt) {
    if (existingAttempt.status === "in_progress") {
      const deadlineMs = new Date(existingAttempt.deadline_at).getTime();
      if (serverNowMs >= deadlineMs) {
        await admin
          .from("attempts")
          .update({
            status: "auto_submitted",
            submitted_at: existingAttempt.deadline_at,
          })
          .eq("id", existingAttempt.id);

        await gradeAttemptServerSide(existingAttempt.id);

        const { data: graded } = await admin
          .from("attempts")
          .select("*")
          .eq("id", existingAttempt.id)
          .single();

        return NextResponse.json({
          attempt: graded ?? existingAttempt,
          expired: true,
          server_now: serverNowIso,
        });
      }

      return NextResponse.json({
        attempt: existingAttempt,
        resumed: true,
        server_now: serverNowIso,
      });
    }

    return NextResponse.json({
      attempt: existingAttempt,
      already_submitted: true,
      server_now: serverNowIso,
    });
  }

  // Enforce availability window using authoritative server time
  const opensAtMs = new Date(quiz.opens_at).getTime();
  const closesAtMs = new Date(quiz.closes_at).getTime();

  if (serverNowMs < opensAtMs) {
    return NextResponse.json(
      { error: "This quiz has not opened yet." },
      { status: 403 }
    );
  }

  if (serverNowMs >= closesAtMs) {
    return NextResponse.json(
      { error: "This quiz availability window has closed." },
      { status: 403 }
    );
  }

  // Fetch questions (student-safe table only)
  const { data: questions, error: qError } = await admin
    .from("questions")
    .select("id, order_index, question_type, options, marks, randomize_options")
    .eq("quiz_id", quizId)
    .order("order_index", { ascending: true });

  if (qError || !questions || questions.length === 0) {
    return NextResponse.json(
      { error: "This quiz does not have any questions configured yet." },
      { status: 400 }
    );
  }

  // Calculate server-authoritative deadline: min(now + duration, quiz.closes_at)
  const durationDeadlineMs = serverNowMs + Number(quiz.duration_minutes) * 60 * 1000;
  const effectiveDeadlineMs = Math.min(durationDeadlineMs, closesAtMs);
  const deadlineIso = new Date(effectiveDeadlineMs).toISOString();

  // Persist deterministic randomized question and option order on the attempt
  const typedQuestions = questions as Pick<
    Question,
    "id" | "order_index" | "question_type" | "options" | "marks" | "randomize_options"
  >[];

  const orderedIds = quiz.randomize_questions
    ? fisherYatesShuffle(typedQuestions.map((q) => q.id))
    : typedQuestions.map((q) => q.id);

  const optionOrders: Record<string, string[]> = {};
  let maxScore = 0;

  for (const q of typedQuestions) {
    maxScore += Number(q.marks);
    if (q.question_type === "single_choice" || q.question_type === "multiple_select") {
      const opts = (q.options ?? []) as QuestionOption[];
      const optIds = opts.map((o) => o.id);
      optionOrders[q.id] =
        quiz.randomize_options && q.randomize_options
          ? fisherYatesShuffle(optIds)
          : optIds;
    }
  }

  const { data: created, error: insertError } = await admin
    .from("attempts")
    .insert({
      quiz_id: quizId,
      student_id: session.userId,
      status: "in_progress",
      started_at: serverNowIso,
      deadline_at: deadlineIso,
      question_order: orderedIds,
      option_orders: optionOrders,
      max_score: Math.round(maxScore * 100) / 100,
    })
    .select("*")
    .single();

  if (insertError) {
    // Handle concurrent double-click race gracefully
    if (insertError.code === "23505") {
      const { data: raced } = await admin
        .from("attempts")
        .select("*")
        .eq("quiz_id", quizId)
        .eq("student_id", session.userId)
        .single();
      return NextResponse.json({
        attempt: raced,
        resumed: true,
        server_now: serverNowIso,
      });
    }
    console.error("Failed to create attempt:", insertError);
    return NextResponse.json(
      { error: "Unable to start quiz attempt." },
      { status: 500 }
    );
  }

  return NextResponse.json({
    attempt: created,
    resumed: false,
    server_now: serverNowIso,
  });
}
