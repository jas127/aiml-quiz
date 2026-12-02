import { redirect } from "next/navigation";
import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { isAllowedEmail } from "@/lib/domain";
import type { Profile } from "@/types/database";

export async function getCurrentSession(): Promise<{
  userId: string;
  email: string;
  profile: Profile;
} | null> {
  if (
    !process.env.NEXT_PUBLIC_SUPABASE_URL ||
    !process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY
  ) {
    return null;
  }

  const supabase = await createClient();
  const {
    data: { user },
    error: authError,
  } = await supabase.auth.getUser();

  if (authError || !user || !isAllowedEmail(user.email)) {
    return null;
  }

  const { data: profile } = await supabase
    .from("profiles")
    .select("*")
    .eq("id", user.id)
    .maybeSingle();

  if (profile) {
    return {
      userId: user.id,
      email: user.email ?? profile.email,
      profile: profile as Profile,
    };
  }

  // Fallback: if user signed up before trigger was installed, bootstrap profile server-side
  const admin = createAdminClient();
  const normalizedEmail = (user.email ?? "").trim().toLowerCase();
  const { data: allowRow } = await admin
    .from("admin_allowlist")
    .select("email")
    .eq("email", normalizedEmail)
    .maybeSingle();

  const isAdmin = Boolean(allowRow);
  const fullName =
    (user.user_metadata?.full_name as string | undefined) ??
    (user.user_metadata?.name as string | undefined) ??
    null;
  const avatarUrl =
    (user.user_metadata?.avatar_url as string | undefined) ??
    (user.user_metadata?.picture as string | undefined) ??
    null;

  const { data: created, error: createError } = await admin
    .from("profiles")
    .upsert(
      {
        id: user.id,
        email: normalizedEmail,
        full_name: fullName,
        avatar_url: avatarUrl,
        role: isAdmin ? "admin" : "student",
        profile_completed: isAdmin,
      },
      { onConflict: "id" }
    )
    .select("*")
    .single();

  if (createError || !created) {
    return null;
  }

  return {
    userId: user.id,
    email: normalizedEmail,
    profile: created as Profile,
  };
}

export async function requirePageUser() {
  const session = await getCurrentSession();
  if (!session) {
    redirect("/login");
  }
  return session;
}

export async function requireStudentOrAdminPage() {
  const session = await requirePageUser();
  if (session.profile.role === "student" && !session.profile.profile_completed) {
    redirect("/onboarding");
  }
  return session;
}

export async function requireAdminPage() {
  const session = await requirePageUser();
  if (session.profile.role !== "admin") {
    redirect("/dashboard");
  }
  return session;
}

export async function requireApiUser() {
  const session = await getCurrentSession();
  if (!session) {
    return {
      session: null,
      errorResponse: NextResponse.json(
        { error: "Authentication required" },
        { status: 401 }
      ),
    };
  }
  return { session, errorResponse: null };
}

export async function requireApiAdmin() {
  const { session, errorResponse } = await requireApiUser();
  if (errorResponse || !session) {
    return { session: null, errorResponse: errorResponse! };
  }
  if (session.profile.role !== "admin") {
    return {
      session: null,
      errorResponse: NextResponse.json(
        { error: "Admin access required" },
        { status: 403 }
      ),
    };
  }
  return { session, errorResponse: null };
}
