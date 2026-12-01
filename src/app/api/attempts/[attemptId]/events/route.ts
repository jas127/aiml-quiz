import { NextResponse } from "next/server";
import { z } from "zod";
import { requireApiUser } from "@/lib/auth";
import { createAdminClient } from "@/lib/supabase/admin";

const eventSchema = z.object({
  event_type: z.enum([
    "tab_switch",
    "window_blur",
    "copy_attempt",
    "paste_attempt",
    "context_menu",
    "shortcut_blocked",
    "reconnect",
  ]),
  metadata: z.record(z.unknown()).optional(),
});

export async function POST(
  request: Request,
  context: { params: Promise<{ attemptId: string }> }
) {
  const { session, errorResponse } = await requireApiUser();
  if (errorResponse || !session) return errorResponse;

  const { attemptId } = await context.params;
  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "Invalid JSON" }, { status: 400 });
  }

  const parsed = eventSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json({ error: "Invalid event" }, { status: 400 });
  }

  const admin = createAdminClient();
  const { data: attempt } = await admin
    .from("attempts")
    .select("id, student_id, status, tab_switch_count")
    .eq("id", attemptId)
    .maybeSingle();

  if (!attempt || attempt.student_id !== session.userId) {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  }

  if (attempt.status !== "in_progress") {
    return NextResponse.json({ recorded: false });
  }

  await admin.from("attempt_events").insert({
    attempt_id: attemptId,
    student_id: session.userId,
    event_type: parsed.data.event_type,
    metadata: parsed.data.metadata ?? {},
  });

  let tabSwitchCount = attempt.tab_switch_count;
  if (parsed.data.event_type === "tab_switch") {
    tabSwitchCount = Number(attempt.tab_switch_count ?? 0) + 1;
    await admin
      .from("attempts")
      .update({ tab_switch_count: tabSwitchCount })
      .eq("id", attemptId);
  }

  return NextResponse.json({
    recorded: true,
    tab_switch_count: tabSwitchCount,
  });
}
