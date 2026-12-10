"use client";

import { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  Plus,
  Trash2,
  Edit3,
  Eye,
  BarChart3,
  Globe,
  EyeOff,
  ArrowUp,
  ArrowDown,
  CheckCircle2,
  X,
  Loader2,
  Sparkles,
  AlertCircle,
} from "lucide-react";
import { QuizForm } from "@/components/admin/QuizForm";
import { formatScore, QUESTION_TYPE_LABELS } from "@/lib/utils";
import type {
  AdminQuestion,
  QuestionOption,
  QuestionType,
  Quiz,
} from "@/types/database";

interface QuizEditorClientProps {
  initialQuiz: Quiz;
  initialQuestions: AdminQuestion[];
}

interface QuestionDraft {
  id?: string;
  question_type: QuestionType;
  prompt: string;
  code_snippet: string;
  code_language: string;
  options: QuestionOption[];
  correct_option_ids: string[];
  marks: number;
  negative_marks: string;
  allow_partial_marking: boolean;
  randomize_options: boolean;
  expected_answer: string;
  accepted_alternatives_text: string;
  grading_rubric: string;
  ai_grading_enabled: boolean;
}

function emptyDraft(): QuestionDraft {
  return {
    question_type: "single_choice",
    prompt: "",
    code_snippet: "",
    code_language: "python",
    options: [
      { id: "opt_a", text: "" },
      { id: "opt_b", text: "" },
      { id: "opt_c", text: "" },
      { id: "opt_d", text: "" },
    ],
    correct_option_ids: [],
    marks: 2,
    negative_marks: "",
    allow_partial_marking: false,
    randomize_options: true,
    expected_answer: "",
    accepted_alternatives_text: "",
    grading_rubric: "",
    ai_grading_enabled: true,
  };
}

function questionToDraft(q: AdminQuestion): QuestionDraft {
  const opts =
    Array.isArray(q.options) && q.options.length > 0
      ? q.options
      : [
          { id: "opt_a", text: "" },
          { id: "opt_b", text: "" },
        ];
  return {
    id: q.id,
    question_type: q.question_type,
    prompt: q.prompt,
    code_snippet: q.code_snippet ?? "",
    code_language: q.code_language ?? "python",
    options: opts,
    correct_option_ids: q.grading_key?.correct_option_ids ?? [],
    marks: Number(q.marks),
    negative_marks:
      q.negative_marks !== null && q.negative_marks !== undefined
        ? String(q.negative_marks)
        : "",
    allow_partial_marking: q.allow_partial_marking,
    randomize_options: q.randomize_options,
    expected_answer: q.grading_key?.expected_answer ?? "",
    accepted_alternatives_text: (
      q.grading_key?.accepted_alternatives ?? []
    ).join("\n"),
    grading_rubric: q.grading_key?.grading_rubric ?? "",
    ai_grading_enabled: q.grading_key?.ai_grading_enabled ?? true,
  };
}

export function QuizEditorClient({
  initialQuiz,
  initialQuestions,
}: QuizEditorClientProps) {
  const router = useRouter();
  const [quiz, setQuiz] = useState<Quiz>(initialQuiz);
  const [questions, setQuestions] = useState<AdminQuestion[]>(initialQuestions);
  const [activeTab, setActiveTab] = useState<"questions" | "settings">(
    "questions"
  );

  const [showModal, setShowModal] = useState(false);
  const [draft, setDraft] = useState<QuestionDraft>(emptyDraft());
  const [savingQuestion, setSavingQuestion] = useState(false);
  const [modalError, setModalError] = useState<string | null>(null);
  const [togglingPublish, setTogglingPublish] = useState(false);

  // Multi-select for bulk AI evaluation toggling
  const [selectedQuestionIds, setSelectedQuestionIds] = useState<Set<string>>(
    new Set()
  );
  const [updatingAi, setUpdatingAi] = useState(false);
  const [aiBanner, setAiBanner] = useState<string | null>(null);

  const totalMarks = questions.reduce((sum, q) => sum + Number(q.marks), 0);
  const aiEligibleQuestions = questions.filter(
    (q) =>
      q.question_type !== "single_choice" &&
      q.question_type !== "multiple_select"
  );

  function toggleQuestionSelect(id: string) {
    setSelectedQuestionIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  }

  function toggleSelectAllEligible() {
    const eligibleIds = aiEligibleQuestions.map((q) => q.id);
    const allSelected =
      eligibleIds.length > 0 &&
      eligibleIds.every((id) => selectedQuestionIds.has(id));
    if (allSelected) {
      setSelectedQuestionIds(new Set());
    } else {
      setSelectedQuestionIds(new Set(eligibleIds));
    }
  }

  async function handleBulkAiToggle(
    targetIds: string[],
    enable: boolean
  ) {
    if (targetIds.length === 0 || updatingAi) return;
    setUpdatingAi(true);
    setAiBanner(null);
    try {
      const res = await fetch(`/api/admin/quizzes/${quiz.id}/questions/bulk-ai`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          question_ids: targetIds,
          ai_grading_enabled: enable,
        }),
      });
      const json = await res.json().catch(() => ({}));
      if (!res.ok) {
        alert(json.error || "Failed to update AI evaluation settings.");
        return;
      }

      const updatedSet = new Set<string>(json.question_ids ?? targetIds);
      setQuestions((prev) =>
        prev.map((q) =>
          updatedSet.has(q.id)
            ? {
                ...q,
                grading_key: {
                  question_id: q.id,
                  correct_option_ids: q.grading_key?.correct_option_ids ?? [],
                  expected_answer: q.grading_key?.expected_answer ?? null,
                  accepted_alternatives:
                    q.grading_key?.accepted_alternatives ?? [],
                  grading_rubric: q.grading_key?.grading_rubric ?? null,
                  ai_grading_enabled: enable,
                  updated_at: new Date().toISOString(),
                },
              }
            : q
        )
      );
      setSelectedQuestionIds(new Set());
      setAiBanner(
        `${enable ? "Enabled" : "Disabled"} AI semantic evaluation for ${json.updated_count} question${json.updated_count === 1 ? "" : "s"}.`
      );
      router.refresh();
    } finally {
      setUpdatingAi(false);
    }
  }

  async function handleTogglePublish() {
    setTogglingPublish(true);
    try {
      const res = await fetch(`/api/admin/quizzes/${quiz.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ is_published: !quiz.is_published }),
      });
      if (res.ok) {
        const data = await res.json();
        setQuiz(data.quiz);
        router.refresh();
      }
    } finally {
      setTogglingPublish(false);
    }
  }

  async function handleDeleteQuiz() {
    if (
      !window.confirm(
        "Delete this quiz permanently? All questions and student attempts for this quiz will also be deleted."
      )
    ) {
      return;
    }
    const res = await fetch(`/api/admin/quizzes/${quiz.id}`, {
      method: "DELETE",
    });
    if (res.ok) {
      router.push("/admin");
      router.refresh();
    }
  }

  function openNewQuestionModal() {
    setDraft(emptyDraft());
    setModalError(null);
    setShowModal(true);
  }

  function openEditQuestionModal(q: AdminQuestion) {
    setDraft(questionToDraft(q));
    setModalError(null);
    setShowModal(true);
  }

  async function handleSaveQuestion(e: React.FormEvent) {
    e.preventDefault();
    setSavingQuestion(true);
    setModalError(null);

    const isMcq =
      draft.question_type === "single_choice" ||
      draft.question_type === "multiple_select";

    const cleanOptions = isMcq
      ? draft.options
          .map((o) => ({ id: o.id, text: o.text.trim() }))
          .filter((o) => o.text.length > 0)
      : [];

    if (isMcq && cleanOptions.length < 2) {
      setModalError("Please provide at least 2 non-empty options.");
      setSavingQuestion(false);
      return;
    }

    const validOptIds = new Set(cleanOptions.map((o) => o.id));
    const cleanCorrectIds = isMcq
      ? draft.correct_option_ids.filter((id) => validOptIds.has(id))
      : [];

    if (isMcq && cleanCorrectIds.length === 0) {
      setModalError("Please mark at least one correct option.");
      setSavingQuestion(false);
      return;
    }

    const payload = {
      question_type: draft.question_type,
      prompt: draft.prompt.trim(),
      code_snippet: draft.code_snippet.trim() || null,
      code_language:
        draft.question_type === "code" ? draft.code_language.trim() || "python" : null,
      options: cleanOptions,
      marks: Number(draft.marks),
      negative_marks:
        draft.negative_marks.trim() !== ""
          ? Number(draft.negative_marks)
          : null,
      allow_partial_marking: draft.allow_partial_marking,
      randomize_options: draft.randomize_options,
      correct_option_ids: cleanCorrectIds,
      expected_answer: !isMcq ? draft.expected_answer.trim() || null : null,
      accepted_alternatives: !isMcq
        ? draft.accepted_alternatives_text
            .split("\n")
            .map((line) => line.trim())
            .filter(Boolean)
        : [],
      grading_rubric: !isMcq ? draft.grading_rubric.trim() || null : null,
      ai_grading_enabled: !isMcq ? draft.ai_grading_enabled : false,
    };

    try {
      const url = draft.id
        ? `/api/admin/questions/${draft.id}`
        : `/api/admin/quizzes/${quiz.id}/questions`;
      const res = await fetch(url, {
        method: draft.id ? "PATCH" : "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      const data = await res.json();
      if (!res.ok) {
        setModalError(data.error || "Failed to save question.");
        setSavingQuestion(false);
        return;
      }

      if (draft.id) {
        setQuestions((prev) =>
          prev.map((q) => (q.id === draft.id ? data.question : q))
        );
      } else {
        setQuestions((prev) => [...prev, data.question]);
      }

      setShowModal(false);
      setSavingQuestion(false);
      router.refresh();
    } catch {
      setModalError("Network error while saving question.");
      setSavingQuestion(false);
    }
  }

  async function handleDeleteQuestion(id: string) {
    if (!window.confirm("Delete this question?")) return;
    const res = await fetch(`/api/admin/questions/${id}`, { method: "DELETE" });
    if (res.ok) {
      setQuestions((prev) => prev.filter((q) => q.id !== id));
      router.refresh();
    }
  }

  async function handleMove(index: number, direction: -1 | 1) {
    const target = index + direction;
    if (target < 0 || target >= questions.length) return;
    const next = [...questions];
    [next[index], next[target]] = [next[target], next[index]];
    setQuestions(next);
    await fetch(`/api/admin/quizzes/${quiz.id}/questions`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ ordered_ids: next.map((q) => q.id) }),
    });
  }

  const isMcqDraft =
    draft.question_type === "single_choice" ||
    draft.question_type === "multiple_select";

  return (
    <div>
      {/* Header Bar */}
      <div className="flex flex-col justify-between gap-4 rounded-2xl border border-slate-200/90 bg-white p-6 shadow-sm lg:flex-row lg:items-center">
        <div>
          <div className="flex items-center gap-2">
            <span
              className={`rounded-full px-2.5 py-0.5 text-xs font-semibold ${
                quiz.is_published
                  ? "bg-emerald-50 text-emerald-700"
                  : "bg-slate-100 text-slate-600"
              }`}
            >
              {quiz.is_published ? "Published" : "Draft"}
            </span>
            <span className="font-mono text-xs text-slate-500">
              {questions.length} Questions &middot; {formatScore(totalMarks)}{" "}
              Total Marks
            </span>
          </div>
          <h1 className="mt-2 font-serif text-2xl sm:text-3xl font-medium text-slate-900">
            {quiz.title}
          </h1>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            disabled={togglingPublish}
            onClick={handleTogglePublish}
            className={`inline-flex items-center gap-1.5 rounded-xl border px-3.5 py-2 text-xs font-semibold transition ${
              quiz.is_published
                ? "border-amber-200 bg-amber-50 text-amber-800 hover:bg-amber-100"
                : "border-emerald-200 bg-emerald-50 text-emerald-800 hover:bg-emerald-100"
            }`}
          >
            {quiz.is_published ? (
              <>
                <EyeOff className="h-3.5 w-3.5" />
                Unpublish
              </>
            ) : (
              <>
                <Globe className="h-3.5 w-3.5" />
                Publish Quiz
              </>
            )}
          </button>

          <Link
            href={`/admin/quizzes/${quiz.id}/preview`}
            className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3.5 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50"
          >
            <Eye className="h-3.5 w-3.5" />
            Preview
          </Link>

          <Link
            href={`/admin/quizzes/${quiz.id}/analytics`}
            className="inline-flex items-center gap-1.5 rounded-xl bg-oxford-800 px-3.5 py-2 text-xs font-semibold text-white hover:bg-oxford-700"
          >
            <BarChart3 className="h-3.5 w-3.5" />
            Results & Review
          </Link>
        </div>
      </div>

      {/* Tabs */}
      <div className="mt-6 flex items-center gap-2 border-b border-slate-200">
        <button
          type="button"
          onClick={() => setActiveTab("questions")}
          className={`border-b-2 px-4 py-2.5 text-sm font-semibold transition ${
            activeTab === "questions"
              ? "border-oxford-800 text-oxford-800"
              : "border-transparent text-slate-500 hover:text-slate-800"
          }`}
        >
          Questions & Grading Keys ({questions.length})
        </button>
        <button
          type="button"
          onClick={() => setActiveTab("settings")}
          className={`border-b-2 px-4 py-2.5 text-sm font-semibold transition ${
            activeTab === "settings"
              ? "border-oxford-800 text-oxford-800"
              : "border-transparent text-slate-500 hover:text-slate-800"
          }`}
        >
          Quiz Settings & Schedule
        </button>
      </div>

      {/* Questions Tab */}
      {activeTab === "questions" && (
        <div className="mt-6 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <p className="text-xs text-slate-500">
              Answer keys and grading rubrics are stored in an Admin-only table
              and never transmitted to student browsers.
            </p>
            <button
              type="button"
              onClick={openNewQuestionModal}
              className="inline-flex items-center gap-1.5 rounded-xl bg-oxford-800 px-4 py-2 text-xs font-semibold text-white shadow-sm hover:bg-oxford-700"
            >
              <Plus className="h-4 w-4" />
              Add Question
            </button>
          </div>

          {/* Bulk AI Evaluation Selection Bar */}
          {aiEligibleQuestions.length > 0 && (
            <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-indigo-100 bg-indigo-50/50 px-4 py-3">
              <div className="flex flex-wrap items-center gap-3">
                <label className="inline-flex cursor-pointer items-center gap-2 text-xs font-semibold text-slate-800">
                  <input
                    type="checkbox"
                    checked={
                      aiEligibleQuestions.length > 0 &&
                      aiEligibleQuestions.every((q) =>
                        selectedQuestionIds.has(q.id)
                      )
                    }
                    onChange={toggleSelectAllEligible}
                    className="h-4 w-4 rounded text-indigo-700 focus:ring-indigo-600"
                  />
                  Select All Subjective / Code Questions ({aiEligibleQuestions.length})
                </label>
                {selectedQuestionIds.size > 0 && (
                  <span className="font-mono text-xs font-semibold text-indigo-800">
                    {selectedQuestionIds.size} selected
                  </span>
                )}
              </div>

              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  disabled={selectedQuestionIds.size === 0 || updatingAi}
                  onClick={() =>
                    handleBulkAiToggle(Array.from(selectedQuestionIds), true)
                  }
                  className="inline-flex items-center gap-1.5 rounded-lg bg-indigo-700 px-3 py-1.5 text-xs font-semibold text-white hover:bg-indigo-800 disabled:opacity-40"
                >
                  {updatingAi ? (
                    <Loader2 className="h-3.5 w-3.5 animate-spin" />
                  ) : (
                    <Sparkles className="h-3.5 w-3.5" />
                  )}
                  Enable AI Evaluation
                </button>
                <button
                  type="button"
                  disabled={selectedQuestionIds.size === 0 || updatingAi}
                  onClick={() =>
                    handleBulkAiToggle(Array.from(selectedQuestionIds), false)
                  }
                  className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-40"
                >
                  Disable AI Evaluation
                </button>
              </div>
            </div>
          )}

          {aiBanner && (
            <div className="flex items-center gap-2 rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-2.5 text-xs font-medium text-emerald-800">
              <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-600" />
              <span>{aiBanner}</span>
            </div>
          )}

          {questions.length === 0 ? (
            <div className="rounded-2xl border border-dashed border-slate-300 bg-white p-10 text-center">
              <p className="text-sm font-medium text-slate-700">
                No questions in this assessment yet.
              </p>
              <button
                type="button"
                onClick={openNewQuestionModal}
                className="mt-4 inline-flex items-center gap-1.5 rounded-xl bg-oxford-800 px-4 py-2 text-xs font-semibold text-white hover:bg-oxford-700"
              >
                <Plus className="h-4 w-4" />
                Add First Question
              </button>
            </div>
          ) : (
            questions.map((q, idx) => {
              const isAiEligible =
                q.question_type !== "single_choice" &&
                q.question_type !== "multiple_select";
              const isSelected = selectedQuestionIds.has(q.id);
              const aiEnabled = Boolean(q.grading_key?.ai_grading_enabled);

              return (
              <div
                key={q.id}
                className={`rounded-2xl border bg-white p-5 shadow-sm transition ${
                  isSelected
                    ? "border-indigo-500 ring-1 ring-indigo-500/30"
                    : "border-slate-200/90"
                }`}
              >
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div className="flex flex-wrap items-center gap-2">
                    {isAiEligible && (
                      <input
                        type="checkbox"
                        checked={isSelected}
                        onChange={() => toggleQuestionSelect(q.id)}
                        aria-label={`Select Q${idx + 1} for AI evaluation`}
                        className="h-4 w-4 cursor-pointer rounded text-indigo-700 focus:ring-indigo-600"
                      />
                    )}
                    <span className="inline-flex h-7 min-w-[1.75rem] items-center justify-center rounded-md bg-slate-900 px-2 font-mono text-xs font-semibold text-white">
                      Q{idx + 1}
                    </span>
                    <span className="rounded-md bg-oxford-50 px-2 py-0.5 text-xs font-medium text-oxford-800">
                      {QUESTION_TYPE_LABELS[q.question_type]}
                    </span>
                    <span className="font-mono text-xs font-semibold text-slate-700">
                      {formatScore(q.marks)} marks
                    </span>
                    {q.allow_partial_marking && (
                      <span className="rounded bg-emerald-50 px-2 py-0.5 text-[11px] font-medium text-emerald-700">
                        Partial credit
                      </span>
                    )}
                    {isAiEligible && (
                      <button
                        type="button"
                        disabled={updatingAi}
                        onClick={() => handleBulkAiToggle([q.id], !aiEnabled)}
                        title="Click to toggle AI semantic grading for this question"
                        className={`inline-flex items-center gap-1 rounded px-2 py-0.5 text-[11px] font-semibold transition ${
                          aiEnabled
                            ? "bg-indigo-100 text-indigo-800 hover:bg-indigo-200"
                            : "bg-slate-100 text-slate-500 hover:bg-slate-200"
                        }`}
                      >
                        <Sparkles className="h-3 w-3" />
                        {aiEnabled ? "AI Evaluation: ON" : "AI Evaluation: OFF"}
                      </button>
                    )}
                  </div>

                  <div className="flex items-center gap-1">
                    <button
                      type="button"
                      disabled={idx === 0}
                      onClick={() => handleMove(idx, -1)}
                      className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100 hover:text-slate-700 disabled:opacity-30"
                      title="Move up"
                    >
                      <ArrowUp className="h-4 w-4" />
                    </button>
                    <button
                      type="button"
                      disabled={idx === questions.length - 1}
                      onClick={() => handleMove(idx, 1)}
                      className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100 hover:text-slate-700 disabled:opacity-30"
                      title="Move down"
                    >
                      <ArrowDown className="h-4 w-4" />
                    </button>
                    <button
                      type="button"
                      onClick={() => openEditQuestionModal(q)}
                      className="rounded-lg p-1.5 text-slate-500 hover:bg-slate-100 hover:text-oxford-800"
                      title="Edit question"
                    >
                      <Edit3 className="h-4 w-4" />
                    </button>
                    <button
                      type="button"
                      onClick={() => handleDeleteQuestion(q.id)}
                      className="rounded-lg p-1.5 text-slate-500 hover:bg-red-50 hover:text-red-700"
                      title="Delete question"
                    >
                      <Trash2 className="h-4 w-4" />
                    </button>
                  </div>
                </div>

                <p className="mt-3 whitespace-pre-wrap text-sm font-medium text-slate-900">
                  {q.prompt}
                </p>

                {/* Options / Answer Key Summary */}
                {q.question_type === "single_choice" ||
                q.question_type === "multiple_select" ? (
                  <div className="mt-3 grid gap-1.5 sm:grid-cols-2">
                    {(q.options ?? []).map((opt) => {
                      const isCorrect =
                        q.grading_key?.correct_option_ids?.includes(opt.id);
                      return (
                        <div
                          key={opt.id}
                          className={`flex items-center gap-2 rounded-lg border px-3 py-1.5 text-xs ${
                            isCorrect
                              ? "border-emerald-200 bg-emerald-50 font-semibold text-emerald-900"
                              : "border-slate-200 bg-slate-50/50 text-slate-600"
                          }`}
                        >
                          {isCorrect && (
                            <CheckCircle2 className="h-3.5 w-3.5 shrink-0 text-emerald-600" />
                          )}
                          <span className="truncate">{opt.text}</span>
                        </div>
                      );
                    })}
                  </div>
                ) : (
                  <div className="mt-3 space-y-1.5 rounded-xl bg-slate-50 p-3 text-xs text-slate-600">
                    {q.grading_key?.expected_answer && (
                      <p>
                        <strong className="text-slate-800">Expected:</strong>{" "}
                        {q.grading_key.expected_answer}
                      </p>
                    )}
                    {q.grading_key?.accepted_alternatives &&
                      q.grading_key.accepted_alternatives.length > 0 && (
                        <p>
                          <strong className="text-slate-800">
                            Aliases ({q.grading_key.accepted_alternatives.length}):
                          </strong>{" "}
                          {q.grading_key.accepted_alternatives.join(" | ")}
                        </p>
                      )}
                    {q.grading_key?.grading_rubric && (
                      <p>
                        <strong className="text-slate-800">Rubric:</strong>{" "}
                        {q.grading_key.grading_rubric}
                      </p>
                    )}
                  </div>
                )}
              </div>
              );
            })
          )}
        </div>
      )}

      {/* Settings Tab */}
      {activeTab === "settings" && (
        <div className="mt-6 space-y-6">
          <div className="rounded-2xl border border-slate-200/90 bg-white p-6 shadow-sm">
            <QuizForm
              mode="edit"
              initialQuiz={quiz}
              onSaved={(updated) => setQuiz(updated)}
            />
          </div>

          <div className="flex items-center justify-between rounded-2xl border border-red-200 bg-red-50/60 p-5">
            <div>
              <h3 className="text-sm font-semibold text-red-900">
                Danger Zone
              </h3>
              <p className="text-xs text-red-700">
                Deleting this quiz removes all questions, grading keys, and
                student attempts permanently.
              </p>
            </div>
            <button
              type="button"
              onClick={handleDeleteQuiz}
              className="rounded-xl bg-red-600 px-4 py-2 text-xs font-semibold text-white hover:bg-red-700"
            >
              Delete Quiz
            </button>
          </div>
        </div>
      )}

      {/* Add / Edit Question Modal */}
      {showModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4 backdrop-blur-sm overflow-y-auto">
          <div className="my-8 w-full max-w-2xl rounded-2xl border border-slate-200 bg-white p-6 shadow-xl max-h-[90vh] overflow-y-auto">
            <div className="flex items-center justify-between border-b border-slate-100 pb-4">
              <h2 className="font-serif text-2xl font-medium text-slate-900">
                {draft.id ? "Edit Question" : "Add Question"}
              </h2>
              <button
                type="button"
                onClick={() => setShowModal(false)}
                className="rounded-lg p-1 text-slate-400 hover:bg-slate-100 hover:text-slate-700"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <form onSubmit={handleSaveQuestion} className="mt-5 space-y-5">
              <div className="grid gap-4 sm:grid-cols-3">
                <div className="sm:col-span-2">
                  <label className="block text-xs font-semibold uppercase tracking-wider text-slate-700">
                    Question Type
                  </label>
                  <select
                    value={draft.question_type}
                    onChange={(e) =>
                      setDraft((d) => ({
                        ...d,
                        question_type: e.target.value as QuestionType,
                        correct_option_ids: [],
                      }))
                    }
                    className="mt-1.5 block w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900"
                  >
                    <option value="single_choice">Single-Choice MCQ</option>
                    <option value="multiple_select">Multiple-Select MCQ</option>
                    <option value="short_text">Short Text Answer</option>
                    <option value="descriptive_text">Descriptive Answer</option>
                    <option value="code">Code / Technical Answer</option>
                  </select>
                </div>

                <div>
                  <label className="block text-xs font-semibold uppercase tracking-wider text-slate-700">
                    Marks
                  </label>
                  <input
                    type="number"
                    step="0.5"
                    min="0.5"
                    required
                    value={draft.marks}
                    onChange={(e) =>
                      setDraft((d) => ({ ...d, marks: Number(e.target.value) }))
                    }
                    className="mt-1.5 block w-full rounded-xl border border-slate-300 px-3 py-2 font-mono text-sm"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-semibold uppercase tracking-wider text-slate-700">
                  Question Prompt
                </label>
                <textarea
                  rows={3}
                  required
                  value={draft.prompt}
                  onChange={(e) =>
                    setDraft((d) => ({ ...d, prompt: e.target.value }))
                  }
                  placeholder="Write the question stem clearly..."
                  className="mt-1.5 block w-full rounded-xl border border-slate-300 px-3.5 py-2.5 text-sm"
                />
              </div>

              <div className="grid gap-4 sm:grid-cols-2">
                <div>
                  <label className="block text-xs font-semibold uppercase tracking-wider text-slate-700">
                    Optional Reference Code Snippet
                  </label>
                  <textarea
                    rows={2}
                    value={draft.code_snippet}
                    onChange={(e) =>
                      setDraft((d) => ({ ...d, code_snippet: e.target.value }))
                    }
                    placeholder="Optional code block displayed in the prompt..."
                    className="mt-1.5 block w-full rounded-xl border border-slate-300 px-3 py-2 font-mono text-xs"
                  />
                </div>

                <div>
                  <label className="block text-xs font-semibold uppercase tracking-wider text-slate-700">
                    {draft.question_type === "code"
                      ? "Programming Language"
                      : "Negative Marks Override (Optional)"}
                  </label>
                  {draft.question_type === "code" ? (
                    <input
                      type="text"
                      value={draft.code_language}
                      onChange={(e) =>
                        setDraft((d) => ({
                          ...d,
                          code_language: e.target.value,
                        }))
                      }
                      placeholder="python, sql, cpp..."
                      className="mt-1.5 block w-full rounded-xl border border-slate-300 px-3 py-2 font-mono text-sm"
                    />
                  ) : (
                    <input
                      type="number"
                      step="0.25"
                      min="0"
                      value={draft.negative_marks}
                      onChange={(e) =>
                        setDraft((d) => ({
                          ...d,
                          negative_marks: e.target.value,
                        }))
                      }
                      placeholder="Leave blank to use quiz default"
                      className="mt-1.5 block w-full rounded-xl border border-slate-300 px-3 py-2 font-mono text-sm"
                    />
                  )}
                </div>
              </div>

              {/* MCQ Options & Correct Key */}
              {isMcqDraft ? (
                <div className="space-y-3 rounded-xl border border-slate-200 bg-slate-50/70 p-4">
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-semibold uppercase tracking-wider text-slate-700">
                      Options (Check Correct Answer
                      {draft.question_type === "multiple_select" ? "s" : ""})
                    </span>
                    <button
                      type="button"
                      onClick={() =>
                        setDraft((d) => ({
                          ...d,
                          options: [
                            ...d.options,
                            {
                              id: `opt_${Date.now().toString(36)}`,
                              text: "",
                            },
                          ],
                        }))
                      }
                      className="text-xs font-semibold text-oxford-700 hover:underline"
                    >
                      + Add Option
                    </button>
                  </div>

                  {draft.options.map((opt, idx) => {
                    const checked = draft.correct_option_ids.includes(opt.id);
                    return (
                      <div key={opt.id} className="flex items-center gap-2">
                        <input
                          type={
                            draft.question_type === "single_choice"
                              ? "radio"
                              : "checkbox"
                          }
                          name="correct_option"
                          checked={checked}
                          onChange={() =>
                            setDraft((d) => {
                              if (d.question_type === "single_choice") {
                                return { ...d, correct_option_ids: [opt.id] };
                              }
                              const exists = d.correct_option_ids.includes(
                                opt.id
                              );
                              return {
                                ...d,
                                correct_option_ids: exists
                                  ? d.correct_option_ids.filter(
                                      (id) => id !== opt.id
                                    )
                                  : [...d.correct_option_ids, opt.id],
                              };
                            })
                          }
                          className="h-4 w-4 text-emerald-600"
                          title="Mark as correct"
                        />
                        <input
                          type="text"
                          value={opt.text}
                          onChange={(e) =>
                            setDraft((d) => ({
                              ...d,
                              options: d.options.map((o, i) =>
                                i === idx ? { ...o, text: e.target.value } : o
                              ),
                            }))
                          }
                          placeholder={`Option ${String.fromCharCode(65 + idx)}`}
                          className="flex-1 rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-sm"
                        />
                        {draft.options.length > 2 && (
                          <button
                            type="button"
                            onClick={() =>
                              setDraft((d) => ({
                                ...d,
                                options: d.options.filter((_, i) => i !== idx),
                                correct_option_ids: d.correct_option_ids.filter(
                                  (id) => id !== opt.id
                                ),
                              }))
                            }
                            className="p-1 text-slate-400 hover:text-red-600"
                          >
                            <Trash2 className="h-4 w-4" />
                          </button>
                        )}
                      </div>
                    );
                  })}

                  <div className="flex flex-wrap gap-4 pt-2 text-xs text-slate-700">
                    <label className="inline-flex items-center gap-2">
                      <input
                        type="checkbox"
                        checked={draft.randomize_options}
                        onChange={(e) =>
                          setDraft((d) => ({
                            ...d,
                            randomize_options: e.target.checked,
                          }))
                        }
                      />
                      Randomize option order
                    </label>
                    {draft.question_type === "multiple_select" && (
                      <label className="inline-flex items-center gap-2">
                        <input
                          type="checkbox"
                          checked={draft.allow_partial_marking}
                          onChange={(e) =>
                            setDraft((d) => ({
                              ...d,
                              allow_partial_marking: e.target.checked,
                            }))
                          }
                        />
                        Allow partial credit (proportional if no wrong options)
                      </label>
                    )}
                  </div>
                </div>
              ) : (
                /* Text & Code Grading Key + Rubric */
                <div className="space-y-4 rounded-xl border border-slate-200 bg-slate-50/70 p-4">
                  <p className="text-xs font-semibold uppercase tracking-wider text-slate-700">
                    Server-Side Answer Key & AI Grading Rubric
                  </p>

                  <div>
                    <label className="block text-xs font-medium text-slate-700">
                      Expected / Reference Answer
                    </label>
                    <textarea
                      rows={draft.question_type === "short_text" ? 2 : 4}
                      value={draft.expected_answer}
                      onChange={(e) =>
                        setDraft((d) => ({
                          ...d,
                          expected_answer: e.target.value,
                        }))
                      }
                      placeholder="Primary canonical answer..."
                      className={`mt-1 block w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm ${
                        draft.question_type === "code" ? "font-mono text-xs" : ""
                      }`}
                    />
                  </div>

                  <div>
                    <label className="block text-xs font-medium text-slate-700">
                      Accepted Alternatives / Aliases (one per line)
                    </label>
                    <textarea
                      rows={2}
                      value={draft.accepted_alternatives_text}
                      onChange={(e) =>
                        setDraft((d) => ({
                          ...d,
                          accepted_alternatives_text: e.target.value,
                        }))
                      }
                      placeholder={"Stochastic Gradient Descent\nSGD\nmini-batch SGD"}
                      className="mt-1 block w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs"
                    />
                  </div>

                  <div>
                    <label className="block text-xs font-medium text-slate-700">
                      Grading Rubric (Used by AI Semantic Grader & Manual Review)
                    </label>
                    <textarea
                      rows={3}
                      value={draft.grading_rubric}
                      onChange={(e) =>
                        setDraft((d) => ({
                          ...d,
                          grading_rubric: e.target.value,
                        }))
                      }
                      placeholder="e.g. Award 1 mark for identifying vanishing gradients, 1 mark for explaining ReLU/residual connections..."
                      className="mt-1 block w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs"
                    />
                  </div>

                  <div className="flex flex-wrap gap-5 text-xs text-slate-700">
                    <label className="inline-flex items-center gap-2">
                      <input
                        type="checkbox"
                        checked={draft.allow_partial_marking}
                        onChange={(e) =>
                          setDraft((d) => ({
                            ...d,
                            allow_partial_marking: e.target.checked,
                          }))
                        }
                      />
                      Allow partial marking
                    </label>
                    <label className="inline-flex items-center gap-2">
                      <input
                        type="checkbox"
                        checked={draft.ai_grading_enabled}
                        onChange={(e) =>
                          setDraft((d) => ({
                            ...d,
                            ai_grading_enabled: e.target.checked,
                          }))
                        }
                      />
                      Enable AI semantic evaluation
                    </label>
                  </div>
                </div>
              )}

              {modalError && (
                <div className="flex items-start gap-2 rounded-lg border border-red-200 bg-red-50 px-3.5 py-2.5 text-xs text-red-800">
                  <AlertCircle className="h-4 w-4 shrink-0 mt-0.5" />
                  <span>{modalError}</span>
                </div>
              )}

              <div className="flex justify-end gap-3 border-t border-slate-100 pt-4">
                <button
                  type="button"
                  onClick={() => setShowModal(false)}
                  className="rounded-xl border border-slate-200 px-4 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={savingQuestion}
                  className="inline-flex items-center gap-2 rounded-xl bg-oxford-800 px-5 py-2 text-sm font-semibold text-white hover:bg-oxford-700 disabled:opacity-60"
                >
                  {savingQuestion ? (
                    <>
                      <Loader2 className="h-4 w-4 animate-spin" />
                      Saving...
                    </>
                  ) : (
                    "Save Question"
                  )}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
