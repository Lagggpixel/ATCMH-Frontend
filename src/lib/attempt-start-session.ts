import "server-only";

import { cookies } from "next/headers";

import { attemptStartCookieName, readAttemptStart } from "./attempt-start-contract";
import { getAppBaseUrl } from "./app-url";
import { attemptCookieOptions } from "./exams-cookie";

export async function getVerifiedAttemptStart(discordId: string, quizId: string, embedded = false) {
  const secret = process.env.EXAMS_LEARNER_SESSION_SECRET;
  if (!secret) return undefined;
  return readAttemptStart(secret, (await cookies()).get(attemptStartCookieName(quizId, embedded))?.value, discordId, quizId);
}

export async function clearAttemptStart(quizId: string, embedded = false) {
  (await cookies()).set(attemptStartCookieName(quizId, embedded), "", {
    ...attemptCookieOptions(getAppBaseUrl().origin, embedded), maxAge: 0,
  });
}
