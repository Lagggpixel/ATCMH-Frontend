"use client";

import { type ReactNode, useState } from "react";
import { useRouter } from "next/navigation";
import { ApiUtils } from "@/src/dashboard/utils/ApiUtils";
import {GROUND_SCHOOL_FINAL_COURSE_ID} from "@/src/lib/ground-school-assessments";
import styles from "./CourseReader.module.css";

/** Scrolls the reader back to the top, smoothly unless the learner prefers reduced motion. */
function scrollReaderToTop() {
  const reduce = window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;
  window.scrollTo({ top: 0, behavior: reduce ? "auto" : "smooth" });
}

/** A Previous or Next link that glides back to the top instead of jumping. */
export function CourseReaderLink({ href, className, label, children }: { href: string; className?: string; label: string; children: ReactNode }) {
  const router = useRouter();
  return <a href={href} className={className} aria-label={label} onClick={event => {
    if (event.defaultPrevented || event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
    event.preventDefault();
    scrollReaderToTop();
    router.push(href, { scroll: false });
  }}>{children}</a>;
}

/** Next on a subsection that is not yet complete: saves completion, then moves on. */
export function CourseReaderCompleteNext({ courseId, sectionId, nextHref, disabled, label, children }: {
  courseId: string;
  sectionId: string;
  /** Absent on the last subsection: completing it stays on the page. */
  nextHref?: string;
  disabled: boolean;
  label: string;
  children: ReactNode;
}) {
  const router = useRouter();
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);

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
        scrollReaderToTop();
        router.push(nextHref, { scroll: false });
      } else {
        router.refresh();
        if (courseId === GROUND_SCHOOL_FINAL_COURSE_ID) {
          document.querySelector("[data-course-reader-content]")?.scrollTo({top: 0});
          scrollReaderToTop();
        }
      }
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : String(reason));
      setPending(false);
    }
  };

  return <span className={styles.nextAction}>
    {error ? <span className={styles.error} role="alert">{error}</span> : null}
    <button type="button" className={styles.nextLink} aria-label={label} disabled={disabled || pending} aria-busy={pending} onClick={() => void complete()}>
      {pending ? "Saving…" : children}
    </button>
  </span>;
}
