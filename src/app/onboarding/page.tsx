import { redirect } from "next/navigation";
import { requirePageUser } from "@/lib/auth";
import { OnboardingForm } from "@/components/OnboardingForm";

export default async function OnboardingPage() {
  const { profile } = await requirePageUser();

  if (profile.role === "admin") {
    redirect("/admin");
  }
  if (profile.profile_completed && profile.student_id) {
    redirect("/dashboard");
  }

  return (
    <div className="min-h-screen flex flex-col justify-center bg-canvas px-4 py-12">
      <div className="mx-auto w-full max-w-md rounded-2xl border border-slate-200/90 bg-white p-8 shadow-sm">
        <div className="flex items-center gap-2.5">
          <div className="flex h-9 w-9 items-center justify-center rounded-lg bg-oxford-800 text-white font-serif text-lg font-semibold">
            R
          </div>
          <div>
            <p className="text-xs font-semibold uppercase tracking-wider text-oxford-700">
              First-Time Setup
            </p>
            <h1 className="font-serif text-2xl font-medium text-slate-900">
              Complete Student Profile
            </h1>
          </div>
        </div>

        <p className="mt-3 text-sm text-slate-600">
          Before entering RaSoR AI/ML assessments, please confirm your full name
          and unique Student ID.
        </p>

        <OnboardingForm
          initialName={profile.full_name ?? ""}
          initialStudentId={profile.student_id ?? ""}
          email={profile.email}
        />
      </div>
    </div>
  );
}
