"use client";

import { useEffect, useState, useSyncExternalStore } from "react";
import { remainingLabel, remainingShortLabel } from "./ground-school-quiz-copy";

const subscribe = () => () => {};

/** Seconds left on a lock, counted from the server's figure; reloads the page when it opens. */
function useRemaining(remainingSeconds: number) {
  const [left, setLeft] = useState(remainingSeconds);
  useEffect(() => {
    const started = Date.now();
    const tick = () => {
      const next = remainingSeconds - Math.floor((Date.now() - started) / 1_000);
      setLeft(Math.max(0, next));
      if (next <= 0) window.location.reload();
    };
    const timer = window.setInterval(tick, 15_000);
    const opening = window.setTimeout(tick, remainingSeconds * 1_000 + 500);
    return () => { window.clearInterval(timer); window.clearTimeout(opening); };
  }, [remainingSeconds]);
  return left;
}

export function RetryOpensAt({ retryAt }: { retryAt: number }) {
  const ready = useSyncExternalStore(subscribe, () => true, () => false);
  const date = new Date(retryAt * 1_000);
  const day = ready ? date.toLocaleDateString(undefined, { weekday: "short", day: "numeric", month: "short" }) : "";
  const time = ready ? date.toLocaleTimeString(undefined, { hour: "numeric", minute: "2-digit" }) : "";
  return <time dateTime={date.toISOString()}>{ready ? `${day} at ${time}` : "loading your local time"}</time>;
}

export function RetryCountdown({ remainingSeconds }: { remainingSeconds: number }) {
  return <>{remainingLabel(useRemaining(remainingSeconds))}</>;
}

export function RetryLockedButton({ remainingSeconds, className }: { remainingSeconds: number; className?: string }) {
  const left = useRemaining(remainingSeconds);
  return <button type="button" className={className} disabled>Opens in {remainingShortLabel(left)}</button>;
}
