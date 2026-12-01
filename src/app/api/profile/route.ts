import { NextResponse } from "next/server";
import { z } from "zod";
import { requireApiUser } from "@/lib/auth";
import { createAdminClient } from "@/lib/supabase/admin";

const profileSchema = z.object({
  full_name: z
    .string()
    .trim()
    .min(2, "Full name must be at least 2 characters")
    .max(120, "Full name is too long"),
  student_id: z
    .string()
    .trim()
    .min(3, "Student ID must be at least 3 characters")
    .max(40, "Student ID must be at most 40 characters")
    .regex(
      /^[A-Za-z0-9\-_/.]+$/,
      "Student ID may only contain letters, numbers, hyphens, underscores, slashes, or dots"
    ),
});

export async function GET() {
  const { session, errorResponse } = await requireApiUser();
  if (errorResponse || !session) return errorResponse;
  return NextResponse.json({ profile: session.profile });
}

export async function PATCH(request: Request) {
  const { session, errorResponse } = await requireApiUser();
  if (errorResponse || !session) return errorResponse;

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "Invalid JSON payload" }, { status: 400 });
  }

  const parsed = profileSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: parsed.error.issues[0]?.message ?? "Invalid profile data" },
      { status: 400 }
    );
  }

  const normalizedStudentId = parsed.data.student_id.trim().toUpperCase();
  const admin = createAdminClient();

  // Check if another user already claimed this student ID
  const { data: existing } = await admin
    .from("profiles")
    .select("id")
    .ilike("student_id", normalizedStudentId)
    .neq("id", session.userId)
    .maybeSingle();

  if (existing) {
    return NextResponse.json(
      {
        error:
          "This Student ID is already registered to another account. Please verify your ID or contact a RaSoR coordinator.",
      },
      { status: 409 }
    );
  }

  // Never allow role changes via this endpoint
  const { data: updated, error } = await admin
    .from("profiles")
    .update({
      full_name: parsed.data.full_name.trim(),
      student_id: normalizedStudentId,
      profile_completed: true,
    })
    .eq("id", session.userId)
    .select("*")
    .single();

  if (error) {
    if (error.code === "23505") {
      return NextResponse.json(
        { error: "This Student ID is already registered." },
        { status: 409 }
      );
    }
    return NextResponse.json(
      { error: "Failed to save profile" },
      { status: 500 }
    );
  }

  return NextResponse.json({ profile: updated });
}
