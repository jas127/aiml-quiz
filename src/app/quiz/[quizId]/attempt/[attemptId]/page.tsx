import { requireStudentOrAdminPage } from "@/lib/auth";
import { ExamWorkspace } from "@/components/ExamWorkspace";

export const dynamic = "force-dynamic";

export default async function QuizAttemptPage({
  params,
}: {
  params: Promise<{ quizId: string; attemptId: string }>;
}) {
  const { profile } = await requireStudentOrAdminPage();
  const { quizId, attemptId } = await params;

  return (
    <ExamWorkspace
      attemptId={attemptId}
      quizId={quizId}
      studentName={profile.full_name || profile.email}
      studentIdCode={profile.student_id || (profile.role === "admin" ? "ADMIN" : "—")}
    />
  );
}
