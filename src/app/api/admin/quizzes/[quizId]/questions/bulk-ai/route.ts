import { NextResponse } from "next/server";
import { z } from "zod";
import { requireApiAdmin } from "@/lib/auth";
import { createAdminClient } from "@/lib/supabase/admin";

const bulkAiSchema = z.object({
  question_ids: z.array(z.string().uuid()).min(1).max(500),
  ai_grading_enabled: z.boolean(),
});

export async function PATCH(
  request: Request,
  context: { params: Promise<{ quizId: string }> }
) {
  const { errorResponse } = await requireApiAdmin();
  if (errorResponse) return errorResponse;

  const { quizId } = await context.params;
  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "Invalid JSON" }, { status: 400 });
  }

  const parsed = bulkAiSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: parsed.error.issues[0]?.message ?? "Invalid payload" },
      { status: 400 }
    );
  }

  const admin = createAdminClient();
  const { data: validQuestions, error: fetchError } = await admin
    .from("questions")
    .select("id, question_type")
    .eq("quiz_id", quizId)
    .in("id", parsed.data.question_ids);

  if (fetchError) {
    return NextResponse.json({ error: fetchError.message }, { status: 500 });
  }

  // Only subjective/technical questions support AI semantic evaluation
  const eligibleIds = (validQuestions ?? [])
    .filter(
      (q) =>
        q.question_type !== "single_choice" &&
        q.question_type !== "multiple_select"
    )
    .map((q) => q.id);

  if (eligibleIds.length === 0) {
    return NextResponse.json(
      {
        error:
          "AI evaluation only applies to Short Text, Descriptive, and Code questions.",
      },
      { status: 400 }
    );
  }

  const upsertRows = eligibleIds.map((question_id) => ({
    question_id,
    ai_grading_enabled: parsed.data.ai_grading_enabled,
  }));

  const { error: upsertError } = await admin
    .from("question_grading_keys")
    .upsert(upsertRows, { onConflict: "question_id" });

  if (upsertError) {
    return NextResponse.json({ error: upsertError.message }, { status: 500 });
  }

  return NextResponse.json({
    updated_count: eligibleIds.length,
    question_ids: eligibleIds,
    ai_grading_enabled: parsed.data.ai_grading_enabled,
  });
}
