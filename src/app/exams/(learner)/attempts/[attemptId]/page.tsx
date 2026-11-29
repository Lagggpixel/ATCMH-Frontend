import { notFound, redirect } from "next/navigation";
import Link from "next/link";
import { getAttemptResultForRoute } from "@/src/lib/attempt-service";
import { getAttemptByReference } from "@/src/lib/exams-repository";
import { getVerifiedLearnerIdentity } from "@/src/lib/learner-session";
import { resolveLearnerAccess } from "@/src/lib/learner-access";
import {homeLoginHref} from "@/src/platform/auth/login-routing";
import AttemptResultCard from "../../../AttemptResultCard";

interface AttemptResultPageProps {
  params: Promise<{ attemptId: string }>;
}

export default async function AttemptResultPage({ params }: AttemptResultPageProps) {
  const { attemptId } = await params;
  const resultPath = `/exams/attempts/${encodeURIComponent(attemptId)}`;
  const identity = await getVerifiedLearnerIdentity();
  if (!identity) redirect(homeLoginHref("exams", resultPath));
  const access = await resolveLearnerAccess(identity.discordId);
  let attempt;
  try {
    attempt = await getAttemptResultForRoute(
      { findAttempt: getAttemptByReference },
      attemptId,
      identity.discordId,
      access.canAccessPrivateQuizzes,
    );
  } catch {
    notFound();
  }
  return (
    <main className="attempt-result-page">
      <AttemptResultCard attempt={attempt}>
        <Link className="button button--primary" href="/exams/quizzes">Return to quizzes</Link>
        <Link className="button button--secondary" href={`/exams/quizzes/${encodeURIComponent(attempt.quizId)}`}>View quiz</Link>
      </AttemptResultCard>
    </main>
  );
}
