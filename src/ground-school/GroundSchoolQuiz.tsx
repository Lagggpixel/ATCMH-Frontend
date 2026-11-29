import Link from "next/link";
import { notFound } from "next/navigation";
import { ClockIcon } from "@phosphor-icons/react/dist/ssr/Clock";
import { LockIcon } from "@phosphor-icons/react/dist/ssr/Lock";
import { SignOutIcon } from "@phosphor-icons/react/dist/ssr/SignOut";
import { toAttemptQuestions } from "@/src/app/exams/(attempt)/quizzes/[quizId]/attempt/attempt-form-model";
import { StartQuizButton } from "@/src/app/exams/(learner)/quizzes/[quizId]/StartQuizButton";
import { getAttemptReview } from "@/src/lib/attempt-result";
import { getAttemptForLearner } from "@/src/lib/attempt-service";
import { attemptIdForStart, orderAttemptQuestions } from "@/src/lib/attempt-start-contract";
import { getVerifiedAttemptStart } from "@/src/lib/attempt-start-session";
import { isCourseId } from "@/src/lib/course-api-client";
import { courseQuizHref, subsectionHref } from "@/src/lib/course-navigation";
import { getAttemptByReference, getQuizForLearner } from "@/src/lib/exams-repository";
import { groundSchoolAssessmentCourse, GROUND_SCHOOL_PASS_MARK } from "@/src/lib/ground-school-assessments";
import {
  isCurrentGroundSchoolStart, nextGroundSchoolWaitSeconds, readGroundSchoolFailure, readGroundSchoolRetryState,
} from "@/src/lib/ground-school-retry";
import { resolveLearnerAccess } from "@/src/lib/learner-access";
import AskMentorButton from "./AskMentorButton";
import GroundSchoolAttempt from "./GroundSchoolAttempt";
import GroundSchoolQuizResult, { ScoreBar } from "./GroundSchoolQuizResult";
import { correctAnswersToPass, waitLength } from "./ground-school-quiz-copy";
import { RetryCountdown, RetryLockedButton, RetryOpensAt } from "./RetryWait";
import styles from "./GroundSchoolQuiz.module.css";

/** The quiz panel shown under a lesson's quiz card on /ground-school. */
export default async function GroundSchoolQuiz({ courseId, sectionId, quizId, discordId, attempt }: {
  courseId: string;
  sectionId: string;
  quizId: string;
  discordId: string;
  attempt?: string;
}) {
  const href = courseQuizHref(courseId, sectionId, quizId);
  const lessonHref = subsectionHref(courseId, sectionId);
  const assessmentCourse = groundSchoolAssessmentCourse(quizId);
  const covered = Boolean(assessmentCourse);
  const passMark = covered ? GROUND_SCHOOL_PASS_MARK : undefined;
  const [access, start, retryState] = await Promise.all([
    resolveLearnerAccess(discordId),
    attempt === "active" ? getVerifiedAttemptStart(discordId, quizId, true) : undefined,
    covered ? readGroundSchoolRetryState(quizId, discordId) : null,
  ]);
  const quiz = await getQuizForLearner(quizId, { ...access, courseId }).catch(() => null);
  if (!quiz) return <section id="course-quiz" className={styles.panel} aria-label="Course quiz">
    <div className={styles.card}>
      <p role="status" className={styles.muted}>This quiz is unavailable right now.</p>
      <Link className={styles.secondaryButton} href={lessonHref}>Back to the lesson</Link>
    </div>
  </section>;

  const failureNumber = retryState?.failureNumber ?? 0;
  const nextWait = covered ? waitLength(nextGroundSchoolWaitSeconds(failureNumber)) : undefined;
  const longWaitNext = covered && failureNumber === 2;

  if (attempt && isCourseId(attempt)) {
    const result = await getAttemptForLearner({ findAttempt: getAttemptByReference }, attempt, discordId).catch(() => null);
    if (!result || result.quizId !== quizId) notFound();
    const failureRetryAt = covered ? await readGroundSchoolFailure(result.id) : null;
    const lock = retryState?.lock ?? null;
    return <section id="course-quiz" className={styles.panel} aria-label="Course quiz result">
      <GroundSchoolQuizResult attempt={result} quizTitle={quiz.title} passMark={passMark} lessonHref={lessonHref} quizHref={href}
        retry={failureRetryAt === null ? null : {
          retryAt: lock?.retryAt ?? failureRetryAt,
          remainingSeconds: lock?.remainingSeconds ?? 0,
          longWaitNext,
        }}/>
    </section>;
  }

  if (start && start.courseId === (assessmentCourse ?? courseId)
    && (!covered || await isCurrentGroundSchoolStart(start))) {
    const renderedAttemptId = attemptIdForStart(start);
    const questions = orderAttemptQuestions(quiz.questions, quiz.randomizeQuestions, start.nonce);
    return <section id="course-quiz" className={styles.panel} aria-label="Course quiz attempt">
      <GroundSchoolAttempt key={renderedAttemptId} renderedAttemptId={renderedAttemptId} deadline={start.deadline}
        quizId={quizId} quizTitle={quiz.title} questions={toAttemptQuestions(questions)} courseQuizHref={href}
        passMark={passMark} nextWait={nextWait}/>
    </section>;
  }

  const total = quiz.questions.length;
  const needed = passMark === undefined ? 0 : correctAnswersToPass(total, passMark);
  const minutes = Math.ceil(quiz.timeLimitSeconds / 60);

  if (retryState?.lock && passMark !== undefined) {
    const { lock } = retryState;
    const last = retryState.lockedAttemptId
      ? await getAttemptForLearner({ findAttempt: getAttemptByReference }, retryState.lockedAttemptId, discordId).catch(() => null)
      : null;
    const lastAttempt = last && last.quizId === quizId ? last : null;
    const review = lastAttempt ? getAttemptReview(lastAttempt.questionSnapshot) : null;
    const missed = review?.available && review.revealCorrectness
      ? review.questions.filter(question => question.state === "incorrect" || question.state === "unanswered").length : null;
    const short = lastAttempt ? correctAnswersToPass(lastAttempt.total, passMark) - lastAttempt.score : 0;
    return <section id="course-quiz" className={styles.panel} aria-labelledby="course-quiz-title">
      <div className={styles.card}>
        <h3 id="course-quiz-title" className={styles.cardTitle}>{quiz.title}</h3>
        <div className={styles.notice} data-size="large" role="status">
          <LockIcon className={styles.noticeIcon} size={26} aria-hidden="true"/>
          <div>
            <strong>Try again in <RetryCountdown remainingSeconds={lock.remainingSeconds}/></strong>
            <span>Opens <RetryOpensAt retryAt={lock.retryAt}/>, your time.</span>
          </div>
        </div>
        <div className={styles.lastScore}>
          <p><strong>Last score {lock.percentage}%{lastAttempt ? ` · ${lastAttempt.score} of ${lastAttempt.total}` : ""}</strong>
            <span>Pass {passMark}%{lastAttempt ? ` · ${correctAnswersToPass(lastAttempt.total, passMark)} of ${lastAttempt.total}` : ""}</span></p>
          <ScoreBar percentage={lock.percentage} passMark={passMark} passed={false}/>
          {short > 0 ? <p className={styles.muted}>{short === 1 ? "One more correct answer" : `${short} more correct answers`} would have passed.</p> : null}
        </div>
        <div className={styles.nextSteps}>
          <h4>Before your next try</h4>
          <div className={styles.stepTiles}>
            {lastAttempt ? <Link className={styles.stepTile} href={`${href}&attempt=${encodeURIComponent(lastAttempt.id)}#course-quiz`}>
              <strong>See what you missed</strong>
              <span>{missed === null ? "Your answers from last time" : missed === 1 ? "1 question from your last try" : `${missed} questions from your last try`}</span>
            </Link> : null}
            <Link className={styles.stepTile} href={lessonHref}>
              <strong>Reread the lesson</strong>
              <span>Back to the top of this page</span>
            </Link>
            <AskMentorButton variant="tile"/>
          </div>
        </div>
        <div className={styles.actions}>
          <RetryLockedButton className={styles.primaryButton} remainingSeconds={lock.remainingSeconds}/>
          {longWaitNext ? <p className={styles.warningText}><strong>Heads up:</strong> one more miss means a 14-day wait.</p> : null}
        </div>
      </div>
    </section>;
  }

  return <section id="course-quiz" className={styles.panel} aria-labelledby="course-quiz-title">
    <div className={styles.card}>
      <h3 id="course-quiz-title" className={styles.cardTitle}>{quiz.title}</h3>
      <dl className={styles.facts}>
        <div><dt>Questions</dt><dd>{total}</dd></div>
        <div><dt>Time limit</dt><dd>{quiz.timeLimitSeconds > 0 ? `${minutes} min` : "None"}</dd></div>
        <div><dt>To pass</dt><dd>{passMark === undefined ? "No pass mark" : <>{passMark}% <small>({needed} of {total})</small></>}</dd></div>
      </dl>
      <div className={styles.rules}>
        <h4>Before you start</h4>
        <ul>
          {quiz.timeLimitSeconds > 0 ? <li><ClockIcon size={22} aria-hidden="true"/><span>The {minutes} {minutes === 1 ? "minute starts" : "minutes start"} when you press Start. At 0:00 your answers are sent as they are.</span></li> : null}
          <li><SignOutIcon size={22} aria-hidden="true"/><span>Leaving or closing the page also sends your answers.</span></li>
          {passMark !== undefined ? <li data-tone="warning"><LockIcon size={22} aria-hidden="true"/><span>
            <strong>If you score under {passMark}%, you can try again after {nextWait}.</strong>
            {failureNumber === 2 ? null : " A third fail in a row puts you on a 14-day cooldown."}
          </span></li> : null}
        </ul>
      </div>
      <div className={styles.actions}>
        <StartQuizButton courseId={courseId} quizId={quizId} courseQuizHref={href}/>
        <Link className={styles.textLink} href={lessonHref}>Not now</Link>
      </div>
    </div>
  </section>;
}
