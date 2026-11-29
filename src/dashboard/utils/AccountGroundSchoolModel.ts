import type {AccountGroundSchool, LearnerCourse, LearnerQuiz} from "../types/AccountGroundSchool.ts";

export interface CourseProgress {done: number; total: number; percent: number}

export const isEnrolled = (course: LearnerCourse) => course.status !== "not_enrolled";
export const isCompleted = (course: LearnerCourse) => course.status === "completed";

export function courseProgress(course: LearnerCourse): CourseProgress {
    const total = course.sections.length;
    const done = course.sections.filter(section => section.completedAt).length;
    return {done, total, percent: total ? Math.round(done / total * 100) : isCompleted(course) ? 100 : 0};
}

export type CourseTone = "ok" | "info" | "neutral" | "warn";
export function courseStatus(course: LearnerCourse): {label: string; tone: CourseTone} {
    if (isCompleted(course)) return {label: "Completed", tone: "ok"};
    if (!isEnrolled(course)) return {label: course.locked ? "Not enrolled · locked" : "Not enrolled", tone: "neutral"};
    if (course.locked) return {label: "Locked", tone: "warn"};
    return {label: "In progress", tone: "info"};
}

export const quizCooldownActive = (quiz: LearnerQuiz, nowSeconds: number) => quiz.retryAt > nowSeconds;

export const quizPassMark = (quiz: LearnerQuiz) => quiz.passPercentage ?? (quiz.required ? 80 : null);

export function quizPassed(quiz: LearnerQuiz) {
    const mark = quizPassMark(quiz);
    return quiz.attemptCount > 0 && (mark == null || quiz.bestPercentage >= mark);
}

export function courseQuizSummary(course: LearnerCourse) {
    if (!course.quizzes.length) return "No quizzes";
    const passed = course.quizzes.filter(quizPassed).length;
    return `${passed} of ${course.quizzes.length} passed`;
}

export interface AttentionItem {kind: "cooldown" | "chat" | "discord" | "locked"; courseId?: string; quiz?: LearnerQuiz; text: string}

export function attentionItems(data: AccountGroundSchool, nowSeconds: number): AttentionItem[] {
    const items: AttentionItem[] = [];
    if (data.discordId && data.discordMembership === "NOT_MEMBER" && data.courses.some(isEnrolled)) {
        items.push({kind: "discord", text: "They aren't in the ATCMH Discord server, so they can't use Ground School."});
    }
    for (const course of data.courses) {
        if (!isEnrolled(course)) continue;
        for (const quiz of course.quizzes) {
            if (quizCooldownActive(quiz, nowSeconds)) {
                items.push({kind: "cooldown", courseId: course.id, quiz, text: `Failed ${quiz.title} with ${quiz.bestPercentage}%. They can retry ${formatRetry(quiz.retryAt)}.`});
            }
        }
    }
    if (data.thread && !data.thread.locked && data.thread.unreadCount > 0) {
        items.push({kind: "chat", text: `${data.thread.unreadCount} unread ${data.thread.unreadCount === 1 ? "reply" : "replies"} in their Ground School chat.`});
    }
    return items;
}

export function formatRetry(retryAt: number) {
    const when = new Date(retryAt * 1000);
    return `from ${when.toLocaleString(undefined, {weekday: "short", day: "numeric", month: "short", hour: "2-digit", minute: "2-digit"})}`;
}

export function formatDay(value: string | null | undefined) {
    if (!value) return "—";
    const date = new Date(value);
    if (!Number.isFinite(date.getTime())) return "—";
    const today = new Date();
    if (date.toDateString() === today.toDateString()) return "Today";
    return date.toLocaleDateString(undefined, {day: "numeric", month: "short", year: date.getFullYear() === today.getFullYear() ? undefined : "numeric"});
}

/** Courses that need this one, directly or through another course, in breadth-first order. */
export function dependentCourses(data: AccountGroundSchool, courseId: string): LearnerCourse[] {
    const byId = new Map(data.courses.map(course => [course.id, course]));
    const seen = new Set<string>();
    const queue = [...(byId.get(courseId)?.dependentIds ?? [])];
    while (queue.length) {
        const next = queue.shift()!;
        if (next === courseId || seen.has(next)) continue;
        seen.add(next);
        queue.push(...(byId.get(next)?.dependentIds ?? []));
    }
    return [...seen].map(id => byId.get(id)).filter((course): course is LearnerCourse => course != null);
}

export function groundSchoolSummary(data: AccountGroundSchool) {
    const enrolled = data.courses.filter(isEnrolled);
    return {enrolled: enrolled.length, completed: enrolled.filter(isCompleted).length};
}

export const plural = (count: number, word: string, many = `${word}s`) => `${count} ${count === 1 ? word : many}`;
