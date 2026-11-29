import {Fragment, type ReactNode, useCallback, useEffect, useId, useRef, useState} from "react";
import {ArrowSquareOutIcon} from "@phosphor-icons/react/ArrowSquareOut";
import {DotsThreeIcon} from "@phosphor-icons/react/DotsThree";
import type {AccountGroundSchool, GroundSchoolAction, LearnerCourse, LearnerQuiz} from "../../types/AccountGroundSchool.ts";
import {ApiUtils} from "../../utils/ApiUtils.ts";
import {attentionItems, courseProgress, courseQuizSummary, courseStatus, dependentCourses, formatDay, formatRetry, groundSchoolSummary, isCompleted, isEnrolled, plural, quizCooldownActive, quizPassMark} from "../../utils/AccountGroundSchoolModel.ts";
import {AccountDialog, DialogCallout, DialogOption, ReasonField} from "./AccountDialog.tsx";
import styles from "./AccountProfile.module.css";

export type GroundSchoolIntent =
    | {kind: "reset" | "unenroll" | "enroll" | "complete"; courseId: string}
    | {kind: "cooldown"; courseId: string; quizId: string}
    | {kind: "chat"; locked: boolean};

const nowSeconds = () => Math.floor(Date.now() / 1000);

export function useAccountGroundSchool(csrfToken: string | null, accountId: string | undefined) {
    const [data, setData] = useState<AccountGroundSchool | null>(null);
    const [error, setError] = useState<string | null>(null);
    const [loading, setLoading] = useState(false);
    const request = useRef(0);
    const reload = useCallback(async () => {
        if (!csrfToken || !accountId) return;
        const current = ++request.current;
        setLoading(true); setError(null);
        try { const next = await ApiUtils.getAccountGroundSchool(csrfToken, accountId); if (current === request.current) setData(next); }
        catch (cause) { if (current === request.current) setError(cause instanceof Error ? cause.message : String(cause)); }
        finally { if (current === request.current) setLoading(false); }
    }, [accountId, csrfToken]);
    useEffect(() => {
        void reload();
        return () => { request.current++; };
    }, [reload]);
    return {data: csrfToken && data?.accountId === accountId ? data : null, error, loading, reload};
}

export function StatusPill({tone, children}: {tone: "ok" | "info" | "neutral" | "warn" | "bad"; children: ReactNode}) {
    return <span className={styles.pill} data-tone={tone}><span className={styles.dot} aria-hidden="true"/>{children}</span>;
}

function ProgressBar({course}: {course: LearnerCourse}) {
    const progress = courseProgress(course);
    return <div className={styles.progress}><div className={styles.bar} data-done={isCompleted(course)} role="img" aria-label={`${progress.done} of ${progress.total} sections complete`}><i style={{width: `${progress.percent}%`}}/></div><span className={`${styles.small} ${styles.muted}`}>{progress.done}/{progress.total}</span></div>;
}

/** Small popover menu; closes on outside click, Escape and after a choice. */
export function ActionMenu({label, buttonContent, align, children}: {label: string; buttonContent: ReactNode; align?: "left"; children: (close: () => void) => ReactNode}) {
    const [open, setOpen] = useState(false);
    const wrap = useRef<HTMLDivElement>(null);
    const menuId = useId();
    useEffect(() => {
        if (!open) return;
        const onPointer = (event: PointerEvent) => { if (!wrap.current?.contains(event.target as Node)) setOpen(false); };
        const onKey = (event: KeyboardEvent) => { if (event.key === "Escape") { setOpen(false); wrap.current?.querySelector<HTMLButtonElement>("button")?.focus(); } };
        document.addEventListener("pointerdown", onPointer);
        document.addEventListener("keydown", onKey);
        wrap.current?.querySelector<HTMLButtonElement>(`[role="menu"] button:not(:disabled)`)?.focus();
        return () => { document.removeEventListener("pointerdown", onPointer); document.removeEventListener("keydown", onKey); };
    }, [open]);
    return <div className={styles.menuWrap} ref={wrap}>
        <button type="button" className={styles.button} data-size="small" aria-label={label} aria-haspopup="menu" aria-expanded={open} aria-controls={open ? menuId : undefined} onClick={() => setOpen(value => !value)}>{buttonContent}</button>
        {open ? <div id={menuId} className={styles.menu} data-align={align} role="menu" aria-label={label}>{children(() => setOpen(false))}</div> : null}
    </div>;
}

export function MenuItem({onSelect, danger, disabled, detail, children}: {onSelect: () => void; danger?: boolean; disabled?: boolean; detail?: ReactNode; children: ReactNode}) {
    return <button type="button" role="menuitem" className={styles.menuItem} data-danger={danger} disabled={disabled} onClick={onSelect}><span>{children}</span>{detail ? <small>{detail}</small> : null}</button>;
}

function CourseDetails({course, canAct, onIntent}: {course: LearnerCourse; canAct: boolean; onIntent: (intent: GroundSchoolIntent) => void}) {
    const now = nowSeconds();
    const progress = courseProgress(course);
    return <div className={styles.details}>
        <section aria-label={`${course.title} sections`}>
            <h4>Sections · {progress.done} of {progress.total}</h4>
            {course.sections.length ? <ol>{course.sections.map(section => <li key={section.id}>
                <span>{section.completedAt ? <span className={styles.check} aria-label="Complete">✓ </span> : <span className={styles.muted} aria-label="Not complete">○ </span>}{section.title}</span>
                <span className={styles.muted}>{section.completedAt ? formatDay(section.completedAt) : ""}</span>
            </li>)}</ol> : <p className={styles.muted}>This course has no sections.</p>}
        </section>
        <section aria-label={`${course.title} activities`}>
            <h4>Activities</h4>
            {course.activities.length ? <ul>{course.activities.map(activity => <li key={activity.id}>
                <span>{activity.title}{activity.required ? <span className={styles.muted}> · required</span> : null}</span>
                {activity.attemptCount === 0 ? <span className={styles.muted}>Not tried</span> : <StatusPill tone={activity.passed ? "ok" : "warn"}>{activity.passed ? `Passed · ${activity.bestScore}%` : `${plural(activity.attemptCount, "try", "tries")} · best ${activity.bestScore}%`}</StatusPill>}
            </li>)}</ul> : <p className={styles.muted}>No activities.</p>}
        </section>
        <section aria-label={`${course.title} quizzes`}>
            <h4>Quizzes</h4>
            {course.quizzes.length ? course.quizzes.map(quiz => <QuizRow key={quiz.id} quiz={quiz} now={now} canAct={canAct} onClear={() => onIntent({kind: "cooldown", courseId: course.id, quizId: quiz.id})}/>) : <p className={styles.muted}>No quizzes.</p>}
        </section>
    </div>;
}

function QuizRow({quiz, now, canAct, onClear}: {quiz: LearnerQuiz; now: number; canAct: boolean; onClear: () => void}) {
    const mark = quizPassMark(quiz);
    const cooling = quizCooldownActive(quiz, now);
    return <div className={styles.quiz}>
        <div><b>{quiz.title}</b><span>{quiz.attemptCount ? `Best ${quiz.bestPercentage}%` : "Not taken"}{mark != null ? ` · needs ${mark}%` : ""}</span></div>
        <span className={styles.muted}>{plural(quiz.attemptCount, "attempt")}{quiz.lastAttemptAt ? ` · last ${formatDay(quiz.lastAttemptAt)}` : ""}{cooling ? ` · can retry ${formatRetry(quiz.retryAt)}` : ""}</span>
        {cooling && canAct ? <div className={styles.quizActions}><button type="button" className={styles.button} data-size="small" onClick={onClear}>Clear cooldown</button></div> : null}
    </div>;
}

export function GroundSchoolCourseTable({data, canAct, compact = false, onIntent, onOpenCourse}: {
    data: AccountGroundSchool; canAct: boolean; compact?: boolean; onIntent: (intent: GroundSchoolIntent) => void; onOpenCourse?: (courseId: string) => void;
}) {
    const [openId, setOpenId] = useState<string | null>(null);
    const courses = compact ? data.courses.filter(isEnrolled) : data.courses;
    if (!courses.length) return <p className={styles.empty}>{compact ? "Not enrolled in any course yet." : "There are no published courses."}</p>;
    const now = nowSeconds();
    return <div className={styles.tableScroll}><table className={styles.table}>
        <thead><tr><th scope="col">Course</th><th scope="col">Status</th><th scope="col">Sections</th>{compact ? null : <th scope="col">Quizzes</th>}<th scope="col">Last activity</th>{compact ? null : <th scope="col"><span className={styles.srOnly}>Actions</span></th>}</tr></thead>
        <tbody>{courses.map(course => {
            const status = courseStatus(course);
            const open = openId === course.id;
            const cooling = course.quizzes.some(quiz => quizCooldownActive(quiz, now));
            const detailsId = `course-details-${course.id}`;
            return <Fragment key={course.id}>
                <tr data-open={open}>
                    <td><div className={styles.courseName}>
                        {compact ? <button type="button" onClick={() => onOpenCourse?.(course.id)}>{course.title}</button>
                            : <button type="button" aria-expanded={open} aria-controls={open ? detailsId : undefined} onClick={() => setOpenId(open ? null : course.id)}>{course.title}</button>}
                        <small>{isEnrolled(course) ? `Started ${formatDay(course.startedAt)}${course.completedAt ? ` · finished ${formatDay(course.completedAt)}` : ""}` : course.locked ? "Needs an earlier course first" : "Not enrolled"}{course.isPublished ? "" : " · unpublished"}</small>
                    </div></td>
                    <td><StatusPill tone={status.tone}>{status.label}</StatusPill></td>
                    <td>{isEnrolled(course) ? <ProgressBar course={course}/> : <span className={styles.muted}>—</span>}</td>
                    {compact ? null : <td className={styles.small}>{isEnrolled(course) ? cooling ? <StatusPill tone="warn">Cooldown</StatusPill> : courseQuizSummary(course) : <span className={styles.muted}>—</span>}</td>}
                    <td className={`${styles.small} ${styles.muted}`}>{isEnrolled(course) ? formatDay(course.lastAccessedAt) : "—"}</td>
                    {compact ? null : <td className={styles.actionsCell}>{!isEnrolled(course)
                        ? canAct ? <button type="button" className={styles.button} data-size="small" disabled={course.locked || !course.isPublished} title={course.locked ? "They need to finish an earlier course first" : undefined} onClick={() => onIntent({kind: "enroll", courseId: course.id})}>Enroll…</button> : null
                        : <ActionMenu label={`Actions for ${course.title}`} buttonContent={<DotsThreeIcon size={20} weight="bold" aria-hidden="true"/>}>{close => <>
                            <MenuItem onSelect={() => { close(); setOpenId(open ? null : course.id); }}>{open ? "Hide details" : "Show details"}</MenuItem>
                            {canAct ? <>
                                <MenuItem disabled={isCompleted(course)} onSelect={() => { close(); onIntent({kind: "complete", courseId: course.id}); }}>Mark course complete…</MenuItem>
                                <div className={styles.menuDivider}/>
                                <MenuItem danger onSelect={() => { close(); onIntent({kind: "reset", courseId: course.id}); }}>Reset progress…</MenuItem>
                                <MenuItem danger onSelect={() => { close(); onIntent({kind: "unenroll", courseId: course.id}); }}>Unenroll…</MenuItem>
                            </> : null}
                        </>}</ActionMenu>}</td>}
                </tr>
                {open && !compact ? <tr id={detailsId}><td colSpan={6} style={{padding: 0}}><CourseDetails course={course} canAct={canAct} onIntent={onIntent}/></td></tr> : null}
            </Fragment>;
        })}</tbody>
    </table></div>;
}

export function GroundSchoolPanel({data, error, loading, canAct, onIntent, onRetry}: {
    data: AccountGroundSchool | null; error: string | null; loading: boolean; canAct: boolean; onIntent: (intent: GroundSchoolIntent) => void; onRetry: () => void;
}) {
    if (error) return <div className={styles.card}><div className={styles.sectionBody}><p className={styles.error} role="alert">{error}</p><p><button type="button" className={styles.button} onClick={onRetry}>Try again</button></p></div></div>;
    if (!data) return <div className={styles.card}><p className={styles.empty} role="status">{loading ? "Loading Ground School progress…" : "No Ground School data."}</p></div>;
    if (!data.discordId) return <div className={styles.card}><p className={styles.empty}>Ground School progress is tracked by Discord account, and this account has no linked Discord identity.</p></div>;
    const summary = groundSchoolSummary(data);
    const thread = data.thread;
    return <>
        <section className={`${styles.card} ${styles.strip}`} aria-label="Ground School summary">
            <div className={styles.stripFacts}>
                <span><span className={`${styles.muted} ${styles.small}`}>Enrolled</span><b>{plural(summary.enrolled, "course")}</b></span>
                <span><span className={`${styles.muted} ${styles.small}`}>Completed</span><b>{summary.completed}</b></span>
                <span><span className={`${styles.muted} ${styles.small}`}>Mentorship ready</span><StatusPill tone={data.mentorshipReady ? "ok" : "warn"}>{data.mentorshipReady ? "Yes" : "Not yet"}</StatusPill></span>
                <span><span className={`${styles.muted} ${styles.small}`}>Discord server</span><StatusPill tone={data.discordMembership === "MEMBER" ? "ok" : data.discordMembership === "NOT_MEMBER" ? "bad" : "neutral"}>{data.discordMembership === "MEMBER" ? "Member" : data.discordMembership === "NOT_MEMBER" ? "Not a member" : "Unknown"}</StatusPill></span>
                <span><span className={`${styles.muted} ${styles.small}`}>Ground School chat</span>{thread ? <StatusPill tone={thread.deleted ? "bad" : thread.locked ? "neutral" : "ok"}>{thread.deleted ? "Deleted in Discord" : thread.closedAfterPractical ? "Closed after practical" : thread.locked ? "Locked" : "Open"}</StatusPill> : <span className={styles.muted}>None yet</span>}</span>
            </div>
            <div className={styles.stripActions}>
                {thread && !thread.deleted ? <a className={styles.button} data-size="small" href={thread.url} target="_blank" rel="noreferrer">Open thread in Discord<ArrowSquareOutIcon size={16} aria-hidden="true"/></a> : null}
                {canAct && thread && !thread.deleted && !thread.closedAfterPractical ? <button type="button" className={styles.button} data-size="small" onClick={() => onIntent({kind: "chat", locked: !thread.locked})}>{thread.locked ? "Reopen chat…" : "Lock chat…"}</button> : null}
                <a className={styles.button} data-size="small" href={`/dashboard/exams/attempts?query=${encodeURIComponent(data.discordId)}`}>Quiz attempts</a>
            </div>
        </section>
        <section className={styles.card} aria-labelledby="gs-courses-heading">
            <div className={styles.sectionHead}><h3 id="gs-courses-heading">Courses</h3><p>Progress is tracked for Discord account {data.discordId}. Select a course to see sections and quizzes.</p></div>
            <GroundSchoolCourseTable data={data} canAct={canAct} onIntent={onIntent}/>
        </section>
        {canAct ? <p className={`${styles.small} ${styles.muted}`} style={{margin: 0}}>Every change needs a reason and is saved to this account’s audit log.</p> : null}
    </>;
}

export function GroundSchoolAttention({data, canAct, onIntent}: {data: AccountGroundSchool; canAct: boolean; onIntent: (intent: GroundSchoolIntent) => void}) {
    const items = attentionItems(data, nowSeconds());
    if (!items.length) return null;
    return <section className={styles.card} aria-labelledby="attention-heading">
        <div className={styles.sectionHead}><h3 id="attention-heading">Needs attention</h3></div>
        <div className={styles.rows}>{items.map((item, index) => <div className={styles.row} key={`${item.kind}-${index}`}>
            <div><StatusPill tone={item.kind === "discord" ? "bad" : item.kind === "cooldown" ? "warn" : "neutral"}>{item.kind === "cooldown" ? "Quiz cooldown" : item.kind === "chat" ? "Ground School chat" : "Discord"}</StatusPill><span>{item.text}</span></div>
            {item.kind === "cooldown" && item.quiz && item.courseId && canAct ? <button type="button" className={styles.button} data-size="small" onClick={() => onIntent({kind: "cooldown", courseId: item.courseId!, quizId: item.quiz!.id})}>Clear cooldown</button> : null}
            {item.kind === "chat" && data.thread ? <a className={styles.button} data-size="small" href={data.thread.url} target="_blank" rel="noreferrer">Open thread in Discord<ArrowSquareOutIcon size={16} aria-hidden="true"/></a> : null}
        </div>)}</div>
    </section>;
}

/** Builds and confirms one Ground School change. All copy states exactly what will happen. */
export function GroundSchoolActionDialog({intent, data, accountName, busy, error, onCancel, onSubmit}: {
    intent: GroundSchoolIntent; data: AccountGroundSchool; accountName: string; busy: boolean; error: string | null;
    onCancel: () => void; onSubmit: (action: GroundSchoolAction, reason: string) => void;
}) {
    const titleId = useId();
    const [reason, setReason] = useState("");
    const [notify, setNotify] = useState(true);
    const [reset, setReset] = useState({clearSections: true, clearActivities: true, resetQuizzes: true, clearCooldowns: true, includeDependents: false});
    const [removeProgress, setRemoveProgress] = useState(false);
    const allCourses = "courseId" in intent && intent.courseId === "*";
    const course = "courseId" in intent && !allCourses ? data.courses.find(item => item.id === intent.courseId) : undefined;
    const enrolled = data.courses.filter(isEnrolled);
    const [lockChat, setLockChat] = useState(() => intent.kind === "unenroll" && (allCourses || enrolled.length <= 1));
    const chatOpen = Boolean(data.thread && !data.thread.locked && !data.thread.deleted);
    const scope = allCourses ? enrolled : course ? [course] : [];
    const dependents = course ? dependentCourses(data, course.id) : [];
    const enrolledDependents = dependents.filter(isEnrolled);
    const counted = (pick: (item: LearnerCourse) => number) => scope.reduce((total, item) => total + pick(item), 0);
    const doneSections = counted(item => courseProgress(item).done);
    const triedActivities = counted(item => item.activities.filter(activity => activity.attemptCount > 0).length);
    const quizAttempts = counted(item => item.quizzes.reduce((total, quiz) => total + quiz.attemptCount, 0));
    const cooldowns = counted(item => item.quizzes.filter(quiz => quiz.retryAt > 0 || quiz.failureNumber > 0).length);
    const courseName = allCourses ? "all courses" : course?.title ?? "this course";
    const ready = reason.trim().length > 0 && !busy;
    const submit = (action: GroundSchoolAction) => { if (ready) onSubmit(action, reason.trim()); };
    const cancel = <button type="button" className={styles.button} disabled={busy} onClick={onCancel}>Cancel</button>;
    const errorBox = error ? <p className={styles.error} role="alert">{error}</p> : null;
    const notifyOption = chatOpen ? <DialogOption type="checkbox" checked={notify} onChange={setNotify} title="Tell them in their Ground School chat" detail="Posts a short message with your reason in their Ground School thread"/> : null;

    if (intent.kind === "reset") {
        const nothing = !reset.clearSections && !reset.clearActivities && !reset.resetQuizzes && !reset.clearCooldowns;
        return <AccountDialog titleId={titleId} eyebrow={`${accountName} · Ground School`} title={allCourses ? "Reset all Ground School progress?" : `Reset progress in ${courseName}?`} subtitle="They stay enrolled. Choose which progress to clear." busy={busy} onClose={onCancel}
            footer={<>{cancel}<button type="button" className={styles.button} data-variant="danger" disabled={!ready || nothing} onClick={() => submit({kind: "reset", courseId: allCourses ? "*" : course!.id, ...reset, notify: chatOpen && notify})}>{busy ? "Resetting…" : allCourses ? "Reset all progress" : `Reset ${courseName} progress`}</button></>}>
            <fieldset className={styles.group}><legend className={styles.groupTitle}>What to clear</legend>
                <DialogOption type="checkbox" checked={reset.clearSections} onChange={value => setReset({...reset, clearSections: value})} title="Section completions" detail={`${plural(doneSections, "section")} marked complete`}/>
                <DialogOption type="checkbox" checked={reset.clearActivities} onChange={value => setReset({...reset, clearActivities: value})} title="Activity scores" detail={`${plural(triedActivities, "activity", "activities")} with a score`}/>
                <DialogOption type="checkbox" checked={reset.resetQuizzes} onChange={value => setReset({...reset, resetQuizzes: value})} title="Quiz results" detail={`${plural(quizAttempts, "attempt")} stop counting. They stay in Quiz attempts history.`}/>
                <DialogOption type="checkbox" checked={reset.clearCooldowns} onChange={value => setReset({...reset, clearCooldowns: value})} title="Quiz cooldowns" detail={cooldowns ? `${plural(cooldowns, "quiz", "quizzes")} with a cooldown or failure count` : "No cooldowns right now"}/>
            </fieldset>
            {course && enrolledDependents.length ? <fieldset className={styles.group}><legend className={styles.groupTitle}>Courses that need {course.title}</legend>
                <DialogOption type="radio" name="reset-scope" checked={!reset.includeDependents} onChange={() => setReset({...reset, includeDependents: false})} title={`Reset ${course.title} only`} detail={`${enrolledDependents.map(item => item.title).join(", ")} ${enrolledDependents.length === 1 ? "locks" : "lock"} again until ${course.title} is complete`}/>
                <DialogOption type="radio" name="reset-scope" checked={reset.includeDependents} onChange={() => setReset({...reset, includeDependents: true})} title={`Also reset ${enrolledDependents.map(item => item.title).join(", ")}`} detail={`${plural(enrolledDependents.reduce((total, item) => total + courseProgress(item).done, 0), "section")} done there`}/>
            </fieldset> : null}
            <DialogCallout>This can’t be undone.{data.mentorshipReady ? " They may no longer count as ready for mentorship." : ""} Their mentee record and waitlist place aren’t changed.</DialogCallout>
            {notifyOption}
            <ReasonField value={reason} onChange={setReason} placeholder="Why are you resetting this progress?"/>
            {errorBox}
        </AccountDialog>;
    }
    if (intent.kind === "unenroll") {
        const remaining = allCourses ? 0 : enrolled.filter(item => item.id !== course?.id).length;
        return <AccountDialog titleId={titleId} eyebrow={`${accountName} · Ground School`} title={allCourses ? "Unenroll from all courses?" : `Unenroll from ${courseName}?`} subtitle={allCourses ? "Every course disappears from their list until they enroll again." : `${courseName} disappears from their course list until they enroll again.`} busy={busy} onClose={onCancel}
            footer={<>{cancel}<button type="button" className={styles.button} data-variant="danger" disabled={!ready} onClick={() => submit({kind: "unenroll", courseId: allCourses ? "*" : course!.id, removeProgress, lockChat: chatOpen && lockChat, notify: chatOpen && notify})}>{busy ? "Unenrolling…" : allCourses ? "Unenroll from all" : `Unenroll from ${courseName}`}</button></>}>
            <fieldset className={styles.group}><legend className={styles.groupTitle}>Their progress</legend>
                <DialogOption type="radio" name="unenroll-progress" checked={!removeProgress} onChange={() => setRemoveProgress(false)} title="Keep it" detail="If they enroll again they carry on where they left off"/>
                <DialogOption type="radio" name="unenroll-progress" checked={removeProgress} onChange={() => setRemoveProgress(true)} title="Remove it too" detail="Same as Reset progress, then unenroll. Quiz attempts stay in history."/>
            </fieldset>
            {course && enrolledDependents.length ? <DialogCallout tone="info"><b>{enrolledDependents.map(item => item.title).join(", ")}</b> {enrolledDependents.length === 1 ? "needs" : "need"} {course.title}, so {enrolledDependents.length === 1 ? "it locks" : "they lock"} until they finish it again. They stay enrolled there.</DialogCallout> : null}
            {chatOpen ? <fieldset className={styles.group}><legend className={styles.groupTitle}>Ground School chat</legend>
                {notifyOption}
                <DialogOption type="checkbox" checked={lockChat} onChange={setLockChat} title="Lock their Ground School chat" detail={remaining ? `They’d still have ${plural(remaining, "enrolled course")}` : "They won’t have any enrolled courses left"}/>
            </fieldset> : null}
            <ReasonField value={reason} onChange={setReason} placeholder="Why are you unenrolling them?"/>
            {errorBox}
        </AccountDialog>;
    }
    if (intent.kind === "enroll") {
        return <AccountDialog titleId={titleId} eyebrow={`${accountName} · Ground School`} title={`Enroll in ${courseName}?`} subtitle="Works the same as enrolling themselves, including the welcome message in their Ground School thread." busy={busy} onClose={onCancel}
            footer={<>{cancel}<button type="button" className={styles.button} data-variant="primary" disabled={!ready} onClick={() => submit({kind: "enroll", courseId: course!.id})}>{busy ? "Enrolling…" : `Enroll in ${courseName}`}</button></>}>
            {data.discordMembership === "NOT_MEMBER" ? <DialogCallout>They aren’t in the ATCMH Discord server, so they won’t be able to use their Ground School chat until they join.</DialogCallout> : null}
            <ReasonField value={reason} onChange={setReason} placeholder="Why are you enrolling them?"/>
            {errorBox}
        </AccountDialog>;
    }
    if (intent.kind === "complete") {
        const left = course ? courseProgress(course).total - courseProgress(course).done : 0;
        return <AccountDialog titleId={titleId} eyebrow={`${accountName} · Ground School`} title={`Mark ${courseName} complete?`} subtitle={`Marks ${plural(left, "remaining section")} complete. Quizzes and activities aren’t marked as passed.`} busy={busy} onClose={onCancel}
            footer={<>{cancel}<button type="button" className={styles.button} data-variant="primary" disabled={!ready} onClick={() => submit({kind: "complete", courseId: course!.id})}>{busy ? "Saving…" : "Mark complete"}</button></>}>
            {course && dependents.length ? <DialogCallout tone="info">This unlocks {dependents.map(item => item.title).join(", ")} if nothing else is missing.</DialogCallout> : null}
            <ReasonField value={reason} onChange={setReason} placeholder="Why are you completing this course for them?"/>
            {errorBox}
        </AccountDialog>;
    }
    if (intent.kind === "cooldown") {
        const quiz = data.courses.flatMap(item => item.quizzes).find(item => item.id === intent.quizId);
        return <AccountDialog titleId={titleId} eyebrow={`${accountName} · Ground School`} title={`Clear the cooldown on ${quiz?.title ?? "this quiz"}?`} subtitle={quiz ? `They can retry now instead of ${formatRetry(quiz.retryAt)}. Their failure count stays, so the next cooldown is the same length.` : undefined} busy={busy} onClose={onCancel}
            footer={<>{cancel}<button type="button" className={styles.button} data-variant="primary" disabled={!ready} onClick={() => submit({kind: "cooldown", quizId: intent.quizId})}>{busy ? "Clearing…" : "Clear cooldown"}</button></>}>
            <ReasonField value={reason} onChange={setReason} placeholder="Why can they retry early?"/>
            {errorBox}
        </AccountDialog>;
    }
    if (intent.kind !== "chat") return null;
    return <AccountDialog titleId={titleId} eyebrow={`${accountName} · Ground School`} title={intent.locked ? "Lock their Ground School chat?" : "Reopen their Ground School chat?"} subtitle={intent.locked ? "The Discord thread is locked and archived, and they can’t send messages from the website." : "The Discord thread is unlocked and they can message mentors again."} busy={busy} onClose={onCancel}
        footer={<>{cancel}<button type="button" className={styles.button} data-variant={intent.locked ? "danger" : "primary"} disabled={!ready} onClick={() => submit({kind: "chat", locked: intent.locked})}>{busy ? "Saving…" : intent.locked ? "Lock chat" : "Reopen chat"}</button></>}>
        <ReasonField value={reason} onChange={setReason} placeholder={intent.locked ? "Why are you locking their chat?" : "Why are you reopening their chat?"}/>
        {errorBox}
    </AccountDialog>;
}

export function actionDoneMessage(action: GroundSchoolAction, data: AccountGroundSchool | null, result: Record<string, unknown>) {
    const title = "courseId" in action ? action.courseId === "*" ? "all courses" : data?.courses.find(course => course.id === action.courseId)?.title ?? "the course" : "";
    const notified = result.notified === false ? " Their chat message couldn’t be posted." : "";
    switch (action.kind) {
        case "reset": return `Progress in ${title} was reset.${notified}`;
        case "unenroll": return `Unenrolled from ${title}.${notified}${result.chatLocked === false && action.lockChat ? " Their chat couldn’t be locked." : ""}`;
        case "enroll": return `Enrolled in ${title}.${result.announced === false ? " The welcome message couldn’t be posted in Discord." : ""}`;
        case "complete": return `${title} was marked complete.`;
        case "cooldown": return "Quiz cooldown cleared. They can retry now.";
        case "chat": return action.locked ? "Their Ground School chat is locked." : "Their Ground School chat is open again.";
    }
}
