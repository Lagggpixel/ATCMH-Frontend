import type { RowDataPacket } from "mysql2";
import type { WritableAttemptConnection } from "./attempt-service";
import { attemptIdForStart, type AttemptStart } from "./attempt-start-contract";
import { queryReadOnly } from "./db";
import { GROUND_SCHOOL_PASS_MARK } from "./ground-school-assessments";

const day = 86_400;

interface RetryState extends RowDataPacket {
  failure_number: number;
  retry_at: number;
  last_percentage: number;
  active_start: AttemptStart | string | null;
}

export interface GroundSchoolRetryStatus {
  retryAt: number;
  remainingSeconds: number;
  percentage: number;
}

export function nextGroundSchoolFailure(previous: number, now: number) {
  const failureNumber = previous % 3 + 1;
  return { failureNumber, retryAt: now + (failureNumber === 3 ? 14 : 1) * day };
}

function retryStatus(state: RetryState | undefined, now: number): GroundSchoolRetryStatus | null {
  return state && state.retry_at > now
    ? { retryAt: state.retry_at, remainingSeconds: state.retry_at - now, percentage: state.last_percentage }
    : null;
}

export async function readGroundSchoolRetry(quizId: string, discordId: string) {
  const [state] = await queryReadOnly<Array<RetryState & { now_seconds: number }>>(
    `SELECT retry_at, last_percentage, UNIX_TIMESTAMP() AS now_seconds
       FROM ground_school_quiz_retry WHERE quiz_id = ? AND learner_discord_id = ?`,
    [quizId, discordId],
  );
  return retryStatus(state, state?.now_seconds ?? 0);
}

export interface GroundSchoolRetryState {
  /** 0 before any miss; 1-3 after the latest miss in the current cycle. */
  failureNumber: number;
  lock: GroundSchoolRetryStatus | null;
  /** The failed attempt that started the current lock, when one is active. */
  lockedAttemptId: string | null;
}

/** Seconds the learner will wait after their next miss, given the current cycle. */
export function nextGroundSchoolWaitSeconds(failureNumber: number) {
  return nextGroundSchoolFailure(failureNumber, 0).retryAt;
}

export async function readGroundSchoolRetryState(quizId: string, discordId: string): Promise<GroundSchoolRetryState> {
  const [state] = await queryReadOnly<Array<RetryState & { now_seconds: number; locked_attempt_id: string | null }>>(
    `SELECT r.failure_number, r.retry_at, r.last_percentage, UNIX_TIMESTAMP() AS now_seconds,
            (SELECT f.attempt_id FROM ground_school_quiz_failures f
              WHERE f.learner_discord_id = r.learner_discord_id AND f.retry_at = r.retry_at
              ORDER BY f.recorded_at DESC LIMIT 1) AS locked_attempt_id
       FROM ground_school_quiz_retry r WHERE r.quiz_id = ? AND r.learner_discord_id = ?`,
    [quizId, discordId],
  );
  const lock = retryStatus(state, state?.now_seconds ?? 0);
  return {
    failureNumber: state?.failure_number ?? 0,
    lock,
    lockedAttemptId: lock ? state?.locked_attempt_id ?? null : null,
  };
}

export async function readGroundSchoolFailure(attemptId: string): Promise<number | null> {
  const [failure] = await queryReadOnly<Array<RowDataPacket & { retry_at: number }>>(
    "SELECT retry_at FROM ground_school_quiz_failures WHERE attempt_id = ?", [attemptId],
  );
  return failure?.retry_at ?? null;
}

function activeStart(state: RetryState | undefined): AttemptStart | null {
  return typeof state?.active_start === "string" ? JSON.parse(state.active_start) : state?.active_start ?? null;
}

export async function isCurrentGroundSchoolStart(start: AttemptStart) {
  const [state] = await queryReadOnly<RetryState[]>(
    `SELECT active_start FROM ground_school_quiz_retry
       WHERE quiz_id = ? AND learner_discord_id = ? AND retry_at <= UNIX_TIMESTAMP()`,
    [start.quizId, start.discordId],
  );
  const current = activeStart(state);
  return current !== null && attemptIdForStart(current) === attemptIdForStart(start);
}

async function lockRetryState(connection: WritableAttemptConnection, quizId: string, discordId: string) {
  const [rows] = await connection.execute<RetryState[]>(
    `SELECT failure_number, retry_at, last_percentage, active_start FROM ground_school_quiz_retry
       WHERE quiz_id = ? AND learner_discord_id = ? FOR UPDATE`,
    [quizId, discordId],
  );
  return rows[0];
}

async function databaseNow(connection: WritableAttemptConnection) {
  const [[row]] = await connection.execute<Array<RowDataPacket & { now_seconds: number }>>("SELECT UNIX_TIMESTAMP() AS now_seconds");
  return row.now_seconds;
}

/** Call in the same transaction as the start audit event. */
export async function startGroundSchoolAttempt(
  connection: WritableAttemptConnection,
  quizId: string,
  discordId: string,
  createStart: (now: number) => AttemptStart,
): Promise<{ lock: GroundSchoolRetryStatus } | { start: AttemptStart; created: boolean }> {
  await connection.execute(
    `INSERT INTO ground_school_quiz_retry (quiz_id, learner_discord_id) VALUES (?, ?)
     ON DUPLICATE KEY UPDATE quiz_id = ground_school_quiz_retry.quiz_id`,
    [quizId, discordId],
  );
  const state = await lockRetryState(connection, quizId, discordId);
  const now = await databaseNow(connection);
  const lock = retryStatus(state, now);
  if (lock) return { lock };
  const current = activeStart(state);
  if (current && (current.deadline === null || current.deadline > now)) return { start: current, created: false };

  const start = createStart(now);
  await connection.execute(
    "UPDATE ground_school_quiz_retry SET active_start = ? WHERE quiz_id = ? AND learner_discord_id = ?",
    [JSON.stringify(start), quizId, discordId],
  );
  return { start, created: true };
}

/** Serialize the grade, cooldown and outbox enqueue with starts and other submissions. */
export async function gradeGroundSchoolAttempt<T extends { percentage: number }>(
  connection: WritableAttemptConnection,
  start: AttemptStart,
  quizTitle: string,
  grade: (submittedAt: Date) => Promise<T>,
): Promise<{ result: T; failed: boolean; submittedAt: Date } | null> {
  const { quizId, discordId } = start;
  const state = await lockRetryState(connection, quizId, discordId);
  const current = activeStart(state);
  if (!current || attemptIdForStart(current) !== attemptIdForStart(start)) return null;
  const now = await databaseNow(connection);
  if (retryStatus(state, now)) return null;
  const submittedAt = new Date(now * 1_000);
  const result = await grade(submittedAt);
  const failed = result.percentage < GROUND_SCHOOL_PASS_MARK;
  if (failed) {
    const { failureNumber, retryAt } = nextGroundSchoolFailure(state.failure_number, now);
    await connection.execute(
      `UPDATE ground_school_quiz_retry SET active_start = NULL, failure_number = ?, retry_at = ?, last_percentage = ?
       WHERE quiz_id = ? AND learner_discord_id = ?`,
      [failureNumber, retryAt, result.percentage, quizId, discordId],
    );
    await connection.execute(
      `INSERT INTO ground_school_quiz_failures
       (attempt_id, learner_discord_id, quiz_title, percentage, retry_at, recorded_at, next_attempt_at)
       VALUES (?, ?, ?, ?, ?, ?, ?)`,
      [attemptIdForStart(start), discordId, quizTitle, result.percentage, retryAt, now, now],
    );
  } else {
    await connection.execute(
      "UPDATE ground_school_quiz_retry SET active_start = NULL WHERE quiz_id = ? AND learner_discord_id = ?",
      [quizId, discordId],
    );
  }
  return { result, failed, submittedAt };
}
