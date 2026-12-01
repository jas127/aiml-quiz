"use client";

import { useEffect, useState, useRef, useCallback } from "react";
import { useRouter } from "next/navigation";
import {
  Clock,
  Flag,
  ChevronLeft,
  ChevronRight,
  CheckCircle2,
  AlertTriangle,
  Cloud,
  CloudOff,
  Loader2,
  Send,
  Code2,
  X,
} from "lucide-react";
import { formatDuration, formatScore, QUESTION_TYPE_LABELS } from "@/lib/utils";
import type { Attempt, Question, Quiz } from "@/types/database";

interface ClientAnswerState {
  selected_option_ids: string[];
  text_answer: string;
  marked_for_review: boolean;
}

interface ExamWorkspaceProps {
  attemptId: string;
  quizId: string;
  studentName: string;
  studentIdCode: string;
}

export function ExamWorkspace({
  attemptId,
  quizId,
  studentName,
  studentIdCode,
}: ExamWorkspaceProps) {
  const router = useRouter();
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);

  const [attempt, setAttempt] = useState<Attempt | null>(null);
  const [quiz, setQuiz] = useState<Quiz | null>(null);
  const [questions, setQuestions] = useState<Question[]>([]);
  const [answers, setAnswers] = useState<Record<string, ClientAnswerState>>({});
  const [currentIdx, setCurrentIdx] = useState(0);

  // Server-synchronized countdown timer
  const [remainingSeconds, setRemainingSeconds] = useState<number | null>(null);
  const deadlineMsRef = useRef<number | null>(null);
  const clockOffsetRef = useRef<number>(0);
  const autoSubmittedRef = useRef(false);

  // Autosave state
  const [saveState, setSaveState] = useState<"idle" | "saving" | "saved" | "error">("idle");
  const [lastSavedAt, setLastSavedAt] = useState<string | null>(null);
  const debounceTimersRef = useRef<Record<string, ReturnType<typeof setTimeout>>>({});

  // Integrity & submission UI
  const [tabSwitchCount, setTabSwitchCount] = useState(0);
  const [integrityToast, setIntegrityToast] = useState<string | null>(null);
  const [showSubmitModal, setShowSubmitModal] = useState(false);
  const [submitting, setSubmitting] = useState(false);

  const flashToast = useCallback((msg: string) => {
    setIntegrityToast(msg);
    setTimeout(() => {
      setIntegrityToast((prev) => (prev === msg ? null : prev));
    }, 4500);
  }, []);

  const recordEvent = useCallback(
    async (
      eventType:
        | "tab_switch"
        | "window_blur"
        | "copy_attempt"
        | "paste_attempt"
        | "context_menu"
        | "shortcut_blocked"
        | "reconnect",
      metadata?: Record<string, unknown>
    ) => {
      try {
        const res = await fetch(`/api/attempts/${attemptId}/events`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ event_type: eventType, metadata }),
        });
        if (res.ok && eventType === "tab_switch") {
          const data = await res.json();
          if (typeof data.tab_switch_count === "number") {
            setTabSwitchCount(data.tab_switch_count);
          }
        }
      } catch {
        // Non-blocking telemetry
      }
    },
    [attemptId]
  );

  const persistAnswer = useCallback(
    async (questionId: string, state: ClientAnswerState) => {
      setSaveState("saving");
      try {
        const res = await fetch(`/api/attempts/${attemptId}/save`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            question_id: questionId,
            selected_option_ids: state.selected_option_ids,
            text_answer: state.text_answer,
            marked_for_review: state.marked_for_review,
          }),
        });

        if (res.status === 409) {
          const data = await res.json().catch(() => ({}));
          if (data.expired) {
            router.replace(`/quiz/${quizId}/result/${attemptId}`);
            return;
          }
        }

        if (!res.ok) {
          setSaveState("error");
          return;
        }

        const data = await res.json();
        setSaveState("saved");
        setLastSavedAt(
          new Date(data.saved_at || Date.now()).toLocaleTimeString([], {
            hour: "2-digit",
            minute: "2-digit",
            second: "2-digit",
          })
        );
      } catch {
        setSaveState("error");
      }
    },
    [attemptId, quizId, router]
  );

  const handleSubmit = useCallback(
    async (isAuto = false) => {
      if (submitting) return;
      setSubmitting(true);
      try {
        // Flush any pending debounced saves before final submit
        Object.values(debounceTimersRef.current).forEach(clearTimeout);
        debounceTimersRef.current = {};

        const currentQ = questions[currentIdx];
        if (currentQ && answers[currentQ.id]) {
          await persistAnswer(currentQ.id, answers[currentQ.id]);
        }

        const res = await fetch(`/api/attempts/${attemptId}/submit`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ auto: isAuto }),
        });

        if (res.ok) {
          router.replace(`/quiz/${quizId}/result/${attemptId}`);
          return;
        }
        setSubmitting(false);
        flashToast("Submission failed. Please retry immediately.");
      } catch {
        setSubmitting(false);
        flashToast("Network error during submission. Please retry.");
      }
    },
    [answers, attemptId, currentIdx, flashToast, persistAnswer, questions, quizId, router, submitting]
  );

  // Initial load & refresh recovery
  useEffect(() => {
    let active = true;
    async function load() {
      try {
        const res = await fetch(`/api/attempts/${attemptId}`, {
          cache: "no-store",
        });
        const data = await res.json();
        if (!res.ok) {
          if (active) {
            setLoadError(data.error || "Unable to load attempt.");
            setLoading(false);
          }
          return;
        }

        if (data.attempt?.status !== "in_progress") {
          router.replace(`/quiz/${quizId}/result/${attemptId}`);
          return;
        }

        if (!active) return;

        const serverNowMs = new Date(data.server_now).getTime();
        const deadlineMs = new Date(data.attempt.deadline_at).getTime();
        clockOffsetRef.current = serverNowMs - Date.now();
        deadlineMsRef.current = deadlineMs;

        setAttempt(data.attempt);
        setQuiz(data.quiz);
        setQuestions(data.questions || []);
        setTabSwitchCount(Number(data.attempt.tab_switch_count || 0));

        const initialMap: Record<string, ClientAnswerState> = {};
        for (const q of data.questions || []) {
          initialMap[q.id] = {
            selected_option_ids: [],
            text_answer: "",
            marked_for_review: false,
          };
        }
        for (const ans of data.answers || []) {
          initialMap[ans.question_id] = {
            selected_option_ids: ans.selected_option_ids ?? [],
            text_answer: ans.text_answer ?? "",
            marked_for_review: Boolean(ans.marked_for_review),
          };
        }
        setAnswers(initialMap);

        const initialRem = Math.max(0, Math.ceil((deadlineMs - serverNowMs) / 1000));
        setRemainingSeconds(initialRem);
        setLoading(false);
      } catch {
        if (active) {
          setLoadError("Network error while loading your exam session.");
          setLoading(false);
        }
      }
    }
    load();
    return () => {
      active = false;
    };
  }, [attemptId, quizId, router]);

  // Countdown tick synced to server offset
  useEffect(() => {
    if (loading || !deadlineMsRef.current) return;

    const timer = setInterval(() => {
      const serverNow = Date.now() + clockOffsetRef.current;
      const rem = Math.max(
        0,
        Math.ceil((deadlineMsRef.current! - serverNow) / 1000)
      );
      setRemainingSeconds(rem);

      if (rem <= 0 && !autoSubmittedRef.current) {
        autoSubmittedRef.current = true;
        handleSubmit(true);
      }
    }, 1000);

    return () => clearInterval(timer);
  }, [loading, handleSubmit]);

  // Anti-cheating deterrents & tab-switch logging
  useEffect(() => {
    if (loading || !attempt || attempt.status !== "in_progress") return;

    const onVisibilityChange = () => {
      if (document.hidden) {
        recordEvent("tab_switch", { at: new Date().toISOString() });
        flashToast(
          "Tab switch recorded. Please keep this assessment window active."
        );
      }
    };

    const onCopy = (e: ClipboardEvent) => {
      e.preventDefault();
      recordEvent("copy_attempt");
      flashToast("Copying is disabled during the assessment.");
    };

    const onCut = (e: ClipboardEvent) => {
      e.preventDefault();
      recordEvent("copy_attempt", { action: "cut" });
    };

    const onPaste = (e: ClipboardEvent) => {
      e.preventDefault();
      recordEvent("paste_attempt");
      flashToast("Pasting is disabled during the assessment.");
    };

    const onContextMenu = (e: MouseEvent) => {
      e.preventDefault();
      recordEvent("context_menu");
    };

    const onKeyDown = (e: KeyboardEvent) => {
      const mod = e.ctrlKey || e.metaKey;
      const key = e.key.toLowerCase();
      if (
        mod &&
        (key === "c" ||
          key === "v" ||
          key === "x" ||
          key === "p" ||
          key === "u" ||
          (e.shiftKey && key === "i"))
      ) {
        e.preventDefault();
        recordEvent("shortcut_blocked", { key, shift: e.shiftKey });
        flashToast("Copy/paste and inspection shortcuts are disabled during the exam.");
      }
    };

    const onOnline = () => {
      recordEvent("reconnect");
    };

    document.addEventListener("visibilitychange", onVisibilityChange);
    document.addEventListener("copy", onCopy);
    document.addEventListener("cut", onCut);
    document.addEventListener("paste", onPaste);
    document.addEventListener("contextmenu", onContextMenu);
    document.addEventListener("keydown", onKeyDown);
    window.addEventListener("online", onOnline);

    return () => {
      document.removeEventListener("visibilitychange", onVisibilityChange);
      document.removeEventListener("copy", onCopy);
      document.removeEventListener("cut", onCut);
      document.removeEventListener("paste", onPaste);
      document.removeEventListener("contextmenu", onContextMenu);
      document.removeEventListener("keydown", onKeyDown);
      window.removeEventListener("online", onOnline);
    };
  }, [loading, attempt, recordEvent, flashToast]);

  const updateAnswer = (
    questionId: string,
    updater: (prev: ClientAnswerState) => ClientAnswerState,
    immediate = false
  ) => {
    setAnswers((prev) => {
      const current = prev[questionId] ?? {
        selected_option_ids: [],
        text_answer: "",
        marked_for_review: false,
      };
      const next = updater(current);

      if (debounceTimersRef.current[questionId]) {
        clearTimeout(debounceTimersRef.current[questionId]);
      }

      if (immediate) {
        persistAnswer(questionId, next);
      } else {
        debounceTimersRef.current[questionId] = setTimeout(() => {
          persistAnswer(questionId, next);
        }, 700);
      }

      return { ...prev, [questionId]: next };
    });
  };

  const isQuestionAnswered = (q: Question): boolean => {
    const a = answers[q.id];
    if (!a) return false;
    if (q.question_type === "single_choice" || q.question_type === "multiple_select") {
      return a.selected_option_ids.length > 0;
    }
    return a.text_answer.trim().length > 0;
  };

  if (loading) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-canvas">
        <div className="flex items-center gap-3 text-sm font-medium text-slate-600">
          <Loader2 className="h-5 w-5 animate-spin text-oxford-700" />
          Syncing exam session with server...
        </div>
      </div>
    );
  }

  if (loadError || !quiz || !attempt || questions.length === 0) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-canvas px-4">
        <div className="max-w-md rounded-2xl border border-slate-200 bg-white p-8 text-center shadow-sm">
          <AlertTriangle className="mx-auto h-8 w-8 text-amber-600" />
          <h1 className="mt-3 font-serif text-xl font-medium text-slate-900">
            Unable to Open Assessment
          </h1>
          <p className="mt-2 text-sm text-slate-600">
            {loadError || "This assessment session could not be loaded."}
          </p>
          <button
            type="button"
            onClick={() => router.push("/dashboard")}
            className="mt-6 rounded-lg bg-oxford-800 px-4 py-2 text-sm font-semibold text-white"
          >
            Return to Dashboard
          </button>
        </div>
      </div>
    );
  }

  const currentQuestion = questions[currentIdx];
  const currentAnswer = answers[currentQuestion.id] ?? {
    selected_option_ids: [],
    text_answer: "",
    marked_for_review: false,
  };

  const answeredCount = questions.filter(isQuestionAnswered).length;
  const reviewCount = questions.filter((q) => answers[q.id]?.marked_for_review).length;
  const unansweredCount = questions.length - answeredCount;

  const isUrgent = remainingSeconds !== null && remainingSeconds <= 300;
  const isCritical = remainingSeconds !== null && remainingSeconds <= 60;

  return (
    <div className="exam-protected min-h-screen flex flex-col bg-canvas">
      {/* Top Exam Bar */}
      <header className="sticky top-0 z-30 border-b border-slate-200 bg-white shadow-sm">
        <div className="mx-auto flex h-16 max-w-7xl items-center justify-between gap-4 px-4 sm:px-6">
          <div className="min-w-0">
            <h1 className="truncate text-sm sm:text-base font-semibold text-slate-900">
              {quiz.title}
            </h1>
            <p className="truncate text-xs text-slate-500">
              {studentName} &middot;{" "}
              <span className="font-mono">{studentIdCode}</span>
            </p>
          </div>

          <div className="flex items-center gap-3 sm:gap-4 shrink-0">
            {/* Autosave indicator */}
            <div className="hidden md:flex items-center gap-1.5 text-xs text-slate-500">
              {saveState === "saving" && (
                <>
                  <Loader2 className="h-3.5 w-3.5 animate-spin text-oxford-600" />
                  <span>Saving...</span>
                </>
              )}
              {saveState === "saved" && (
                <>
                  <Cloud className="h-3.5 w-3.5 text-emerald-600" />
                  <span>Saved {lastSavedAt}</span>
                </>
              )}
              {saveState === "error" && (
                <>
                  <CloudOff className="h-3.5 w-3.5 text-red-600" />
                  <span className="text-red-600">Autosave error</span>
                </>
              )}
            </div>

            {/* Countdown Timer */}
            <div
              className={`flex items-center gap-2 rounded-xl border px-3.5 py-1.5 font-mono text-sm font-semibold tabular-nums ${
                isCritical
                  ? "border-red-300 bg-red-50 text-red-700 animate-pulse"
                  : isUrgent
                    ? "border-amber-300 bg-amber-50 text-amber-800"
                    : "border-slate-200 bg-slate-50 text-slate-900"
              }`}
              title="Server-synchronized remaining time"
            >
              <Clock className="h-4 w-4" />
              {remainingSeconds !== null ? formatDuration(remainingSeconds) : "--:--"}
            </div>

            <button
              type="button"
              onClick={() => setShowSubmitModal(true)}
              className="inline-flex items-center gap-1.5 rounded-xl bg-oxford-800 px-3.5 py-2 text-xs sm:text-sm font-semibold text-white shadow-sm transition hover:bg-oxford-700"
            >
              <Send className="h-3.5 w-3.5" />
              Submit
            </button>
          </div>
        </div>
      </header>

      {/* Integrity Notification Toast */}
      {integrityToast && (
        <div className="border-b border-amber-200 bg-amber-50 px-4 py-2 text-center text-xs font-medium text-amber-900">
          {integrityToast}
        </div>
      )}

      {/* Main Content */}
      <div className="mx-auto flex w-full max-w-7xl flex-1 flex-col gap-6 px-4 py-6 sm:px-6 lg:flex-row">
        {/* Question Card */}
        <main className="flex-1 min-w-0">
          <div className="rounded-2xl border border-slate-200/90 bg-white p-6 sm:p-8 shadow-sm">
            {/* Question Header */}
            <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 pb-4">
              <div className="flex items-center gap-2.5">
                <span className="inline-flex h-8 min-w-[2rem] items-center justify-center rounded-lg bg-oxford-800 px-2.5 font-mono text-xs font-semibold text-white">
                  Q{currentIdx + 1}
                </span>
                <span className="rounded-md bg-slate-100 px-2.5 py-1 text-xs font-medium text-slate-700">
                  {QUESTION_TYPE_LABELS[currentQuestion.question_type] ||
                    currentQuestion.question_type}
                </span>
                <span className="font-mono text-xs font-semibold text-slate-600">
                  {formatScore(currentQuestion.marks)}{" "}
                  {Number(currentQuestion.marks) === 1 ? "mark" : "marks"}
                </span>
                {currentQuestion.allow_partial_marking && (
                  <span className="rounded-md bg-emerald-50 px-2 py-0.5 text-[11px] font-medium text-emerald-700">
                    Partial credit
                  </span>
                )}
              </div>

              <button
                type="button"
                onClick={() =>
                  updateAnswer(
                    currentQuestion.id,
                    (prev) => ({
                      ...prev,
                      marked_for_review: !prev.marked_for_review,
                    }),
                    true
                  )
                }
                className={`inline-flex items-center gap-1.5 rounded-lg border px-3 py-1.5 text-xs font-semibold transition ${
                  currentAnswer.marked_for_review
                    ? "border-amber-300 bg-amber-50 text-amber-800"
                    : "border-slate-200 bg-white text-slate-600 hover:bg-slate-50"
                }`}
              >
                <Flag className="h-3.5 w-3.5" />
                {currentAnswer.marked_for_review
                  ? "Marked for Review"
                  : "Mark for Review"}
              </button>
            </div>

            {/* Prompt */}
            <div className="mt-6">
              <p className="whitespace-pre-wrap text-base sm:text-[17px] leading-relaxed text-slate-900 font-medium">
                {currentQuestion.prompt}
              </p>

              {currentQuestion.code_snippet && (
                <pre className="mt-4 overflow-x-auto rounded-xl border border-slate-800 bg-slate-950 p-4 font-mono text-xs sm:text-sm text-slate-100 leading-relaxed">
                  <code>{currentQuestion.code_snippet}</code>
                </pre>
              )}
            </div>

            {/* Answer Input by Question Type */}
            <div className="mt-7">
              {currentQuestion.question_type === "single_choice" && (
                <div className="space-y-3">
                  {currentQuestion.options.map((opt, idx) => {
                    const checked = currentAnswer.selected_option_ids.includes(
                      opt.id
                    );
                    const letter = String.fromCharCode(65 + idx);
                    return (
                      <label
                        key={opt.id}
                        className={`flex cursor-pointer items-start gap-3.5 rounded-xl border p-4 transition ${
                          checked
                            ? "border-oxford-600 bg-oxford-50/60 ring-1 ring-oxford-600"
                            : "border-slate-200 bg-white hover:border-slate-300 hover:bg-slate-50/50"
                        }`}
                      >
                        <input
                          type="radio"
                          name={`q_${currentQuestion.id}`}
                          checked={checked}
                          onChange={() =>
                            updateAnswer(
                              currentQuestion.id,
                              (prev) => ({
                                ...prev,
                                selected_option_ids: [opt.id],
                              }),
                              true
                            )
                          }
                          className="mt-1 h-4 w-4 text-oxford-700 focus:ring-oxford-600"
                        />
                        <span className="font-mono text-xs font-semibold text-slate-400 mt-0.5">
                          {letter}.
                        </span>
                        <span className="text-sm sm:text-[15px] text-slate-800 leading-relaxed">
                          {opt.text}
                        </span>
                      </label>
                    );
                  })}

                  {currentAnswer.selected_option_ids.length > 0 && (
                    <button
                      type="button"
                      onClick={() =>
                        updateAnswer(
                          currentQuestion.id,
                          (prev) => ({ ...prev, selected_option_ids: [] }),
                          true
                        )
                      }
                      className="text-xs font-medium text-slate-500 hover:text-slate-800"
                    >
                      Clear selection
                    </button>
                  )}
                </div>
              )}

              {currentQuestion.question_type === "multiple_select" && (
                <div className="space-y-3">
                  <p className="text-xs font-medium text-slate-500">
                    Select all options that apply.
                  </p>
                  {currentQuestion.options.map((opt, idx) => {
                    const checked = currentAnswer.selected_option_ids.includes(
                      opt.id
                    );
                    const letter = String.fromCharCode(65 + idx);
                    return (
                      <label
                        key={opt.id}
                        className={`flex cursor-pointer items-start gap-3.5 rounded-xl border p-4 transition ${
                          checked
                            ? "border-oxford-600 bg-oxford-50/60 ring-1 ring-oxford-600"
                            : "border-slate-200 bg-white hover:border-slate-300 hover:bg-slate-50/50"
                        }`}
                      >
                        <input
                          type="checkbox"
                          checked={checked}
                          onChange={() =>
                            updateAnswer(
                              currentQuestion.id,
                              (prev) => {
                                const exists = prev.selected_option_ids.includes(
                                  opt.id
                                );
                                return {
                                  ...prev,
                                  selected_option_ids: exists
                                    ? prev.selected_option_ids.filter(
                                        (id) => id !== opt.id
                                      )
                                    : [...prev.selected_option_ids, opt.id],
                                };
                              },
                              true
                            )
                          }
                          className="mt-1 h-4 w-4 rounded text-oxford-700 focus:ring-oxford-600"
                        />
                        <span className="font-mono text-xs font-semibold text-slate-400 mt-0.5">
                          {letter}.
                        </span>
                        <span className="text-sm sm:text-[15px] text-slate-800 leading-relaxed">
                          {opt.text}
                        </span>
                      </label>
                    );
                  })}
                </div>
              )}

              {currentQuestion.question_type === "short_text" && (
                <div>
                  <label className="block text-xs font-semibold uppercase tracking-wider text-slate-500">
                    Your Answer
                  </label>
                  <input
                    type="text"
                    value={currentAnswer.text_answer}
                    onChange={(e) =>
                      updateAnswer(currentQuestion.id, (prev) => ({
                        ...prev,
                        text_answer: e.target.value,
                      }))
                    }
                    placeholder="Type a concise technical answer..."
                    className="mt-2 block w-full rounded-xl border border-slate-300 bg-white px-4 py-3 text-sm text-slate-900 shadow-sm focus:border-oxford-600 focus:outline-none focus:ring-2 focus:ring-oxford-100"
                  />
                </div>
              )}

              {currentQuestion.question_type === "descriptive_text" && (
                <div>
                  <div className="flex items-center justify-between">
                    <label className="block text-xs font-semibold uppercase tracking-wider text-slate-500">
                      Detailed Response
                    </label>
                    <span className="font-mono text-xs text-slate-400">
                      {
                        currentAnswer.text_answer
                          .trim()
                          .split(/\s+/)
                          .filter(Boolean).length
                      }{" "}
                      words
                    </span>
                  </div>
                  <textarea
                    rows={8}
                    value={currentAnswer.text_answer}
                    onChange={(e) =>
                      updateAnswer(currentQuestion.id, (prev) => ({
                        ...prev,
                        text_answer: e.target.value,
                      }))
                    }
                    placeholder="Explain your reasoning clearly and concisely..."
                    className="mt-2 block w-full rounded-xl border border-slate-300 bg-white px-4 py-3 text-sm text-slate-900 leading-relaxed shadow-sm focus:border-oxford-600 focus:outline-none focus:ring-2 focus:ring-oxford-100"
                  />
                </div>
              )}

              {currentQuestion.question_type === "code" && (
                <div>
                  <div className="flex items-center justify-between rounded-t-xl border border-b-0 border-slate-800 bg-slate-900 px-4 py-2 text-xs text-slate-300">
                    <span className="inline-flex items-center gap-1.5 font-mono">
                      <Code2 className="h-3.5 w-3.5 text-oxford-200" />
                      {currentQuestion.code_language || "python"}
                    </span>
                    <span className="text-[11px] text-slate-400">
                      Tab inserts 2 spaces
                    </span>
                  </div>
                  <textarea
                    rows={12}
                    spellCheck={false}
                    value={currentAnswer.text_answer}
                    onChange={(e) =>
                      updateAnswer(currentQuestion.id, (prev) => ({
                        ...prev,
                        text_answer: e.target.value,
                      }))
                    }
                    onKeyDown={(e) => {
                      if (e.key === "Tab") {
                        e.preventDefault();
                        const target = e.currentTarget;
                        const start = target.selectionStart;
                        const end = target.selectionEnd;
                        const nextVal =
                          currentAnswer.text_answer.substring(0, start) +
                          "  " +
                          currentAnswer.text_answer.substring(end);
                        updateAnswer(currentQuestion.id, (prev) => ({
                          ...prev,
                          text_answer: nextVal,
                        }));
                        requestAnimationFrame(() => {
                          target.selectionStart = target.selectionEnd = start + 2;
                        });
                      }
                    }}
                    placeholder="# Write your solution here..."
                    className="block w-full rounded-b-xl border border-slate-800 bg-slate-950 px-4 py-3 font-mono text-sm text-slate-100 leading-relaxed focus:border-oxford-500 focus:outline-none"
                  />
                </div>
              )}
            </div>

            {/* Prev / Next Footer */}
            <div className="mt-8 flex items-center justify-between border-t border-slate-100 pt-5">
              <button
                type="button"
                disabled={currentIdx === 0}
                onClick={() => setCurrentIdx((i) => Math.max(0, i - 1))}
                className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-4 py-2 text-sm font-medium text-slate-700 transition hover:bg-slate-50 disabled:opacity-40"
              >
                <ChevronLeft className="h-4 w-4" />
                Previous
              </button>

              <span className="font-mono text-xs text-slate-500">
                {currentIdx + 1} / {questions.length}
              </span>

              {currentIdx < questions.length - 1 ? (
                <button
                  type="button"
                  onClick={() =>
                    setCurrentIdx((i) => Math.min(questions.length - 1, i + 1))
                  }
                  className="inline-flex items-center gap-1.5 rounded-xl bg-slate-900 px-4 py-2 text-sm font-semibold text-white transition hover:bg-slate-800"
                >
                  Next
                  <ChevronRight className="h-4 w-4" />
                </button>
              ) : (
                <button
                  type="button"
                  onClick={() => setShowSubmitModal(true)}
                  className="inline-flex items-center gap-1.5 rounded-xl bg-oxford-800 px-4 py-2 text-sm font-semibold text-white transition hover:bg-oxford-700"
                >
                  Review & Submit
                  <Send className="h-3.5 w-3.5" />
                </button>
              )}
            </div>
          </div>
        </main>

        {/* Question Palette Sidebar */}
        <aside className="w-full lg:w-72 shrink-0 space-y-4">
          <div className="rounded-2xl border border-slate-200/90 bg-white p-5 shadow-sm">
            <h2 className="text-xs font-semibold uppercase tracking-wider text-slate-500">
              Question Palette
            </h2>

            <div className="mt-4 grid grid-cols-5 gap-2">
              {questions.map((q, idx) => {
                const answered = isQuestionAnswered(q);
                const marked = answers[q.id]?.marked_for_review;
                const isCurrent = idx === currentIdx;

                let style =
                  "border-slate-200 bg-white text-slate-700 hover:bg-slate-50";
                if (marked) {
                  style = "border-amber-400 bg-amber-50 text-amber-900";
                } else if (answered) {
                  style = "border-emerald-300 bg-emerald-50 text-emerald-800";
                }
                if (isCurrent) {
                  style = `${style} ring-2 ring-oxford-700 ring-offset-1 font-bold`;
                }

                return (
                  <button
                    key={q.id}
                    type="button"
                    onClick={() => setCurrentIdx(idx)}
                    className={`flex h-9 items-center justify-center rounded-lg border font-mono text-xs transition ${style}`}
                  >
                    {idx + 1}
                  </button>
                );
              })}
            </div>

            <div className="mt-5 space-y-2 border-t border-slate-100 pt-4 text-xs text-slate-600">
              <div className="flex items-center justify-between">
                <span className="inline-flex items-center gap-2">
                  <span className="h-2.5 w-2.5 rounded-sm bg-emerald-500" />
                  Answered
                </span>
                <span className="font-mono font-semibold">{answeredCount}</span>
              </div>
              <div className="flex items-center justify-between">
                <span className="inline-flex items-center gap-2">
                  <span className="h-2.5 w-2.5 rounded-sm bg-amber-400" />
                  Marked for Review
                </span>
                <span className="font-mono font-semibold">{reviewCount}</span>
              </div>
              <div className="flex items-center justify-between">
                <span className="inline-flex items-center gap-2">
                  <span className="h-2.5 w-2.5 rounded-sm border border-slate-300 bg-white" />
                  Unanswered
                </span>
                <span className="font-mono font-semibold">{unansweredCount}</span>
              </div>
            </div>

            {tabSwitchCount > 0 && (
              <div className="mt-4 rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-xs text-amber-800">
                Tab switches logged:{" "}
                <strong className="font-mono">{tabSwitchCount}</strong>
              </div>
            )}
          </div>
        </aside>
      </div>

      {/* Submit Confirmation Modal */}
      {showSubmitModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4 backdrop-blur-sm">
          <div className="w-full max-w-md rounded-2xl border border-slate-200 bg-white p-6 shadow-xl">
            <div className="flex items-start justify-between">
              <h2 className="font-serif text-2xl font-medium text-slate-900">
                Submit Assessment?
              </h2>
              <button
                type="button"
                onClick={() => setShowSubmitModal(false)}
                className="rounded-lg p-1 text-slate-400 hover:bg-slate-100 hover:text-slate-600"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <p className="mt-2 text-sm text-slate-600">
              Once submitted, you cannot modify your answers or restart this
              assessment.
            </p>

            <div className="mt-5 grid grid-cols-3 gap-3 text-center">
              <div className="rounded-xl bg-emerald-50 p-3">
                <p className="font-mono text-xl font-semibold text-emerald-800">
                  {answeredCount}
                </p>
                <p className="text-[11px] font-medium text-emerald-700">
                  Answered
                </p>
              </div>
              <div className="rounded-xl bg-amber-50 p-3">
                <p className="font-mono text-xl font-semibold text-amber-800">
                  {reviewCount}
                </p>
                <p className="text-[11px] font-medium text-amber-700">
                  For Review
                </p>
              </div>
              <div className="rounded-xl bg-slate-100 p-3">
                <p className="font-mono text-xl font-semibold text-slate-800">
                  {unansweredCount}
                </p>
                <p className="text-[11px] font-medium text-slate-600">
                  Unanswered
                </p>
              </div>
            </div>

            <div className="mt-6 flex items-center justify-end gap-3">
              <button
                type="button"
                disabled={submitting}
                onClick={() => setShowSubmitModal(false)}
                className="rounded-xl border border-slate-200 px-4 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50"
              >
                Continue Editing
              </button>
              <button
                type="button"
                disabled={submitting}
                onClick={() => handleSubmit(false)}
                className="inline-flex items-center gap-2 rounded-xl bg-oxford-800 px-5 py-2 text-sm font-semibold text-white hover:bg-oxford-700 disabled:opacity-60"
              >
                {submitting ? (
                  <>
                    <Loader2 className="h-4 w-4 animate-spin" />
                    Grading & Submitting...
                  </>
                ) : (
                  <>
                    <CheckCircle2 className="h-4 w-4" />
                    Confirm Submit
                  </>
                )}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
