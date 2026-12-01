import { NextResponse } from "next/server";
import { z } from "zod";
import { requireApiAdmin } from "@/lib/auth";
import { createAdminClient } from "@/lib/supabase/admin";

const optionSchema = z.object({
  id: z.string().min(1),
  text: z.string().min(1),
});

const questionCreateSchema = z.object({
  question_type: z.enum([
    "single_choice",
    "multiple_select",
    "short_text",
    "descriptive_text",
    "code",
  ]),
  prompt: z.string().trim().min(3, "Question prompt is required"),
  code_snippet: z.string().nullable().optional(),
  code_language: z.string().nullable().optional(),
  options: z.array(optionSchema).default([]),
  marks: z.number().positive(),
  negative_marks: z.number().min(0).nullable().optional(),
  allow_partial_marking: z.boolean().default(false),
  randomize_options: z.boolean().default(true),
  // Grading key fields (stored in admin-only question_grading_keys table)
  correct_option_ids: z.array(z.string()).default([]),
  expected_answer: z.string().nullable().optional(),
  accepted_alternatives: z.array(z.string()).default([]),
  grading_rubric: z.string().nullable().optional(),
  ai_grading_enabled: z.boolean().default(true),
});

const reorderSchema = z.object({
  ordered_ids: z.array(z.string().uuid()).min(1),
});

export async function POST(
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

  const parsed = questionCreateSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: parsed.error.issues[0]?.message ?? "Invalid question data" },
      { status: 400 }
    );
  }

  const d = parsed.data;
  if (
    (d.question_type === "single_choice" || d.question_type === "multiple_select") &&
    d.options.length < 2
  ) {
    return NextResponse.json(
      { error: "MCQ questions require at least 2 options." },
      { status: 400 }
    );
  }

  const admin = createAdminClient();
  const { data: existingCount } = await admin
    .from("questions")
    .select("order_index")
    .eq("quiz_id", quizId)
    .order("order_index", { ascending: false })
    .limit(1);

  const nextOrderIndex =
    existingCount && existingCount.length > 0
      ? Number(existingCount[0].order_index) + 1
      : 0;

  const { data: question, error: qError } = await admin
    .from("questions")
    .insert({
      quiz_id: quizId,
      order_index: nextOrderIndex,
      question_type: d.question_type,
      prompt: d.prompt,
      code_snippet: d.code_snippet || null,
      code_language: d.code_language || null,
      options: d.options,
      marks: d.marks,
      negative_marks: d.negative_marks ?? null,
      allow_partial_marking: d.allow_partial_marking,
      randomize_options: d.randomize_options,
    })
    .select("*")
    .single();

  if (qError || !question) {
    return NextResponse.json(
      { error: qError?.message ?? "Failed to create question" },
      { status: 500 }
    );
  }

  const { data: gradingKey, error: kError } = await admin
    .from("question_grading_keys")
    .insert({
      question_id: question.id,
      correct_option_ids: d.correct_option_ids,
      expected_answer: d.expected_answer || null,
      accepted_alternatives: d.accepted_alternatives.filter((a) => a.trim().length > 0),
      grading_rubric: d.grading_rubric || null,
      ai_grading_enabled: d.ai_grading_enabled,
    })
    .select("*")
    .single();

  if (kError) {
    await admin.from("questions").delete().eq("id", question.id);
    return NextResponse.json({ error: kError.message }, { status: 500 });
  }

  return NextResponse.json(
    { question: { ...question, grading_key: gradingKey } },
    { status: 201 }
  );
}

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

  const parsed = reorderSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json({ error: "Invalid order payload" }, { status: 400 });
  }

  const admin = createAdminClient();
  await Promise.all(
    parsed.data.ordered_ids.map((id, idx) =>
      admin
        .from("questions")
        .update({ order_index: idx })
        .eq("id", id)
        .eq("quiz_id", quizId)
    )
  );

  return NextResponse.json({ reordered: true });
}
