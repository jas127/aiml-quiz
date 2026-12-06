"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { AlertCircle, Save, Loader2 } from "lucide-react";
import { toLocalDateTimeInputValue } from "@/lib/utils";
import type { Quiz } from "@/types/database";

interface QuizFormProps {
  mode: "create" | "edit";
  initialQuiz?: Quiz;
  onSaved?: (quiz: Quiz) => void;
}

export function QuizForm({ mode, initialQuiz, onSaved }: QuizFormProps) {
  const router = useRouter();
  const defaultOpen = initialQuiz?.opens_at
    ? toLocalDateTimeInputValue(initialQuiz.opens_at)
    : toLocalDateTimeInputValue(new Date().toISOString());
  const defaultClose = initialQuiz?.closes_at
    ? toLocalDateTimeInputValue(initialQuiz.closes_at)
    : toLocalDateTimeInputValue(
        new Date(Date.now() + 7 * 24 * 60 * 60 * 1000).toISOString()
      );

  const [title, setTitle] = useState(initialQuiz?.title ?? "");
  const [description, setDescription] = useState(initialQuiz?.description ?? "");
  const [instructions, setInstructions] = useState(
    initialQuiz?.instructions ?? ""
  );
  const [opensAt, setOpensAt] = useState(defaultOpen);
  const [closesAt, setClosesAt] = useState(defaultClose);
  const [durationMinutes, setDurationMinutes] = useState(
    initialQuiz?.duration_minutes ?? 30
  );
  const [negativeMarkingEnabled, setNegativeMarkingEnabled] = useState(
    initialQuiz?.negative_marking_enabled ?? false
  );
  const [negativeMarkingRatio, setNegativeMarkingRatio] = useState(
    initialQuiz?.negative_marking_ratio ?? 0.25
  );
  const [randomizeQuestions, setRandomizeQuestions] = useState(
    initialQuiz?.randomize_questions ?? true
  );
  const [randomizeOptions, setRandomizeOptions] = useState(
    initialQuiz?.randomize_options ?? true
  );
  const [showResultsImmediately, setShowResultsImmediately] = useState(
    initialQuiz?.show_results_immediately ?? true
  );
  const [resultsReleaseAt, setResultsReleaseAt] = useState(
    initialQuiz?.results_release_at
      ? toLocalDateTimeInputValue(initialQuiz.results_release_at)
      : ""
  );
  const [showCorrectAnswers, setShowCorrectAnswers] = useState(
    initialQuiz?.show_correct_answers ?? true
  );
  const [isPublished, setIsPublished] = useState(
    initialQuiz?.is_published ?? false
  );

  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setSaving(true);
    setError(null);
    setSuccess(null);

    const payload = {
      title: title.trim(),
      description: description.trim(),
      instructions: instructions.trim(),
      opens_at: new Date(opensAt).toISOString(),
      closes_at: new Date(closesAt).toISOString(),
      duration_minutes: Number(durationMinutes),
      negative_marking_enabled: negativeMarkingEnabled,
      negative_marking_ratio: Number(negativeMarkingRatio),
      randomize_questions: randomizeQuestions,
      randomize_options: randomizeOptions,
      show_results_immediately: showResultsImmediately,
      results_release_at: resultsReleaseAt
        ? new Date(resultsReleaseAt).toISOString()
        : null,
      show_correct_answers: showCorrectAnswers,
      is_published: isPublished,
    };

    try {
      const url =
        mode === "create"
          ? "/api/admin/quizzes"
          : `/api/admin/quizzes/${initialQuiz!.id}`;
      const res = await fetch(url, {
        method: mode === "create" ? "POST" : "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });

      const data = await res.json();
      if (!res.ok) {
        setError(data.error || "Failed to save quiz.");
        setSaving(false);
        return;
      }

      if (mode === "create" && data.quiz?.id) {
        router.push(`/admin/quizzes/${data.quiz.id}`);
        router.refresh();
        return;
      }

      setSuccess("Quiz settings updated.");
      setSaving(false);
      onSaved?.(data.quiz);
      router.refresh();
    } catch {
      setError("Network error while saving quiz.");
      setSaving(false);
    }
  }

  return (
    <form onSubmit={handleSubmit} className="space-y-6">
      <div className="grid gap-5 sm:grid-cols-2">
        <div className="sm:col-span-2">
          <label className="block text-xs font-semibold uppercase tracking-wider text-slate-700">
            Quiz Title
          </label>
          <input
            type="text"
            required
            minLength={3}
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            placeholder="e.g. Week 4 — Neural Networks & Backpropagation"
            className="mt-1.5 block w-full rounded-xl border border-slate-300 bg-white px-3.5 py-2.5 text-sm text-slate-900 shadow-sm focus:border-oxford-600 focus:outline-none focus:ring-2 focus:ring-oxford-100"
          />
        </div>

        <div className="sm:col-span-2">
          <label className="block text-xs font-semibold uppercase tracking-wider text-slate-700">
            Short Description
          </label>
          <textarea
            rows={2}
            value={description}
            onChange={(e) => setDescription(e.target.value)}
            placeholder="Topics covered and target cohort..."
            className="mt-1.5 block w-full rounded-xl border border-slate-300 bg-white px-3.5 py-2.5 text-sm text-slate-900 shadow-sm focus:border-oxford-600 focus:outline-none focus:ring-2 focus:ring-oxford-100"
          />
        </div>

        <div className="sm:col-span-2">
          <label className="block text-xs font-semibold uppercase tracking-wider text-slate-700">
            Exam Instructions
          </label>
          <textarea
            rows={4}
            value={instructions}
            onChange={(e) => setInstructions(e.target.value)}
            placeholder="Detailed instructions shown to students before they start..."
            className="mt-1.5 block w-full rounded-xl border border-slate-300 bg-white px-3.5 py-2.5 text-sm text-slate-900 shadow-sm focus:border-oxford-600 focus:outline-none focus:ring-2 focus:ring-oxford-100"
          />
        </div>

        <div>
          <label className="block text-xs font-semibold uppercase tracking-wider text-slate-700">
            Opening Date & Time
          </label>
          <input
            type="datetime-local"
            required
            value={opensAt}
            onChange={(e) => setOpensAt(e.target.value)}
            className="mt-1.5 block w-full rounded-xl border border-slate-300 bg-white px-3.5 py-2.5 font-mono text-sm text-slate-900 shadow-sm focus:border-oxford-600 focus:outline-none focus:ring-2 focus:ring-oxford-100"
          />
        </div>

        <div>
          <label className="block text-xs font-semibold uppercase tracking-wider text-slate-700">
            Closing Date & Time
          </label>
          <input
            type="datetime-local"
            required
            value={closesAt}
            onChange={(e) => setClosesAt(e.target.value)}
            className="mt-1.5 block w-full rounded-xl border border-slate-300 bg-white px-3.5 py-2.5 font-mono text-sm text-slate-900 shadow-sm focus:border-oxford-600 focus:outline-none focus:ring-2 focus:ring-oxford-100"
          />
        </div>

        <div>
          <label className="block text-xs font-semibold uppercase tracking-wider text-slate-700">
            Attempt Duration (Minutes)
          </label>
          <input
            type="number"
            required
            min={1}
            max={600}
            value={durationMinutes}
            onChange={(e) => setDurationMinutes(Number(e.target.value))}
            className="mt-1.5 block w-full rounded-xl border border-slate-300 bg-white px-3.5 py-2.5 font-mono text-sm text-slate-900 shadow-sm focus:border-oxford-600 focus:outline-none focus:ring-2 focus:ring-oxford-100"
          />
        </div>

        <div>
          <label className="block text-xs font-semibold uppercase tracking-wider text-slate-700">
            Negative Marking Penalty Ratio
          </label>
          <div className="mt-1.5 flex items-center gap-3">
            <label className="inline-flex items-center gap-2 text-sm text-slate-700">
              <input
                type="checkbox"
                checked={negativeMarkingEnabled}
                onChange={(e) => setNegativeMarkingEnabled(e.target.checked)}
                className="h-4 w-4 rounded text-oxford-700"
              />
              Enable
            </label>
            <input
              type="number"
              step="0.05"
              min={0}
              max={1}
              disabled={!negativeMarkingEnabled}
              value={negativeMarkingRatio}
              onChange={(e) => setNegativeMarkingRatio(Number(e.target.value))}
              className="w-28 rounded-xl border border-slate-300 bg-white px-3 py-2 font-mono text-sm text-slate-900 disabled:bg-slate-100 disabled:text-slate-400"
            />
            <span className="text-xs text-slate-500">
              (e.g. 0.25 = 25% of question marks)
            </span>
          </div>
        </div>
      </div>

      {/* Behavior toggles */}
      <div className="grid gap-3 rounded-xl border border-slate-200/80 bg-slate-50/70 p-4 sm:grid-cols-2">
        <label className="flex items-start gap-2.5 text-sm text-slate-700 cursor-pointer">
          <input
            type="checkbox"
            checked={randomizeQuestions}
            onChange={(e) => setRandomizeQuestions(e.target.checked)}
            className="mt-0.5 h-4 w-4 rounded text-oxford-700"
          />
          <span>
            <strong className="block text-slate-900">Randomize Question Order</strong>
            <span className="text-xs text-slate-500">
              Unique shuffled sequence persisted per student attempt.
            </span>
          </span>
        </label>

        <label className="flex items-start gap-2.5 text-sm text-slate-700 cursor-pointer">
          <input
            type="checkbox"
            checked={randomizeOptions}
            onChange={(e) => setRandomizeOptions(e.target.checked)}
            className="mt-0.5 h-4 w-4 rounded text-oxford-700"
          />
          <span>
            <strong className="block text-slate-900">Randomize MCQ Options</strong>
            <span className="text-xs text-slate-500">
              Shuffle answer choices for objective questions.
            </span>
          </span>
        </label>

        <label className="flex items-start gap-2.5 text-sm text-slate-700 cursor-pointer">
          <input
            type="checkbox"
            checked={showResultsImmediately}
            onChange={(e) => setShowResultsImmediately(e.target.checked)}
            className="mt-0.5 h-4 w-4 rounded text-oxford-700"
          />
          <span>
            <strong className="block text-slate-900">Show Results Immediately</strong>
            <span className="text-xs text-slate-500">
              Used only if no scheduled release date is set below.
            </span>
          </span>
        </label>

        <label className="flex items-start gap-2.5 text-sm text-slate-700 cursor-pointer">
          <input
            type="checkbox"
            checked={isPublished}
            onChange={(e) => setIsPublished(e.target.checked)}
            className="mt-0.5 h-4 w-4 rounded text-oxford-700"
          />
          <span>
            <strong className="block text-slate-900">Published to Cohort</strong>
            <span className="text-xs text-slate-500">
              Visible to students (attempts still restricted to open window).
            </span>
          </span>
        </label>
      </div>

      {/* Results & Answer Key Release Schedule */}
      <div className="space-y-4 rounded-xl border border-oxford-100 bg-oxford-50/40 p-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h3 className="text-xs font-semibold uppercase tracking-wider text-oxford-800">
              Results & Answer Key Release
            </h3>
            <p className="mt-0.5 text-xs text-slate-600">
              Control when students can see their detailed results and the
              correct answers. You can change this anytime.
            </p>
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => {
                setResultsReleaseAt(closesAt);
                setShowCorrectAnswers(true);
              }}
              className="rounded-lg border border-oxford-200 bg-white px-2.5 py-1 text-xs font-semibold text-oxford-800 hover:bg-oxford-50"
            >
              Set to Quiz Closing Time
            </button>
            {resultsReleaseAt && (
              <button
                type="button"
                onClick={() => setResultsReleaseAt("")}
                className="rounded-lg border border-slate-200 bg-white px-2.5 py-1 text-xs font-medium text-slate-600 hover:bg-slate-50"
              >
                Clear Date
              </button>
            )}
          </div>
        </div>

        <div className="grid gap-4 sm:grid-cols-2 items-center">
          <div>
            <label className="block text-xs font-semibold uppercase tracking-wider text-slate-700">
              Release Results At (Optional)
            </label>
            <input
              type="datetime-local"
              value={resultsReleaseAt}
              onChange={(e) => setResultsReleaseAt(e.target.value)}
              className="mt-1.5 block w-full rounded-xl border border-slate-300 bg-white px-3.5 py-2 font-mono text-sm text-slate-900 shadow-sm focus:border-oxford-600 focus:outline-none focus:ring-2 focus:ring-oxford-100"
            />
            <p className="mt-1 text-[11px] text-slate-500">
              Before this time, students only see a submission confirmation.
            </p>
          </div>

          <label className="flex items-start gap-2.5 text-sm text-slate-700 cursor-pointer rounded-xl border border-slate-200/80 bg-white p-3.5">
            <input
              type="checkbox"
              checked={showCorrectAnswers}
              onChange={(e) => setShowCorrectAnswers(e.target.checked)}
              className="mt-0.5 h-4 w-4 rounded text-oxford-700"
            />
            <span>
              <strong className="block text-slate-900">
                Reveal Correct Answers on Release
              </strong>
              <span className="text-xs text-slate-500">
                Show the right MCQ options and expected text/code answers
                alongside the student&apos;s response once results unlock.
              </span>
            </span>
          </label>
        </div>
      </div>

      {error && (
        <div className="flex items-start gap-2 rounded-lg border border-red-200 bg-red-50 px-3.5 py-3 text-sm text-red-800">
          <AlertCircle className="h-4 w-4 shrink-0 mt-0.5" />
          <span>{error}</span>
        </div>
      )}

      {success && (
        <div className="rounded-lg border border-emerald-200 bg-emerald-50 px-3.5 py-2.5 text-sm text-emerald-800">
          {success}
        </div>
      )}

      <div className="flex justify-end">
        <button
          type="submit"
          disabled={saving}
          className="inline-flex items-center gap-2 rounded-xl bg-oxford-800 px-5 py-2.5 text-sm font-semibold text-white shadow-sm transition hover:bg-oxford-700 disabled:opacity-60"
        >
          {saving ? (
            <>
              <Loader2 className="h-4 w-4 animate-spin" />
              Saving...
            </>
          ) : (
            <>
              <Save className="h-4 w-4" />
              {mode === "create"
                ? "Create Quiz & Add Questions"
                : "Save Quiz Settings"}
            </>
          )}
        </button>
      </div>
    </form>
  );
}
