import Link from "next/link";
import { notFound } from "next/navigation";
import {
  ArrowLeft,
  CheckCircle2,
  XCircle,
  Clock,
  AlertCircle,
  Sparkles,
  Award,
} from "lucide-react";
import { requireStudentOrAdminPage } from "@/lib/auth";
import { createAdminClient } from "@/lib/supabase/admin";
import { Navbar } from "@/components/Navbar";
import { formatDateTime, formatDuration, formatScore, QUESTION_TYPE_LABELS } from "@/lib/utils";
import type { AttemptAnswer, Question, QuestionOption } from "@/types/database";

export const dynamic = "force-dynamic";

export default async function QuizResultPage({
  params,
}: {
  params: Promise<{ quizId: string; attemptId: string }>;
}) {
  const { userId, profile } = await requireStudentOrAdminPage();
  const { quizId, attemptId } = await params;
  const admin = createAdminClient();

  const { data: attempt } = await admin
    .from("attempts")
    .select("*")
    .eq("id", attemptId)
    .eq("quiz_id", quizId)
    .maybeSingle();

  if (!attempt) {
    notFound();
  }

  if (attempt.student_id !== userId && profile.role !== "admin") {
    notFound();
  }

  const [{ data: quiz }, { data: rawQuestions }, { data: rawAnswers }] =
    await Promise.all([
      admin.from("quizzes").select("*").eq("id", quizId).single(),
      admin
        .from("questions")
        .select(
          "id, quiz_id, order_index, question_type, prompt, code_snippet, code_language, options, marks"
        )
        .eq("quiz_id", quizId)
        .order("order_index", { ascending: true }),
      admin.from("attempt_answers").select("*").eq("attempt_id", attemptId),
    ]);

  if (!quiz) {
    notFound();
  }

  const showDetailedResults =
    profile.role === "admin" || Boolean(quiz.show_results_immediately);

  const answerMap = new Map<string, AttemptAnswer>();
  for (const a of (rawAnswers ?? []) as AttemptAnswer[]) {
    answerMap.set(a.question_id, a);
  }

  // Respect attempt question order
  const qMap = new Map<string, Question>();
  for (const q of (rawQuestions ?? []) as Question[]) {
    qMap.set(q.id, q);
  }
  const orderedQuestions: Question[] =
    Array.isArray(attempt.question_order) && attempt.question_order.length > 0
      ? attempt.question_order
          .map((id: string) => qMap.get(id))
          .filter((q: Question | undefined): q is Question => Boolean(q))
      : ((rawQuestions ?? []) as Question[]);

  const maxScore = Number(attempt.max_score || quiz.total_marks || 0);
  const totalScore = Number(attempt.total_score || 0);
  const percentage =
    maxScore > 0 ? Math.round((totalScore / maxScore) * 1000) / 10 : 0;

  const durationSeconds = attempt.submitted_at
    ? Math.max(
        0,
        Math.round(
          (new Date(attempt.submitted_at).getTime() -
            new Date(attempt.started_at).getTime()) /
            1000
        )
      )
    : 0;

  return (
    <div className="min-h-screen bg-canvas">
      <Navbar profile={profile} activePath="dashboard" />

      <main className="mx-auto max-w-4xl px-4 py-10 sm:px-6">
        <Link
          href="/dashboard"
          className="inline-flex items-center gap-1.5 text-xs font-medium text-slate-500 hover:text-slate-800"
        >
          <ArrowLeft className="h-3.5 w-3.5" />
          Back to assessments
        </Link>

        {/* Score Summary Card */}
        <section className="mt-5 rounded-2xl border border-slate-200/90 bg-white p-6 sm:p-8 shadow-sm">
          <div className="flex flex-wrap items-start justify-between gap-4">
            <div>
              <span className="inline-flex items-center gap-1.5 rounded-full bg-oxford-50 px-3 py-1 text-xs font-semibold text-oxford-700">
                <Award className="h-3.5 w-3.5" />
                {attempt.status === "auto_submitted"
                  ? "Auto-Submitted on Deadline"
                  : "Assessment Submitted"}
              </span>
              <h1 className="mt-3 font-serif text-3xl font-medium text-slate-900">
                {quiz.title}
              </h1>
              <p className="mt-1 text-xs text-slate-500">
                Submitted{" "}
                {attempt.submitted_at
                  ? formatDateTime(attempt.submitted_at)
                  : "—"}
              </p>
            </div>

            {showDetailedResults ? (
              <div className="rounded-2xl border border-oxford-100 bg-oxford-50/50 px-6 py-4 text-right">
                <p className="text-xs font-semibold uppercase tracking-wider text-oxford-700">
                  Total Score
                </p>
                <p className="mt-1 font-mono text-3xl font-bold text-oxford-800">
                  {formatScore(totalScore)}{" "}
                  <span className="text-base font-medium text-slate-500">
                    / {formatScore(maxScore)}
                  </span>
                </p>
                <p className="font-mono text-xs font-medium text-oxford-700">
                  {percentage}%
                </p>
              </div>
            ) : (
              <div className="rounded-xl border border-slate-200 bg-slate-50 px-4 py-3 text-xs text-slate-600">
                Detailed scores will be published by your instructor.
              </div>
            )}
          </div>

          <div className="mt-6 flex flex-wrap gap-4 border-t border-slate-100 pt-5 text-xs text-slate-600">
            <span className="inline-flex items-center gap-1.5">
              <Clock className="h-4 w-4 text-slate-400" />
              Time taken: <strong className="font-mono">{formatDuration(durationSeconds)}</strong>
            </span>
            {attempt.needs_manual_review && (
              <span className="inline-flex items-center gap-1.5 rounded-full bg-amber-50 px-2.5 py-0.5 font-medium text-amber-800">
                <AlertCircle className="h-3.5 w-3.5" />
                Some responses are queued for instructor manual review; your
                final score may update.
              </span>
            )}
          </div>
        </section>

        {/* Question-by-Question Breakdown */}
        {showDetailedResults && (
          <section className="mt-8 space-y-4">
            <h2 className="font-serif text-2xl font-medium text-slate-900">
              Response Breakdown
            </h2>

            {orderedQuestions.map((q, idx) => {
              const ans = answerMap.get(q.id);
              const awarded =
                ans?.manual_override_marks !== null &&
                ans?.manual_override_marks !== undefined
                  ? Number(ans.manual_override_marks)
                  : Number(ans?.awarded_marks ?? 0);
              const isFull = awarded >= Number(q.marks);
              const isPartial = awarded > 0 && awarded < Number(q.marks);

              const optMap = new Map<string, string>(
                ((q.options ?? []) as QuestionOption[]).map((o) => [o.id, o.text])
              );

              return (
                <div
                  key={q.id}
                  className="rounded-2xl border border-slate-200/90 bg-white p-6 shadow-sm"
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex items-center gap-2">
                      <span className="font-mono text-xs font-semibold text-slate-500">
                        Q{idx + 1}
                      </span>
                      <span className="rounded bg-slate-100 px-2 py-0.5 text-[11px] font-medium text-slate-600">
                        {QUESTION_TYPE_LABELS[q.question_type]}
                      </span>
                    </div>

                    <div className="flex items-center gap-2">
                      {ans?.needs_manual_review ? (
                        <span className="inline-flex items-center gap-1 rounded-full bg-amber-50 px-2.5 py-0.5 text-xs font-semibold text-amber-800">
                          <AlertCircle className="h-3.5 w-3.5" />
                          Pending Review
                        </span>
                      ) : isFull ? (
                        <span className="inline-flex items-center gap-1 rounded-full bg-emerald-50 px-2.5 py-0.5 text-xs font-semibold text-emerald-700">
                          <CheckCircle2 className="h-3.5 w-3.5" />
                          Correct
                        </span>
                      ) : isPartial ? (
                        <span className="inline-flex items-center gap-1 rounded-full bg-oxford-50 px-2.5 py-0.5 text-xs font-semibold text-oxford-700">
                          Partial Credit
                        </span>
                      ) : (
                        <span className="inline-flex items-center gap-1 rounded-full bg-red-50 px-2.5 py-0.5 text-xs font-semibold text-red-700">
                          <XCircle className="h-3.5 w-3.5" />
                          {awarded < 0 ? "Incorrect (Penalty)" : "Incorrect"}
                        </span>
                      )}

                      <span className="font-mono text-xs font-semibold text-slate-800">
                        {formatScore(awarded)} / {formatScore(q.marks)}
                      </span>
                    </div>
                  </div>

                  <p className="mt-3 whitespace-pre-wrap text-sm font-medium text-slate-900">
                    {q.prompt}
                  </p>

                  {/* Student's Submitted Response */}
                  <div className="mt-4 rounded-xl border border-slate-200/80 bg-slate-50/70 p-3.5">
                    <p className="text-[11px] font-semibold uppercase tracking-wider text-slate-500">
                      Your Response
                    </p>
                    {q.question_type === "single_choice" ||
                    q.question_type === "multiple_select" ? (
                      ans?.selected_option_ids &&
                      ans.selected_option_ids.length > 0 ? (
                        <ul className="mt-1.5 list-disc pl-5 text-sm text-slate-800 space-y-1">
                          {ans.selected_option_ids.map((oid) => (
                            <li key={oid}>{optMap.get(oid) ?? oid}</li>
                          ))}
                        </ul>
                      ) : (
                        <p className="mt-1 text-sm italic text-slate-400">
                          Unanswered
                        </p>
                      )
                    ) : ans?.text_answer?.trim() ? (
                      q.question_type === "code" ? (
                        <pre className="mt-2 overflow-x-auto rounded-lg bg-slate-900 p-3 font-mono text-xs text-slate-100">
                          <code>{ans.text_answer}</code>
                        </pre>
                      ) : (
                        <p className="mt-1 whitespace-pre-wrap text-sm text-slate-800">
                          {ans.text_answer}
                        </p>
                      )
                    ) : (
                      <p className="mt-1 text-sm italic text-slate-400">
                        Unanswered
                      </p>
                    )}
                  </div>

                  {/* Grading Explanation / Instructor Feedback (Never leaks hidden rubric/key) */}
                  {(ans?.manual_feedback || ans?.ai_explanation) && (
                    <div className="mt-3 flex items-start gap-2 rounded-lg bg-oxford-50/50 px-3.5 py-2.5 text-xs text-slate-700">
                      <Sparkles className="h-3.5 w-3.5 shrink-0 text-oxford-700 mt-0.5" />
                      <div>
                        <span className="font-semibold text-oxford-800">
                          {ans.manual_feedback
                            ? "Instructor Feedback: "
                            : "Evaluation Note: "}
                        </span>
                        {ans.manual_feedback || ans.ai_explanation}
                      </div>
                    </div>
                  )}
                </div>
              );
            })}
          </section>
        )}
      </main>
    </div>
  );
}
