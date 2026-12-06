import { NextResponse } from "next/server";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { requireApiAdmin } from "@/lib/auth";
import { createAdminClient } from "@/lib/supabase/admin";
import { recalculateAttemptTotals } from "@/lib/grading";

const reviewSchema = z.object({
  awarded_marks: z.number().min(-100).max(1000),
  manual_feedback: z.string().max(2000).optional(),
});

export async function PATCH(
  request: Request,
  context: { params: Promise<{ answerId: string }> }
) {
  const { session, errorResponse } = await requireApiAdmin();
  if (errorResponse || !session) return errorResponse;

  const { answerId } = await context.params;
  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "Invalid JSON" }, { status: 400 });
  }

  const parsed = reviewSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: parsed.error.issues[0]?.message ?? "Invalid review payload" },
      { status: 400 }
    );
  }

  const admin = createAdminClient();
  const { data: answer } = await admin
    .from("attempt_answers")
    .select("id, attempt_id, question_id")
    .eq("id", answerId)
    .maybeSingle();

  if (!answer) {
    return NextResponse.json({ error: "Answer not found" }, { status: 404 });
  }

  const { data: question } = await admin
    .from("questions")
    .select("marks")
    .eq("id", answer.question_id)
    .single();

  const maxMarks = Number(question?.marks ?? 100);
  if (parsed.data.awarded_marks > maxMarks) {
    return NextResponse.json(
      { error: `Awarded marks cannot exceed question max marks (${maxMarks}).` },
      { status: 400 }
    );
  }

  const roundedMarks = Math.round(parsed.data.awarded_marks * 100) / 100;

  const { error: updateError } = await admin
    .from("attempt_answers")
    .update({
      awarded_marks: roundedMarks,
      manual_override_marks: roundedMarks,
      is_correct: roundedMarks >= maxMarks,
      grading_method: "manual_override",
      needs_manual_review: false,
      manual_feedback: parsed.data.manual_feedback?.trim() || null,
      reviewed_by: session.userId,
      reviewed_at: new Date().toISOString(),
    })
    .eq("id", answerId);

  if (updateError) {
    return NextResponse.json({ error: updateError.message }, { status: 500 });
  }

  const totals = await recalculateAttemptTotals(answer.attempt_id);

  revalidatePath("/dashboard");
  revalidatePath("/admin");

  return NextResponse.json({
    updated: true,
    awarded_marks: roundedMarks,
    attempt_totals: totals,
  });
}
