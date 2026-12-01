import Link from "next/link";
import { ShieldCheck, BookOpen, LogOut, LayoutDashboard } from "lucide-react";
import type { Profile } from "@/types/database";

interface NavbarProps {
  profile: Profile;
  activePath?: "dashboard" | "admin";
}

export function Navbar({ profile, activePath }: NavbarProps) {
  const isAdmin = profile.role === "admin";

  return (
    <header className="sticky top-0 z-30 border-b border-slate-200/80 bg-white/90 backdrop-blur-md">
      <div className="mx-auto flex h-16 max-w-6xl items-center justify-between px-4 sm:px-6">
        <div className="flex items-center gap-6">
          <Link
            href={isAdmin ? "/admin" : "/dashboard"}
            className="flex items-center gap-2.5 group"
          >
            <div className="flex h-9 w-9 items-center justify-center rounded-lg bg-oxford-800 text-white font-serif text-lg font-semibold tracking-tight shadow-sm">
              R
            </div>
            <div className="leading-tight">
              <span className="block text-sm font-semibold tracking-tight text-slate-900">
                RaSoR AI/ML
              </span>
              <span className="block text-[11px] font-medium uppercase tracking-wider text-slate-500">
                Assessment Portal
              </span>
            </div>
          </Link>

          <nav className="hidden sm:flex items-center gap-1">
            <Link
              href="/dashboard"
              className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-sm font-medium transition-colors ${
                activePath === "dashboard"
                  ? "bg-slate-100 text-slate-900"
                  : "text-slate-600 hover:bg-slate-50 hover:text-slate-900"
              }`}
            >
              <BookOpen className="h-4 w-4" />
              Assessments
            </Link>
            {isAdmin && (
              <Link
                href="/admin"
                className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-sm font-medium transition-colors ${
                  activePath === "admin"
                    ? "bg-oxford-50 text-oxford-800"
                    : "text-slate-600 hover:bg-slate-50 hover:text-slate-900"
                }`}
              >
                <LayoutDashboard className="h-4 w-4" />
                Admin Console
              </Link>
            )}
          </nav>
        </div>

        <div className="flex items-center gap-3">
          <div className="hidden md:flex flex-col items-end leading-tight">
            <span className="text-sm font-medium text-slate-900">
              {profile.full_name || profile.email}
            </span>
            <div className="flex items-center gap-1.5">
              {isAdmin ? (
                <span className="inline-flex items-center gap-1 rounded bg-oxford-50 px-1.5 py-0.5 text-[11px] font-semibold text-oxford-700">
                  <ShieldCheck className="h-3 w-3" />
                  Admin
                </span>
              ) : (
                <span className="font-mono text-xs text-slate-500">
                  {profile.student_id || "ID Pending"}
                </span>
              )}
            </div>
          </div>

          <form action="/auth/signout" method="post">
            <button
              type="submit"
              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 transition-colors hover:bg-slate-50 hover:text-slate-900"
              title="Sign out"
            >
              <LogOut className="h-3.5 w-3.5" />
              <span className="hidden sm:inline">Sign out</span>
            </button>
          </form>
        </div>
      </div>
    </header>
  );
}
