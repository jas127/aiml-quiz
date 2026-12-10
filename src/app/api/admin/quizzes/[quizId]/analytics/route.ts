import { NextResponse } from "next/server";
import { requireApiAdmin } from "@/lib/auth";
import { createAdminClient } from "@/lib/supabase/admin";
import type {
  Attempt,
  AttemptAnswer,
  Profile,
  Question,
  QuestionGradingKey,
} from "@/types/database";

export async function GET(
  _request: Request,
  context: { params: Promise<{ quizId: string }> }
) {
  const { errorResponse } = await requireApiAdmin();
  if (errorResponse) return errorResponse;

  const { quizId } = await context.params;
  const admin = createAdminClient();

  const { data: quiz } = await admin
    .from("quizzes")
    .select("*")
    .eq("id", quizId)
    .maybeSingle();

  if (!quiz) {
    return NextResponse.json({ error: "Quiz not found" }, { status: 404 });
  }

  const [{ data: questions }, { data: attempts }] = await Promise.all([
    admin
      .from("questions")
      .select("*")
      .eq("quiz_id", quizId)
      .order("order_index", { ascending: true }),
    admin
      .from("attempts")
      .select("*")
      .eq("quiz_id", quizId)
      .order("total_score", { ascending: false }),
  ]);

  const typedQuestions = (questions ?? []) as Question[];
  const typedAttempts = (attempts ?? []) as Attempt[];

  const studentIds = Array.from(new Set(typedAttempts.map((a) => a.student_id)));
  const attemptIds = typedAttempts.map((a) => a.id);
  const questionIds = typedQuestions.map((q) => q.id);

  const [{ data: profiles }, { data: answers }, { data: gradingKeys }] =
    await Promise.all([
      studentIds.length > 0
        ? admin.from("profiles").select("*").in("id", studentIds)
        : Promise.resolve({ data: [] }),
      attemptIds.length > 0
        ? admin.from("attempt_answers").select("*").in("attempt_id", attemptIds)
        : Promise.resolve({ data: [] }),
      questionIds.length > 0
        ? admin
            .from("question_grading_keys")
            .select("*")
            .in("question_id", questionIds)
        : Promise.resolve({ data: [] }),
    ]);

  const profileMap = new Map<string, Profile>();
  for (const p of (profiles ?? []) as Profile[]) {
    profileMap.set(p.id, p);
  }

  const keyMap = new Map<string, QuestionGradingKey>();
  for (const k of (gradingKeys ?? []) as QuestionGradingKey[]) {
    keyMap.set(k.question_id, k);
  }

  const questionMap = new Map<string, Question>();
  for (const q of typedQuestions) {
    questionMap.set(q.id, q);
  }

  const typedAnswers = (answers ?? []) as AttemptAnswer[];
  const answersByAttempt = new Map<string, AttemptAnswer[]>();
  const answersByQuestion = new Map<string, AttemptAnswer[]>();

  for (const ans of typedAnswers) {
    const byA = answersByAttempt.get(ans.attempt_id) ?? [];
    byA.push(ans);
    answersByAttempt.set(ans.attempt_id, byA);

    const byQ = answersByQuestion.get(ans.question_id) ?? [];
    byQ.push(ans);
    answersByQuestion.set(ans.question_id, byQ);
  }

  // Student-wise results
  const studentResults = typedAttempts.map((att) => {
    const student = profileMap.get(att.student_id);
    const durationSec = att.submitted_at
      ? Math.max(
          0,
          Math.round(
            (new Date(att.submitted_at).getTime() -
              new Date(att.started_at).getTime()) /
              1000
          )
        )
      : null;
    const attemptAns = answersByAttempt.get(att.id) ?? [];
    const liveTotal =
      attemptAns.length > 0
        ? Math.round(
            attemptAns.reduce((sum, a) => {
              const m =
                a.awarded_marks !== null && a.awarded_marks !== undefined
                  ? Number(a.awarded_marks)
                  : Number(a.manual_override_marks ?? 0);
              return sum + m;
            }, 0) * 100
          ) / 100
        : Number(att.total_score || 0);
    const maxScore = Number(att.max_score || quiz.total_marks || 0);
    const totalScore = liveTotal;
    const percentage =
      maxScore > 0 ? Math.round((totalScore / maxScore) * 10000) / 100 : 0;

    return {
      attempt_id: att.id,
      student_id_code: student?.student_id ?? "—",
      full_name: student?.full_name ?? student?.email ?? "Unknown",
      email: student?.email ?? "",
      status: att.status,
      started_at: att.started_at,
      submitted_at: att.submitted_at,
      duration_seconds: durationSec,
      total_score: totalScore,
      max_score: maxScore,
      percentage,
      tab_switch_count: att.tab_switch_count,
      needs_manual_review: att.needs_manual_review,
    };
  });

  // Leaderboard (completed attempts sorted by score desc, duration asc)
  const completedAttempts = studentResults.filter(
    (r) =>
      r.status === "graded" ||
      r.status === "submitted" ||
      r.status === "auto_submitted"
  );

  const leaderboard = [...completedAttempts]
    .sort((a, b) => {
      if (b.total_score !== a.total_score) return b.total_score - a.total_score;
      return (a.duration_seconds ?? 999999) - (b.duration_seconds ?? 999999);
    })
    .map((item, index) => ({
      rank: index + 1,
      ...item,
    }));

  // Question-wise performance
  const questionPerformance = typedQuestions.map((q, idx) => {
    const qAnswers = answersByQuestion.get(q.id) ?? [];
    const gradedAnswers = qAnswers.filter((a) => a.grading_method !== null);
    const correctCount = gradedAnswers.filter((a) => a.is_correct).length;
    const skippedCount = gradedAnswers.filter(
      (a) => a.grading_method === "unanswered"
    ).length;
    const reviewCount = gradedAnswers.filter((a) => a.needs_manual_review).length;
    const totalAwarded = gradedAnswers.reduce((acc, a) => {
      const m =
        a.manual_override_marks !== null && a.manual_override_marks !== undefined
          ? Number(a.manual_override_marks)
          : Number(a.awarded_marks ?? 0);
      return acc + m;
    }, 0);

    return {
      question_id: q.id,
      order: idx + 1,
      prompt: q.prompt,
      question_type: q.question_type,
      marks: Number(q.marks),
      responses_count: gradedAnswers.length,
      correct_count: correctCount,
      skipped_count: skippedCount,
      review_count: reviewCount,
      accuracy_rate:
        gradedAnswers.length > 0
          ? Math.round((correctCount / gradedAnswers.length) * 1000) / 10
          : 0,
      average_marks:
        gradedAnswers.length > 0
          ? Math.round((totalAwarded / gradedAnswers.length) * 100) / 100
          : 0,
    };
  });

  // Manual review queue (answers needing review + all AI-graded answers for audit)
  const attemptMap = new Map(typedAttempts.map((a) => [a.id, a]));
  const reviewItems = typedAnswers
    .filter(
      (a) =>
        a.needs_manual_review ||
        a.grading_method === "ai_semantic" ||
        a.grading_method === "pending_manual" ||
        a.grading_method === "manual_override"
    )
    .map((ans) => {
      const att = attemptMap.get(ans.attempt_id);
      const student = att ? profileMap.get(att.student_id) : undefined;
      const question = questionMap.get(ans.question_id);
      const key = keyMap.get(ans.question_id);

      return {
        answer_id: ans.id,
        attempt_id: ans.attempt_id,
        question_id: ans.question_id,
        student_name: student?.full_name ?? student?.email ?? "Unknown",
        student_id_code: student?.student_id ?? "—",
        question_prompt: question?.prompt ?? "",
        question_type: question?.question_type ?? "short_text",
        max_marks: Number(question?.marks ?? 0),
        student_answer: ans.text_answer ?? "",
        expected_answer: key?.expected_answer ?? "",
        accepted_alternatives: key?.accepted_alternatives ?? [],
        grading_rubric: key?.grading_rubric ?? "",
        awarded_marks:
          ans.awarded_marks !== null && ans.awarded_marks !== undefined
            ? Number(ans.awarded_marks)
            : Number(ans.manual_override_marks ?? 0),
        grading_method: ans.grading_method,
        ai_confidence: ans.ai_confidence,
        ai_explanation: ans.ai_explanation,
        needs_manual_review: ans.needs_manual_review,
        manual_feedback: ans.manual_feedback,
        reviewed_at: ans.reviewed_at,
      };
    })
    .sort((a, b) => Number(b.needs_manual_review) - Number(a.needs_manual_review));

  // Summary statistics
  const scores = completedAttempts.map((r) => r.total_score);
  const avgScore =
    scores.length > 0
      ? Math.round((scores.reduce((a, b) => a + b, 0) / scores.length) * 100) / 100
      : 0;
  const highestScore = scores.length > 0 ? Math.max(...scores) : 0;
  const lowestScore = scores.length > 0 ? Math.min(...scores) : 0;
  const completionRate =
    typedAttempts.length > 0
      ? Math.round((completedAttempts.length / typedAttempts.length) * 1000) / 10
      : 0;

  return NextResponse.json({
    quiz,
    summary: {
      total_attempts: typedAttempts.length,
      completed_attempts: completedAttempts.length,
      in_progress_attempts: typedAttempts.filter((a) => a.status === "in_progress")
        .length,
      completion_rate: completionRate,
      average_score: avgScore,
      highest_score: highestScore,
      lowest_score: lowestScore,
      pending_manual_reviews: reviewItems.filter((r) => r.needs_manual_review).length,
    },
    student_results: studentResults,
    leaderboard,
    question_performance: questionPerformance,
    review_items: reviewItems,
  });
}
