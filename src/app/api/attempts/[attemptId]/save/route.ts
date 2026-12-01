import { NextResponse } from "next/server";
import { z } from "zod";
import { requireApiUser } from "@/lib/auth";
import { createAdminClient } from "@/lib/supabase/admin";

const saveSchema = z.object({
  question_id: z.string().uuid(),
  selected_option_ids: z.array(z.string()).optional(),
  text_answer: z.string().max(25000).nullable().optional(),
  marked_for_review: z.boolean().optional(),
});

export async function POST(
  request: Request,
  context: { params: Promise<{ attemptId: string }> }
) {
  const { session, errorResponse } = await requireApiUser();
  if (errorResponse || !session) return errorResponse;

  const { attemptId } = await context.params;
  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "Invalid JSON payload" }, { status: 400 });
  }

  const parsed = saveSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: "Invalid answer payload" },
      { status: 400 }
    );
  }

  const admin = createAdminClient();
  const { data: attempt } = await admin
    .from("attempts")
    .select("id, quiz_id, student_id, status, deadline_at")
    .eq("id", attemptId)
    .maybeSingle();

  if (!attempt) {
    return NextResponse.json({ error: "Attempt not found" }, { status: 404 });
  }

  if (attempt.student_id !== session.userId) {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  }

  if (attempt.status !== "in_progress") {
    return NextResponse.json(
      { error: "Attempt is already submitted", status: attempt.status },
      { status: 409 }
    );
  }

  const serverNowMs = Date.now();
  const deadlineMs = new Date(attempt.deadline_at).getTime();
  // Allow 3s network transit grace for final autosave right at 0:00
  if (serverNowMs > deadlineMs + 3000) {
    return NextResponse.json(
      { error: "Attempt deadline has passed", expired: true },
      { status: 409 }
    );
  }

  // Verify question belongs to this quiz
  const { data: question } = await admin
    .from("questions")
    .select("id")
    .eq("id", parsed.data.question_id)
    .eq("quiz_id", attempt.quiz_id)
    .maybeSingle();

  if (!question) {
    return NextResponse.json(
      { error: "Question does not belong to this quiz" },
      { status: 400 }
    );
  }

  const savedAt = new Date(serverNowMs).toISOString();

  const { data: existing } = await admin
    .from("attempt_answers")
    .select("selected_option_ids, text_answer, marked_for_review")
    .eq("attempt_id", attemptId)
    .eq("question_id", parsed.data.question_id)
    .maybeSingle();

  const { error: upsertError } = await admin.from("attempt_answers").upsert(
    {
      attempt_id: attemptId,
      question_id: parsed.data.question_id,
      selected_option_ids:
        parsed.data.selected_option_ids ?? existing?.selected_option_ids ?? [],
      text_answer:
        parsed.data.text_answer !== undefined
          ? parsed.data.text_answer
          : (existing?.text_answer ?? null),
      marked_for_review:
        parsed.data.marked_for_review !== undefined
          ? parsed.data.marked_for_review
          : (existing?.marked_for_review ?? false),
      saved_at: savedAt,
    },
    { onConflict: "attempt_id,question_id" }
  );

  if (upsertError) {
    console.error("Failed to autosave answer:", upsertError);
    return NextResponse.json(
      { error: "Failed to save answer" },
      { status: 500 }
    );
  }

  return NextResponse.json({
    saved_at: savedAt,
    server_now: savedAt,
  });
}
