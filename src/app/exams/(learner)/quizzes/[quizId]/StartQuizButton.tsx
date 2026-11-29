"use client";

import { useEffect, useState, useSyncExternalStore } from "react";
import type { GroundSchoolRetryStatus } from "@/src/lib/ground-school-retry";
import { homeLoginHref } from "@/src/platform/auth/login-routing";
import { RetryLocalTime } from "../../RetryLocalTime";

export function StartQuizButton({ quizId, courseId, initialRetry, passMark, courseQuizHref }: {
  quizId: string;
  courseId?: string;
  initialRetry?: GroundSchoolRetryStatus | null;
  passMark?: number;
  courseQuizHref?: string;
}) {
  const ready = useSyncExternalStore(() => () => {}, () => true, () => false);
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
        window.location.assign(homeLoginHref("exams", courseQuizHref ?? `/exams/quizzes/${quizId}${courseId ? `?courseId=${encodeURIComponent(courseId)}` : ""}`));
        return;
      }
      const startUrl = new URL(`/exams/api/quizzes/${encodeURIComponent(quizId)}/start`, window.location.origin);
      if (courseId) startUrl.searchParams.set("courseId", courseId);
      if (courseQuizHref) startUrl.searchParams.set("embedded", "1");
      const response = await fetch(startUrl.pathname + startUrl.search, {
        method: "POST", credentials: "same-origin", headers: { "X-CSRF-Token": body.session.csrfToken },
      });
      if (response.status === 409) {
        const { retry } = await response.json() as { retry?: GroundSchoolRetryStatus };
        if (retry) {
          // Embedded Ground School quizzes render their own waiting card on the server.
          if (courseQuizHref) {
            window.location.reload();
            return;
          }
          setRetry(retry);
          return;
        }
      }
      if (!response.ok) throw new Error("Unable to start this quiz");
      const result = await response.json() as { redirectTo?: string };
      if (!result.redirectTo?.startsWith("/")) throw new Error("Invalid start response");
      window.location.assign(courseQuizHref ? `${courseQuizHref}&attempt=active#course-quiz` : result.redirectTo);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Unable to start this quiz");
    } finally {
      setBusy(false);
    }
  }

  return <div className="start-quiz-control">
    <button className={retry ? "button quiz-retry-locked" : "button"} type="button" disabled={!ready || busy || Boolean(retry)} onClick={start}>
      {busy ? "Starting." : retry ? "Retry locked" : "Start quiz"}
    </button>
    {retry ? <small className="quiz-retry-note" role="status">Score {retry.percentage}% · Pass mark {passMark}%<br />
      Next retry (your local time): <RetryLocalTime retryAt={retry.retryAt} /></small>
      : passMark !== undefined ? <small className="quiz-retry-note">Pass mark {passMark}%</small> : null}
    {error ? <small role="alert">{error}</small> : null}
  </div>;
}
