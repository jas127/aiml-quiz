import { clsx, type ClassValue } from "clsx";
import { twMerge } from "tailwind-merge";

export function cn(...inputs: ClassValue[]) {
  return twMerge(clsx(inputs));
}

export function formatDateTime(iso: string | Date): string {
  const date = typeof iso === "string" ? new Date(iso) : iso;
  return new Intl.DateTimeFormat("en-IN", {
    dateStyle: "medium",
    timeStyle: "short",
  }).format(date);
}

export function formatDuration(seconds: number): string {
  const clamped = Math.max(0, Math.floor(seconds));
  const hrs = Math.floor(clamped / 3600);
  const mins = Math.floor((clamped % 3600) / 60);
  const secs = clamped % 60;
  if (hrs > 0) {
    return `${String(hrs).padStart(2, "0")}:${String(mins).padStart(2, "0")}:${String(secs).padStart(2, "0")}`;
  }
  return `${String(mins).padStart(2, "0")}:${String(secs).padStart(2, "0")}`;
}

export function formatScore(value: number | null | undefined): string {
  if (value === null || value === undefined || Number.isNaN(Number(value))) {
    return "0";
  }
  const num = Number(value);
  return Number.isInteger(num) ? String(num) : num.toFixed(2).replace(/\.?0+$/, "");
}

export function fisherYatesShuffle<T>(items: T[]): T[] {
  const arr = [...items];
  for (let i = arr.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [arr[i], arr[j]] = [arr[j], arr[i]];
  }
  return arr;
}

export function toLocalDateTimeInputValue(iso?: string): string {
  const d = iso ? new Date(iso) : new Date();
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

export function escapeCsvCell(value: unknown): string {
  if (value === null || value === undefined) return "";
  const str = String(value);
  if (/[",\n\r]/.test(str)) {
    return `"${str.replace(/"/g, '""')}"`;
  }
  return str;
}

export const QUESTION_TYPE_LABELS: Record<string, string> = {
  single_choice: "Single-Choice MCQ",
  multiple_select: "Multiple-Select MCQ",
  short_text: "Short Answer",
  descriptive_text: "Descriptive Answer",
  code: "Code / Technical",
};

/**
 * Determines whether a student is allowed to view detailed results for a quiz
 * at the given server timestamp.
 * - If `results_release_at` is set, results unlock at that exact server time.
 * - Otherwise, falls back to `show_results_immediately`.
 */
export function isResultsReleasedForStudent(
  quiz: {
    show_results_immediately?: boolean | null;
    results_release_at?: string | null;
  },
  nowMs: number = Date.now()
): boolean {
  if (quiz.results_release_at) {
    const releaseMs = new Date(quiz.results_release_at).getTime();
    if (!Number.isNaN(releaseMs)) {
      return nowMs >= releaseMs;
    }
  }
  return Boolean(quiz.show_results_immediately);
}
