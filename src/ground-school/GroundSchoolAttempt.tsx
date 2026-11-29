"use client";

import { FormEvent, useCallback } from "react";
import { ClockIcon } from "@phosphor-icons/react/Clock";
import { FlagIcon } from "@phosphor-icons/react/Flag";
import { CircleIcon } from "@phosphor-icons/react/Circle";
import type { AttemptQuestion } from "@/src/app/exams/(attempt)/quizzes/[quizId]/attempt/attempt-form-model";
import { useAttemptController } from "@/src/app/exams/(attempt)/quizzes/[quizId]/attempt/useAttemptController";
import { correctAnswersToPass } from "./ground-school-quiz-copy";
import styles from "./GroundSchoolQuiz.module.css";

export default function GroundSchoolAttempt({ quizId, quizTitle, questions, deadline, renderedAttemptId, courseQuizHref, passMark, nextWait }: {
  quizId: string;
  quizTitle: string;
  questions: AttemptQuestion[];
  deadline: number | null;
  renderedAttemptId: string;
  courseQuizHref: string;
  /** Set for required checkpoints that lock after a miss. */
  passMark?: number;
  /** How long the next miss locks the quiz, e.g. "24 hours". */
  nextWait?: string;
}) {
  const navigationCopy = useCallback((answered: number, total: number) => ({
    title: "Leave the quiz?",
    message: `Leaving sends your answers now. ${answered} of ${total} are answered, and this counts as your attempt.`
      + (passMark !== undefined && nextWait ? ` Under ${passMark}% locks the quiz for ${nextWait}.` : ""),
    confirmLabel: "Send and leave",
    cancelLabel: "Keep going",
  }), [nextWait, passMark]);
  const {
    answers, flags, currentIndex, reviewOpen, setReviewOpen, pending, error, csrfReady, timerText, answeredCount,
    headingRef, errorRef, openQuestion, selectAnswer, toggleFlag, submit,
  } = useAttemptController({ deadline, quizId, questions, renderedAttemptId, courseQuizHref, navigationCopy });

  const handleSubmit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (reviewOpen) void submit("manual");
    else setReviewOpen(true);
  };

  const total = questions.length;
  const current = questions[currentIndex];
  const last = currentIndex === total - 1;
  const flaggedCount = questions.filter(question => flags.has(question.id)).length;
  const unanswered = questions.map((question, index) => answers[question.id] ? null : index + 1).filter((value): value is number => value !== null);
  const needed = passMark === undefined ? undefined : correctAnswersToPass(total, passMark);
  const counts = `${answeredCount} answered${flaggedCount ? ` · ${flaggedCount} flagged` : ""}`;

  return <form className={`${styles.card} ${styles.attempt}`} onSubmit={handleSubmit} aria-busy={pending} aria-labelledby="course-quiz-attempt-title">
    <header className={styles.attemptHeader}>
      <h3 id="course-quiz-attempt-title" className={styles.attemptTitle}>{quizTitle}</h3>
      {deadline !== null ? <p className={styles.timer} role="timer" aria-live="off"><ClockIcon size={16} weight="bold" aria-hidden="true"/><span className={styles.visuallyHidden}>Time left </span>{timerText}<span aria-hidden="true"> left</span></p> : null}
    </header>

    {reviewOpen ? <section className={styles.review} aria-labelledby="course-quiz-review-title">
      <div className={styles.reviewHeading}>
        <h2 id="course-quiz-review-title" ref={headingRef} tabIndex={-1}>Check before you send</h2>
        <p>{answeredCount} of {total} answered{flaggedCount ? ` · ${flaggedCount} flagged` : ""}. Pick a number to go back to it.</p>
      </div>
      <div className={styles.tiles}>
        {questions.map((question, index) => {
          const answered = Boolean(answers[question.id]);
          const flagged = flags.has(question.id);
          const status = `${answered ? "Answered" : "No answer"}${flagged ? ", flagged" : ""}`;
          return <button type="button" key={question.id} className={styles.tile} data-answered={answered} data-flagged={flagged} disabled={pending}
            aria-label={`Question ${index + 1}: ${status}`} onClick={() => openQuestion(index)}>
            {index + 1}
            {flagged ? <FlagIcon size={16} weight="fill" aria-hidden="true"/> : <CircleIcon size={13} weight={answered ? "fill" : "regular"} aria-hidden="true"/>}
          </button>;
        })}
      </div>
      <ul className={styles.legend} aria-label="Question statuses">
        <li><CircleIcon size={12} weight="fill" aria-hidden="true"/>Answered</li>
        <li><FlagIcon size={13} weight="fill" aria-hidden="true"/>Flagged</li>
        <li><CircleIcon size={12} aria-hidden="true"/>No answer</li>
      </ul>
      {error ? <p className={styles.error} ref={errorRef} tabIndex={-1} role="alert">{error}</p>
        : unanswered.length || needed !== undefined ? <div className={styles.notice} role="note">
          {unanswered.length ? <strong>{unanswered.length === 1 ? `Question ${unanswered[0]} has no answer. It counts as wrong.` : `${unanswered.length} questions have no answer (${unanswered.join(", ")}). They count as wrong.`}</strong> : null}
          {needed !== undefined ? <span>You need {needed} correct to pass.{nextWait ? ` Under that, this quiz locks for ${nextWait}.` : ""}</span> : null}
        </div> : null}
      <footer className={styles.attemptFooter} data-chat-avoid>
        <button className={styles.secondaryButton} type="button" disabled={pending} onClick={() => setReviewOpen(false)}>Back to question {currentIndex + 1}</button>
        <button className={styles.primaryButton} type="submit" disabled={pending || !csrfReady}>{pending ? "Sending…" : csrfReady ? "Submit answers" : "Getting ready…"}</button>
      </footer>
    </section> : <>
      <div className={styles.progress}>
        <p><strong>Question {currentIndex + 1} of {total}</strong><span>{counts}</span></p>
        <ol className={styles.segments} aria-hidden="true">
          {questions.map((question, index) => <li key={question.id}
            data-state={index === currentIndex ? "current" : flags.has(question.id) ? "flagged" : answers[question.id] ? "answered" : "open"}/>)}
        </ol>
      </div>
      {current ? <section className={styles.question} key={current.id}>
        <div className={styles.questionTop}>
          <h2 ref={headingRef} tabIndex={-1} id={`question-${current.id}-title`}>{current.prompt}</h2>
          <button className={styles.flag} type="button" aria-pressed={flags.has(current.id)} disabled={pending} onClick={() => toggleFlag(current.id)}>
            <FlagIcon size={16} weight={flags.has(current.id) ? "fill" : "regular"} aria-hidden="true"/>{flags.has(current.id) ? "Flagged" : "Flag"}
          </button>
        </div>
        <div className={styles.options} role="radiogroup" aria-labelledby={`question-${current.id}-title`}>
          {current.options.map(option => <label className={styles.option} key={option.id}>
            <input type="radio" name={`question-${current.id}`} value={option.id} checked={answers[current.id] === option.id}
              disabled={pending} onChange={() => selectAnswer(current.id, option.id)}/>
            <span>{option.text}</span>
          </label>)}
        </div>
      </section> : null}
      <footer className={styles.attemptFooter} data-chat-avoid>
        <button className={styles.secondaryButton} type="button" disabled={pending || currentIndex === 0} onClick={() => openQuestion(currentIndex - 1)}>Previous</button>
        {!last ? <button className={styles.textButton} type="button" disabled={pending} onClick={() => setReviewOpen(true)}>Review all {total}</button> : null}
        <button className={styles.primaryButton} type="button" disabled={pending} onClick={() => last ? setReviewOpen(true) : openQuestion(currentIndex + 1)}>{last ? "Review answers" : "Next question"}</button>
      </footer>
    </>}
  </form>;
}
