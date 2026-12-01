import { NextResponse } from "next/server";
import { requireApiAdmin } from "@/lib/auth";
import { createAdminClient } from "@/lib/supabase/admin";
import { escapeCsvCell } from "@/lib/utils";
import type { Attempt, Profile } from "@/types/database";

export async function GET(
  _request: Request,
  context: { params: Promise<{ quizId: string }> }
) {
  const { errorResponse } = await requireApiAdmin();
  if (errorResponse) return errorResponse;

  const { quizId } = await context.params;
  const admin = createAdminClient();

  const { data: quiz } = await admin
    .from("quizzes")
    .select("id, title, total_marks")
    .eq("id", quizId)
    .maybeSingle();

  if (!quiz) {
    return NextResponse.json({ error: "Quiz not found" }, { status: 404 });
  }

  const { data: attempts } = await admin
    .from("attempts")
    .select("*")
    .eq("quiz_id", quizId)
    .order("total_score", { ascending: false });

  const typedAttempts = (attempts ?? []) as Attempt[];
  const studentIds = Array.from(new Set(typedAttempts.map((a) => a.student_id)));
  const { data: profiles } =
    studentIds.length > 0
      ? await admin.from("profiles").select("*").in("id", studentIds)
      : { data: [] };

  const profileMap = new Map<string, Profile>();
  for (const p of (profiles ?? []) as Profile[]) {
    profileMap.set(p.id, p);
  }

  const headers = [
    "Rank",
    "Student ID",
    "Full Name",
    "Email",
    "Status",
    "Score",
    "Max Score",
    "Percentage (%)",
    "Tab Switches",
    "Needs Manual Review",
    "Started At (UTC)",
    "Submitted At (UTC)",
    "Duration (Seconds)",
  ];

  const rows = typedAttempts.map((att, idx) => {
    const p = profileMap.get(att.student_id);
    const maxScore = Number(att.max_score || quiz.total_marks || 0);
    const pct =
      maxScore > 0 ? ((Number(att.total_score) / maxScore) * 100).toFixed(2) : "0.00";
    const dur = att.submitted_at
      ? Math.max(
          0,
          Math.round(
            (new Date(att.submitted_at).getTime() -
              new Date(att.started_at).getTime()) /
              1000
          )
        )
      : "";

    return [
      idx + 1,
      p?.student_id ?? "",
      p?.full_name ?? "",
      p?.email ?? "",
      att.status,
      att.total_score,
      maxScore,
      pct,
      att.tab_switch_count,
      att.needs_manual_review ? "Yes" : "No",
      att.started_at,
      att.submitted_at ?? "",
      dur,
    ]
      .map(escapeCsvCell)
      .join(",");
  });

  const csv = [headers.map(escapeCsvCell).join(","), ...rows].join("\n");
  const slug = quiz.title
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-|-$/g, "");

  return new NextResponse(csv, {
    status: 200,
    headers: {
      "Content-Type": "text/csv; charset=utf-8",
      "Content-Disposition": `attachment; filename="rasor-results-${slug || quizId}.csv"`,
    },
  });
}
