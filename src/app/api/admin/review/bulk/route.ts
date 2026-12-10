import { NextResponse } from "next/server";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { requireApiAdmin } from "@/lib/auth";
import { createAdminClient } from "@/lib/supabase/admin";
import { recalculateAttemptTotals } from "@/lib/grading";

const bulkReviewItemSchema = z.object({
  answer_id: z.string().uuid(),
  awarded_marks: z.number().min(-100).max(1000),
  manual_feedback: z.string().max(2000).optional(),
});

const bulkReviewSchema = z.object({
  items: z.array(bulkReviewItemSchema).min(1).max(1000),
});

export async function PATCH(request: Request) {
  const { session, errorResponse } = await requireApiAdmin();
  if (errorResponse || !session) return errorResponse;

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "Invalid JSON" }, { status: 400 });
  }

  const parsed = bulkReviewSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: parsed.error.issues[0]?.message ?? "Invalid bulk review payload" },
      { status: 400 }
    );
  }

  const admin = createAdminClient();
  const answerIds = Array.from(
    new Set(parsed.data.items.map((item) => item.answer_id))
  );

  const answers: Array<{ id: string; attempt_id: string; question_id: string }> =
    [];
  for (let i = 0; i < answerIds.length; i += 50) {
    const chunk = answerIds.slice(i, i + 50);
    const { data, error } = await admin
      .from("attempt_answers")
      .select("id, attempt_id, question_id")
      .in("id", chunk);
    if (error) {
      return NextResponse.json({ error: error.message }, { status: 500 });
    }
    if (data) answers.push(...data);
  }

  if (answers.length === 0) {
    return NextResponse.json(
      { error: "No matching answers found" },
      { status: 404 }
    );
  }

  const questionIds = Array.from(new Set(answers.map((a) => a.question_id)));
  const { data: questions } = await admin
    .from("questions")
    .select("id, marks")
    .in("id", questionIds);

  const maxMarksByQuestion = new Map<string, number>();
  for (const q of questions ?? []) {
    maxMarksByQuestion.set(q.id, Number(q.marks));
  }

  const answerMap = new Map(answers.map((a) => [a.id, a]));
  const affectedAttemptIds = new Set<string>();
  const nowIso = new Date().toISOString();

  // Validate marks before updating
  for (const item of parsed.data.items) {
    const ans = answerMap.get(item.answer_id);
    if (!ans) continue;
    const maxMarks = maxMarksByQuestion.get(ans.question_id) ?? 100;
    if (item.awarded_marks > maxMarks) {
      return NextResponse.json(
        {
          error: `Awarded marks (${item.awarded_marks}) cannot exceed question max marks (${maxMarks}).`,
        },
        { status: 400 }
      );
    }
  }

  let updatedCount = 0;

  await Promise.all(
    parsed.data.items.map(async (item) => {
      const ans = answerMap.get(item.answer_id);
      if (!ans) return;

      const maxMarks = maxMarksByQuestion.get(ans.question_id) ?? 100;
      const roundedMarks = Math.round(item.awarded_marks * 100) / 100;

      const { error: updateError } = await admin
        .from("attempt_answers")
        .update({
          awarded_marks: roundedMarks,
          manual_override_marks: roundedMarks,
          is_correct: roundedMarks >= maxMarks,
          grading_method: "manual_override",
          needs_manual_review: false,
          manual_feedback: item.manual_feedback?.trim() || null,
          reviewed_by: session.userId,
          reviewed_at: nowIso,
        })
        .eq("id", item.answer_id);

      if (updateError) {
        throw new Error(updateError.message);
      }

      updatedCount += 1;
      affectedAttemptIds.add(ans.attempt_id);
    })
  );

  // Recalculate totals for all affected attempts
  await Promise.all(
    Array.from(affectedAttemptIds).map((attemptId) =>
      recalculateAttemptTotals(attemptId)
    )
  );

  revalidatePath("/dashboard");
  revalidatePath("/admin");

  return NextResponse.json({
    updated_count: updatedCount,
    affected_attempts: affectedAttemptIds.size,
  });
}
