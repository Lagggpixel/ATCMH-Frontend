import type { ReactNode } from "react";
import { getAttemptReview } from "@/src/lib/attempt-result";
import { AttemptReviewDetails } from "@/src/lib/attempt-review-details";
import type { StoredAttempt } from "@/src/lib/attempt-service";
import { groundSchoolAssessmentCourse, GROUND_SCHOOL_PASS_MARK } from "@/src/lib/ground-school-assessments";
import { readGroundSchoolFailure } from "@/src/lib/ground-school-retry";
import { RetryLocalTime } from "./(learner)/RetryLocalTime";

export default async function AttemptResultCard({ attempt, children, embedded = false }: {
  attempt: StoredAttempt;
  children: ReactNode;
  embedded?: boolean;
}) {
  const review = getAttemptReview(attempt.questionSnapshot);
  const covered = Boolean(groundSchoolAssessmentCourse(attempt.quizId));
  const retryAt = covered ? await readGroundSchoolFailure(attempt.id) : null;
  const Title = embedded ? "h3" : "h1";
  const titleId = embedded ? "course-quiz-result-title" : "page-title";

  return <article className="attempt-result-card" aria-labelledby={titleId}>
    <header className="attempt-result-card__header">
      <p className="eyebrow">Quiz result</p>
      <Title id={titleId}>Your attempt</Title>
      <strong className="attempt-result-score" aria-label={`Score ${attempt.percentage} percent`}>{attempt.percentage}%</strong>
      <p className="attempt-result-message">{covered
        ? `${attempt.percentage >= GROUND_SCHOOL_PASS_MARK ? "Passed" : "Did not pass"} · Pass mark ${GROUND_SCHOOL_PASS_MARK}%`
        : "Your result has been recorded."}</p>
      {retryAt !== null ? <p>Next retry (your local time): <RetryLocalTime retryAt={retryAt} /></p> : null}
    </header>
    <dl className="attempt-result-stats">
      <div><dt>Correct answers</dt><dd>{attempt.score}</dd></div>
      <div><dt>Questions</dt><dd>{attempt.total}</dd></div>
      <div><dt>Submission</dt><dd>{attempt.submissionReason === "timeout" ? "Time expired" : "Manual"}</dd></div>
    </dl>
    <nav className="attempt-result-actions" aria-label="Attempt actions">{children}</nav>
    <details className="attempt-review">
      <summary>Show attempt</summary>
      <AttemptReviewDetails review={review} />
    </details>
  </article>;
}
