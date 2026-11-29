import Link from "next/link";
import { getAttemptReview } from "@/src/lib/attempt-result";
import type { StoredAttempt } from "@/src/lib/attempt-service";
import { correctAnswersToPass } from "./ground-school-quiz-copy";
import AskMentorButton from "./AskMentorButton";
import QuizAnswerList, { type QuizAnswerItem } from "./QuizAnswerList";
import { RetryCountdown, RetryOpensAt } from "./RetryWait";
import styles from "./GroundSchoolQuiz.module.css";

export interface ResultRetry {
  retryAt: number;
  /** Seconds left on the lock this attempt started, or 0 once it has opened. */
  remainingSeconds: number;
  /** True when one more miss moves the learner to the long wait. */
  longWaitNext: boolean;
}

export function ScoreBar({ percentage, passMark, passed }: { percentage: number; passMark: number; passed: boolean }) {
  return <div className={styles.scoreBar} data-passed={passed} role="img" aria-label={`${percentage} percent, pass mark ${passMark} percent`}>
    <span className={styles.scoreFill} style={{ width: `${Math.min(100, Math.max(0, percentage))}%` }}/>
    <span className={styles.scoreMark} style={{ left: `${passMark}%` }}><span>Pass {passMark}%</span></span>
  </div>;
}

export default function GroundSchoolQuizResult({ attempt, quizTitle, passMark, retry, lessonHref, quizHref }: {
  attempt: StoredAttempt;
  quizTitle: string;
  /** Set for required checkpoints. */
  passMark?: number;
  retry: ResultRetry | null;
  lessonHref: string;
  quizHref: string;
}) {
  const review = getAttemptReview(attempt.questionSnapshot);
  const covered = passMark !== undefined;
  const passed = covered && attempt.percentage >= passMark;
  const failed = covered && !passed;
  const needed = covered ? correctAnswersToPass(attempt.total, passMark) : 0;
  const items: QuizAnswerItem[] = review.available ? review.questions.map((question, index) => ({ number: index + 1, ...question })) : [];
  const missedCount = items.filter(item => item.state === "incorrect" || item.state === "unanswered").length;
  const tone = passed ? "passed" : failed ? "failed" : "neutral";

  return <article className={styles.card} data-tone={tone} aria-labelledby="course-quiz-result-title">
    <header className={styles.resultHeader}>
      <p className={styles.kicker}>{quizTitle}</p>
      <div className={styles.resultHeadline}>
        <div>
          <h3 id="course-quiz-result-title">{passed ? "Passed" : failed ? "Not passed this time" : "Result saved"}</h3>
          <p className={styles.muted}>
            {attempt.score} of {attempt.total} correct.{failed ? ` You needed ${needed}.` : passed ? " This checkpoint is done." : ""}
          </p>
          {attempt.submissionReason === "timeout" ? <p className={styles.muted}>Time ran out, so your answers were sent at 0:00.</p> : null}
        </div>
        <p className={styles.score} aria-label={`Score ${attempt.percentage} percent`}>{attempt.percentage}%</p>
      </div>
      {covered ? <ScoreBar percentage={attempt.percentage} passMark={passMark} passed={passed}/> : null}
    </header>

    {failed && retry ? <div className={styles.notice} data-size="large" role="status">
      {retry.remainingSeconds > 0 ? <>
        <strong>You can try again in <RetryCountdown remainingSeconds={retry.remainingSeconds}/></strong>
        <span>Opens <RetryOpensAt retryAt={retry.retryAt}/>, your time.{retry.longWaitNext ? " One more miss after that means a 14-day wait." : ""}</span>
      </> : <>
        <strong>You can try again now</strong>
        {retry.longWaitNext ? <span>One more miss means a 14-day wait.</span> : null}
      </>}
    </div> : null}

    {!review.available ? <p className={styles.muted}>Detailed review is unavailable for this attempt.</p>
      : passed ? <details className={styles.answersFold}>
        <summary>See your answers{missedCount ? ` (${missedCount} missed)` : ""}</summary>
        <QuizAnswerList items={items} headingId="course-quiz-answers-title"/>
      </details>
      : <QuizAnswerList items={items} headingId="course-quiz-answers-title"/>}

    <nav className={styles.actions} aria-label="Next steps">
      {failed && retry && retry.remainingSeconds <= 0 ? <Link className={styles.primaryButton} href={`${quizHref}#course-quiz`}>Try again</Link> : null}
      <Link className={failed && retry && retry.remainingSeconds <= 0 ? styles.secondaryButton : styles.primaryButton} href={lessonHref}>Back to the lesson</Link>
      {failed ? <AskMentorButton variant="button"/> : null}
      {!failed ? <Link className={styles.secondaryButton} href={`${quizHref}#course-quiz`}>Take it again</Link> : null}
    </nav>
  </article>;
}
