"use client";

import { useState } from "react";
import styles from "./GroundSchoolQuiz.module.css";

export interface QuizAnswerItem {
  number: number;
  prompt: string;
  selectedText: string | null;
  correctText: string | null;
  state: "correct" | "incorrect" | "unanswered" | "selected";
}

function Answer({ item }: { item: QuizAnswerItem }) {
  return <li className={styles.answer} data-state={item.state}>
    <p className={styles.answerNumber}>Question {item.number}<span>{item.state === "correct" ? "Correct" : item.state === "incorrect" ? "Incorrect" : item.state === "unanswered" ? "No answer" : "Answered"}</span></p>
    <p className={styles.answerPrompt}>{item.prompt}</p>
    <p className={styles.answerGiven}>{item.selectedText === null ? "No answer" : <>Your answer: {item.selectedText}</>}</p>
    {item.state !== "correct" && item.correctText ? <p className={styles.answerCorrect}>Correct: {item.correctText}</p> : null}
  </li>;
}

/** Missed questions first, in a scrolling list, with a switch to every answer. */
export default function QuizAnswerList({ items, headingId }: { items: QuizAnswerItem[]; headingId: string }) {
  const missed = items.filter(item => item.state === "incorrect" || item.state === "unanswered");
  const marked = items.some(item => item.state !== "selected");
  const [showAll, setShowAll] = useState(!marked || missed.length === 0);
  const shown = showAll ? items : missed;
  const heading = !marked ? "Your answers" : showAll ? `All ${items.length} answers` : `Go over the ${missed.length} you got incorrect`;
  return <section className={styles.answers} aria-labelledby={headingId}>
    <div className={styles.answersHeading}>
      <h4 id={headingId}>{heading}</h4>
      {marked && missed.length > 0 ? <button type="button" className={styles.textButton} aria-pressed={showAll} onClick={() => setShowAll(value => !value)}>
        {showAll ? "Show incorrect only" : `Show all ${items.length}`}
      </button> : null}
    </div>
    <ol className={styles.answerList} tabIndex={0} aria-label={heading}>
      {shown.map(item => <Answer key={item.number} item={item}/>)}
    </ol>
  </section>;
}
