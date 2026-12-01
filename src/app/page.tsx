import { redirect } from "next/navigation";
import Link from "next/link";
import { ArrowRight, Clock, ShieldCheck, Sparkles, BarChart3 } from "lucide-react";
import { getCurrentSession } from "@/lib/auth";

export default async function HomePage() {
  const session = await getCurrentSession();

  if (session) {
    if (session.profile.role === "admin") {
      redirect("/admin");
    }
    if (!session.profile.profile_completed) {
      redirect("/onboarding");
    }
    redirect("/dashboard");
  }

  return (
    <div className="min-h-screen flex flex-col bg-canvas">
      <header className="border-b border-slate-200/80 bg-white/80 backdrop-blur-md">
        <div className="mx-auto flex h-16 max-w-6xl items-center justify-between px-4 sm:px-6">
          <div className="flex items-center gap-2.5">
            <div className="flex h-9 w-9 items-center justify-center rounded-lg bg-oxford-800 text-white font-serif text-lg font-semibold">
              R
            </div>
            <div className="leading-tight">
              <span className="block text-sm font-semibold text-slate-900">
                RaSoR AI/ML
              </span>
              <span className="block text-[11px] uppercase tracking-wider text-slate-500">
                Cohort Assessment Platform
              </span>
            </div>
          </div>

          <Link
            href="/login"
            className="inline-flex items-center gap-2 rounded-lg bg-oxford-800 px-4 py-2 text-sm font-medium text-white shadow-sm transition hover:bg-oxford-700"
          >
            Sign in with Google
            <ArrowRight className="h-4 w-4" />
          </Link>
        </div>
      </header>

      <main className="flex-1 flex items-center">
        <div className="mx-auto max-w-6xl px-4 py-16 sm:px-6 lg:py-24">
          <div className="max-w-3xl">
            <p className="inline-flex items-center gap-2 rounded-full border border-slate-200 bg-white px-3 py-1 text-xs font-medium text-slate-600 shadow-sm">
              <span className="h-1.5 w-1.5 rounded-full bg-oxford-700" />
              RaSoR AI/ML Club &middot; Official Evaluation Portal
            </p>
            <h1 className="mt-6 font-serif text-4xl font-medium tracking-tight text-slate-900 sm:text-5xl lg:text-6xl leading-[1.1]">
              Rigorous assessments for the next generation of ML engineers.
            </h1>
            <p className="mt-6 text-lg text-slate-600 leading-relaxed max-w-2xl">
              Timed cohort examinations with server-authoritative deadlines,
              deterministic objective grading, rubric-grounded AI evaluation for
              technical and code responses, and transparent instructor review.
            </p>

            <div className="mt-8 flex flex-wrap items-center gap-4">
              <Link
                href="/login"
                className="inline-flex items-center gap-2 rounded-lg bg-oxford-800 px-6 py-3 text-sm font-semibold text-white shadow-sm transition hover:bg-oxford-700"
              >
                Enter Assessment Portal
                <ArrowRight className="h-4 w-4" />
              </Link>
            </div>
          </div>

          <div className="mt-16 grid gap-6 sm:grid-cols-2 lg:grid-cols-4">
            <div className="rounded-xl border border-slate-200/80 bg-white p-6 shadow-sm">
              <Clock className="h-5 w-5 text-oxford-700" />
              <h3 className="mt-4 text-sm font-semibold text-slate-900">
                Server-Timed Attempts
              </h3>
              <p className="mt-1.5 text-sm text-slate-600 leading-relaxed">
                Authoritative deadlines enforced on the server with continuous
                autosave, refresh recovery, and automatic submission.
              </p>
            </div>

            <div className="rounded-xl border border-slate-200/80 bg-white p-6 shadow-sm">
              <Sparkles className="h-5 w-5 text-oxford-700" />
              <h3 className="mt-4 text-sm font-semibold text-slate-900">
                Hybrid AI & Rubric Grading
              </h3>
              <p className="mt-1.5 text-sm text-slate-600 leading-relaxed">
                Exact scoring for MCQs paired with semantic evaluation,
                confidence thresholds, and manual review for open-ended & code
                answers.
              </p>
            </div>

            <div className="rounded-xl border border-slate-200/80 bg-white p-6 shadow-sm">
              <ShieldCheck className="h-5 w-5 text-oxford-700" />
              <h3 className="mt-4 text-sm font-semibold text-slate-900">
                Row-Level Security
              </h3>
              <p className="mt-1.5 text-sm text-slate-600 leading-relaxed">
                Answer keys and rubrics remain strictly server-side. Students
                only ever access their own attempts and results.
              </p>
            </div>

            <div className="rounded-xl border border-slate-200/80 bg-white p-6 shadow-sm">
              <BarChart3 className="h-5 w-5 text-oxford-700" />
              <h3 className="mt-4 text-sm font-semibold text-slate-900">
                Cohort Analytics
              </h3>
              <p className="mt-1.5 text-sm text-slate-600 leading-relaxed">
                Question-level accuracy, leaderboards, completion statistics,
                and one-click CSV exports for instructors.
              </p>
            </div>
          </div>
        </div>
      </main>

      <footer className="border-t border-slate-200/80 bg-white py-6">
        <div className="mx-auto max-w-6xl px-4 sm:px-6 flex flex-col sm:flex-row items-center justify-between gap-2 text-xs text-slate-500">
          <span>RaSoR AI/ML Club &middot; Academic Assessment System</span>
          <span>Authenticated via Google OAuth &middot; Powered by Supabase</span>
        </div>
      </footer>
    </div>
  );
}
