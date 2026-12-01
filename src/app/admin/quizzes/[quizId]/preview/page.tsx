import { notFound } from "next/navigation";
import { requireAdminPage } from "@/lib/auth";
import { createAdminClient } from "@/lib/supabase/admin";
import { Navbar } from "@/components/Navbar";
import { QuizPreviewClient } from "@/components/admin/QuizPreviewClient";
import type { AdminQuestion, Question, QuestionGradingKey, Quiz } from "@/types/database";

export const dynamic = "force-dynamic";

export default async function AdminQuizPreviewPage({
  params,
}: {
  params: Promise<{ quizId: string }>;
}) {
  const { profile } = await requireAdminPage();
  const { quizId } = await params;
  const admin = createAdminClient();

  const { data: quiz } = await admin
    .from("quizzes")
    .select("*")
    .eq("id", quizId)
    .maybeSingle();

  if (!quiz) notFound();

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

  const enriched: AdminQuestion[] = ((questions ?? []) as Question[]).map(
    (q) => ({
      ...q,
      grading_key: keyMap.get(q.id) ?? null,
    })
  );

  return (
    <div className="min-h-screen bg-canvas">
      <Navbar profile={profile} activePath="admin" />
      <main className="mx-auto max-w-4xl px-4 py-10 sm:px-6">
        <QuizPreviewClient quiz={quiz as Quiz} questions={enriched} />
      </main>
    </div>
  );
}
