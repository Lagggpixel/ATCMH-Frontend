"use client";

import { type MutableRefObject, useEffect, useRef } from "react";

import { ATTEMPT_NAVIGATION_MESSAGE, createAttemptNavigationProtection, sendAttemptKeepalive } from "./attempt-navigation";
import {useConfirmation} from "@/src/platform/confirmation/ConfirmationProvider";

export interface AttemptNavigationCopy {
  title: string;
  message: string;
  confirmLabel: string;
  cancelLabel: string;
}

const DEFAULT_COPY: AttemptNavigationCopy = {title: "Leave this exam?", message: ATTEMPT_NAVIGATION_MESSAGE, confirmLabel: "Submit and leave", cancelLabel: "Continue exam"};

interface UseAttemptNavigationProtectionOptions {
  /** Wording for the leave dialog, read each time it opens. */
  getCopy?: () => AttemptNavigationCopy | undefined;
  active: boolean;
  quizId: string;
  answersRef: MutableRefObject<Record<string, string>>;
  onConfirmedNavigation(): Promise<boolean>;
  csrfToken?: string;
  renderedAttemptId?: string;
  embedded?: boolean;
}

export function useAttemptNavigationProtection({
  active,
  quizId,
  answersRef,
  onConfirmedNavigation,
  csrfToken,
  renderedAttemptId,
  embedded,
  getCopy,
}: UseAttemptNavigationProtectionOptions) {
  const callbackRef = useRef(onConfirmedNavigation);
  const getCopyRef = useRef(getCopy);
  const confirm = useConfirmation();

  useEffect(() => {
    callbackRef.current = onConfirmedNavigation;
    getCopyRef.current = getCopy;
  }, [onConfirmedNavigation, getCopy]);

  useEffect(() => {
    if (!active) return;

    const protection = createAttemptNavigationProtection({
      window,
      quizId,
      getAnswers: () => answersRef.current,
      onConfirmedNavigation: () => callbackRef.current(),
      confirmNavigation: () => confirm({...(getCopyRef.current?.() ?? DEFAULT_COPY), tone: "danger"}),
      sendKeepalive: (id, answers) => csrfToken ? sendAttemptKeepalive(id, answers, csrfToken, fetch, renderedAttemptId, embedded) : false,
    });
    protection.install();
    return () => protection.uninstall();
  }, [active, answersRef, csrfToken, quizId, renderedAttemptId, embedded, confirm]);
}
