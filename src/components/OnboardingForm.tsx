"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { AlertCircle, CheckCircle2, UserCheck } from "lucide-react";

interface OnboardingFormProps {
  initialName: string;
  initialStudentId: string;
  email: string;
}

export function OnboardingForm({
  initialName,
  initialStudentId,
  email,
}: OnboardingFormProps) {
  const router = useRouter();
  const [fullName, setFullName] = useState(initialName);
  const [studentId, setStudentId] = useState(initialStudentId);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setSubmitting(true);
    setError(null);

    try {
      const res = await fetch("/api/profile", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          full_name: fullName.trim(),
          student_id: studentId.trim(),
        }),
      });

      const data = await res.json();
      if (!res.ok) {
        setError(data.error || "Could not save profile.");
        setSubmitting(false);
        return;
      }

      router.push("/dashboard");
      router.refresh();
    } catch {
      setError("Network error while saving your profile.");
      setSubmitting(false);
    }
  }

  return (
    <form onSubmit={handleSubmit} className="mt-6 space-y-5">
      <div>
        <label className="block text-xs font-semibold uppercase tracking-wider text-slate-500">
          Google Account
        </label>
        <input
          type="email"
          value={email}
          disabled
          className="mt-1.5 block w-full rounded-lg border border-slate-200 bg-slate-50 px-3.5 py-2.5 text-sm text-slate-600"
        />
      </div>

      <div>
        <label
          htmlFor="full_name"
          className="block text-xs font-semibold uppercase tracking-wider text-slate-700"
        >
          Full Name
        </label>
        <input
          id="full_name"
          type="text"
          required
          minLength={2}
          maxLength={120}
          placeholder="e.g. Aanya Sharma"
          value={fullName}
          onChange={(e) => setFullName(e.target.value)}
          className="mt-1.5 block w-full rounded-lg border border-slate-300 bg-white px-3.5 py-2.5 text-sm text-slate-900 shadow-sm focus:border-oxford-600 focus:outline-none focus:ring-2 focus:ring-oxford-100"
        />
      </div>

      <div>
        <label
          htmlFor="student_id"
          className="block text-xs font-semibold uppercase tracking-wider text-slate-700"
        >
          Unique Student ID / Roll Number
        </label>
        <input
          id="student_id"
          type="text"
          required
          minLength={3}
          maxLength={40}
          placeholder="e.g. 24F1001234 or RASOR-2026-042"
          value={studentId}
          onChange={(e) => setStudentId(e.target.value.toUpperCase())}
          className="mt-1.5 block w-full rounded-lg border border-slate-300 bg-white px-3.5 py-2.5 font-mono text-sm text-slate-900 shadow-sm focus:border-oxford-600 focus:outline-none focus:ring-2 focus:ring-oxford-100"
        />
        <p className="mt-1.5 text-xs text-slate-500">
          Must be unique across the cohort. Used on leaderboards and instructor
          CSV exports.
        </p>
      </div>

      {error && (
        <div className="flex items-start gap-2 rounded-lg border border-red-200 bg-red-50 px-3.5 py-3 text-sm text-red-800">
          <AlertCircle className="h-4 w-4 shrink-0 mt-0.5" />
          <span>{error}</span>
        </div>
      )}

      <button
        type="submit"
        disabled={submitting}
        className="flex w-full items-center justify-center gap-2 rounded-xl bg-oxford-800 px-4 py-3 text-sm font-semibold text-white shadow-sm transition hover:bg-oxford-700 disabled:opacity-60"
      >
        {submitting ? (
          "Saving profile..."
        ) : (
          <>
            <CheckCircle2 className="h-4 w-4" />
            Complete Registration
          </>
        )}
      </button>

      <div className="flex items-center gap-2 pt-1 text-xs text-slate-500">
        <UserCheck className="h-3.5 w-3.5 shrink-0" />
        <span>Your identity will be linked to all future quiz attempts.</span>
      </div>
    </form>
  );
}
