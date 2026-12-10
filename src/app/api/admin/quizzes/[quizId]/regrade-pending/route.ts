import { NextResponse } from "next/server";
import { revalidatePath } from "next/cache";
import { requireApiAdmin } from "@/lib/auth";
import { createAdminClient } from "@/lib/supabase/admin";
import { matchesAcceptedAnswer, recalculateAttemptTotals } from "@/lib/grading";
import type { AttemptAnswer, Question, QuestionGradingKey } from "@/types/database";

const PAGE_SIZE = 1000;
const CHUNK_SIZE = 50;

export async function POST(
  _request: Request,
  context: { params: Promise<{ quizId: string }> }
) {
  const { errorResponse } = await requireApiAdmin();
  if (errorResponse) return errorResponse;

  const { quizId } = await context.params;
  const admin = createAdminClient();

  // 1. Load all questions & grading keys for this quiz
  const { data: questions } = await admin
    .from("questions")
    .select("id, question_type, marks")
    .eq("quiz_id", quizId);

  const typedQuestions = (questions ?? []) as Pick<
    Question,
    "id" | "question_type" | "marks"
  >[];
  const questionIds = typedQuestions.map((q) => q.id);

  if (questionIds.length === 0) {
    return NextResponse.json({
      checked_count: 0,
      auto_matched_count: 0,
      remaining_pending_count: 0,
      affected_attempts: 0,
    });
  }

  const questionMap = new Map(typedQuestions.map((q) => [q.id, q]));

  const keyMap = new Map<string, QuestionGradingKey>();
  for (let i = 0; i < questionIds.length; i += CHUNK_SIZE) {
    const chunk = questionIds.slice(i, i + CHUNK_SIZE);
    const { data: keys } = await admin
      .from("question_grading_keys")
      .select("*")
      .in("question_id", chunk);
    for (const k of (keys ?? []) as QuestionGradingKey[]) {
      keyMap.set(k.question_id, k);
    }
  }

  // 2. Load ALL pending manual review answers for this quiz (paginated past 1,000 rows)
  const pendingAnswers: Pick<
    AttemptAnswer,
    "id" | "attempt_id" | "question_id" | "text_answer"
  >[] = [];

  for (let i = 0; i < questionIds.length; i += CHUNK_SIZE) {
    const qChunk = questionIds.slice(i, i + CHUNK_SIZE);
    let from = 0;
    while (true) {
      const { data, error } = await admin
        .from("attempt_answers")
        .select("id, attempt_id, question_id, text_answer")
        .in("question_id", qChunk)
        .eq("needs_manual_review", true)
        .range(from, from + PAGE_SIZE - 1);

      if (error || !data || data.length === 0) break;
      pendingAnswers.push(...data);
      if (data.length < PAGE_SIZE) break;
      from += PAGE_SIZE;
    }
  }

  // 3. Re-check each pending answer with formatting-tolerant matching
  const matchedAnswers: Array<{
    id: string;
    attempt_id: string;
    max_marks: number;
  }> = [];

  for (const ans of pendingAnswers) {
    const raw = (ans.text_answer ?? "").trim();
    if (!raw) continue;
    const q = questionMap.get(ans.question_id);
    const key = keyMap.get(ans.question_id);
    if (!q || !key) continue;

    const isCode = q.question_type === "code";
    if (matchesAcceptedAnswer(raw, key, isCode)) {
      matchedAnswers.push({
        id: ans.id,
        attempt_id: ans.attempt_id,
        max_marks: Number(q.marks),
      });
    }
  }

  // 4. Update all matched answers in batches & recalculate affected attempts
  const affectedAttemptIds = new Set<string>();
  const nowIso = new Date().toISOString();

  for (let i = 0; i < matchedAnswers.length; i += 25) {
    const batch = matchedAnswers.slice(i, i + 25);
    await Promise.all(
      batch.map(async (item) => {
        const { error } = await admin
          .from("attempt_answers")
          .update({
            awarded_marks: item.max_marks,
            manual_override_marks: item.max_marks,
            is_correct: true,
            grading_method: "exact_alias",
            ai_confidence: 1,
            ai_explanation:
              "Matched accepted answer key (spacing/formatting normalized).",
            needs_manual_review: false,
            reviewed_at: nowIso,
          })
          .eq("id", item.id);

        if (!error) {
          affectedAttemptIds.add(item.attempt_id);
        }
      })
    );
  }

  const attemptIdList = Array.from(affectedAttemptIds);
  for (let i = 0; i < attemptIdList.length; i += 25) {
    const batch = attemptIdList.slice(i, i + 25);
    await Promise.all(
      batch.map((attemptId) => recalculateAttemptTotals(attemptId))
    );
  }

  revalidatePath("/dashboard");
  revalidatePath("/admin");

  return NextResponse.json({
    checked_count: pendingAnswers.length,
    auto_matched_count: matchedAnswers.length,
    remaining_pending_count: pendingAnswers.length - matchedAnswers.length,
    affected_attempts: affectedAttemptIds.size,
  });
}
