import { NextResponse } from "next/server";
import { z } from "zod";
import { requireApiAdmin } from "@/lib/auth";
import { createAdminClient } from "@/lib/supabase/admin";

const quizCreateSchema = z.object({
  title: z.string().trim().min(3, "Title must be at least 3 characters").max(200),
  description: z.string().max(2000).default(""),
  instructions: z.string().max(5000).default(""),
  opens_at: z.string().datetime({ offset: true }),
  closes_at: z.string().datetime({ offset: true }),
  duration_minutes: z.number().int().min(1).max(600),
  negative_marking_enabled: z.boolean().default(false),
  negative_marking_ratio: z.number().min(0).max(1).default(0.25),
  is_published: z.boolean().default(false),
  randomize_questions: z.boolean().default(true),
  randomize_options: z.boolean().default(true),
  show_results_immediately: z.boolean().default(true),
  results_release_at: z.string().datetime({ offset: true }).nullable().optional(),
  show_correct_answers: z.boolean().default(false),
});

export async function GET() {
  const { errorResponse } = await requireApiAdmin();
  if (errorResponse) return errorResponse;

  const admin = createAdminClient();
  const [{ data: quizzes, error }, { data: questions }, { data: attempts }] =
    await Promise.all([
      admin.from("quizzes").select("*").order("created_at", { ascending: false }),
      admin.from("questions").select("id, quiz_id"),
      admin.from("attempts").select("id, quiz_id, status, total_score, needs_manual_review"),
    ]);

  if (error) {
    return NextResponse.json({ error: error.message }, { status: 500 });
  }

  const questionCounts = new Map<string, number>();
  for (const q of questions ?? []) {
    questionCounts.set(q.quiz_id, (questionCounts.get(q.quiz_id) ?? 0) + 1);
  }

  const attemptStats = new Map<
    string,
    { total: number; completed: number; pendingReview: number; sumScore: number }
  >();
  for (const a of attempts ?? []) {
    const stat = attemptStats.get(a.quiz_id) ?? {
      total: 0,
      completed: 0,
      pendingReview: 0,
      sumScore: 0,
    };
    stat.total += 1;
    if (a.status === "graded" || a.status === "submitted" || a.status === "auto_submitted") {
      stat.completed += 1;
      stat.sumScore += Number(a.total_score ?? 0);
    }
    if (a.needs_manual_review) {
      stat.pendingReview += 1;
    }
    attemptStats.set(a.quiz_id, stat);
  }

  const enriched = (quizzes ?? []).map((quiz) => {
    const stats = attemptStats.get(quiz.id) ?? {
      total: 0,
      completed: 0,
      pendingReview: 0,
      sumScore: 0,
    };
    return {
      ...quiz,
      question_count: questionCounts.get(quiz.id) ?? 0,
      attempt_count: stats.total,
      completed_count: stats.completed,
      pending_review_count: stats.pendingReview,
      average_score:
        stats.completed > 0
          ? Math.round((stats.sumScore / stats.completed) * 100) / 100
          : null,
    };
  });

  return NextResponse.json({ quizzes: enriched });
}

export async function POST(request: Request) {
  const { session, errorResponse } = await requireApiAdmin();
  if (errorResponse || !session) return errorResponse;

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "Invalid JSON" }, { status: 400 });
  }

  const parsed = quizCreateSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: parsed.error.issues[0]?.message ?? "Invalid quiz fields" },
      { status: 400 }
    );
  }

  if (new Date(parsed.data.closes_at) <= new Date(parsed.data.opens_at)) {
    return NextResponse.json(
      { error: "Closing time must be after opening time." },
      { status: 400 }
    );
  }

  const admin = createAdminClient();
  const { data: quiz, error } = await admin
    .from("quizzes")
    .insert({
      ...parsed.data,
      created_by: session.userId,
    })
    .select("*")
    .single();

  if (error) {
    return NextResponse.json({ error: error.message }, { status: 500 });
  }

  return NextResponse.json({ quiz }, { status: 201 });
}
