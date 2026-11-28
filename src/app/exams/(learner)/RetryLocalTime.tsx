"use client";

import { useSyncExternalStore } from "react";

const subscribe = () => () => {};
const browserReady = () => true;
const serverReady = () => false;

export function RetryLocalTime({ retryAt }: { retryAt: number }) {
  const ready = useSyncExternalStore(subscribe, browserReady, serverReady);
  const date = new Date(retryAt * 1_000);
  return (
    <time dateTime={date.toISOString()}>
      {ready ? new Intl.DateTimeFormat(undefined, {
        year: "numeric", month: "short", day: "numeric", hour: "numeric", minute: "2-digit", timeZoneName: "short",
      }).format(date) : "Loading local time…"}
    </time>
  );
}
