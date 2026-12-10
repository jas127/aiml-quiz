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
  Lock,
  Calendar,
} from "lucide-react";
import { requireStudentOrAdminPage } from "@/lib/auth";
import { createAdminClient } from "@/lib/supabase/admin";
import { Navbar } from "@/components/Navbar";
import { InlineGradeEditor } from "@/components/admin/InlineGradeEditor";
import {
  formatDateTime,
  formatDuration,
  formatScore,
  isResultsReleasedForStudent,
  QUESTION_TYPE_LABELS,
} from "@/lib/utils";
import type {
  AttemptAnswer,
  Question,
  QuestionGradingKey,
  QuestionOption,
} from "@/types/database";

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

  const [{ data: quiz }, { data: rawQuestions }, { data: rawAnswers }, { data: attemptOwner }] =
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
      admin
        .from("profiles")
        .select("full_name, email, student_id")
        .eq("id", attempt.student_id)
        .maybeSingle(),
    ]);

  if (!quiz) {
    notFound();
  }

  const nowMs = Date.now();
  const isAdmin = profile.role === "admin";
  const showDetailedResults =
    isAdmin || isResultsReleasedForStudent(quiz, nowMs);
  const canShowCorrectAnswers =
    showDetailedResults &&
    attempt.status !== "in_progress" &&
    (isAdmin || Boolean(quiz.show_correct_answers));

  // Only fetch answer keys on the server AFTER verifying release conditions.
  // Never select grading_rubric here for student views.
  const keyMap = new Map<
    string,
    Pick<
      QuestionGradingKey,
      "question_id" | "correct_option_ids" | "expected_answer" | "accepted_alternatives"
    >
  >();

  if (canShowCorrectAnswers && (rawQuestions ?? []).length > 0) {
    const qIds = (rawQuestions ?? []).map((q) => q.id);
    const { data: keys } = await admin
      .from("question_grading_keys")
      .select(
        "question_id, correct_option_ids, expected_answer, accepted_alternatives"
      )
      .in("question_id", qIds);

    for (const k of keys ?? []) {
      keyMap.set(k.question_id, k);
    }
  }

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
  // Compute live total score from attempt_answers so manual edits always reflect immediately
  const hasGradedAnswers = (rawAnswers ?? []).length > 0;
  const liveSum = orderedQuestions.reduce((acc, q) => {
    const ans = answerMap.get(q.id);
    const m =
      ans?.awarded_marks !== null && ans?.awarded_marks !== undefined
        ? Number(ans.awarded_marks)
        : Number(ans?.manual_override_marks ?? 0);
    return acc + m;
  }, 0);
  const totalScore = hasGradedAnswers
    ? Math.round(liveSum * 100) / 100
    : Number(attempt.total_score || 0);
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
        <div className="flex flex-wrap items-center justify-between gap-2">
          <Link
            href={isAdmin ? `/admin/quizzes/${quizId}/analytics` : "/dashboard"}
            className="inline-flex items-center gap-1.5 text-xs font-medium text-slate-500 hover:text-slate-800"
          >
            <ArrowLeft className="h-3.5 w-3.5" />
            {isAdmin ? "Back to Results & Review" : "Back to assessments"}
          </Link>
          {isAdmin && (
            <Link
              href={`/admin/quizzes/${quizId}/analytics?tab=review`}
              className="text-xs font-semibold text-oxford-700 hover:underline"
            >
              Open All Pending Reviews &rarr;
            </Link>
          )}
        </div>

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
              {isAdmin && attemptOwner && (
                <p className="mt-1.5 text-sm font-medium text-slate-700">
                  Student: {attemptOwner.full_name || attemptOwner.email}{" "}
                  <span className="font-mono text-xs text-slate-500">
                    ({attemptOwner.student_id || attemptOwner.email})
                  </span>
                </p>
              )}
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
              <div className="rounded-xl border border-amber-200 bg-amber-50/70 px-4 py-3 text-xs text-amber-900 max-w-xs">
                <div className="flex items-center gap-1.5 font-semibold">
                  <Lock className="h-3.5 w-3.5" />
                  Results Scheduled
                </div>
                <p className="mt-1 text-amber-800">
                  {quiz.results_release_at
                    ? `Scores and answers will unlock on ${formatDateTime(quiz.results_release_at)}.`
                    : "Detailed scores and answers will be released by your instructor."}
                </p>
              </div>
            )}
          </div>

          <div className="mt-6 flex flex-wrap gap-4 border-t border-slate-100 pt-5 text-xs text-slate-600">
            <span className="inline-flex items-center gap-1.5">
              <Clock className="h-4 w-4 text-slate-400" />
              Time taken:{" "}
              <strong className="font-mono">
                {formatDuration(durationSeconds)}
              </strong>
            </span>
            {quiz.results_release_at && !showDetailedResults && (
              <span className="inline-flex items-center gap-1.5 text-oxford-700 font-medium">
                <Calendar className="h-4 w-4" />
                Unlocks {formatDateTime(quiz.results_release_at)}
              </span>
            )}
            {showDetailedResults && attempt.needs_manual_review && (
              <span className="inline-flex items-center gap-1.5 rounded-full bg-amber-50 px-2.5 py-0.5 font-medium text-amber-800">
                <AlertCircle className="h-3.5 w-3.5" />
                Some responses are queued for instructor manual review; your
                final score may update.
              </span>
            )}
          </div>
        </section>

        {/* Locked Notice */}
        {!showDetailedResults && (
          <section className="mt-8 rounded-2xl border border-slate-200/90 bg-white p-8 text-center shadow-sm">
            <Lock className="mx-auto h-7 w-7 text-oxford-700" />
            <h2 className="mt-3 font-serif text-xl font-medium text-slate-900">
              Answers & Score Breakdown Are Not Yet Available
            </h2>
            <p className="mt-2 text-sm text-slate-600 max-w-lg mx-auto">
              {quiz.results_release_at
                ? `You can return to this page after ${formatDateTime(quiz.results_release_at)} to review your attempted answers${quiz.show_correct_answers ? " and the official correct answers" : ""}.`
                : "Your responses have been safely recorded. Check back once your instructor releases the results."}
            </p>
          </section>
        )}

        {/* Question-by-Question Breakdown */}
        {showDetailedResults && (
          <section className="mt-8 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h2 className="font-serif text-2xl font-medium text-slate-900">
                Response Breakdown
              </h2>
              {canShowCorrectAnswers && (
                <span className="inline-flex items-center gap-1.5 rounded-full bg-emerald-50 px-3 py-1 text-xs font-semibold text-emerald-700">
                  <CheckCircle2 className="h-3.5 w-3.5" />
                  Official Answer Key Shown
                </span>
              )}
            </div>

            {orderedQuestions.map((q, idx) => {
              const ans = answerMap.get(q.id);
              const key = keyMap.get(q.id);
              const awarded =
                ans?.awarded_marks !== null && ans?.awarded_marks !== undefined
                  ? Number(ans.awarded_marks)
                  : Number(ans?.manual_override_marks ?? 0);
              const isManuallyReviewed =
                ans?.grading_method === "manual_override" ||
                Boolean(ans?.reviewed_at);
              const isFull = awarded >= Number(q.marks);
              const isPartial = awarded > 0 && awarded < Number(q.marks);

              const options = (q.options ?? []) as QuestionOption[];
              const selectedSet = new Set(ans?.selected_option_ids ?? []);
              const correctSet = new Set(key?.correct_option_ids ?? []);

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

                    <div className="flex flex-wrap items-center gap-2">
                      {isManuallyReviewed && (
                        <span className="inline-flex items-center gap-1 rounded-full bg-indigo-50 px-2.5 py-0.5 text-[11px] font-semibold text-indigo-700">
                          Manually Reviewed
                        </span>
                      )}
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

                  {q.code_snippet && (
                    <pre className="mt-3 overflow-x-auto rounded-xl bg-slate-950 p-3.5 font-mono text-xs text-slate-100">
                      <code>{q.code_snippet}</code>
                    </pre>
                  )}

                  {/* MCQ View: Student Choice + Official Correct Answer */}
                  {q.question_type === "single_choice" ||
                  q.question_type === "multiple_select" ? (
                    <div className="mt-4 space-y-2">
                      {options.map((opt, optIdx) => {
                        const isPicked = selectedSet.has(opt.id);
                        const isRight =
                          canShowCorrectAnswers && correctSet.has(opt.id);

                        let cardClass =
                          "border-slate-200 bg-slate-50/40 text-slate-700";
                        if (isRight && isPicked) {
                          cardClass =
                            "border-emerald-300 bg-emerald-50 text-emerald-950 font-medium";
                        } else if (isRight) {
                          cardClass =
                            "border-emerald-300 bg-emerald-50/60 text-emerald-950";
                        } else if (isPicked && canShowCorrectAnswers) {
                          cardClass =
                            "border-red-200 bg-red-50/70 text-red-950";
                        } else if (isPicked) {
                          cardClass =
                            "border-oxford-300 bg-oxford-50/60 text-oxford-950 font-medium";
                        }

                        return (
                          <div
                            key={opt.id}
                            className={`flex items-center justify-between gap-3 rounded-xl border px-3.5 py-2.5 text-sm ${cardClass}`}
                          >
                            <div className="flex items-start gap-2.5">
                              <span className="font-mono text-xs text-slate-400 mt-0.5">
                                {String.fromCharCode(65 + optIdx)}.
                              </span>
                              <span>{opt.text}</span>
                            </div>

                            <div className="flex items-center gap-1.5 shrink-0 text-[11px] font-semibold">
                              {isPicked && (
                                <span
                                  className={`rounded-full px-2 py-0.5 ${
                                    canShowCorrectAnswers
                                      ? isRight
                                        ? "bg-emerald-100 text-emerald-800"
                                        : "bg-red-100 text-red-800"
                                      : "bg-oxford-100 text-oxford-800"
                                  }`}
                                >
                                  Your Answer
                                </span>
                              )}
                              {isRight && (
                                <span className="inline-flex items-center gap-1 rounded-full bg-emerald-100 px-2 py-0.5 text-emerald-800">
                                  <CheckCircle2 className="h-3 w-3" />
                                  Correct
                                </span>
                              )}
                            </div>
                          </div>
                        );
                      })}
                      {selectedSet.size === 0 && (
                        <p className="text-xs italic text-slate-400 pt-1">
                          You left this question unanswered.
                        </p>
                      )}
                    </div>
                  ) : (
                    /* Text / Code View: Student Response + Expected Correct Answer */
                    <div className="mt-4 space-y-3">
                      <div className="rounded-xl border border-slate-200/80 bg-slate-50/70 p-3.5">
                        <p className="text-[11px] font-semibold uppercase tracking-wider text-slate-500">
                          Your Response
                        </p>
                        {ans?.text_answer?.trim() ? (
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

                      {canShowCorrectAnswers &&
                        (key?.expected_answer ||
                          (key?.accepted_alternatives &&
                            key.accepted_alternatives.length > 0)) && (
                          <div className="rounded-xl border border-emerald-200 bg-emerald-50/60 p-3.5">
                            <p className="inline-flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wider text-emerald-800">
                              <CheckCircle2 className="h-3.5 w-3.5" />
                              Accepted / Correct Answer
                            </p>
                            {key?.expected_answer &&
                              (q.question_type === "code" ? (
                                <pre className="mt-2 overflow-x-auto rounded-lg bg-slate-900 p-3 font-mono text-xs text-emerald-200">
                                  <code>{key.expected_answer}</code>
                                </pre>
                              ) : (
                                <p className="mt-1 whitespace-pre-wrap text-sm text-emerald-950">
                                  {key.expected_answer}
                                </p>
                              ))}
                            {key?.accepted_alternatives &&
                              key.accepted_alternatives.length > 0 && (
                                <div className="mt-2 flex flex-wrap items-center gap-1.5 text-xs text-emerald-800">
                                  <strong className="mr-1">
                                    {key?.expected_answer
                                      ? "Also accepted:"
                                      : "Accepted answers:"}
                                  </strong>
                                  {key.accepted_alternatives.map((alt, i) => (
                                    <span
                                      key={i}
                                      className="rounded-md border border-emerald-200 bg-white/80 px-2 py-0.5 font-mono text-[11px] text-emerald-900"
                                    >
                                      {alt}
                                    </span>
                                  ))}
                                </div>
                              )}
                          </div>
                        )}
                    </div>
                  )}

                  {/* Grading Explanation / Instructor Feedback */}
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

                  {/* Admin Inline Manual Grade Override */}
                  {isAdmin && ans?.id && (
                    <InlineGradeEditor
                      answerId={ans.id}
                      initialMarks={awarded}
                      maxMarks={Number(q.marks)}
                      initialFeedback={ans.manual_feedback ?? ""}
                      needsReview={Boolean(ans.needs_manual_review)}
                    />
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
