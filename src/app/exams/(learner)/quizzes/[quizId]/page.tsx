import Link from "next/link";
import { notFound } from "next/navigation";
import { getQuizForLearner, listPublicQuizzes } from "@/src/lib/exams-repository";
import { getVerifiedLearnerIdentity } from "@/src/lib/learner-session";
import { resolveLearnerAccess } from "@/src/lib/learner-access";
import { StartQuizButton } from "./StartQuizButton";
import { groundSchoolAssessmentCourse, GROUND_SCHOOL_PASS_MARK } from "@/src/lib/ground-school-assessments";
import { readGroundSchoolRetry } from "@/src/lib/ground-school-retry";

interface QuizPageProps {
  params: Promise<{ quizId: string }>;
  searchParams?: Promise<{ courseId?: string }>;
}

export default async function QuizDetailPage({ params, searchParams }: QuizPageProps) {
  const { quizId } = await params;
  const courseId = (await searchParams)?.courseId;
  const identity = await getVerifiedLearnerIdentity();
  const access = identity ? await resolveLearnerAccess(identity.discordId) : undefined;
  const quiz = access
    ? await (courseId ? getQuizForLearner(quizId, {...access, courseId}) : getQuizForLearner(quizId, access)).catch(() => null)
    : (await listPublicQuizzes()).find((candidate) => candidate.id === quizId) ?? null;
  if (!quiz) notFound();
  const covered = Boolean(groundSchoolAssessmentCourse(quiz.id));
  const retry = covered && identity ? await readGroundSchoolRetry(quiz.id, identity.discordId) : null;
  return (
    <main className="learner-main">
      <div className="site-shell quiz-detail-page">
        <section className="content-card quiz-detail-card" aria-labelledby="page-title">
          <p className="eyebrow">Quiz</p>
          <h1 id="page-title">{quiz.title}</h1>
          <p className="quiz-detail-card__description">{quiz.description}</p>
          <p className="quiz-detail-card__time">{quiz.timeLimitSeconds > 0 ? `Time limit: ${Math.ceil(quiz.timeLimitSeconds / 60)} minutes.` : "No time limit."}</p>
          <div className="quiz-detail-card__actions">
            <StartQuizButton
              key={retry?.retryAt ?? quiz.id}
              quizId={quiz.id}
              courseId={courseId}
              initialRetry={retry}
              passMark={covered ? GROUND_SCHOOL_PASS_MARK : undefined}
            />
            <Link className="quiz-detail-card__back" href="/exams/quizzes">Back to catalogue</Link>
          </div>
        </section>
      </div>
    </main>
  );
}
