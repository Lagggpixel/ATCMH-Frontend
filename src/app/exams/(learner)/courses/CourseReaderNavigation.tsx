"use client";

import { type ReactNode, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { ApiUtils } from "@/src/dashboard/utils/ApiUtils";
import {GROUND_SCHOOL_FINAL_COURSE_ID} from "@/src/lib/ground-school-assessments";
import styles from "./CourseReader.module.css";

/** The element that actually scrolls the reader: its own pane on desktop, otherwise the page. */
function readerScrollContainer(from?: Element | null): HTMLElement {
  for (let element = from ?? document.querySelector("[data-course-reader-content]"); element && element !== document.body; element = element.parentElement) {
    const overflowY = getComputedStyle(element).overflowY;
    if ((overflowY === "auto" || overflowY === "scroll") && element.scrollHeight > element.clientHeight) return element as HTMLElement;
  }
  return (document.scrollingElement ?? document.documentElement) as HTMLElement;
}

/**
 * Glides the reader back to the top (instantly when the learner prefers reduced motion), then runs
 * `navigate` once the scroll settles, so the incoming lesson cannot interrupt the animation.
 */
function scrollReaderToTop(from?: Element | null, navigate?: () => void) {
  const container = readerScrollContainer(from);
  const reduce = window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;
  if (!navigate) {
    container.scrollTo({ top: 0, behavior: reduce ? "auto" : "smooth" });
    return;
  }
  if (reduce || container.scrollTop <= 0) {
    container.scrollTo({ top: 0 });
    navigate();
    return;
  }
  let done = false;
  const finish = () => {
    if (done) return;
    done = true;
    window.clearTimeout(timer);
    container.removeEventListener("scrollend", finish);
    navigate();
  };
  const timer = window.setTimeout(finish, 350);
  container.addEventListener("scrollend", finish, { once: true });
  container.scrollTo({ top: 0, behavior: "smooth" });
}

/** A Previous or Next link that glides back to the top instead of jumping. */
export function CourseReaderLink({ href, className, label, children }: { href: string; className?: string; label: string; children: ReactNode }) {
  const router = useRouter();
  return <a href={href} className={className} aria-label={label} onClick={event => {
    if (event.defaultPrevented || event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
    event.preventDefault();
    scrollReaderToTop(event.currentTarget, () => router.push(href, { scroll: false }));
  }}>{children}</a>;
}

/** Next on a subsection that is not yet complete: saves completion, then moves on. */
export function CourseReaderCompleteNext({ courseId, sectionId, nextHref, finishHref, disabled, label, children }: {
  courseId: string;
  sectionId: string;
  /** Absent on the last subsection: completing it stays on the page unless `finishHref` is set. */
  nextHref?: string;
  /** Last subsection only: where to go once completion is saved (for example the Ground School home). */
  finishHref?: string;
  disabled: boolean;
  label: string;
  children: ReactNode;
}) {
  const router = useRouter();
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const actionRef = useRef<HTMLSpanElement>(null);

  const complete = async () => {
    setPending(true);
    setError(null);
    try {
      const sessionResponse = await fetch("/exams/api/auth/session", { credentials: "include", cache: "no-store" });
      const sessionBody = await sessionResponse.json() as { session?: { csrfToken?: string } | null };
      const csrfToken = sessionBody.session?.csrfToken;
      if (!csrfToken) throw new Error("Your ATCMH session has expired. Please sign in again.");
      const response = await fetch(`${ApiUtils.apiOrigin}/courses/${encodeURIComponent(courseId)}/sections/${encodeURIComponent(sectionId)}/complete`, {
        method: "POST",
        credentials: "include",
        headers: { "X-CSRF-Token": csrfToken },
      });
      const body = await response.json().catch(() => ({})) as { error?: string };
      if (!response.ok) throw new Error(body.error || "We could not save your course progress.");
      if (nextHref) {
        scrollReaderToTop(actionRef.current, () => router.push(nextHref, { scroll: false }));
      } else if (finishHref) {
        // Leave `pending` set: the button stays disabled until the destination replaces this page.
        router.push(finishHref);
      } else {
        router.refresh();
        if (courseId === GROUND_SCHOOL_FINAL_COURSE_ID) {
          scrollReaderToTop(actionRef.current);
        }
      }
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : String(reason));
      setPending(false);
    }
  };

  return <span ref={actionRef} className={styles.nextAction}>
    {error ? <span className={styles.error} role="alert">{error}</span> : null}
    <button type="button" className={styles.nextLink} aria-label={label} disabled={disabled || pending} aria-busy={pending} onClick={() => void complete()}>
      {pending ? "Saving…" : children}
    </button>
  </span>;
}
