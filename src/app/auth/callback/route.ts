import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { isAllowedEmail } from "@/lib/domain";

export async function GET(request: Request) {
  const { searchParams, origin } = new URL(request.url);
  const code = searchParams.get("code");
  const next = searchParams.get("next") ?? "/dashboard";

  if (code) {
    const supabase = await createClient();
    const { error } = await supabase.auth.exchangeCodeForSession(code);
    if (!error) {
      const {
        data: { user },
      } = await supabase.auth.getUser();

      if (user) {
        // Server-side domain enforcement
        if (!isAllowedEmail(user.email)) {
          await supabase.auth.signOut();
          try {
            const admin = createAdminClient();
            await admin.auth.admin.deleteUser(user.id);
          } catch {
            // Best-effort cleanup of rejected auth record
          }
          return NextResponse.redirect(
            `${origin}/login?error=domain_not_allowed`
          );
        }

        const { data: profile } = await supabase
          .from("profiles")
          .select("role, profile_completed")
          .eq("id", user.id)
          .maybeSingle();

        const safeNext =
          next.startsWith("/") && !next.startsWith("//") ? next : "/dashboard";

        if (profile?.role === "admin") {
          const target = safeNext.startsWith("/admin") ? safeNext : "/admin";
          return NextResponse.redirect(`${origin}${target}`);
        }
        if (!profile?.profile_completed) {
          return NextResponse.redirect(`${origin}/onboarding`);
        }
        return NextResponse.redirect(`${origin}${safeNext}`);
      }
    }
  }

  return NextResponse.redirect(`${origin}/login?error=auth_callback_failed`);
}
