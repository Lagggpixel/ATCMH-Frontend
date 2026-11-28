import { notFound, redirect } from "next/navigation";
import { getQuizForLearner } from "@/src/lib/exams-repository";
import { getVerifiedLearnerIdentity } from "@/src/lib/learner-session";
import AttemptForm from "./AttemptForm";
import { toAttemptQuestions } from "./attempt-form-model";
import { getVerifiedAttemptStart } from "@/src/lib/attempt-start-session";
import { attemptIdForStart, orderAttemptQuestions } from "@/src/lib/attempt-start-contract";
import { resolveLearnerAccess } from "@/src/lib/learner-access";
import {homeLoginHref} from "@/src/platform/auth/login-routing";
import { groundSchoolAssessmentCourse } from "@/src/lib/ground-school-assessments";
import { isCurrentGroundSchoolStart } from "@/src/lib/ground-school-retry";

interface AttemptPageProps {
  params: Promise<{ quizId: string }>;
}

export default async function QuizAttemptPage({ params }: AttemptPageProps) {
  const { quizId } = await params;
  const attemptPath = `/exams/quizzes/${encodeURIComponent(quizId)}/attempt`;
  const identity = await getVerifiedLearnerIdentity();
  if (!identity) redirect(homeLoginHref("exams", attemptPath));
  const attemptStart = await getVerifiedAttemptStart(identity.discordId, quizId);
  const access = await resolveLearnerAccess(identity.discordId);
  const quiz = await (attemptStart?.courseId
    ? getQuizForLearner(quizId, {...access, courseId: attemptStart.courseId})
    : getQuizForLearner(quizId, access)).catch(() => null);
  if (!quiz) notFound();
  const covered = Boolean(groundSchoolAssessmentCourse(quiz.id));
  if (!attemptStart || (covered && !await isCurrentGroundSchoolStart(attemptStart))) {
    redirect(`/exams/quizzes/${encodeURIComponent(quiz.id)}`);
  }
  const renderedAttemptId = covered ? attemptIdForStart(attemptStart) : undefined;
  const questions = orderAttemptQuestions(quiz.questions, quiz.randomizeQuestions, attemptStart.nonce);
  return (
    <main aria-labelledby="page-title" className="attempt-page">
      <AttemptForm
        key={renderedAttemptId}
        renderedAttemptId={renderedAttemptId}
        deadline={attemptStart.deadline}
        quizId={quiz.id}
        quizTitle={quiz.title}
        questions={toAttemptQuestions(questions)}
      />
    </main>
  );
}
