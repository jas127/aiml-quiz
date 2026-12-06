import { NextResponse } from "next/server";
import { z } from "zod";
import { requireApiAdmin } from "@/lib/auth";
import { createAdminClient } from "@/lib/supabase/admin";
import type { Question, QuestionGradingKey } from "@/types/database";

const quizUpdateSchema = z.object({
  title: z.string().trim().min(3).max(200).optional(),
  description: z.string().max(2000).optional(),
  instructions: z.string().max(5000).optional(),
  opens_at: z.string().datetime({ offset: true }).optional(),
  closes_at: z.string().datetime({ offset: true }).optional(),
  duration_minutes: z.number().int().min(1).max(600).optional(),
  negative_marking_enabled: z.boolean().optional(),
  negative_marking_ratio: z.number().min(0).max(1).optional(),
  is_published: z.boolean().optional(),
  randomize_questions: z.boolean().optional(),
  randomize_options: z.boolean().optional(),
  show_results_immediately: z.boolean().optional(),
  results_release_at: z.string().datetime({ offset: true }).nullable().optional(),
  show_correct_answers: z.boolean().optional(),
});

export async function GET(
  _request: Request,
  context: { params: Promise<{ quizId: string }> }
) {
  const { errorResponse } = await requireApiAdmin();
  if (errorResponse) return errorResponse;

  const { quizId } = await context.params;
  const admin = createAdminClient();

  const { data: quiz, error } = await admin
    .from("quizzes")
    .select("*")
    .eq("id", quizId)
    .maybeSingle();

  if (error || !quiz) {
    return NextResponse.json({ error: "Quiz not found" }, { status: 404 });
  }

  const { data: questions } = await admin
    .from("questions")
    .select("*")
    .eq("quiz_id", quizId)
    .order("order_index", { ascending: true });

  const qIds = (questions ?? []).map((q) => q.id);
  const { data: keys } =
    qIds.length > 0
      ? await admin
          .from("question_grading_keys")
          .select("*")
          .in("question_id", qIds)
      : { data: [] };

  const keyMap = new Map<string, QuestionGradingKey>();
  for (const k of (keys ?? []) as QuestionGradingKey[]) {
    keyMap.set(k.question_id, k);
  }

  const enrichedQuestions = ((questions ?? []) as Question[]).map((q) => ({
    ...q,
    grading_key: keyMap.get(q.id) ?? null,
  }));

  return NextResponse.json({ quiz, questions: enrichedQuestions });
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

  const parsed = quizUpdateSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: parsed.error.issues[0]?.message ?? "Invalid fields" },
      { status: 400 }
    );
  }

  const admin = createAdminClient();
  const { data: current } = await admin
    .from("quizzes")
    .select("opens_at, closes_at")
    .eq("id", quizId)
    .maybeSingle();

  if (!current) {
    return NextResponse.json({ error: "Quiz not found" }, { status: 404 });
  }

  const nextOpens = parsed.data.opens_at ?? current.opens_at;
  const nextCloses = parsed.data.closes_at ?? current.closes_at;
  if (new Date(nextCloses) <= new Date(nextOpens)) {
    return NextResponse.json(
      { error: "Closing time must be after opening time." },
      { status: 400 }
    );
  }

  const { data: updated, error } = await admin
    .from("quizzes")
    .update(parsed.data)
    .eq("id", quizId)
    .select("*")
    .single();

  if (error) {
    return NextResponse.json({ error: error.message }, { status: 500 });
  }

  return NextResponse.json({ quiz: updated });
}

export async function DELETE(
  _request: Request,
  context: { params: Promise<{ quizId: string }> }
) {
  const { errorResponse } = await requireApiAdmin();
  if (errorResponse) return errorResponse;

  const { quizId } = await context.params;
  const admin = createAdminClient();
  const { error } = await admin.from("quizzes").delete().eq("id", quizId);

  if (error) {
    return NextResponse.json({ error: error.message }, { status: 500 });
  }

  return NextResponse.json({ deleted: true });
}
