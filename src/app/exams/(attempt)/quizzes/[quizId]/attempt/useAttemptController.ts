"use client";

import { useRouter } from "next/navigation";
import { useCallback, useEffect, useRef, useState } from "react";

import { submitLearnerAttempt } from "./actions";
import { coordinateAttemptSubmission, type AttemptQuestion } from "./attempt-form-model";
import { type AttemptNavigationCopy, useAttemptNavigationProtection } from "./useAttemptNavigationProtection";

export interface AttemptControllerOptions {
  quizId: string;
  questions: AttemptQuestion[];
  deadline: number | null;
  renderedAttemptId?: string;
  courseQuizHref?: string;
  /** Replaces the leave dialog wording; called when the dialog opens so counts stay current. */
  navigationCopy?: (answeredCount: number, total: number) => AttemptNavigationCopy;
}

/** State, timer, submission and leave protection shared by every attempt layout. */
export function useAttemptController({ deadline, quizId, questions, renderedAttemptId, courseQuizHref, navigationCopy }: AttemptControllerOptions) {
  const router = useRouter();
  const [answers, setAnswers] = useState<Record<string, string>>({});
  const [currentIndex, setCurrentIndex] = useState(0);
  const [reviewOpen, setReviewOpen] = useState(false);
  const [flags, setFlags] = useState<ReadonlySet<string>>(() => new Set());
  const [pending, setPending] = useState(false);
  const [navigationActive, setNavigationActive] = useState(true);
  const [error, setError] = useState<string>();
  const [secondsLeft, setSecondsLeft] = useState<number | null>(null);
  const submissionStarted = useRef(false);
  const timeoutAttempted = useRef(false);
  const answersRef = useRef(answers);
  const [csrfToken, setCsrfToken] = useState<string>();
  const headingRef = useRef<HTMLHeadingElement>(null);
  const errorRef = useRef<HTMLParagraphElement>(null);
  const firstView = useRef(true);

  useEffect(() => {
    if (firstView.current) { firstView.current = false; return; }
    headingRef.current?.focus({ preventScroll: true });
    if (courseQuizHref) headingRef.current?.scrollIntoView({ block: "nearest" });
    else window.scrollTo({ top: 0 });
  }, [courseQuizHref, currentIndex, reviewOpen]);

  useEffect(() => {
    if (error && reviewOpen) errorRef.current?.focus();
  }, [error, reviewOpen]);

  useEffect(() => {
    void fetch("/exams/api/auth/session", { credentials: "include", cache: "no-store" })
      .then((response) => response.json())
      .then((body: { session?: { csrfToken?: string } | null }) => setCsrfToken(body.session?.csrfToken))
      .catch(() => setCsrfToken(undefined));
  }, []);

  useEffect(() => {
    answersRef.current = answers;
  }, [answers]);

  const submit = useCallback(async (submissionReason: "manual" | "timeout", navigateOnSuccess = true): Promise<boolean> => {
    if (submissionStarted.current || !csrfToken) return false;
    setPending(true);
    setError(undefined);

    const result = await coordinateAttemptSubmission(
      submissionStarted,
      () => submitLearnerAttempt({ quizId, answers: answersRef.current, submissionReason, csrfToken, renderedAttemptId, embedded: Boolean(courseQuizHref) }),
    );
    if (result.status === "success") {
      setNavigationActive(false);
      if (navigateOnSuccess) {
        if (courseQuizHref) router.replace(`${courseQuizHref}&attempt=${encodeURIComponent(result.attemptId)}#course-quiz`);
        else router.push(`/exams/attempts/${encodeURIComponent(result.attemptId)}`);
      }
      return true;
    }
    if (result.status === "ignored") return false;

    setPending(false);
    setError(result.message);
    setReviewOpen(true);
    return false;
  }, [courseQuizHref, csrfToken, quizId, renderedAttemptId, router]);

  const copyRef = useRef(navigationCopy);
  useEffect(() => { copyRef.current = navigationCopy; }, [navigationCopy]);
  const getNavigationCopy = useCallback(() => {
    const answered = questions.filter(question => Boolean(answersRef.current[question.id])).length;
    return copyRef.current?.(answered, questions.length);
  }, [questions]);

  useAttemptNavigationProtection({
    active: navigationActive,
    quizId,
    renderedAttemptId,
    embedded: Boolean(courseQuizHref),
    answersRef,
    onConfirmedNavigation: () => submit("manual", false),
    csrfToken,
    getCopy: navigationCopy ? getNavigationCopy : undefined,
  });

  useEffect(() => {
    if (deadline === null || submissionStarted.current) return;

    const updateTimer = () => {
      const next = Math.max(0, deadline - Math.floor(Date.now() / 1_000));
      setSecondsLeft(next);
      if (next === 0 && !timeoutAttempted.current && csrfToken) {
        timeoutAttempted.current = true;
        void submit("timeout");
      }
    };
    updateTimer();
    const timer = window.setInterval(updateTimer, 250);
    return () => window.clearInterval(timer);
  }, [csrfToken, deadline, submit]);

  const timerText = secondsLeft === null ? "—"
    : `${Math.floor(secondsLeft / 60)}:${String(secondsLeft % 60).padStart(2, "0")}`;
  const answeredCount = questions.filter(question => Boolean(answers[question.id])).length;
  const openQuestion = (index: number) => {
    setCurrentIndex(index);
    setReviewOpen(false);
  };
  const selectAnswer = (questionId: string, optionId: string) => setAnswers((current) => {
    const next = { ...current, [questionId]: optionId };
    answersRef.current = next;
    return next;
  });
  const toggleFlag = (questionId: string) => setFlags(current => {
    const next = new Set(current);
    if (next.has(questionId)) next.delete(questionId);
    else next.add(questionId);
    return next;
  });

  return {
    answers, flags, currentIndex, reviewOpen, setReviewOpen, pending, error, csrfReady: Boolean(csrfToken),
    secondsLeft, timerText, answeredCount, headingRef, errorRef,
    openQuestion, selectAnswer, toggleFlag, submit,
  };
}
