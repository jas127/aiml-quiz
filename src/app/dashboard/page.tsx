import Link from "next/link";
import {
  Clock,
  Calendar,
  CheckCircle2,
  ArrowRight,
  Award,
  AlertTriangle,
  PlayCircle,
  Lock,
} from "lucide-react";
import { requireStudentOrAdminPage } from "@/lib/auth";
import { createAdminClient } from "@/lib/supabase/admin";
import { Navbar } from "@/components/Navbar";
import {
  formatDateTime,
  formatScore,
  isResultsReleasedForStudent,
} from "@/lib/utils";
import type { Attempt, Quiz } from "@/types/database";

export const dynamic = "force-dynamic";

export default async function StudentDashboardPage() {
  const { userId, profile } = await requireStudentOrAdminPage();
  const admin = createAdminClient();

  const [{ data: quizzes }, { data: attempts }] = await Promise.all([
    admin
      .from("quizzes")
      .select("*")
      .eq("is_published", true)
      .order("opens_at", { ascending: false }),
    admin.from("attempts").select("*").eq("student_id", userId),
  ]);

  const attemptByQuiz = new Map<string, Attempt>();
  const attemptIds: string[] = [];
  for (const att of (attempts ?? []) as Attempt[]) {
    attemptByQuiz.set(att.quiz_id, att);
    if (att.status !== "in_progress") {
      attemptIds.push(att.id);
    }
  }

  // Compute live scores from attempt_answers so manual edits always reflect immediately
  const liveScoreByAttempt = new Map<string, number>();
  if (attemptIds.length > 0) {
    const { data: allAnswers } = await admin
      .from("attempt_answers")
      .select("attempt_id, awarded_marks, manual_override_marks")
      .in("attempt_id", attemptIds);

    for (const ans of allAnswers ?? []) {
      const m =
        ans.awarded_marks !== null && ans.awarded_marks !== undefined
          ? Number(ans.awarded_marks)
          : Number(ans.manual_override_marks ?? 0);
      liveScoreByAttempt.set(
        ans.attempt_id,
        Math.round(((liveScoreByAttempt.get(ans.attempt_id) ?? 0) + m) * 100) /
          100
      );
    }
  }

  const nowMs = Date.now();
  const typedQuizzes = (quizzes ?? []) as Quiz[];

  const liveQuizzes: Quiz[] = [];
  const upcomingQuizzes: Quiz[] = [];
  const pastOrCompletedQuizzes: Quiz[] = [];

  for (const q of typedQuizzes) {
    const att = attemptByQuiz.get(q.id);
    const opensMs = new Date(q.opens_at).getTime();
    const closesMs = new Date(q.closes_at).getTime();

    if (att && att.status !== "in_progress") {
      pastOrCompletedQuizzes.push(q);
    } else if (nowMs >= opensMs && nowMs < closesMs) {
      liveQuizzes.push(q);
    } else if (nowMs < opensMs) {
      upcomingQuizzes.push(q);
    } else {
      pastOrCompletedQuizzes.push(q);
    }
  }

  const completedCount = (attempts ?? []).filter(
    (a) => a.status !== "in_progress"
  ).length;

  return (
    <div className="min-h-screen bg-canvas">
      <Navbar profile={profile} activePath="dashboard" />

      <main className="mx-auto max-w-6xl px-4 py-10 sm:px-6">
        {/* Profile Header */}
        <section className="flex flex-col justify-between gap-6 rounded-2xl border border-slate-200/80 bg-white p-6 shadow-sm sm:flex-row sm:items-center">
          <div>
            <p className="text-xs font-semibold uppercase tracking-wider text-oxford-700">
              RaSoR AI/ML Cohort
            </p>
            <h1 className="mt-1 font-serif text-3xl font-medium text-slate-900">
              {profile.full_name || profile.email}
            </h1>
            <div className="mt-2 flex flex-wrap items-center gap-3 text-xs text-slate-600">
              <span className="inline-flex items-center gap-1.5 rounded-md bg-slate-100 px-2.5 py-1 font-mono font-medium text-slate-800">
                ID: {profile.student_id || (profile.role === "admin" ? "ADMIN" : "—")}
              </span>
              <span>{profile.email}</span>
            </div>
          </div>

          <div className="flex items-center gap-6 border-t border-slate-100 pt-4 sm:border-t-0 sm:pt-0">
            <div>
              <p className="text-xs font-medium text-slate-500">Live Now</p>
              <p className="mt-0.5 font-mono text-2xl font-semibold text-oxford-800">
                {liveQuizzes.length}
              </p>
            </div>
            <div className="h-8 w-px bg-slate-200" />
            <div>
              <p className="text-xs font-medium text-slate-500">Completed</p>
              <p className="mt-0.5 font-mono text-2xl font-semibold text-slate-900">
                {completedCount}
              </p>
            </div>
          </div>
        </section>

        {/* Live Assessments */}
        <section className="mt-10">
          <div className="flex items-center justify-between">
            <h2 className="font-serif text-2xl font-medium text-slate-900">
              Available Now
            </h2>
            <span className="text-xs font-medium text-slate-500">
              Server-validated availability windows
            </span>
          </div>

          {liveQuizzes.length === 0 ? (
            <div className="mt-4 rounded-xl border border-dashed border-slate-300 bg-white/60 p-8 text-center">
              <p className="text-sm font-medium text-slate-700">
                No assessments are currently live.
              </p>
              <p className="mt-1 text-xs text-slate-500">
                Check the upcoming schedule below or check back when your next
                cohort quiz opens.
              </p>
            </div>
          ) : (
            <div className="mt-4 grid gap-5 md:grid-cols-2">
              {liveQuizzes.map((quiz) => {
                const att = attemptByQuiz.get(quiz.id);
                const isInProgress = att?.status === "in_progress";
                return (
                  <div
                    key={quiz.id}
                    className="flex flex-col justify-between rounded-2xl border border-slate-200/90 bg-white p-6 shadow-sm transition hover:border-oxford-200 hover:shadow-md"
                  >
                    <div>
                      <div className="flex items-center justify-between gap-2">
                        <span className="inline-flex items-center gap-1.5 rounded-full bg-emerald-50 px-2.5 py-0.5 text-xs font-semibold text-emerald-700">
                          <span className="h-1.5 w-1.5 rounded-full bg-emerald-500" />
                          {isInProgress ? "Attempt in Progress" : "Live"}
                        </span>
                        <span className="font-mono text-xs font-medium text-slate-500">
                          {formatScore(quiz.total_marks)} Marks
                        </span>
                      </div>

                      <h3 className="mt-3 font-serif text-xl font-medium text-slate-900">
                        {quiz.title}
                      </h3>
                      {quiz.description && (
                        <p className="mt-1.5 text-sm text-slate-600 line-clamp-2">
                          {quiz.description}
                        </p>
                      )}

                      <div className="mt-4 flex flex-wrap gap-x-4 gap-y-2 text-xs text-slate-500">
                        <span className="inline-flex items-center gap-1">
                          <Clock className="h-3.5 w-3.5" />
                          {quiz.duration_minutes} min
                        </span>
                        <span className="inline-flex items-center gap-1">
                          <Calendar className="h-3.5 w-3.5" />
                          Closes {formatDateTime(quiz.closes_at)}
                        </span>
                        {quiz.negative_marking_enabled && (
                          <span className="inline-flex items-center gap-1 text-amber-700">
                            <AlertTriangle className="h-3.5 w-3.5" />
                            Negative marking ({Math.round(Number(quiz.negative_marking_ratio) * 100)}%)
                          </span>
                        )}
                      </div>
                    </div>

                    <div className="mt-6 pt-4 border-t border-slate-100">
                      {isInProgress && att ? (
                        <Link
                          href={`/quiz/${quiz.id}/attempt/${att.id}`}
                          className="inline-flex w-full items-center justify-center gap-2 rounded-xl bg-amber-600 px-4 py-2.5 text-sm font-semibold text-white transition hover:bg-amber-700"
                        >
                          <PlayCircle className="h-4 w-4" />
                          Resume Active Attempt
                        </Link>
                      ) : (
                        <Link
                          href={`/quiz/${quiz.id}`}
                          className="inline-flex w-full items-center justify-center gap-2 rounded-xl bg-oxford-800 px-4 py-2.5 text-sm font-semibold text-white transition hover:bg-oxford-700"
                        >
                          View Instructions & Start
                          <ArrowRight className="h-4 w-4" />
                        </Link>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </section>

        {/* Upcoming Assessments */}
        {upcomingQuizzes.length > 0 && (
          <section className="mt-12">
            <h2 className="font-serif text-2xl font-medium text-slate-900">
              Upcoming Schedule
            </h2>
            <div className="mt-4 grid gap-4 md:grid-cols-2">
              {upcomingQuizzes.map((quiz) => (
                <div
                  key={quiz.id}
                  className="rounded-xl border border-slate-200/80 bg-white p-5"
                >
                  <div className="flex items-center justify-between">
                    <span className="inline-flex items-center gap-1.5 rounded-full bg-slate-100 px-2.5 py-0.5 text-xs font-medium text-slate-600">
                      <Lock className="h-3 w-3" />
                      Opens {formatDateTime(quiz.opens_at)}
                    </span>
                    <span className="font-mono text-xs text-slate-500">
                      {quiz.duration_minutes} min &middot; {formatScore(quiz.total_marks)} pts
                    </span>
                  </div>
                  <h3 className="mt-2.5 text-base font-semibold text-slate-900">
                    {quiz.title}
                  </h3>
                  {quiz.description && (
                    <p className="mt-1 text-sm text-slate-600 line-clamp-2">
                      {quiz.description}
                    </p>
                  )}
                </div>
              ))}
            </div>
          </section>
        )}

        {/* Completed & Closed */}
        {pastOrCompletedQuizzes.length > 0 && (
          <section className="mt-12">
            <h2 className="font-serif text-2xl font-medium text-slate-900">
              Completed & Closed Assessments
            </h2>
            <div className="mt-4 overflow-hidden rounded-xl border border-slate-200/80 bg-white">
              <div className="divide-y divide-slate-100">
                {pastOrCompletedQuizzes.map((quiz) => {
                  const att = attemptByQuiz.get(quiz.id);
                  return (
                    <div
                      key={quiz.id}
                      className="flex flex-col justify-between gap-4 p-5 sm:flex-row sm:items-center"
                    >
                      <div>
                        <div className="flex items-center gap-2">
                          <h3 className="text-base font-semibold text-slate-900">
                            {quiz.title}
                          </h3>
                          {att ? (
                            <span className="inline-flex items-center gap-1 rounded-full bg-oxford-50 px-2 py-0.5 text-xs font-medium text-oxford-700">
                              <CheckCircle2 className="h-3 w-3" />
                              Submitted
                            </span>
                          ) : (
                            <span className="rounded-full bg-slate-100 px-2 py-0.5 text-xs font-medium text-slate-500">
                              Window Closed
                            </span>
                          )}
                        </div>
                        <p className="mt-1 text-xs text-slate-500">
                          Closed {formatDateTime(quiz.closes_at)}
                          {att?.needs_manual_review &&
                            " · Instructor manual review pending on one or more answers"}
                        </p>
                      </div>

                      <div className="flex items-center gap-4">
                        {att ? (
                          (() => {
                            const resultsReleased =
                              profile.role === "admin" ||
                              isResultsReleasedForStudent(quiz, nowMs);
                            return (
                              <>
                                {resultsReleased ? (
                                  <div className="text-right">
                                    <span className="block text-[11px] uppercase tracking-wider text-slate-400">
                                      Score
                                    </span>
                                    <span className="font-mono text-sm font-semibold text-slate-900">
                                      {formatScore(
                                        liveScoreByAttempt.has(att.id)
                                          ? liveScoreByAttempt.get(att.id)
                                          : att.total_score
                                      )}{" "}
                                      /{" "}
                                      {formatScore(att.max_score || quiz.total_marks)}
                                    </span>
                                  </div>
                                ) : (
                                  <div className="text-right">
                                    <span className="block text-[11px] uppercase tracking-wider text-slate-400">
                                      Results
                                    </span>
                                    <span className="text-xs font-medium text-amber-700">
                                      {quiz.results_release_at
                                        ? `Unlocks ${formatDateTime(quiz.results_release_at)}`
                                        : "Pending release"}
                                    </span>
                                  </div>
                                )}
                                <Link
                                  href={`/quiz/${quiz.id}/result/${att.id}`}
                                  className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3.5 py-2 text-xs font-semibold text-slate-800 transition hover:bg-slate-50"
                                >
                                  <Award className="h-3.5 w-3.5 text-oxford-700" />
                                  {resultsReleased && quiz.show_correct_answers
                                    ? "View Result & Answers"
                                    : "View Result"}
                                </Link>
                              </>
                            );
                          })()
                        ) : (
                          <span className="text-xs text-slate-400">
                            Not attempted
                          </span>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          </section>
        )}
      </main>
    </div>
  );
}
