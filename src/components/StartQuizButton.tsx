"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { Play, AlertCircle, Loader2 } from "lucide-react";

interface StartQuizButtonProps {
  quizId: string;
  hasInProgressAttempt: boolean;
  existingAttemptId?: string;
}

export function StartQuizButton({
  quizId,
  hasInProgressAttempt,
  existingAttemptId,
}: StartQuizButtonProps) {
  const router = useRouter();
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function handleStart() {
    if (hasInProgressAttempt && existingAttemptId) {
      router.push(`/quiz/${quizId}/attempt/${existingAttemptId}`);
      return;
    }

    setLoading(true);
    setError(null);
    try {
      const res = await fetch(`/api/quizzes/${quizId}/start`, {
        method: "POST",
      });
      const data = await res.json();

      if (!res.ok) {
        setError(data.error || "Unable to start assessment.");
        setLoading(false);
        return;
      }

      const attemptId = data.attempt?.id;
      if (!attemptId) {
        setError("Server did not return an attempt ID.");
        setLoading(false);
        return;
      }

      if (data.already_submitted || data.expired) {
        router.push(`/quiz/${quizId}/result/${attemptId}`);
      } else {
        router.push(`/quiz/${quizId}/attempt/${attemptId}`);
      }
    } catch {
      setError("Network error while starting assessment. Please try again.");
      setLoading(false);
    }
  }

  return (
    <div className="space-y-3">
      {error && (
        <div className="flex items-start gap-2 rounded-lg border border-red-200 bg-red-50 px-3.5 py-3 text-sm text-red-800">
          <AlertCircle className="h-4 w-4 shrink-0 mt-0.5" />
          <span>{error}</span>
        </div>
      )}

      <button
        type="button"
        onClick={handleStart}
        disabled={loading}
        className="inline-flex w-full sm:w-auto items-center justify-center gap-2 rounded-xl bg-oxford-800 px-6 py-3 text-sm font-semibold text-white shadow-sm transition hover:bg-oxford-700 disabled:opacity-60"
      >
        {loading ? (
          <>
            <Loader2 className="h-4 w-4 animate-spin" />
            Initializing server timer...
          </>
        ) : (
          <>
            <Play className="h-4 w-4" />
            {hasInProgressAttempt ? "Resume Attempt" : "Begin Assessment"}
          </>
        )}
      </button>
    </div>
  );
}
