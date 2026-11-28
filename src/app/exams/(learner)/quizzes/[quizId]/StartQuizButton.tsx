"use client";

import { useEffect, useState } from "react";
import type { GroundSchoolRetryStatus } from "@/src/lib/ground-school-retry";
import { homeLoginHref } from "@/src/platform/auth/login-routing";
import { RetryLocalTime } from "../../RetryLocalTime";

export function StartQuizButton({ quizId, courseId, initialRetry, passMark }: {
  quizId: string;
  courseId?: string;
  initialRetry?: GroundSchoolRetryStatus | null;
  passMark?: number;
}) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string>();
  const [retry, setRetry] = useState(initialRetry);
  useEffect(() => {
    if (!retry) return;
    // The server supplies the wait. The browser clock only formats the date.
    const timer = window.setTimeout(() => setRetry(null), retry.remainingSeconds * 1_000);
    return () => window.clearTimeout(timer);
  }, [retry]);

  async function start() {
    setBusy(true);
    setError(undefined);
    try {
      const sessionResponse = await fetch("/exams/api/auth/session", { credentials: "include", cache: "no-store" });
      const body = await sessionResponse.json() as { session?: { csrfToken?: string } | null };
      if (!body.session?.csrfToken) {
        window.location.assign(homeLoginHref("exams", `/exams/quizzes/${quizId}${courseId ? `?courseId=${encodeURIComponent(courseId)}` : ""}`));
        return;
      }
      const startUrl = new URL(`/exams/api/quizzes/${encodeURIComponent(quizId)}/start`, window.location.origin);
      if (courseId) startUrl.searchParams.set("courseId", courseId);
      const response = await fetch(startUrl.pathname + startUrl.search, {
        method: "POST", credentials: "same-origin", headers: { "X-CSRF-Token": body.session.csrfToken },
      });
      if (response.status === 409) {
        const { retry } = await response.json() as { retry?: GroundSchoolRetryStatus };
        if (retry) {
          setRetry(retry);
          return;
        }
      }
      if (!response.ok) throw new Error("Unable to start this quiz");
      const result = await response.json() as { redirectTo?: string };
      if (!result.redirectTo?.startsWith("/")) throw new Error("Invalid start response");
      window.location.assign(result.redirectTo);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Unable to start this quiz");
    } finally {
      setBusy(false);
    }
  }

  return <div className="start-quiz-control">
    <button className={retry ? "button quiz-retry-locked" : "button"} type="button" disabled={busy || Boolean(retry)} onClick={start}>
      {busy ? "Starting." : retry ? "Retry locked" : "Start quiz"}
    </button>
    {retry ? <small className="quiz-retry-note" role="status">Score {retry.percentage}% · Pass mark {passMark}%<br />
      Next retry (your local time): <RetryLocalTime retryAt={retry.retryAt} /></small>
      : passMark !== undefined ? <small className="quiz-retry-note">Pass mark {passMark}%</small> : null}
    {error ? <small role="alert">{error}</small> : null}
  </div>;
}
