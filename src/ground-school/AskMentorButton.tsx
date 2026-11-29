"use client";

import { openGroundSchoolChat } from "./ground-school-chat-client";
import styles from "./GroundSchoolQuiz.module.css";

/** Opens the Ground School support chat, as a next-step tile or a plain button. */
export default function AskMentorButton({ variant }: { variant: "tile" | "button" }) {
  if (variant === "button") return <button type="button" className={styles.secondaryButton} onClick={openGroundSchoolChat}>Ask a mentor</button>;
  return <button type="button" className={styles.stepTile} onClick={openGroundSchoolChat}>
    <strong>Ask a mentor</strong>
    <span>Opens Support chat</span>
  </button>;
}
