import { NextResponse } from "next/server";

import { attemptIdForStart, attemptStartCookieName, createAttemptStart, createAttemptStartData, readAttemptStart, signAttemptStart, type AttemptStart } from "@/src/lib/attempt-start-contract";
import { attemptStartedAuditEvent } from "@/src/lib/attempt-audit";
import { emitDashboardAuditEvent } from "@/src/lib/dashboard-audit-client";
import { getQuizForLearner } from "@/src/lib/exams-repository";
import { getVerifiedLearnerIdentity } from "@/src/lib/learner-session";
import { resolveLearnerAccess } from "@/src/lib/learner-access";
import { authorizeLearnerMutation } from "@/src/lib/browser-session";
import { attemptCookieOptions } from "@/src/lib/exams-cookie";
import { getAppBaseUrl } from "@/src/lib/app-url";
import { isCourseId, isPublishedCourseQuiz } from "@/src/lib/course-api-client";
import { groundSchoolAssessmentCourse } from "@/src/lib/ground-school-assessments";
import { startGroundSchoolAttempt } from "@/src/lib/ground-school-retry";
import { withWriteTransaction } from "@/src/lib/db";

export const runtime = "nodejs";

export async function POST(request: Request, { params }: { params: Promise<{ quizId: string }> }) {
  const { quizId } = await params;
  if (!await authorizeLearnerMutation(request.headers.get("origin"), request.headers.get("cookie"), request.headers.get("X-CSRF-Token"))) {
    return Response.json({ error: "Forbidden" }, { status: 403 });
  }
  const identity = await getVerifiedLearnerIdentity();
  if (!identity) return Response.json({ error: "Unauthorized" }, { status: 401 });

  const search = new URL(request.url).searchParams;
  const requestedCourseIdValue = search.get("courseId");
  const requestedCourseId = requestedCourseIdValue && isCourseId(requestedCourseIdValue) ? requestedCourseIdValue : undefined;
  const embedded = search.get("embedded") === "1";
  if (embedded && (!requestedCourseId || !await isPublishedCourseQuiz(requestedCourseId, quizId))) {
    return new Response("Quiz not found", { status: 404 });
  }
  const access = await resolveLearnerAccess(identity.discordId);
  const quiz = await (requestedCourseId
    ? getQuizForLearner(quizId, {...access, courseId: requestedCourseId})
    : getQuizForLearner(quizId, access)).catch(() => null);
  if (!quiz) return new Response("Quiz not found", { status: 404 });
  const secret = process.env.EXAMS_LEARNER_SESSION_SECRET;
  if (!secret || secret.length < 32) return new Response("Exam sessions are not configured", { status: 503 });

  const cookieName = attemptStartCookieName(quiz.id, embedded);
  const attemptUrl = `/exams/quizzes/${encodeURIComponent(quiz.id)}/attempt`;
  const cookieOptions = {
    ...attemptCookieOptions(getAppBaseUrl().origin, embedded),
    maxAge: Math.max(8 * 60 * 60, quiz.timeLimitSeconds + 60 * 60),
  };
  const recordStart = (start: AttemptStart) => emitDashboardAuditEvent(attemptStartedAuditEvent({
    attemptId: attemptIdForStart(start),
    quizId: quiz.id,
    learnerDiscordId: identity.discordId,
    learnerAccountId: identity.accountId,
    actorDiscordId: identity.realActorDiscordId,
    actorAccountId: identity.realActorAccountId,
    impersonating: identity.impersonating,
    startedAt: new Date(start.startedAt * 1_000),
  }));
  const assessmentCourse = groundSchoolAssessmentCourse(quiz.id);
  if (assessmentCourse) {
    try {
      const result = await withWriteTransaction(async (connection) => {
        const result = await startGroundSchoolAttempt(connection, quiz.id, identity.discordId,
          (now) => createAttemptStartData({
            discordId: identity.discordId, quizId: quiz.id, courseId: assessmentCourse, timeLimitSeconds: quiz.timeLimitSeconds,
          }, now));
        if ("start" in result && result.created) await recordStart(result.start);
        return result;
      });
      if ("lock" in result) return Response.json({ retry: result.lock }, { status: 409 });
      const response = NextResponse.json({ redirectTo: attemptUrl });
      response.cookies.set(cookieName, signAttemptStart(secret, result.start), cookieOptions);
      return response;
    } catch {
      return Response.json({ error: "Unable to start attempt. Please try again." }, { status: 503 });
    }
  }

  const requestCookies = request.headers.get("cookie") ?? "";
  const existingToken = requestCookies.split(";").map((part) => part.trim()).find((part) => part.startsWith(`${cookieName}=`))?.slice(cookieName.length + 1);
  const existing = readAttemptStart(secret, existingToken, identity.discordId, quiz.id);
  // A quiz can be linked from more than one course. Keep an attempt start
  // tied to the course that authorized it instead of reusing a token from a
  // different course context (or from the standalone quiz page).
  const usableExisting = existing?.courseId === requestedCourseId ? existing : undefined;
  const response = NextResponse.json({ redirectTo: attemptUrl });
  if (!usableExisting) {
    const start = createAttemptStart(secret, { discordId: identity.discordId, quizId: quiz.id, courseId: requestedCourseId, timeLimitSeconds: quiz.timeLimitSeconds });
    response.cookies.set(cookieName, start.token, cookieOptions);
    try {
      await recordStart(start);
    } catch {
      // The remote Dashboard may be offline, but the local durable record is required.
      return Response.json({error: "Unable to start attempt. Please try again."}, {status: 503});
    }
  }
  return response;
}
