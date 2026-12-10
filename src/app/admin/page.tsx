import Link from "next/link";
import {
  Plus,
  Edit3,
  BarChart3,
  Eye,
  Clock,
  CheckCircle2,
  AlertCircle,
  FileText,
  Users,
} from "lucide-react";
import { requireAdminPage } from "@/lib/auth";
import { createAdminClient } from "@/lib/supabase/admin";
import { Navbar } from "@/components/Navbar";
import { formatDateTime, formatScore } from "@/lib/utils";
import type { Quiz } from "@/types/database";

export const dynamic = "force-dynamic";

export default async function AdminDashboardPage() {
  const { profile } = await requireAdminPage();
  const admin = createAdminClient();

  const [{ data: quizzes }, { data: questions }, { data: attempts }, { count: studentCount }] =
    await Promise.all([
      admin.from("quizzes").select("*").order("created_at", { ascending: false }),
      admin.from("questions").select("id, quiz_id"),
      admin
        .from("attempts")
        .select("id, quiz_id, status, total_score, needs_manual_review"),
      admin
        .from("profiles")
        .select("id", { count: "exact", head: true })
        .eq("role", "student"),
    ]);

  const typedQuizzes = (quizzes ?? []) as Quiz[];
  const qCountMap = new Map<string, number>();
  for (const q of questions ?? []) {
    qCountMap.set(q.quiz_id, (qCountMap.get(q.quiz_id) ?? 0) + 1);
  }

  const statMap = new Map<
    string,
    { attempts: number; completed: number; pendingReviews: number; sumScore: number }
  >();
  let totalPendingReviews = 0;

  for (const a of attempts ?? []) {
    const s = statMap.get(a.quiz_id) ?? {
      attempts: 0,
      completed: 0,
      pendingReviews: 0,
      sumScore: 0,
    };
    s.attempts += 1;
    if (a.status !== "in_progress") {
      s.completed += 1;
      s.sumScore += Number(a.total_score ?? 0);
    }
    if (a.needs_manual_review) {
      s.pendingReviews += 1;
      totalPendingReviews += 1;
    }
    statMap.set(a.quiz_id, s);
  }

  const nowMs = Date.now();
  const publishedCount = typedQuizzes.filter((q) => q.is_published).length;

  return (
    <div className="min-h-screen bg-canvas">
      <Navbar profile={profile} activePath="admin" />

      <main className="mx-auto max-w-6xl px-4 py-10 sm:px-6">
        <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-end">
          <div>
            <p className="text-xs font-semibold uppercase tracking-wider text-oxford-700">
              Instructor Console
            </p>
            <h1 className="mt-1 font-serif text-3xl font-medium text-slate-900">
              Cohort Assessments
            </h1>
          </div>

          <Link
            href="/admin/quizzes/new"
            className="inline-flex items-center justify-center gap-2 rounded-xl bg-oxford-800 px-4 py-2.5 text-sm font-semibold text-white shadow-sm transition hover:bg-oxford-700"
          >
            <Plus className="h-4 w-4" />
            Create New Quiz
          </Link>
        </div>

        {/* Summary KPI Cards */}
        <section className="mt-8 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          <div className="rounded-2xl border border-slate-200/80 bg-white p-5 shadow-sm">
            <div className="flex items-center justify-between text-xs font-medium text-slate-500">
              <span>Total Quizzes</span>
              <FileText className="h-4 w-4 text-oxford-700" />
            </div>
            <p className="mt-2 font-mono text-2xl font-bold text-slate-900">
              {typedQuizzes.length}
            </p>
            <p className="mt-1 text-xs text-slate-500">
              {publishedCount} published
            </p>
          </div>

          <div className="rounded-2xl border border-slate-200/80 bg-white p-5 shadow-sm">
            <div className="flex items-center justify-between text-xs font-medium text-slate-500">
              <span>Registered Students</span>
              <Users className="h-4 w-4 text-oxford-700" />
            </div>
            <p className="mt-2 font-mono text-2xl font-bold text-slate-900">
              {studentCount ?? 0}
            </p>
            <p className="mt-1 text-xs text-slate-500">Active cohort roster</p>
          </div>

          <div className="rounded-2xl border border-slate-200/80 bg-white p-5 shadow-sm">
            <div className="flex items-center justify-between text-xs font-medium text-slate-500">
              <span>Total Attempts</span>
              <CheckCircle2 className="h-4 w-4 text-emerald-600" />
            </div>
            <p className="mt-2 font-mono text-2xl font-bold text-slate-900">
              {(attempts ?? []).length}
            </p>
            <p className="mt-1 text-xs text-slate-500">
              Persisted in PostgreSQL
            </p>
          </div>

          <div className="rounded-2xl border border-slate-200/80 bg-white p-5 shadow-sm">
            <div className="flex items-center justify-between text-xs font-medium text-slate-500">
              <span>Manual Reviews Pending</span>
              <AlertCircle
                className={`h-4 w-4 ${totalPendingReviews > 0 ? "text-amber-600" : "text-slate-400"}`}
              />
            </div>
            <p className="mt-2 font-mono text-2xl font-bold text-slate-900">
              {totalPendingReviews}
            </p>
            <p className="mt-1 text-xs text-slate-500">
              Low-confidence AI or unkeyed items
            </p>
          </div>
        </section>

        {/* Quizzes List */}
        <section className="mt-10">
          {typedQuizzes.length === 0 ? (
            <div className="rounded-2xl border border-dashed border-slate-300 bg-white p-12 text-center">
              <h2 className="font-serif text-xl font-medium text-slate-900">
                No quizzes created yet
              </h2>
              <p className="mt-2 text-sm text-slate-600">
                Create your first RaSoR AI/ML cohort assessment to configure
                questions, rubrics, and schedules.
              </p>
              <Link
                href="/admin/quizzes/new"
                className="mt-6 inline-flex items-center gap-2 rounded-xl bg-oxford-800 px-5 py-2.5 text-sm font-semibold text-white hover:bg-oxford-700"
              >
                <Plus className="h-4 w-4" />
                Create First Quiz
              </Link>
            </div>
          ) : (
            <div className="space-y-4">
              {typedQuizzes.map((quiz) => {
                const stats = statMap.get(quiz.id) ?? {
                  attempts: 0,
                  completed: 0,
                  pendingReviews: 0,
                  sumScore: 0,
                };
                const qCount = qCountMap.get(quiz.id) ?? 0;
                const opensMs = new Date(quiz.opens_at).getTime();
                const closesMs = new Date(quiz.closes_at).getTime();
                const windowStatus =
                  nowMs < opensMs
                    ? "Upcoming"
                    : nowMs < closesMs
                      ? "Live Window"
                      : "Closed";
                const avg =
                  stats.completed > 0
                    ? Math.round((stats.sumScore / stats.completed) * 100) / 100
                    : null;

                return (
                  <div
                    key={quiz.id}
                    className="rounded-2xl border border-slate-200/90 bg-white p-6 shadow-sm transition hover:border-slate-300"
                  >
                    <div className="flex flex-col justify-between gap-4 lg:flex-row lg:items-center">
                      <div className="min-w-0">
                        <div className="flex flex-wrap items-center gap-2">
                          <span
                            className={`rounded-full px-2.5 py-0.5 text-xs font-semibold ${
                              quiz.is_published
                                ? "bg-emerald-50 text-emerald-700"
                                : "bg-slate-100 text-slate-600"
                            }`}
                          >
                            {quiz.is_published ? "Published" : "Draft"}
                          </span>
                          <span className="rounded-full bg-oxford-50 px-2.5 py-0.5 text-xs font-medium text-oxford-700">
                            {windowStatus}
                          </span>
                          {stats.pendingReviews > 0 && (
                            <Link
                              href={`/admin/quizzes/${quiz.id}/analytics?tab=review`}
                              className="inline-flex items-center gap-1 rounded-full bg-amber-50 px-2.5 py-0.5 text-xs font-semibold text-amber-800 hover:bg-amber-100"
                            >
                              <AlertCircle className="h-3 w-3" />
                              {stats.pendingReviews} review pending
                            </Link>
                          )}
                        </div>

                        <h2 className="mt-2 font-serif text-xl font-medium text-slate-900">
                          {quiz.title}
                        </h2>

                        <div className="mt-2 flex flex-wrap gap-x-4 gap-y-1 text-xs text-slate-500">
                          <span className="font-mono">
                            {qCount} Qs &middot; {formatScore(quiz.total_marks)} pts
                          </span>
                          <span className="inline-flex items-center gap-1">
                            <Clock className="h-3.5 w-3.5" />
                            {quiz.duration_minutes} min
                          </span>
                          <span>
                            {formatDateTime(quiz.opens_at)} &rarr;{" "}
                            {formatDateTime(quiz.closes_at)}
                          </span>
                          <span>
                            Attempts: <strong className="font-mono text-slate-700">{stats.attempts}</strong>
                            {avg !== null && (
                              <>
                                {" "}
                                &middot; Avg:{" "}
                                <strong className="font-mono text-slate-700">
                                  {formatScore(avg)}
                                </strong>
                              </>
                            )}
                          </span>
                        </div>
                      </div>

                      <div className="flex flex-wrap items-center gap-2 shrink-0">
                        <Link
                          href={`/admin/quizzes/${quiz.id}`}
                          className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs font-semibold text-slate-700 transition hover:bg-slate-50"
                        >
                          <Edit3 className="h-3.5 w-3.5" />
                          Edit & Questions
                        </Link>
                        <Link
                          href={`/admin/quizzes/${quiz.id}/preview`}
                          className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs font-semibold text-slate-700 transition hover:bg-slate-50"
                        >
                          <Eye className="h-3.5 w-3.5" />
                          Preview
                        </Link>
                        <Link
                          href={`/admin/quizzes/${quiz.id}/analytics`}
                          className="inline-flex items-center gap-1.5 rounded-lg bg-oxford-800 px-3 py-2 text-xs font-semibold text-white transition hover:bg-oxford-700"
                        >
                          <BarChart3 className="h-3.5 w-3.5" />
                          Results & Review
                        </Link>
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </section>
      </main>
    </div>
  );
}
