"use client";

import { FormEvent } from "react";
import { FlagIcon } from "@phosphor-icons/react/Flag";
import { ListBulletsIcon } from "@phosphor-icons/react/ListBullets";

import type { AttemptQuestion } from "./attempt-form-model";
import AttemptReview from "./AttemptReview";
import { useAttemptController } from "./useAttemptController";

interface AttemptFormProps {
  quizId: string;
  quizTitle: string;
  questions: AttemptQuestion[];
  deadline: number | null;
  renderedAttemptId?: string;
  courseQuizHref?: string;
}

export default function AttemptForm({ deadline, quizId, quizTitle, questions, renderedAttemptId, courseQuizHref }: AttemptFormProps) {
  const {
    answers, flags, currentIndex, reviewOpen, setReviewOpen, pending, error, csrfReady, timerText, answeredCount,
    headingRef, errorRef, openQuestion, selectAnswer, toggleFlag, submit,
  } = useAttemptController({ deadline, quizId, questions, renderedAttemptId, courseQuizHref });

  const handleSubmit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (reviewOpen) void submit("manual");
    else setReviewOpen(true);
  };

  const currentQuestion = questions[currentIndex];
  const reviewButton = (className: string) => <button className={`attempt-review-open ${className}`} type="button" disabled={pending} onClick={() => setReviewOpen(true)}><ListBulletsIcon size={20} aria-hidden="true"/>Review answers</button>;
  const Title = courseQuizHref ? "h3" : "h1";

  return (
    <form className={`attempt-form ${reviewOpen ? "attempt-form--review" : "attempt-form--question"}${pending ? " attempt-form--pending" : ""}`} onSubmit={handleSubmit} aria-busy={pending}>
      <header className="attempt-header">
        <div className="attempt-identity">
          <p className="eyebrow">Quiz attempt</p>
          <Title id={courseQuizHref ? undefined : "page-title"}>{quizTitle}</Title>
        </div>
        {!reviewOpen ? <div className="attempt-progress"><strong>Question {currentIndex + 1} of {questions.length}</strong><progress value={currentIndex + 1} max={Math.max(1, questions.length)} aria-label="Quiz position"/><span>{answeredCount} answered</span></div> : null}
        {deadline !== null ? <p className="attempt-timer" role="timer" aria-live="off"><span>Time remaining</span><strong>{timerText}</strong></p> : null}
        {!reviewOpen ? reviewButton("attempt-review-open--desktop") : null}
      </header>

      {reviewOpen ? <AttemptReview questions={questions} answers={answers} flags={flags} answeredCount={answeredCount} pending={pending} csrfReady={csrfReady} error={error} errorRef={errorRef} headingRef={headingRef} onQuestion={openQuestion} onReturn={() => setReviewOpen(false)}/> : <div className="attempt-question-panel">
        {currentQuestion ?
          <section className="attempt-question" key={currentQuestion.id}>
            <button className="attempt-flag" type="button" aria-pressed={flags.has(currentQuestion.id)} disabled={pending} onClick={() => toggleFlag(currentQuestion.id)}><FlagIcon size={20} weight={flags.has(currentQuestion.id) ? "fill" : "regular"} aria-hidden="true"/>{flags.has(currentQuestion.id) ? "Flagged" : "Flag question"}</button>
            <h2 ref={headingRef} tabIndex={-1} id={`question-${currentQuestion.id}-title`}>{currentQuestion.prompt}</h2>
            <div className="attempt-options" role="radiogroup" aria-labelledby={`question-${currentQuestion.id}-title`}>
              {currentQuestion.options.map((option) => (
                <label className="attempt-option" key={option.id}>
                  <input
                    checked={answers[currentQuestion.id] === option.id}
                    disabled={pending}
                    name={`question-${currentQuestion.id}`}
                    onChange={() => selectAnswer(currentQuestion.id, option.id)}
                    type="radio"
                    value={option.id}
                  />
                  <span>{option.text}</span>
                </label>
              ))}
            </div>
          </section>
        : null}

      <footer className="attempt-submit">
        <div className="attempt-submit__action attempt-navigation">
          <button className="button button--quiet" type="button" disabled={pending || currentIndex === 0} onClick={() => openQuestion(currentIndex - 1)}>Previous</button>
          <button className="button" type="button" disabled={pending} onClick={() => { if (currentIndex === questions.length - 1) setReviewOpen(true); else openQuestion(currentIndex + 1); }}>{currentIndex === questions.length - 1 ? "Review answers" : "Next question"}</button>
        </div>
        {currentIndex < questions.length - 1 ? reviewButton("attempt-review-open--mobile") : null}
      </footer>
      </div>}
    </form>
  );
}
