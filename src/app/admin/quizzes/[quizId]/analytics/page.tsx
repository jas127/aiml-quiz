import Link from "next/link";
import { ArrowLeft } from "lucide-react";
import { requireAdminPage } from "@/lib/auth";
import { Navbar } from "@/components/Navbar";
import { QuizAnalyticsClient } from "@/components/admin/QuizAnalyticsClient";

export const dynamic = "force-dynamic";

export default async function AdminQuizAnalyticsPage({
  params,
  searchParams,
}: {
  params: Promise<{ quizId: string }>;
  searchParams: Promise<{ tab?: string }>;
}) {
  const { profile } = await requireAdminPage();
  const { quizId } = await params;
  const { tab } = await searchParams;
  const initialTab =
    tab === "review" || tab === "leaderboard" || tab === "questions"
      ? tab
      : "students";

  return (
    <div className="min-h-screen bg-canvas">
      <Navbar profile={profile} activePath="admin" />

      <main className="mx-auto max-w-6xl px-4 py-10 sm:px-6">
        <div className="mb-5 flex items-center justify-between">
          <Link
            href="/admin"
            className="inline-flex items-center gap-1.5 text-xs font-medium text-slate-500 hover:text-slate-800"
          >
            <ArrowLeft className="h-3.5 w-3.5" />
            Back to admin console
          </Link>
          <Link
            href={`/admin/quizzes/${quizId}`}
            className="text-xs font-semibold text-oxford-700 hover:underline"
          >
            Edit Quiz & Questions &rarr;
          </Link>
        </div>

        <QuizAnalyticsClient quizId={quizId} initialTab={initialTab} />
      </main>
    </div>
  );
}
