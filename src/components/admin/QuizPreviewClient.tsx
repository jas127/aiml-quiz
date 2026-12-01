"use client";

import { useState } from "react";
import Link from "next/link";
import { ArrowLeft, Eye, KeyRound, CheckCircle2, Code2 } from "lucide-react";
import { formatScore, QUESTION_TYPE_LABELS } from "@/lib/utils";
import type { AdminQuestion, Quiz } from "@/types/database";

interface QuizPreviewClientProps {
  quiz: Quiz;
  questions: AdminQuestion[];
}

export function QuizPreviewClient({ quiz, questions }: QuizPreviewClientProps) {
  const [showKeys, setShowKeys] = useState(false);

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4 rounded-2xl border border-amber-200 bg-amber-50/70 px-5 py-4">
        <div className="flex items-center gap-3">
          <Eye className="h-5 w-5 text-amber-700" />
          <div>
            <p className="text-sm font-semibold text-amber-950">
              Instructor Preview Mode — {quiz.title}
            </p>
            <p className="text-xs text-amber-800">
              No student attempt is created. Duration: {quiz.duration_minutes}{" "}
              min &middot; Total Marks: {formatScore(quiz.total_marks)}
            </p>
          </div>
        </div>

        <div className="flex items-center gap-3">
          <button
            type="button"
            onClick={() => setShowKeys((s) => !s)}
            className={`inline-flex items-center gap-1.5 rounded-lg border px-3 py-1.5 text-xs font-semibold transition ${
              showKeys
                ? "border-oxford-600 bg-oxford-800 text-white"
                : "border-amber-300 bg-white text-amber-900 hover:bg-amber-100"
            }`}
          >
            <KeyRound className="h-3.5 w-3.5" />
            {showKeys ? "Hide Answer Keys" : "Show Answer Keys"}
          </button>

          <Link
            href={`/admin/quizzes/${quiz.id}`}
            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50"
          >
            <ArrowLeft className="h-3.5 w-3.5" />
            Back to Editor
          </Link>
        </div>
      </div>

      {questions.length === 0 ? (
        <div className="rounded-2xl border border-slate-200 bg-white p-10 text-center text-sm text-slate-500">
          This quiz has no questions yet.
        </div>
      ) : (
        <div className="space-y-5">
          {questions.map((q, idx) => (
            <div
              key={q.id}
              className="rounded-2xl border border-slate-200/90 bg-white p-6 shadow-sm"
            >
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <span className="inline-flex h-7 min-w-[1.75rem] items-center justify-center rounded-md bg-oxford-800 px-2 font-mono text-xs font-semibold text-white">
                    Q{idx + 1}
                  </span>
                  <span className="rounded bg-slate-100 px-2 py-0.5 text-xs font-medium text-slate-600">
                    {QUESTION_TYPE_LABELS[q.question_type]}
                  </span>
                </div>
                <span className="font-mono text-xs font-semibold text-slate-600">
                  {formatScore(q.marks)} marks
                </span>
              </div>

              <p className="mt-4 whitespace-pre-wrap text-base font-medium text-slate-900">
                {q.prompt}
              </p>

              {q.code_snippet && (
                <pre className="mt-3 overflow-x-auto rounded-xl bg-slate-950 p-4 font-mono text-xs text-slate-100">
                  <code>{q.code_snippet}</code>
                </pre>
              )}

              <div className="mt-5">
                {q.question_type === "single_choice" ||
                q.question_type === "multiple_select" ? (
                  <div className="space-y-2.5">
                    {(q.options ?? []).map((opt, optIdx) => {
                      const isCorrect =
                        q.grading_key?.correct_option_ids?.includes(opt.id);
                      return (
                        <div
                          key={opt.id}
                          className={`flex items-center gap-3 rounded-xl border p-3.5 text-sm ${
                            showKeys && isCorrect
                              ? "border-emerald-400 bg-emerald-50 font-medium text-emerald-950"
                              : "border-slate-200 bg-white text-slate-800"
                          }`}
                        >
                          <span className="font-mono text-xs text-slate-400">
                            {String.fromCharCode(65 + optIdx)}.
                          </span>
                          <span className="flex-1">{opt.text}</span>
                          {showKeys && isCorrect && (
                            <CheckCircle2 className="h-4 w-4 text-emerald-600" />
                          )}
                        </div>
                      );
                    })}
                  </div>
                ) : q.question_type === "code" ? (
                  <div className="rounded-xl border border-slate-800 bg-slate-950 p-4">
                    <div className="flex items-center gap-1.5 text-xs text-slate-400 font-mono mb-2">
                      <Code2 className="h-3.5 w-3.5" />
                      {q.code_language || "python"} editor preview
                    </div>
                    <div className="h-20 font-mono text-xs text-slate-500">
                      # Student code response area...
                    </div>
                  </div>
                ) : (
                  <div className="rounded-xl border border-slate-200 bg-slate-50 px-4 py-3 text-xs text-slate-400">
                    {q.question_type === "short_text"
                      ? "Short text input field..."
                      : "Multi-line descriptive response area..."}
                  </div>
                )}
              </div>

              {showKeys &&
                q.question_type !== "single_choice" &&
                q.question_type !== "multiple_select" && (
                  <div className="mt-4 space-y-1.5 rounded-xl border border-emerald-200 bg-emerald-50/60 p-4 text-xs text-emerald-950">
                    <p>
                      <strong>Expected Answer:</strong>{" "}
                      {q.grading_key?.expected_answer || "—"}
                    </p>
                    {q.grading_key?.accepted_alternatives &&
                      q.grading_key.accepted_alternatives.length > 0 && (
                        <p>
                          <strong>Accepted Aliases:</strong>{" "}
                          {q.grading_key.accepted_alternatives.join(" | ")}
                        </p>
                      )}
                    <p>
                      <strong>Rubric:</strong>{" "}
                      {q.grading_key?.grading_rubric || "—"}
                    </p>
                  </div>
                )}
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
