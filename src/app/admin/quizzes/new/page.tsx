import Link from "next/link";
import { ArrowLeft } from "lucide-react";
import { requireAdminPage } from "@/lib/auth";
import { Navbar } from "@/components/Navbar";
import { QuizForm } from "@/components/admin/QuizForm";

export default async function NewQuizPage() {
  const { profile } = await requireAdminPage();

  return (
    <div className="min-h-screen bg-canvas">
      <Navbar profile={profile} activePath="admin" />

      <main className="mx-auto max-w-4xl px-4 py-10 sm:px-6">
        <Link
          href="/admin"
          className="inline-flex items-center gap-1.5 text-xs font-medium text-slate-500 hover:text-slate-800"
        >
          <ArrowLeft className="h-3.5 w-3.5" />
          Back to admin console
        </Link>

        <div className="mt-5 rounded-2xl border border-slate-200/90 bg-white p-6 sm:p-8 shadow-sm">
          <h1 className="font-serif text-3xl font-medium text-slate-900">
            Create New Assessment
          </h1>
          <p className="mt-1.5 text-sm text-slate-600">
            Configure the schedule, duration, negative marking, and integrity
            options. You will add questions and grading rubrics on the next
            step.
          </p>

          <div className="mt-7">
            <QuizForm mode="create" />
          </div>
        </div>
      </main>
    </div>
  );
}
