"use client";

import { useEffect, useState, useCallback } from "react";
import Link from "next/link";
import {
  Download,
  Trophy,
  Users,
  BarChart2,
  Sparkles,
  CheckCircle2,
  AlertTriangle,
  Search,
  Loader2,
  ExternalLink,
  RefreshCw,
} from "lucide-react";
import {
  formatDateTime,
  formatDuration,
  formatScore,
  QUESTION_TYPE_LABELS,
} from "@/lib/utils";

interface AnalyticsData {
  quiz: {
    id: string;
    title: string;
    total_marks: number;
  };
  summary: {
    total_attempts: number;
    completed_attempts: number;
    in_progress_attempts: number;
    completion_rate: number;
    average_score: number;
    highest_score: number;
    lowest_score: number;
    pending_manual_reviews: number;
  };
  student_results: Array<{
    attempt_id: string;
    student_id_code: string;
    full_name: string;
    email: string;
    status: string;
    started_at: string;
    submitted_at: string | null;
    duration_seconds: number | null;
    total_score: number;
    max_score: number;
    percentage: number;
    tab_switch_count: number;
    needs_manual_review: boolean;
  }>;
  leaderboard: Array<{
    rank: number;
    attempt_id: string;
    student_id_code: string;
    full_name: string;
    total_score: number;
    max_score: number;
    percentage: number;
    duration_seconds: number | null;
  }>;
  question_performance: Array<{
    question_id: string;
    order: number;
    prompt: string;
    question_type: string;
    marks: number;
    responses_count: number;
    correct_count: number;
    skipped_count: number;
    review_count: number;
    accuracy_rate: number;
    average_marks: number;
  }>;
  review_items: Array<{
    answer_id: string;
    attempt_id: string;
    question_id: string;
    student_name: string;
    student_id_code: string;
    question_prompt: string;
    question_type: string;
    max_marks: number;
    student_answer: string;
    expected_answer: string;
    accepted_alternatives: string[];
    grading_rubric: string;
    awarded_marks: number;
    grading_method: string | null;
    ai_confidence: number | null;
    ai_explanation: string | null;
    needs_manual_review: boolean;
    manual_feedback: string | null;
    reviewed_at: string | null;
  }>;
}

export function QuizAnalyticsClient({
  quizId,
  initialTab = "students",
}: {
  quizId: string;
  initialTab?: "students" | "leaderboard" | "questions" | "review";
}) {
  const [data, setData] = useState<AnalyticsData | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [activeTab, setActiveTab] = useState<
    "students" | "leaderboard" | "questions" | "review"
  >(initialTab);
  const [search, setSearch] = useState("");
  const [reviewSearch, setReviewSearch] = useState("");
  const [reviewQuestionFilter, setReviewQuestionFilter] = useState<string>("all");
  const [reviewFilter, setReviewFilter] = useState<"pending" | "all">("pending");

  // Per-item override inputs & bulk selection
  const [overrideMarks, setOverrideMarks] = useState<Record<string, string>>({});
  const [overrideFeedback, setOverrideFeedback] = useState<Record<string, string>>({});
  const [savingReviewId, setSavingReviewId] = useState<string | null>(null);
  const [selectedReviewIds, setSelectedReviewIds] = useState<Set<string>>(new Set());
  const [bulkApproving, setBulkApproving] = useState(false);
  const [autoRegrading, setAutoRegrading] = useState(false);
  const [bulkBanner, setBulkBanner] = useState<string | null>(null);

  const loadAnalytics = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await fetch(`/api/admin/quizzes/${quizId}/analytics`, {
        cache: "no-store",
      });
      const json = await res.json();
      if (!res.ok) {
        setError(json.error || "Failed to load analytics.");
        setLoading(false);
        return;
      }
      setData(json);
      const initialMarks: Record<string, string> = {};
      const initialFb: Record<string, string> = {};
      for (const item of json.review_items || []) {
        initialMarks[item.answer_id] = String(item.awarded_marks ?? 0);
        initialFb[item.answer_id] = item.manual_feedback ?? "";
      }
      setOverrideMarks(initialMarks);
      setOverrideFeedback(initialFb);
      setSelectedReviewIds(new Set());
      setLoading(false);
    } catch {
      setError("Network error while loading analytics.");
      setLoading(false);
    }
  }, [quizId]);

  useEffect(() => {
    loadAnalytics();
  }, [loadAnalytics]);

  async function handleSaveReview(answerId: string) {
    setSavingReviewId(answerId);
    try {
      const marks = Number(overrideMarks[answerId] ?? 0);
      const feedback = overrideFeedback[answerId] ?? "";
      const res = await fetch(`/api/admin/review/${answerId}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          awarded_marks: marks,
          manual_feedback: feedback,
        }),
      });
      if (res.ok) {
        await loadAnalytics();
      } else {
        const err = await res.json().catch(() => ({}));
        alert(err.error || "Failed to save review.");
      }
    } finally {
      setSavingReviewId(null);
    }
  }

  function toggleReviewSelection(answerId: string) {
    setSelectedReviewIds((prev) => {
      const next = new Set(prev);
      if (next.has(answerId)) {
        next.delete(answerId);
      } else {
        next.add(answerId);
      }
      return next;
    });
  }

  function toggleSelectAllVisible(visibleIds: string[]) {
    setSelectedReviewIds((prev) => {
      const allSelected =
        visibleIds.length > 0 && visibleIds.every((id) => prev.has(id));
      if (allSelected) {
        const next = new Set(prev);
        visibleIds.forEach((id) => next.delete(id));
        return next;
      }
      const next = new Set(prev);
      visibleIds.forEach((id) => next.add(id));
      return next;
    });
  }

  async function handleBulkApprove(targetIds: string[]) {
    if (targetIds.length === 0 || bulkApproving) return;
    setBulkApproving(true);
    setBulkBanner(null);
    try {
      const items = targetIds.map((answerId) => ({
        answer_id: answerId,
        awarded_marks: Number(overrideMarks[answerId] ?? 0),
        manual_feedback: overrideFeedback[answerId] ?? "",
      }));

      const res = await fetch("/api/admin/review/bulk", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ items }),
      });

      const json = await res.json().catch(() => ({}));
      if (!res.ok) {
        alert(json.error || "Bulk approval failed.");
        return;
      }

      setBulkBanner(
        `Approved ${json.updated_count} response${json.updated_count === 1 ? "" : "s"} and updated ${json.affected_attempts} student attempt${json.affected_attempts === 1 ? "" : "s"}.`
      );
      await loadAnalytics();
    } finally {
      setBulkApproving(false);
    }
  }

  async function handleAutoRegradePending(mode: "formatting" | "ai" = "formatting") {
    if (autoRegrading) return;
    setAutoRegrading(true);
    setBulkBanner(null);
    try {
      const res = await fetch(`/api/admin/quizzes/${quizId}/regrade-pending`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ mode, limit: 20 }),
      });
      const json = await res.json().catch(() => ({}));
      if (!res.ok) {
        alert(json.error || "Auto-regrade failed.");
        return;
      }
      if (mode === "ai") {
        setBulkBanner(
          `AI evaluated ${json.auto_matched_count} of ${json.checked_count} pending response${json.checked_count === 1 ? "" : "s"} (${json.cleared_count ?? 0} auto-cleared) across ${json.affected_attempts} attempt${json.affected_attempts === 1 ? "" : "s"}.`
        );
      } else {
        setBulkBanner(
          `Auto-matched ${json.auto_matched_count} of ${json.checked_count} pending response${json.checked_count === 1 ? "" : "s"} (spacing/formatting normalized) and updated ${json.affected_attempts} student attempt${json.affected_attempts === 1 ? "" : "s"}. ${json.remaining_pending_count} remaining for manual review.`
        );
      }
      await loadAnalytics();
    } finally {
      setAutoRegrading(false);
    }
  }

  if (loading) {
    return (
      <div className="flex items-center justify-center py-20 text-sm text-slate-500 gap-2">
        <Loader2 className="h-4 w-4 animate-spin text-oxford-700" />
        Loading cohort analytics...
      </div>
    );
  }

  if (error || !data) {
    return (
      <div className="rounded-2xl border border-red-200 bg-red-50 p-6 text-sm text-red-800">
        {error || "Analytics unavailable."}
      </div>
    );
  }

  const filteredStudents = data.student_results.filter((s) => {
    const q = search.trim().toLowerCase();
    if (!q) return true;
    return (
      s.full_name.toLowerCase().includes(q) ||
      s.student_id_code.toLowerCase().includes(q) ||
      s.email.toLowerCase().includes(q)
    );
  });

  const visibleReviews = data.review_items.filter((r) => {
    if (reviewFilter === "pending" && !r.needs_manual_review) return false;
    if (
      reviewQuestionFilter !== "all" &&
      r.question_id !== reviewQuestionFilter
    ) {
      return false;
    }
    const q = reviewSearch.trim().toLowerCase();
    if (!q) return true;
    return (
      r.student_name.toLowerCase().includes(q) ||
      r.student_id_code.toLowerCase().includes(q) ||
      r.question_prompt.toLowerCase().includes(q) ||
      r.student_answer.toLowerCase().includes(q)
    );
  });

  // Unique questions present in the review queue for the dropdown filter
  const reviewQuestionOptions = Array.from(
    new Map(
      data.review_items.map((r) => [
        r.question_id,
        {
          id: r.question_id,
          prompt: r.question_prompt,
          pendingCount: data.review_items.filter(
            (x) => x.question_id === r.question_id && x.needs_manual_review
          ).length,
        },
      ])
    ).values()
  );

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col justify-between gap-4 rounded-2xl border border-slate-200/90 bg-white p-6 shadow-sm sm:flex-row sm:items-center">
        <div>
          <p className="text-xs font-semibold uppercase tracking-wider text-oxford-700">
            Cohort Analytics & Review
          </p>
          <h1 className="mt-1 font-serif text-2xl sm:text-3xl font-medium text-slate-900">
            {data.quiz.title}
          </h1>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={loadAnalytics}
            className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3.5 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50"
          >
            <RefreshCw className="h-3.5 w-3.5" />
            Refresh
          </button>
          <a
            href={`/api/admin/quizzes/${quizId}/export`}
            className="inline-flex items-center gap-1.5 rounded-xl bg-oxford-800 px-4 py-2 text-xs font-semibold text-white shadow-sm hover:bg-oxford-700"
          >
            <Download className="h-3.5 w-3.5" />
            Export CSV
          </a>
        </div>
      </div>

      {/* KPI Cards */}
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <div className="rounded-2xl border border-slate-200/80 bg-white p-5 shadow-sm">
          <p className="text-xs font-medium text-slate-500">Average Score</p>
          <p className="mt-2 font-mono text-2xl font-bold text-slate-900">
            {formatScore(data.summary.average_score)}{" "}
            <span className="text-sm font-normal text-slate-400">
              / {formatScore(data.quiz.total_marks)}
            </span>
          </p>
          <p className="mt-1 text-xs text-slate-500">
            Range: {formatScore(data.summary.lowest_score)} &ndash;{" "}
            {formatScore(data.summary.highest_score)}
          </p>
        </div>

        <div className="rounded-2xl border border-slate-200/80 bg-white p-5 shadow-sm">
          <p className="text-xs font-medium text-slate-500">Completion Rate</p>
          <p className="mt-2 font-mono text-2xl font-bold text-slate-900">
            {data.summary.completion_rate}%
          </p>
          <p className="mt-1 text-xs text-slate-500">
            {data.summary.completed_attempts} of {data.summary.total_attempts}{" "}
            attempts submitted
          </p>
        </div>

        <div className="rounded-2xl border border-slate-200/80 bg-white p-5 shadow-sm">
          <p className="text-xs font-medium text-slate-500">In Progress Now</p>
          <p className="mt-2 font-mono text-2xl font-bold text-oxford-800">
            {data.summary.in_progress_attempts}
          </p>
          <p className="mt-1 text-xs text-slate-500">Active exam sessions</p>
        </div>

        <div className="rounded-2xl border border-slate-200/80 bg-white p-5 shadow-sm">
          <p className="text-xs font-medium text-slate-500">
            Pending Manual Reviews
          </p>
          <p
            className={`mt-2 font-mono text-2xl font-bold ${
              data.summary.pending_manual_reviews > 0
                ? "text-amber-600"
                : "text-emerald-700"
            }`}
          >
            {data.summary.pending_manual_reviews}
          </p>
          <p className="mt-1 text-xs text-slate-500">
            Ambiguous AI or unkeyed responses
          </p>
        </div>
      </div>

      {/* Navigation Tabs */}
      <div className="flex flex-wrap items-center gap-1 border-b border-slate-200">
        <button
          type="button"
          onClick={() => setActiveTab("students")}
          className={`inline-flex items-center gap-1.5 border-b-2 px-4 py-2.5 text-sm font-semibold transition ${
            activeTab === "students"
              ? "border-oxford-800 text-oxford-800"
              : "border-transparent text-slate-500 hover:text-slate-800"
          }`}
        >
          <Users className="h-4 w-4" />
          Student Results ({data.student_results.length})
        </button>

        <button
          type="button"
          onClick={() => setActiveTab("leaderboard")}
          className={`inline-flex items-center gap-1.5 border-b-2 px-4 py-2.5 text-sm font-semibold transition ${
            activeTab === "leaderboard"
              ? "border-oxford-800 text-oxford-800"
              : "border-transparent text-slate-500 hover:text-slate-800"
          }`}
        >
          <Trophy className="h-4 w-4" />
          Leaderboard
        </button>

        <button
          type="button"
          onClick={() => setActiveTab("questions")}
          className={`inline-flex items-center gap-1.5 border-b-2 px-4 py-2.5 text-sm font-semibold transition ${
            activeTab === "questions"
              ? "border-oxford-800 text-oxford-800"
              : "border-transparent text-slate-500 hover:text-slate-800"
          }`}
        >
          <BarChart2 className="h-4 w-4" />
          Question Performance
        </button>

        <button
          type="button"
          onClick={() => setActiveTab("review")}
          className={`inline-flex items-center gap-1.5 border-b-2 px-4 py-2.5 text-sm font-semibold transition ${
            activeTab === "review"
              ? "border-oxford-800 text-oxford-800"
              : "border-transparent text-slate-500 hover:text-slate-800"
          }`}
        >
          <Sparkles className="h-4 w-4" />
          Manual Review
          {data.summary.pending_manual_reviews > 0 && (
            <span className="ml-1 rounded-full bg-amber-100 px-2 py-0.5 text-xs font-bold text-amber-800">
              {data.summary.pending_manual_reviews}
            </span>
          )}
        </button>
      </div>

      {/* Tab 1: Student Results */}
      {activeTab === "students" && (
        <div className="space-y-4">
          <div className="relative max-w-sm">
            <Search className="pointer-events-none absolute left-3 top-2.5 h-4 w-4 text-slate-400" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Filter by student name, ID, or email..."
              className="w-full rounded-xl border border-slate-300 bg-white pl-9 pr-3.5 py-2 text-sm focus:border-oxford-600 focus:outline-none"
            />
          </div>

          <div className="overflow-x-auto rounded-2xl border border-slate-200/90 bg-white shadow-sm">
            <table className="min-w-full divide-y divide-slate-200 text-sm">
              <thead className="bg-slate-50 text-left text-xs font-semibold uppercase tracking-wider text-slate-500">
                <tr>
                  <th className="px-4 py-3">Student</th>
                  <th className="px-4 py-3">ID</th>
                  <th className="px-4 py-3">Status</th>
                  <th className="px-4 py-3">Score</th>
                  <th className="px-4 py-3">Time</th>
                  <th className="px-4 py-3">Tab Switches</th>
                  <th className="px-4 py-3 text-right">Inspect</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {filteredStudents.length === 0 ? (
                  <tr>
                    <td
                      colSpan={7}
                      className="px-4 py-10 text-center text-slate-500"
                    >
                      No student attempts recorded yet.
                    </td>
                  </tr>
                ) : (
                  filteredStudents.map((s) => (
                    <tr key={s.attempt_id} className="hover:bg-slate-50/60">
                      <td className="px-4 py-3">
                        <p className="font-medium text-slate-900">
                          {s.full_name}
                        </p>
                        <p className="text-xs text-slate-500">{s.email}</p>
                      </td>
                      <td className="px-4 py-3 font-mono text-xs text-slate-700">
                        {s.student_id_code}
                      </td>
                      <td className="px-4 py-3">
                        <div className="flex flex-col gap-1">
                          <span
                            className={`inline-flex w-fit rounded-full px-2 py-0.5 text-[11px] font-semibold ${
                              s.status === "graded"
                                ? "bg-emerald-50 text-emerald-700"
                                : s.status === "in_progress"
                                  ? "bg-oxford-50 text-oxford-700"
                                  : "bg-slate-100 text-slate-700"
                            }`}
                          >
                            {s.status}
                          </span>
                          {s.needs_manual_review && (
                            <span className="text-[11px] font-medium text-amber-700">
                              Needs review
                            </span>
                          )}
                        </div>
                      </td>
                      <td className="px-4 py-3 font-mono text-xs font-semibold text-slate-900">
                        {formatScore(s.total_score)} / {formatScore(s.max_score)}{" "}
                        <span className="font-normal text-slate-500">
                          ({s.percentage}%)
                        </span>
                      </td>
                      <td className="px-4 py-3 font-mono text-xs text-slate-600">
                        {s.duration_seconds !== null
                          ? formatDuration(s.duration_seconds)
                          : "—"}
                      </td>
                      <td className="px-4 py-3">
                        <span
                          className={`font-mono text-xs font-semibold ${
                            s.tab_switch_count > 2
                              ? "text-red-600"
                              : s.tab_switch_count > 0
                                ? "text-amber-600"
                                : "text-slate-500"
                          }`}
                        >
                          {s.tab_switch_count}
                        </span>
                      </td>
                      <td className="px-4 py-3 text-right">
                        <Link
                          href={`/quiz/${quizId}/result/${s.attempt_id}`}
                          className="inline-flex items-center gap-1 text-xs font-semibold text-oxford-700 hover:underline"
                        >
                          View
                          <ExternalLink className="h-3 w-3" />
                        </Link>
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* Tab 2: Leaderboard */}
      {activeTab === "leaderboard" && (
        <div className="overflow-x-auto rounded-2xl border border-slate-200/90 bg-white shadow-sm">
          <table className="min-w-full divide-y divide-slate-200 text-sm">
            <thead className="bg-slate-50 text-left text-xs font-semibold uppercase tracking-wider text-slate-500">
              <tr>
                <th className="px-4 py-3">Rank</th>
                <th className="px-4 py-3">Student</th>
                <th className="px-4 py-3">Student ID</th>
                <th className="px-4 py-3">Score</th>
                <th className="px-4 py-3">Accuracy</th>
                <th className="px-4 py-3">Completion Time</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {data.leaderboard.length === 0 ? (
                <tr>
                  <td
                    colSpan={6}
                    className="px-4 py-10 text-center text-slate-500"
                  >
                    No completed attempts yet.
                  </td>
                </tr>
              ) : (
                data.leaderboard.map((row) => (
                  <tr key={row.attempt_id} className="hover:bg-slate-50/60">
                    <td className="px-4 py-3 font-mono font-bold text-slate-900">
                      #{row.rank}
                    </td>
                    <td className="px-4 py-3 font-medium text-slate-900">
                      {row.full_name}
                    </td>
                    <td className="px-4 py-3 font-mono text-xs text-slate-600">
                      {row.student_id_code}
                    </td>
                    <td className="px-4 py-3 font-mono font-semibold text-oxford-800">
                      {formatScore(row.total_score)} /{" "}
                      {formatScore(row.max_score)}
                    </td>
                    <td className="px-4 py-3 font-mono text-xs text-slate-700">
                      {row.percentage}%
                    </td>
                    <td className="px-4 py-3 font-mono text-xs text-slate-600">
                      {row.duration_seconds !== null
                        ? formatDuration(row.duration_seconds)
                        : "—"}
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      )}

      {/* Tab 3: Question Performance */}
      {activeTab === "questions" && (
        <div className="space-y-3">
          {data.question_performance.map((q) => (
            <div
              key={q.question_id}
              className="rounded-2xl border border-slate-200/90 bg-white p-5 shadow-sm"
            >
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <span className="rounded bg-slate-900 px-2 py-0.5 font-mono text-xs font-semibold text-white">
                    Q{q.order}
                  </span>
                  <span className="rounded bg-slate-100 px-2 py-0.5 text-xs font-medium text-slate-600">
                    {QUESTION_TYPE_LABELS[q.question_type]}
                  </span>
                  <span className="font-mono text-xs text-slate-500">
                    {formatScore(q.marks)} marks
                  </span>
                </div>

                <div className="flex items-center gap-4 text-xs text-slate-600">
                  <span>
                    Avg:{" "}
                    <strong className="font-mono text-slate-900">
                      {formatScore(q.average_marks)} / {formatScore(q.marks)}
                    </strong>
                  </span>
                  <span>
                    Full Credit:{" "}
                    <strong className="font-mono text-emerald-700">
                      {q.accuracy_rate}%
                    </strong>
                  </span>
                  <span>
                    Skipped:{" "}
                    <strong className="font-mono">{q.skipped_count}</strong>
                  </span>
                </div>
              </div>

              <p className="mt-2.5 text-sm text-slate-800 line-clamp-2">
                {q.prompt}
              </p>

              <div className="mt-3 h-2 w-full overflow-hidden rounded-full bg-slate-100">
                <div
                  className="h-full rounded-full bg-oxford-700 transition-all"
                  style={{ width: `${Math.min(100, q.accuracy_rate)}%` }}
                />
              </div>
            </div>
          ))}
        </div>
      )}

      {/* Tab 4: Manual Review Queue */}
      {activeTab === "review" && (() => {
        const visibleIds = visibleReviews.map((r) => r.answer_id);
        const pendingIds = data.review_items
          .filter((r) => r.needs_manual_review)
          .map((r) => r.answer_id);
        const selectedVisibleIds = visibleIds.filter((id) =>
          selectedReviewIds.has(id)
        );
        const allVisibleSelected =
          visibleIds.length > 0 && selectedVisibleIds.length === visibleIds.length;

        return (
          <div className="space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => setReviewFilter("pending")}
                  className={`rounded-lg px-3 py-1.5 text-xs font-semibold ${
                    reviewFilter === "pending"
                      ? "bg-amber-100 text-amber-900"
                      : "bg-white border border-slate-200 text-slate-600"
                  }`}
                >
                  Pending Review Only ({data.summary.pending_manual_reviews})
                </button>
                <button
                  type="button"
                  onClick={() => setReviewFilter("all")}
                  className={`rounded-lg px-3 py-1.5 text-xs font-semibold ${
                    reviewFilter === "all"
                      ? "bg-oxford-100 text-oxford-900"
                      : "bg-white border border-slate-200 text-slate-600"
                  }`}
                >
                  All AI & Subjective Responses ({data.review_items.length})
                </button>
              </div>

              {visibleReviews.length > 0 && (
                <div className="flex flex-wrap items-center gap-2.5">
                  <label className="inline-flex cursor-pointer items-center gap-2 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50">
                    <input
                      type="checkbox"
                      checked={allVisibleSelected}
                      onChange={() => toggleSelectAllVisible(visibleIds)}
                      className="h-3.5 w-3.5 rounded text-oxford-700 focus:ring-oxford-600"
                    />
                    {allVisibleSelected ? "Deselect All" : `Select All (${visibleIds.length})`}
                  </label>

                  {selectedVisibleIds.length > 0 && (
                    <>
                      <button
                        type="button"
                        disabled={bulkApproving}
                        onClick={() => {
                          const maxById = new Map(
                            data.review_items.map((r) => [
                              r.answer_id,
                              String(r.max_marks),
                            ])
                          );
                          setOverrideMarks((prev) => {
                            const next = { ...prev };
                            for (const id of selectedVisibleIds) {
                              const m = maxById.get(id);
                              if (m !== undefined) next[id] = m;
                            }
                            return next;
                          });
                        }}
                        className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-60"
                      >
                        Set Selected to Full Marks
                      </button>

                      <button
                        type="button"
                        disabled={bulkApproving}
                        onClick={() => handleBulkApprove(selectedVisibleIds)}
                        className="inline-flex items-center gap-1.5 rounded-xl bg-oxford-800 px-3.5 py-1.5 text-xs font-semibold text-white shadow-sm hover:bg-oxford-700 disabled:opacity-60"
                      >
                        {bulkApproving ? (
                          <Loader2 className="h-3.5 w-3.5 animate-spin" />
                        ) : (
                          <CheckCircle2 className="h-3.5 w-3.5" />
                        )}
                        Approve Selected ({selectedVisibleIds.length})
                      </button>
                    </>
                  )}

                  {pendingIds.length > 0 && (
                    <>
                      <button
                        type="button"
                        disabled={autoRegrading || bulkApproving}
                        onClick={() => handleAutoRegradePending("formatting")}
                        className="inline-flex items-center gap-1.5 rounded-xl border border-indigo-200 bg-indigo-50 px-3.5 py-1.5 text-xs font-semibold text-indigo-800 hover:bg-indigo-100 disabled:opacity-60"
                        title="Automatically grade pending answers that match the key after normalizing spaces, parentheses, and .0 decimals"
                      >
                        {autoRegrading ? (
                          <Loader2 className="h-3.5 w-3.5 animate-spin" />
                        ) : (
                          <Sparkles className="h-3.5 w-3.5" />
                        )}
                        Auto-Match Formatting ({pendingIds.length})
                      </button>

                      <button
                        type="button"
                        disabled={autoRegrading || bulkApproving}
                        onClick={() => handleAutoRegradePending("ai")}
                        className="inline-flex items-center gap-1.5 rounded-xl border border-purple-200 bg-purple-50 px-3.5 py-1.5 text-xs font-semibold text-purple-800 hover:bg-purple-100 disabled:opacity-60"
                        title="Run AI semantic grading in a safe batch of 20 on pending answers whose questions have AI evaluation enabled"
                      >
                        {autoRegrading ? (
                          <Loader2 className="h-3.5 w-3.5 animate-spin" />
                        ) : (
                          <Sparkles className="h-3.5 w-3.5" />
                        )}
                        Run AI on Pending (Batch 20)
                      </button>

                      <button
                        type="button"
                        disabled={bulkApproving || autoRegrading}
                        onClick={() => {
                          if (
                            window.confirm(
                              `Approve all ${pendingIds.length} pending response(s) with their current marks?`
                            )
                          ) {
                            handleBulkApprove(pendingIds);
                          }
                        }}
                        className="inline-flex items-center gap-1.5 rounded-xl border border-emerald-200 bg-emerald-50 px-3.5 py-1.5 text-xs font-semibold text-emerald-800 hover:bg-emerald-100 disabled:opacity-60"
                      >
                        <CheckCircle2 className="h-3.5 w-3.5" />
                        Approve All Pending ({pendingIds.length})
                      </button>
                    </>
                  )}
                </div>
              )}
            </div>

            {bulkBanner && (
              <div className="flex items-center gap-2 rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-2.5 text-xs font-medium text-emerald-800">
                <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-600" />
                <span>{bulkBanner}</span>
              </div>
            )}

            <div className="flex flex-col gap-3 sm:flex-row sm:items-center">
              <div className="relative flex-1 max-w-md">
                <Search className="pointer-events-none absolute left-3 top-2.5 h-4 w-4 text-slate-400" />
                <input
                  type="text"
                  value={reviewSearch}
                  onChange={(e) => setReviewSearch(e.target.value)}
                  placeholder="Search by student name, ID, question, or answer..."
                  className="w-full rounded-xl border border-slate-300 bg-white pl-9 pr-3.5 py-2 text-sm focus:border-oxford-600 focus:outline-none"
                />
              </div>

              {reviewQuestionOptions.length > 1 && (
                <select
                  value={reviewQuestionFilter}
                  onChange={(e) => setReviewQuestionFilter(e.target.value)}
                  className="rounded-xl border border-slate-300 bg-white px-3 py-2 text-xs font-medium text-slate-700 focus:border-oxford-600 focus:outline-none max-w-xs"
                >
                  <option value="all">
                    All Questions ({data.review_items.length})
                  </option>
                  {reviewQuestionOptions.map((qOpt) => (
                    <option key={qOpt.id} value={qOpt.id}>
                      {qOpt.prompt.slice(0, 50)}
                      {qOpt.prompt.length > 50 ? "…" : ""} ({qOpt.pendingCount}{" "}
                      pending)
                    </option>
                  ))}
                </select>
              )}
            </div>

            {visibleReviews.length === 0 ? (
              <div className="rounded-2xl border border-slate-200 bg-white p-10 text-center">
                <CheckCircle2 className="mx-auto h-7 w-7 text-emerald-600" />
                <p className="mt-2 text-sm font-medium text-slate-800">
                  {reviewFilter === "pending"
                    ? "All flagged responses have been reviewed."
                    : "No subjective or AI-graded responses recorded yet."}
                </p>
              </div>
            ) : (
              visibleReviews.map((item) => {
                const isSelected = selectedReviewIds.has(item.answer_id);
                return (
                  <div
                    key={item.answer_id}
                    className={`rounded-2xl border bg-white p-6 shadow-sm space-y-4 transition ${
                      isSelected
                        ? "border-oxford-600 ring-1 ring-oxford-600/30"
                        : "border-slate-200/90"
                    }`}
                  >
                    <div className="flex flex-wrap items-start justify-between gap-3">
                      <div className="flex items-start gap-3">
                        <input
                          type="checkbox"
                          checked={isSelected}
                          onChange={() => toggleReviewSelection(item.answer_id)}
                          aria-label={`Select response from ${item.student_name}`}
                          className="mt-1 h-4 w-4 cursor-pointer rounded text-oxford-700 focus:ring-oxford-600"
                        />
                        <div>
                          <div className="flex items-center gap-2">
                            <span className="font-semibold text-sm text-slate-900">
                        {item.student_name}
                      </span>
                      <span className="font-mono text-xs text-slate-500">
                        ({item.student_id_code})
                      </span>
                      {item.needs_manual_review ? (
                        <span className="inline-flex items-center gap-1 rounded-full bg-amber-50 px-2.5 py-0.5 text-xs font-semibold text-amber-800">
                          <AlertTriangle className="h-3 w-3" />
                          Review Required
                        </span>
                      ) : (
                        <span className="inline-flex items-center gap-1 rounded-full bg-emerald-50 px-2.5 py-0.5 text-xs font-semibold text-emerald-700">
                          <CheckCircle2 className="h-3 w-3" />
                          {item.grading_method === "manual_override"
                            ? "Reviewed"
                            : "AI Graded"}
                        </span>
                      )}
                    </div>
                    <p className="mt-1 text-xs text-slate-500">
                      {QUESTION_TYPE_LABELS[item.question_type]} &middot; Max{" "}
                      {formatScore(item.max_marks)} marks
                      {item.ai_confidence !== null && (
                        <>
                          {" "}
                          &middot; AI Confidence:{" "}
                          <strong className="font-mono">
                            {Math.round(Number(item.ai_confidence) * 100)}%
                          </strong>
                        </>
                      )}
                      {item.reviewed_at && (
                        <> &middot; Reviewed {formatDateTime(item.reviewed_at)}</>
                      )}
                    </p>
                  </div>
                      </div>
                </div>

                <p className="text-sm font-medium text-slate-900">
                  {item.question_prompt}
                </p>

                <div className="grid gap-4 lg:grid-cols-2">
                  <div className="rounded-xl border border-slate-200 bg-slate-50 p-4">
                    <p className="text-[11px] font-semibold uppercase tracking-wider text-slate-500">
                      Student Answer
                    </p>
                    <pre className="mt-2 whitespace-pre-wrap font-sans text-sm text-slate-900">
                      {item.student_answer || "(Empty)"}
                    </pre>
                  </div>

                  <div className="rounded-xl border border-emerald-200/80 bg-emerald-50/40 p-4 space-y-2 text-xs">
                    <p className="text-[11px] font-semibold uppercase tracking-wider text-emerald-800">
                      Expected Answer & Rubric
                    </p>
                    <p className="text-slate-800 whitespace-pre-wrap">
                      {item.expected_answer || "—"}
                    </p>
                    {item.grading_rubric && (
                      <p className="text-slate-600 border-t border-emerald-200/60 pt-2">
                        <strong>Rubric:</strong> {item.grading_rubric}
                      </p>
                    )}
                  </div>
                </div>

                {item.ai_explanation && (
                  <div className="rounded-lg bg-indigo-50/70 px-3.5 py-2.5 text-xs text-indigo-950">
                    <strong>AI Explanation:</strong> {item.ai_explanation}
                  </div>
                )}

                {/* Override / Approval Controls */}
                <div className="flex flex-col gap-3 border-t border-slate-100 pt-4 sm:flex-row sm:items-end">
                  <div className="w-32">
                    <label className="block text-[11px] font-semibold uppercase tracking-wider text-slate-600">
                      Final Marks (/{formatScore(item.max_marks)})
                    </label>
                    <input
                      type="number"
                      step="0.25"
                      min={0}
                      max={item.max_marks}
                      value={overrideMarks[item.answer_id] ?? ""}
                      onChange={(e) =>
                        setOverrideMarks((prev) => ({
                          ...prev,
                          [item.answer_id]: e.target.value,
                        }))
                      }
                      className="mt-1 block w-full rounded-lg border border-slate-300 px-3 py-1.5 font-mono text-sm"
                    />
                  </div>

                  <div className="flex-1">
                    <label className="block text-[11px] font-semibold uppercase tracking-wider text-slate-600">
                      Instructor Feedback (Optional)
                    </label>
                    <input
                      type="text"
                      value={overrideFeedback[item.answer_id] ?? ""}
                      onChange={(e) =>
                        setOverrideFeedback((prev) => ({
                          ...prev,
                          [item.answer_id]: e.target.value,
                        }))
                      }
                      placeholder="Short note visible to the student..."
                      className="mt-1 block w-full rounded-lg border border-slate-300 px-3 py-1.5 text-sm"
                    />
                  </div>

                  <button
                    type="button"
                    disabled={savingReviewId === item.answer_id}
                    onClick={() => handleSaveReview(item.answer_id)}
                    className="inline-flex items-center justify-center gap-1.5 rounded-xl bg-oxford-800 px-4 py-2 text-xs font-semibold text-white hover:bg-oxford-700 disabled:opacity-60"
                  >
                    {savingReviewId === item.answer_id ? (
                      <>
                        <Loader2 className="h-3.5 w-3.5 animate-spin" />
                        Saving...
                      </>
                    ) : (
                      <>
                        <CheckCircle2 className="h-3.5 w-3.5" />
                        Approve / Save Grade
                      </>
                    )}
                  </button>
                </div>
              </div>
                );
              })
            )}
          </div>
        );
      })()}
    </div>
  );
}
