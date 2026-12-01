import { NextResponse } from "next/server";
import { z } from "zod";
import { requireApiAdmin } from "@/lib/auth";
import { createAdminClient } from "@/lib/supabase/admin";

const optionSchema = z.object({
  id: z.string().min(1),
  text: z.string().min(1),
});

const questionUpdateSchema = z.object({
  question_type: z
    .enum([
      "single_choice",
      "multiple_select",
      "short_text",
      "descriptive_text",
      "code",
    ])
    .optional(),
  prompt: z.string().trim().min(3).optional(),
  code_snippet: z.string().nullable().optional(),
  code_language: z.string().nullable().optional(),
  options: z.array(optionSchema).optional(),
  marks: z.number().positive().optional(),
  negative_marks: z.number().min(0).nullable().optional(),
  allow_partial_marking: z.boolean().optional(),
  randomize_options: z.boolean().optional(),
  correct_option_ids: z.array(z.string()).optional(),
  expected_answer: z.string().nullable().optional(),
  accepted_alternatives: z.array(z.string()).optional(),
  grading_rubric: z.string().nullable().optional(),
  ai_grading_enabled: z.boolean().optional(),
});

export async function PATCH(
  request: Request,
  context: { params: Promise<{ questionId: string }> }
) {
  const { errorResponse } = await requireApiAdmin();
  if (errorResponse) return errorResponse;

  const { questionId } = await context.params;
  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "Invalid JSON" }, { status: 400 });
  }

  const parsed = questionUpdateSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: parsed.error.issues[0]?.message ?? "Invalid question update" },
      { status: 400 }
    );
  }

  const d = parsed.data;
  const admin = createAdminClient();

  const questionUpdates: Record<string, unknown> = {};
  if (d.question_type !== undefined) questionUpdates.question_type = d.question_type;
  if (d.prompt !== undefined) questionUpdates.prompt = d.prompt;
  if (d.code_snippet !== undefined) questionUpdates.code_snippet = d.code_snippet || null;
  if (d.code_language !== undefined) questionUpdates.code_language = d.code_language || null;
  if (d.options !== undefined) questionUpdates.options = d.options;
  if (d.marks !== undefined) questionUpdates.marks = d.marks;
  if (d.negative_marks !== undefined) questionUpdates.negative_marks = d.negative_marks;
  if (d.allow_partial_marking !== undefined)
    questionUpdates.allow_partial_marking = d.allow_partial_marking;
  if (d.randomize_options !== undefined)
    questionUpdates.randomize_options = d.randomize_options;

  const { data: question, error: qError } = await admin
    .from("questions")
    .update(questionUpdates)
    .eq("id", questionId)
    .select("*")
    .single();

  if (qError || !question) {
    return NextResponse.json(
      { error: qError?.message ?? "Question not found" },
      { status: 404 }
    );
  }

  const keyUpdates: Record<string, unknown> = { question_id: questionId };
  if (d.correct_option_ids !== undefined)
    keyUpdates.correct_option_ids = d.correct_option_ids;
  if (d.expected_answer !== undefined)
    keyUpdates.expected_answer = d.expected_answer || null;
  if (d.accepted_alternatives !== undefined)
    keyUpdates.accepted_alternatives = d.accepted_alternatives.filter(
      (a) => a.trim().length > 0
    );
  if (d.grading_rubric !== undefined)
    keyUpdates.grading_rubric = d.grading_rubric || null;
  if (d.ai_grading_enabled !== undefined)
    keyUpdates.ai_grading_enabled = d.ai_grading_enabled;

  const { data: gradingKey } = await admin
    .from("question_grading_keys")
    .upsert(keyUpdates, { onConflict: "question_id" })
    .select("*")
    .single();

  return NextResponse.json({
    question: { ...question, grading_key: gradingKey ?? null },
  });
}

export async function DELETE(
  _request: Request,
  context: { params: Promise<{ questionId: string }> }
) {
  const { errorResponse } = await requireApiAdmin();
  if (errorResponse) return errorResponse;

  const { questionId } = await context.params;
  const admin = createAdminClient();
  const { error } = await admin.from("questions").delete().eq("id", questionId);

  if (error) {
    return NextResponse.json({ error: error.message }, { status: 500 });
  }

  return NextResponse.json({ deleted: true });
}
