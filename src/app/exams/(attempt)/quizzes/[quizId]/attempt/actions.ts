"use server";

import type { FeedbackMode, SnapshotQuestion, StoredAttempt, WritableAttemptConnection } from "@/src/lib/attempt-service";
import type { Quiz } from "@/src/lib/exams-repository";
import type { LearnerIdentity } from "@/src/lib/learner-identity";
import type { AttemptStart } from "@/src/lib/attempt-start-contract";
import type { LearnerAccessContext } from "@/src/lib/learner-access";
import type { DashboardAuditEvent } from "@/src/lib/dashboard-audit-client";
import { attemptIdForStart, orderAttemptQuestions } from "@/src/lib/attempt-start-contract";
import { normalizeFeedbackMode } from "@/src/lib/attempt-service";
import { attemptCompletedAuditEvent } from "@/src/lib/attempt-audit";
import { groundSchoolAssessmentCourse } from "@/src/lib/ground-school-assessments";
import { gradeGroundSchoolAttempt } from "@/src/lib/ground-school-retry";

const SUBMISSION_ERROR = "Unable to submit attempt.";

export interface LearnerSubmissionInput {
  quizId: string;
  answers: Record<string, string | undefined>;
  submissionReason: "manual" | "timeout";
  renderedAttemptId?: string;
  embedded?: boolean;
}

interface AttemptResult {
  score: number;
  total: number;
  percentage: number;
}

export interface LearnerSubmissionDependencies {
  getVerifiedLearnerIdentity(): Promise<LearnerIdentity | undefined>;
  resolveLearnerAccess(discordId: string): Promise<LearnerAccessContext>;
  getQuizForLearner(quizId: string, context: LearnerAccessContext): Promise<Quiz | null>;
  getVerifiedAttemptStart(discordId: string, quizId: string): Promise<AttemptStart | undefined>;
  getAttemptByReference(id: string): Promise<StoredAttempt | null>;
  validateSubmittedAnswers(
    questions: readonly SnapshotQuestion[],
    answers: Readonly<Record<string, string | undefined>>,
  ): Record<string, string | undefined>;
  withWriteTransaction<T>(fn: (connection: WritableAttemptConnection) => Promise<T>): Promise<T>;
  submitAttempt(connection: WritableAttemptConnection, input: {
    attemptId: string;
    attemptCode: string;
    quizId: string;
    studentDiscordId: string;
    submittedAt: Date;
    answers: Record<string, string | undefined>;
    questions: readonly SnapshotQuestion[];
    submissionReason: "manual" | "timeout";
    feedbackMode: FeedbackMode;
  }): Promise<AttemptResult>;
  sendAttemptAuditEvent?(event: DashboardAuditEvent): Promise<unknown>;
  now(): Date;
  logSubmissionFailure(stage: string, classification: { errorClass: string; errorCode?: string }): void;
}

function classifySubmissionFailure(error: unknown): { errorClass: string; errorCode?: string } {
  if (!(error instanceof Error)) return { errorClass: "UnknownError" };
  const errorClass = /^[A-Za-z]*Error$/.test(error.name) ? error.name : "Error";
  const code = "code" in error && typeof error.code === "string" && /^[A-Z0-9_]{1,64}$/.test(error.code)
    ? error.code
    : undefined;
  return code ? { errorClass, errorCode: code } : { errorClass };
}

function isDuplicateEntryError(error: unknown): boolean {
  return error instanceof Error && "code" in error && error.code === "ER_DUP_ENTRY";
}

export async function executeLearnerSubmission(
  dependencies: LearnerSubmissionDependencies,
  input: LearnerSubmissionInput,
): Promise<{ attemptId: string } | { error: string }> {
  if (input.submissionReason !== "manual" && input.submissionReason !== "timeout") {
    return { error: SUBMISSION_ERROR };
  }

  let failureStage = "authenticate";

  try {
    const identity = await dependencies.getVerifiedLearnerIdentity();
    if (!identity) return { error: SUBMISSION_ERROR };

    failureStage = "authorize_quiz";
    const attemptStart = await dependencies.getVerifiedAttemptStart(identity.discordId, input.quizId);
    const access = await dependencies.resolveLearnerAccess(identity.discordId);
    const quiz = attemptStart?.courseId
      ? await dependencies.getQuizForLearner(input.quizId, {...access, courseId: attemptStart.courseId})
      : await dependencies.getQuizForLearner(input.quizId, access);
    if (!quiz) return { error: SUBMISSION_ERROR };
    const covered = Boolean(groundSchoolAssessmentCourse(quiz.id));
    const renderedId = input.renderedAttemptId;
    const recoverAttempt = async (attemptId: string) => {
      const existing = await dependencies.getAttemptByReference(attemptId);
      return existing?.studentDiscordId === identity.discordId && existing.quizId === quiz.id
        ? { attemptId }
        : { error: SUBMISSION_ERROR };
    };
    if (covered || input.embedded === true) {
      if (typeof renderedId !== "string" || !/^[a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/.test(renderedId)) {
        return { error: SUBMISSION_ERROR };
      }
      if (!attemptStart || attemptIdForStart(attemptStart) !== renderedId) return await recoverAttempt(renderedId);
    }
    if (!attemptStart) return { error: SUBMISSION_ERROR };
    const feedbackMode = normalizeFeedbackMode(quiz.feedbackMode);
    if (!feedbackMode) return { error: SUBMISSION_ERROR };

    const receivedAt = dependencies.now();
    const expired = attemptStart.deadline !== null && Math.floor(receivedAt.getTime() / 1_000) >= attemptStart.deadline;
    const submissionReason = expired ? "timeout" : "manual";
    if (!covered && submissionReason !== input.submissionReason) return { error: SUBMISSION_ERROR };

    failureStage = "validate_answers";
    const attemptQuestions = orderAttemptQuestions(quiz.questions, quiz.randomizeQuestions, attemptStart.nonce);
    const answers = dependencies.validateSubmittedAnswers(attemptQuestions, input.answers);
    const attemptId = attemptIdForStart(attemptStart);
    const attemptCode = attemptId.replace(/-/g, "");
    failureStage = "persist_attempt";
    try {
      const saved = await dependencies.withWriteTransaction(async (connection) => {
        const grade = (submittedAt: Date) => {
          // Use request time for deadline eligibility even if the transaction waits for a lock.
          if (submissionReason !== input.submissionReason) throw new Error("Wrong submission reason for the deadline");
          return dependencies.submitAttempt(connection, {
            attemptId, attemptCode, quizId: quiz.id, studentDiscordId: identity.discordId,
            submittedAt, answers, questions: attemptQuestions, submissionReason, feedbackMode,
          });
        };
        const completion = covered
          ? await gradeGroundSchoolAttempt(connection, attemptStart, quiz.title, grade)
          : { result: await grade(receivedAt), failed: false, submittedAt: receivedAt };
        if (!completion) return false;
        await dependencies.sendAttemptAuditEvent?.(attemptCompletedAuditEvent({
          attemptId, attemptCode, quizId: quiz.id, quizTitle: quiz.title,
          learnerDiscordId: identity.discordId, learnerAccountId: identity.accountId,
          actorDiscordId: identity.realActorDiscordId, actorAccountId: identity.realActorAccountId,
          impersonating: identity.impersonating, score: completion.result.score, total: completion.result.total,
          percentage: completion.result.percentage, submissionReason,
          submittedAt: completion.submittedAt, groundSchoolFailure: completion.failed,
        }));
        return true;
      });
      return saved ? { attemptId } : await recoverAttempt(attemptId);
    } catch (error) {
      if (!isDuplicateEntryError(error)) throw error;
      const existing = await recoverAttempt(attemptId);
      if ("attemptId" in existing) return existing;
      throw error;
    }
  } catch (error) {
    try {
      dependencies.logSubmissionFailure(failureStage, classifySubmissionFailure(error));
    } catch {
      // Logging is best effort and must not replace the stable learner-facing response.
    }
    return { error: SUBMISSION_ERROR };
  }
}

export async function submitLearnerAttempt(
  input: LearnerSubmissionInput & { csrfToken: string },
): Promise<{ attemptId: string } | { error: string }> {
  const [nextHeaders, browserSession] = await Promise.all([
    import("next/headers"), import("@/src/lib/browser-session"),
  ]);
  const requestHeaders = await nextHeaders.headers();
  const cookieHeader = (await nextHeaders.cookies()).toString();
  if (!await browserSession.authorizeLearnerMutation(requestHeaders.get("origin"), cookieHeader, input.csrfToken)) {
    return { error: SUBMISSION_ERROR };
  }
  const [session, attemptStartSession, access, repository, attemptService, database, audit] = await Promise.all([
    import("@/src/lib/learner-session"),
    import("@/src/lib/attempt-start-session"),
    import("@/src/lib/learner-access"),
    import("@/src/lib/exams-repository"),
    import("@/src/lib/attempt-service"),
    import("@/src/lib/db"),
    import("@/src/lib/dashboard-audit-client"),
  ]);

  const result = await executeLearnerSubmission({
    getVerifiedLearnerIdentity: session.getVerifiedLearnerIdentity,
    resolveLearnerAccess: access.resolveLearnerAccess,
    getVerifiedAttemptStart: (discordId, quizId) => attemptStartSession.getVerifiedAttemptStart(discordId, quizId, input.embedded === true),
    getQuizForLearner: repository.getQuizForLearner,
    getAttemptByReference: repository.getAttemptByReference,
    validateSubmittedAnswers: attemptService.validateSubmittedAnswers,
    withWriteTransaction: database.withWriteTransaction,
    submitAttempt: attemptService.submitAttempt,
    sendAttemptAuditEvent: audit.emitDashboardAuditEvent,
    now: () => new Date(),
    logSubmissionFailure: (stage, classification) => {
      console.error("Quiz submission failed", { stage, ...classification });
    },
  }, input);
  // A response from an older tab must not clear a cookie issued by a more recent start.
  if ("attemptId" in result && !groundSchoolAssessmentCourse(input.quizId)) {
    await attemptStartSession.clearAttemptStart(input.quizId, input.embedded === true);
  }
  return result;
}
