"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { CheckCircle2, Loader2, ShieldCheck } from "lucide-react";
import { formatScore } from "@/lib/utils";

interface InlineGradeEditorProps {
  answerId: string;
  initialMarks: number;
  maxMarks: number;
  initialFeedback: string;
  needsReview: boolean;
}

export function InlineGradeEditor({
  answerId,
  initialMarks,
  maxMarks,
  initialFeedback,
  needsReview,
}: InlineGradeEditorProps) {
  const router = useRouter();
  const [marks, setMarks] = useState(String(initialMarks));
  const [feedback, setFeedback] = useState(initialFeedback);
  const [saving, setSaving] = useState(false);
  const [statusMsg, setStatusMsg] = useState<string | null>(null);

  async function save(targetMarks?: number) {
    setSaving(true);
    setStatusMsg(null);
    const value = targetMarks !== undefined ? targetMarks : Number(marks);
    if (targetMarks !== undefined) {
      setMarks(String(targetMarks));
    }

    try {
      const res = await fetch(`/api/admin/review/${answerId}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          awarded_marks: value,
          manual_feedback: feedback,
        }),
      });
      const json = await res.json().catch(() => ({}));
      if (!res.ok) {
        setStatusMsg(json.error || "Failed to save grade.");
        return;
      }
      setStatusMsg(
        `Saved (${formatScore(value)} / ${formatScore(maxMarks)}). Total updated.`
      );
      router.refresh();
    } catch {
      setStatusMsg("Network error while saving.");
    } finally {
      setSaving(false);
    }
  }

  return (
    <div
      className={`mt-4 rounded-xl border p-3.5 ${
        needsReview
          ? "border-amber-300 bg-amber-50/60"
          : "border-slate-200 bg-slate-50/70"
      }`}
    >
      <div className="flex flex-wrap items-center justify-between gap-2 mb-2.5">
        <span className="inline-flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wider text-oxford-800">
          <ShieldCheck className="h-3.5 w-3.5" />
          Admin Manual Grade Override
        </span>
        <div className="flex items-center gap-1.5">
          <button
            type="button"
            disabled={saving}
            onClick={() => save(maxMarks)}
            className="rounded-lg border border-emerald-200 bg-emerald-50 px-2.5 py-1 text-[11px] font-semibold text-emerald-800 hover:bg-emerald-100 disabled:opacity-50"
          >
            Give Full ({formatScore(maxMarks)})
          </button>
          <button
            type="button"
            disabled={saving}
            onClick={() => save(0)}
            className="rounded-lg border border-slate-200 bg-white px-2.5 py-1 text-[11px] font-semibold text-slate-700 hover:bg-slate-100 disabled:opacity-50"
          >
            Give 0
          </button>
        </div>
      </div>

      <div className="flex flex-col gap-2.5 sm:flex-row sm:items-end">
        <div className="w-28">
          <label className="block text-[11px] font-medium text-slate-600">
            Marks (/{formatScore(maxMarks)})
          </label>
          <input
            type="number"
            step="0.25"
            min={-100}
            max={maxMarks}
            value={marks}
            onChange={(e) => setMarks(e.target.value)}
            className="mt-1 block w-full rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 font-mono text-sm text-slate-900"
          />
        </div>

        <div className="flex-1">
          <label className="block text-[11px] font-medium text-slate-600">
            Instructor Feedback (Optional)
          </label>
          <input
            type="text"
            value={feedback}
            onChange={(e) => setFeedback(e.target.value)}
            placeholder="Optional note visible to student..."
            className="mt-1 block w-full rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-sm text-slate-900"
          />
        </div>

        <button
          type="button"
          disabled={saving}
          onClick={() => save()}
          className="inline-flex items-center justify-center gap-1.5 rounded-xl bg-oxford-800 px-4 py-2 text-xs font-semibold text-white hover:bg-oxford-700 disabled:opacity-60"
        >
          {saving ? (
            <>
              <Loader2 className="h-3.5 w-3.5 animate-spin" />
              Saving...
            </>
          ) : (
            <>
              <CheckCircle2 className="h-3.5 w-3.5" />
              Save Grade
            </>
          )}
        </button>
      </div>

      {statusMsg && (
        <p className="mt-2 text-xs font-medium text-emerald-700">{statusMsg}</p>
      )}
    </div>
  );
}
