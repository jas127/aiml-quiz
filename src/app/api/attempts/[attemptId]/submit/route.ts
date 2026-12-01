import { NextResponse } from "next/server";
import { requireApiUser } from "@/lib/auth";
import { createAdminClient } from "@/lib/supabase/admin";
import { gradeAttemptServerSide } from "@/lib/grading";

export async function POST(
  request: Request,
  context: { params: Promise<{ attemptId: string }> }
) {
  const { session, errorResponse } = await requireApiUser();
  if (errorResponse || !session) return errorResponse;

  const { attemptId } = await context.params;
  let isAuto = false;
  try {
    const body = await request.json();
    isAuto = Boolean(body?.auto);
  } catch {
    // Empty body is fine
  }

  const admin = createAdminClient();
  const { data: attempt } = await admin
    .from("attempts")
    .select("*")
    .eq("id", attemptId)
    .maybeSingle();

  if (!attempt) {
    return NextResponse.json({ error: "Attempt not found" }, { status: 404 });
  }

  if (attempt.student_id !== session.userId && session.profile.role !== "admin") {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  }

  // Idempotent return if already graded
  if (attempt.status === "graded") {
    return NextResponse.json({ attempt });
  }

  const serverNowIso = new Date().toISOString();

  if (attempt.status === "in_progress") {
    const effectiveStatus = isAuto ? "auto_submitted" : "submitted";
    await admin
      .from("attempts")
      .update({
        status: effectiveStatus,
        submitted_at: serverNowIso,
      })
      .eq("id", attemptId);

    if (isAuto) {
      await admin.from("attempt_events").insert({
        attempt_id: attemptId,
        student_id: attempt.student_id,
        event_type: "auto_submit",
        metadata: { triggered_at: serverNowIso },
      });
    }
  }

  const summary = await gradeAttemptServerSide(attemptId);

  const { data: gradedAttempt } = await admin
    .from("attempts")
    .select("*")
    .eq("id", attemptId)
    .single();

  return NextResponse.json({
    attempt: gradedAttempt,
    summary,
  });
}
