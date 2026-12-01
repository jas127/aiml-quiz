import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import {
  ArrowLeft,
  Clock,
  Calendar,
  Award,
  AlertTriangle,
  Shield,
  Shuffle,
  CheckCircle2,
} from "lucide-react";
import { requireStudentOrAdminPage } from "@/lib/auth";
import { createAdminClient } from "@/lib/supabase/admin";
import { Navbar } from "@/components/Navbar";
import { StartQuizButton } from "@/components/StartQuizButton";
import { formatDateTime, formatScore } from "@/lib/utils";

export const dynamic = "force-dynamic";

export default async function QuizInstructionsPage({
  params,
}: {
  params: Promise<{ quizId: string }>;
}) {
  const { userId, profile } = await requireStudentOrAdminPage();
  const { quizId } = await params;
  const admin = createAdminClient();

  const { data: quiz } = await admin
    .from("quizzes")
    .select("*")
    .eq("id", quizId)
    .maybeSingle();

  if (!quiz || (!quiz.is_published && profile.role !== "admin")) {
    notFound();
  }

  const [{ count: questionCount }, { data: existingAttempt }] =
    await Promise.all([
      admin
        .from("questions")
        .select("id", { count: "exact", head: true })
        .eq("quiz_id", quizId),
      admin
        .from("attempts")
        .select("*")
        .eq("quiz_id", quizId)
        .eq("student_id", userId)
        .maybeSingle(),
    ]);

  if (existingAttempt && existingAttempt.status !== "in_progress") {
    redirect(`/quiz/${quizId}/result/${existingAttempt.id}`);
  }

  const nowMs = Date.now();
  const opensMs = new Date(quiz.opens_at).getTime();
  const closesMs = new Date(quiz.closes_at).getTime();
  const isOpen = nowMs >= opensMs && nowMs < closesMs;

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

        <div className="mt-5 rounded-2xl border border-slate-200/90 bg-white p-6 sm:p-8 shadow-sm">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span
              className={`inline-flex items-center gap-1.5 rounded-full px-3 py-1 text-xs font-semibold ${
                isOpen
                  ? "bg-emerald-50 text-emerald-700"
                  : nowMs < opensMs
                    ? "bg-slate-100 text-slate-600"
                    : "bg-red-50 text-red-700"
              }`}
            >
              {isOpen
                ? "Assessment Window Open"
                : nowMs < opensMs
                  ? "Not Yet Open"
                  : "Assessment Closed"}
            </span>
            <span className="font-mono text-xs text-slate-500">
              {questionCount ?? 0} Questions &middot;{" "}
              {formatScore(quiz.total_marks)} Marks
            </span>
          </div>

          <h1 className="mt-4 font-serif text-3xl font-medium text-slate-900">
            {quiz.title}
          </h1>
          {quiz.description && (
            <p className="mt-2 text-sm text-slate-600 leading-relaxed">
              {quiz.description}
            </p>
          )}

          {/* Key Rules Grid */}
          <div className="mt-6 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            <div className="rounded-xl border border-slate-200/80 bg-slate-50/70 p-4">
              <Clock className="h-4 w-4 text-oxford-700" />
              <p className="mt-2 text-xs font-medium text-slate-500">Duration</p>
              <p className="mt-0.5 font-mono text-base font-semibold text-slate-900">
                {quiz.duration_minutes} mins
              </p>
            </div>
            <div className="rounded-xl border border-slate-200/80 bg-slate-50/70 p-4">
              <Award className="h-4 w-4 text-oxford-700" />
              <p className="mt-2 text-xs font-medium text-slate-500">
                Total Marks
              </p>
              <p className="mt-0.5 font-mono text-base font-semibold text-slate-900">
                {formatScore(quiz.total_marks)}
              </p>
            </div>
            <div className="rounded-xl border border-slate-200/80 bg-slate-50/70 p-4">
              <AlertTriangle className="h-4 w-4 text-amber-600" />
              <p className="mt-2 text-xs font-medium text-slate-500">
                Negative Marking
              </p>
              <p className="mt-0.5 text-sm font-semibold text-slate-900">
                {quiz.negative_marking_enabled
                  ? `Enabled (${Math.round(Number(quiz.negative_marking_ratio) * 100)}%)`
                  : "None"}
              </p>
            </div>
            <div className="rounded-xl border border-slate-200/80 bg-slate-50/70 p-4">
              <Calendar className="h-4 w-4 text-oxford-700" />
              <p className="mt-2 text-xs font-medium text-slate-500">
                Closes At
              </p>
              <p className="mt-0.5 text-xs font-semibold text-slate-900">
                {formatDateTime(quiz.closes_at)}
              </p>
            </div>
          </div>

          {/* Instructions */}
          {quiz.instructions && (
            <div className="mt-6 rounded-xl border border-slate-200/80 bg-canvas/60 p-5">
              <h2 className="text-xs font-semibold uppercase tracking-wider text-slate-700">
                Instructor Instructions
              </h2>
              <div className="mt-2 whitespace-pre-wrap text-sm text-slate-700 leading-relaxed">
                {quiz.instructions}
              </div>
            </div>
          )}

          {/* Exam Policies */}
          <div className="mt-6 space-y-3 rounded-xl border border-slate-200/80 bg-white p-5">
            <h2 className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-slate-700">
              <Shield className="h-4 w-4 text-oxford-700" />
              Timed Attempt & Integrity Guidelines
            </h2>
            <ul className="space-y-2 text-sm text-slate-600">
              <li className="flex items-start gap-2">
                <CheckCircle2 className="h-4 w-4 shrink-0 text-oxford-700 mt-0.5" />
                <span>
                  Your timer is calculated on the server when you begin and does{" "}
                  <strong>not</strong> reset if you refresh or reconnect. If the
                  quiz window closes before your individual timer expires, the
                  quiz closing time becomes your effective deadline.
                </span>
              </li>
              <li className="flex items-start gap-2">
                <CheckCircle2 className="h-4 w-4 shrink-0 text-oxford-700 mt-0.5" />
                <span>
                  Answers autosave continuously, and your attempt will be
                  submitted automatically when time reaches zero. Only one
                  attempt per student is permitted.
                </span>
              </li>
              {(quiz.randomize_questions || quiz.randomize_options) && (
                <li className="flex items-start gap-2">
                  <Shuffle className="h-4 w-4 shrink-0 text-oxford-700 mt-0.5" />
                  <span>
                    Question and/or option order is randomized uniquely for your
                    attempt.
                  </span>
                </li>
              )}
              <li className="flex items-start gap-2">
                <AlertTriangle className="h-4 w-4 shrink-0 text-amber-600 mt-0.5" />
                <span>
                  During the exam, copy/paste shortcuts, right-click menus, and
                  text selection on prompts are disabled, and tab-switching
                  events are logged for review. Note that browser-level controls
                  act as academic integrity deterrents rather than complete
                  anti-cheating guarantees.
                </span>
              </li>
            </ul>
          </div>

          <div className="mt-8 border-t border-slate-100 pt-6">
            {isOpen || existingAttempt?.status === "in_progress" ? (
              <StartQuizButton
                quizId={quiz.id}
                hasInProgressAttempt={existingAttempt?.status === "in_progress"}
                existingAttemptId={existingAttempt?.id}
              />
            ) : (
              <p className="text-sm font-medium text-slate-500">
                {nowMs < opensMs
                  ? `This assessment opens on ${formatDateTime(quiz.opens_at)}.`
                  : "This assessment window has closed."}
              </p>
            )}
          </div>
        </div>
      </main>
    </div>
  );
}
