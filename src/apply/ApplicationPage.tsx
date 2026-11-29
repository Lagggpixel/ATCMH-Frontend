"use client";

import {applicationChannelHref} from "@/src/ground-school/mentorship-application-action";

import Link from "next/link";
import {useSearchParams} from "next/navigation";
import {useEffect, useMemo, useRef, useState, type ReactNode, type RefObject} from "react";
import type {ApplicationQuestion, WebsiteApplicationState} from "@/src/dashboard/types/ApplicationQuestion";
import {ApiUtils, ApplicationRequestError, ApplicationValidationError} from "@/src/dashboard/utils/ApiUtils";
import {loginPath} from "@/src/dashboard/utils/AuthSessionUtils";
import {discordUrl} from "@/src/marketing/SiteHeader";
import {usePortalAuth} from "@/src/platform/auth/PortalAuthProvider";
import {
    applicationTypes,
    initializeApplicationAnswers,
    parseApplicationType,
    pruneApplicationAnswers,
    validateApplicationAnswers,
    visibleApplicationQuestions,
} from "./application-form-state";
import WeeklyAvailabilityEditor from "./WeeklyAvailabilityEditor";
import {RegionInput, TimezoneInput} from "./LocationInputs";
import RecruiterPicker from "./RecruiterPicker";
import {registeredRecruiter} from "./recruiter-selection";
import styles from "./ApplicationPage.module.css";

const eligibilityBlockCodes = {
    mentor: "GROUND_SCHOOL_REQUIRED",
    mock: "WRITTEN_PASS_REQUIRED",
};

const statusCopy: Partial<Record<WebsiteApplicationState["status"], {title: string; detail: string}>> = {
    DIFFERENT_APPLICATION_IN_PROGRESS: {title: "Another application is already in progress", detail: "You cannot start a second application until the current one is completed or reviewed. Continue in Discord, or contact a Moderator if the application shown here is no longer current."},
    ACTIVE_MENTORSHIP: {title: "You already have an active mentorship", detail: "A second application cannot be started while your current mentorship is active. Contact a Moderator in Discord if your circumstances have changed."},
    SUBMITTING: {title: "Your application is being submitted", detail: "Please do not start another application. Refresh shortly to see its final status."},
    SUBMITTED: {title: "Application submitted", detail: "Your answers have been received. Continue in Discord, where the team will contact you about the next step."},
    DELIVERY_FAILED: {title: "Your application was saved, but delivery needs attention", detail: "Do not start another application. Contact a Moderator in Discord so the team can safely complete the handoff without duplicating your submission."},
};

export default function ApplicationPage() {
    const params = useSearchParams();
    const applicationType = parseApplicationType(params.get("type"));
    const source = params.get("source") === "discord" ? "discord" : "website";
    const returnTo = applicationType ? `/apply?${new URLSearchParams({type: applicationType, ...(source === "discord" ? {source} : {})})}` : "/apply";
    const {session, loading: authLoading, error: authError} = usePortalAuth();
    const hasDiscord = session?.identities.some(identity => identity.active !== false && identity.provider.toLowerCase() === "discord") ?? false;
    const hasIfc = session?.identities.some(identity => identity.active !== false && identity.provider.toLowerCase() === "ifc") ?? false;
    const [questions, setQuestions] = useState<ApplicationQuestion[]>();
    const [application, setApplication] = useState<WebsiteApplicationState>();
    const [answers, setAnswers] = useState<Record<string, string>>({});
    const [errors, setErrors] = useState<Record<string, string>>({});
    const [requestError, setRequestError] = useState<string>();
    const [blockedApplicationType, setBlockedApplicationType] = useState<"mentor" | "mock">();
    const eligibilityNoticeRef = useRef<HTMLElement>(null);
    const [busy, setBusy] = useState<"save" | "submit" | "restart">();
    const [confirmRestart, setConfirmRestart] = useState(false);
    const [saved, setSaved] = useState(false);
    const [recruiters, setRecruiters] = useState<string[]>([]);
    const [recruitersLoading, setRecruitersLoading] = useState(true);
    const [recruitersError, setRecruitersError] = useState<string>();
    const [recruitersAttempt, setRecruitersAttempt] = useState(0);

    useEffect(() => {
        if (!session || !applicationType || !hasDiscord || !hasIfc) return;
        const controller = new AbortController();
        void ApiUtils.getApplicationRecruiters(controller.signal).then(names => {
            if (controller.signal.aborted) return;
            setRecruiters(names);
            setRecruitersError(undefined);
            setRecruitersLoading(false);
        }).catch(() => {
            if (controller.signal.aborted) return;
            setRecruitersError("Recruiters unavailable.");
            setRecruitersLoading(false);
        });
        return () => controller.abort();
    }, [applicationType, hasDiscord, hasIfc, recruitersAttempt, session]);

    const retryRecruiters = () => {
        setRecruitersLoading(true);
        setRecruitersError(undefined);
        setRecruitersAttempt(current => current + 1);
    };

    useEffect(() => {
        if (!session || !applicationType || !hasDiscord || !hasIfc) return;
        let current = true;
        void Promise.all([ApiUtils.getApplicationQuestions(), ApiUtils.getCurrentApplication(applicationType)])
            .then(([nextQuestions, nextApplication]) => {
                if (!current) return;
                setRequestError(undefined);
                setBlockedApplicationType(undefined);
                if (nextQuestions) setQuestions(nextQuestions);
                setApplication(nextApplication);
                setAnswers(nextQuestions
                    ? initializeApplicationAnswers(nextQuestions, nextApplication.answers ?? {})
                    : nextApplication.answers ?? {});
            })
            .catch(reason => { if (current) setRequestError(reason instanceof Error ? reason.message : String(reason)); });
        return () => { current = false; };
    }, [applicationType, hasDiscord, hasIfc, session]);

    useEffect(() => {
        if (!applicationType || application?.status !== "SUBMITTING") return;
        let cancelled = false;
        const timer = window.setTimeout(() => {
            void ApiUtils.getCurrentApplication(applicationType).then(next => {
                if (!cancelled) setApplication(next);
            }).catch(() => {
                if (!cancelled) setRequestError("We could not check your application status. Refresh this page or contact a Moderator.");
            });
        }, 3000);
        return () => { cancelled = true; window.clearTimeout(timer); };
    }, [applicationType, application]);

    const visibleQuestions = useMemo(
        () => questions ? visibleApplicationQuestions(questions, answers) : [],
        [answers, questions],
    );
    const recruiterRequired = visibleQuestions.some(question => question.key === "recruiterName");
    const selectedRecruiter = recruiterRequired ? registeredRecruiter(answers.recruiterName ?? "", recruiters) : undefined;
    const recruiterBlocked = recruiterRequired && (recruitersLoading || Boolean(recruitersError)
        || Boolean(errors.recruiterName) || !selectedRecruiter);
    const recruiterSubmitMessage = !recruiterBlocked ? null
        : recruitersLoading ? "Loading recruiter list…"
            : recruitersError ? "Retry loading the recruiter list."
                : recruiters.length === 0 ? "No registered recruiters are available."
                    : "Choose a registered recruiter to submit.";

    const changeAnswer = (key: string, value: string) => {
        setAnswers(current => questions ? pruneApplicationAnswers(questions, {...current, [key]: value}) : {...current, [key]: value});
        setErrors(current => ({...current, [key]: ""}));
        setSaved(false);
        if (key === "passedWritten") setBlockedApplicationType(undefined);
    };

    const persist = async (submit: boolean) => {
        if (!session || !applicationType || !questions) return;
        const nextErrors = submit ? validateApplicationAnswers(questions, answers, recruiters) : {};
        if (recruiterBlocked) nextErrors.recruiterName = "Select a registered recruiter.";
        setErrors(nextErrors);
        if (Object.keys(nextErrors).length) {
            document.getElementById(`application-${Object.keys(nextErrors)[0]}`)?.focus();
            return;
        }
        const cleanAnswers = pruneApplicationAnswers(questions, answers);
        if (selectedRecruiter) cleanAnswers.recruiterName = selectedRecruiter;
        setBusy(submit ? "submit" : "save");
        setRequestError(undefined);
        if (submit) setBlockedApplicationType(undefined);
        setSaved(false);
        try {
            const next = submit
                ? await ApiUtils.submitCurrentApplication(session.csrfToken, applicationType, cleanAnswers)
                : await ApiUtils.saveCurrentApplication(session.csrfToken, applicationType, cleanAnswers);
            setApplication(next);
            setAnswers(initializeApplicationAnswers(questions, next.answers ?? cleanAnswers));
            setSaved(!submit);
        } catch (reason) {
            if (reason instanceof ApplicationValidationError) {
                setErrors(reason.errors);
                if (reason.errors.recruiterName) retryRecruiters();
                document.getElementById(`application-${Object.keys(reason.errors)[0]}`)?.focus();
                return;
            }
            if ((applicationType === "mentor" || applicationType === "mock")
                && reason instanceof ApplicationRequestError && reason.code === eligibilityBlockCodes[applicationType]) {
                setBlockedApplicationType(applicationType);
                window.requestAnimationFrame(() => {
                    const notice = eligibilityNoticeRef.current;
                    if (notice?.getAttribute("role") !== "alert") return;
                    const reducedMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
                    notice.scrollIntoView({behavior: reducedMotion ? "instant" : "smooth", block: "center"});
                    notice.focus({preventScroll: true});
                });
                return;
            }
            setRequestError(reason instanceof Error ? reason.message : String(reason));
        } finally {
            setBusy(undefined);
        }
    };

    const restartInDiscord = async () => {
        if (!session || !applicationType) return;
        setBusy("restart");
        setRequestError(undefined);
        try {
            const result = await ApiUtils.restartApplicationInDiscord(session.csrfToken, application ?? {
                applicationType, applicationId: null, version: null,
            });
            window.location.assign(result.discordUrl || discordUrl);
        } catch (reason) {
            setRequestError(reason instanceof Error ? reason.message : String(reason));
            setConfirmRestart(false);
        } finally {
            setBusy(undefined);
        }
    };

    if (!applicationType) return <main className={styles.page}><section className={styles.intro}>
        <p className={styles.eyebrow}>Apply to ATCMH</p><h1>Choose the support that fits your next step</h1>
        <p>Your website application is the recommended path. You can save a draft and submit the same questions used by our Discord application.</p>
        <div className={styles.typeGrid}>{applicationTypes.map(option => <Link key={option.value} href={`/apply?type=${option.value}`} className={styles.typeCard}><span>{option.value === "mentor" ? "Recommended" : "Application"}</span><h2>{option.label}</h2><p>{option.description}</p><strong>Start on the website →</strong></Link>)}</div>
    </section></main>;

    const selectedType = applicationTypes.find(option => option.value === applicationType)!;
    if (authLoading) return <State title="Checking your ATCMH account" detail="Restoring your secure application session." loading/>;
    if (authError) return <State title="We could not restore your account" detail="Try again shortly or sign in again from the home page." error={authError}/>;
    if (!session) return <main className={styles.page}><section className={styles.stateCard}>
        <p className={styles.eyebrow}>{selectedType.label}</p><h1>Sign in to start your application</h1>
        <p>{source === "discord" ? "You came from Discord. Continue with either account already linked to ATCMH; we will ask for the other one only if it is still needed." : "Continue with either Discord or Infinite Flight. If your account still needs the other identity, secure sign-in will guide you through it."}</p>
        <div className={styles.providerActions} role="group" aria-label="Choose a sign-in provider">
            <a className={styles.primary} href={loginPath(ApiUtils.apiOrigin, "discord", returnTo)}>Continue with Discord</a>
            <a className={styles.providerSecondary} href={loginPath(ApiUtils.apiOrigin, "ifc", returnTo)}>Continue with Infinite Flight</a>
        </div>
        <Link className={styles.backLink} href="/apply">Choose a different application</Link>
    </section></main>;

    if (!hasDiscord || !hasIfc) {
        const setupProvider = hasDiscord ? "discord" : hasIfc ? "ifc" : "discord";
        const linkedProvider = hasDiscord ? "Discord" : hasIfc ? "Infinite Flight" : "your linked account";
        return <main className={styles.page}><section className={styles.stateCard}>
            <p className={styles.eyebrow}>{selectedType.label}</p><h1>Finish setting up your ATCMH account</h1>
            <p>This session does not include both required identities. Restart secure sign-in with {linkedProvider}; it will ask for the missing provider without creating a separate application link flow.</p>
            <a className={styles.primary} href={loginPath(ApiUtils.apiOrigin, setupProvider, returnTo)}>Continue account setup</a>
        </section></main>;
    }

    if (application && statusCopy[application.status]) {
        const copy = statusCopy[application.status]!;
        const activeType = applicationTypes.find(option => option.value === application.applicationType);
        const channelHref = applicationChannelHref(application.waitlistChannelId);
        const title = application.status === "DIFFERENT_APPLICATION_IN_PROGRESS" && activeType
            ? `${activeType.label} application already in progress` : copy.title;
        return <main className={styles.page}><section className={styles.stateCard}><p className={styles.eyebrow}>{selectedType.label}</p><h1>{title}</h1><p>{copy.detail}</p>{requestError ? <p className={styles.error} role="alert">{requestError}</p> : null}{application.superAdminBypassActive === true ? <AdminBypassNotice/> : null}<a className={styles.primary} href={channelHref ?? discordUrl}>{channelHref ? "Open your Discord channel" : "Open Discord"}</a></section></main>;
    }
    if (requestError && (!questions || !application)) return <State title="Application unavailable" detail="We could not load your application." error={requestError}/>;
    if (!questions || !application) return <State title="Loading your application" detail="Checking eligibility and restoring any saved answers." loading/>;

    return <main className={styles.page}>
        <section className={styles.applicationHeader}><div><p className={styles.eyebrow}>Website application · {selectedType.label}</p><h1>Tell us where you are in your IFATC journey</h1><p>The answers below come from the same question set used in Discord.</p></div><Link href="/apply">Change application</Link></section>
        {application.superAdminBypassActive === true ? <AdminBypassNotice/> : null}
        {applicationType === "mentor" || applicationType === "mock"
            ? <EligibilityNotice applicationType={applicationType}
                blocked={blockedApplicationType === applicationType && answers.passedWritten !== "yes"}
                noticeRef={eligibilityNoticeRef}/> : null}
        <div className={styles.progress} aria-label={`${visibleQuestions.length} application questions`}><span>{visibleQuestions.filter(question => answers[question.key]?.trim()).length} of {visibleQuestions.length} answered</span><span>{application.status === "DRAFT" ? "Draft saved" : "Not submitted"}</span></div>
        {requestError ? <p className={styles.error} role="alert">{requestError}</p> : null}
        <form className={styles.form} onSubmit={event => { event.preventDefault(); void persist(true); }}>
            {visibleQuestions.map((question, index) => <QuestionField key={question.key} question={question} index={index} value={answers[question.key] ?? ""} error={errors[question.key]} onChange={value => changeAnswer(question.key, value)}
                recruiterPicker={question.key === "recruiterName" ? <RecruiterPicker id={`application-${question.key}`} value={answers[question.key] ?? ""}
                    recruiters={recruiters} loading={recruitersLoading} loadError={recruitersError} error={errors[question.key]}
                    disabled={Boolean(busy)} onRetry={retryRecruiters} onChange={value => changeAnswer(question.key, value)}/> : undefined}/>)}
            <div className={styles.formActions}>
                <div><button className={styles.secondary} type="button" disabled={Boolean(busy) || recruiterBlocked} onClick={() => void persist(false)}>{busy === "save" ? "Saving…" : "Save draft"}</button>{saved ? <span role="status">Draft saved.</span> : null}</div>
                <button className={styles.primaryButton} type="submit" disabled={Boolean(busy) || recruiterBlocked}
                    aria-describedby={recruiterBlocked ? "application-recruiter-submit-feedback" : undefined}>{busy === "submit" ? "Submitting…" : "Submit application"}</button>
            </div>
            {recruiterRequired ? <p id="application-recruiter-submit-feedback" className={styles.submitFeedback} aria-live="polite">
                {recruiterSubmitMessage ? <a href={recruitersError ? "#application-recruiterName-retry" : "#application-recruiterName"}>{recruiterSubmitMessage}</a> : null}
            </p> : null}
        </form>
        <section className={styles.discordAlternative}><div><h2>Prefer to apply in Discord?</h2><p>Discord remains available as a legacy alternative, but switching does not carry over any website answers.</p></div><button type="button" onClick={() => setConfirmRestart(true)}>Restart in Discord</button></section>
        {confirmRestart ? <RestartConfirmation busy={busy === "restart"} onCancel={() => setConfirmRestart(false)} onConfirm={() => void restartInDiscord()}/> : null}
    </main>;
}

function EligibilityNotice({applicationType, blocked, noticeRef}: {applicationType: "mentor" | "mock"; blocked: boolean; noticeRef: RefObject<HTMLElement | null>}) {
    const mentor = applicationType === "mentor";
    const eyebrow = blocked ? "Application not sent" : "Before you apply";
    const title = mentor
        ? blocked ? "You can’t apply for Mentorship yet" : "Complete Ground School or pass the IFATC Written before applying"
        : blocked ? "You can’t apply for a Mock Practical yet" : "Pass the IFATC Written before applying";
    return <section ref={noticeRef} tabIndex={-1} className={`${styles.eligibility} ${blocked ? styles.eligibilityBlocked : ""}`}
        role={blocked ? "alert" : undefined} aria-labelledby="application-eligibility-title">
        <span className={styles.eligibilityIcon} aria-hidden="true">
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round">
                <path d="M10.3 3.9 1.8 18.2A2 2 0 0 0 3.5 21h17a2 2 0 0 0 1.7-2.8L13.7 3.9a2 2 0 0 0-3.4 0Z"/><path d="M12 9v4"/><path d="M12 17h.01"/>
            </svg>
        </span>
        <div className={styles.eligibilityBody}>
            <p className={styles.eligibilityEyebrow}>{eyebrow}</p>
            <h2 id="application-eligibility-title">{title}</h2>
            {mentor ? <>
                <p>{blocked
                    ? "Your answers say you haven’t passed the IFATC written exam, and your Ground School isn’t finished. To apply, you need one of these:"
                    : "To apply for Mentorship you need one of these:"}</p>
                <ul>
                    <li><strong>Ground School completed</strong>, including both final mock quizzes</li>
                    <li><strong>A pass on the official IFATC written exam</strong></li>
                </ul>
                {blocked ? <p>Your answers are still on this page. Save a draft, finish Ground School, then come back and submit.</p> : null}
            </> : <p>{blocked
                ? "Your answers say you haven’t passed the official IFATC written exam yet. A pass is required before you can apply for a Mock Practical."
                : "A pass on the official IFATC written exam is required to apply for a Mock Practical."}</p>}
        </div>
        {mentor ? <Link className={styles.eligibilityAction} href="/ground-school">Go to Ground School <span aria-hidden="true">→</span></Link> : null}
    </section>;
}

function AdminBypassNotice() {
    return <aside className={styles.bypassNotice} role="status" aria-label="Admin eligibility bypass active">
        <strong>Admin bypass active</strong>
    </aside>;
}

function QuestionField({question, index, value, error, onChange, recruiterPicker}: {question: ApplicationQuestion; index: number; value: string; error?: string; onChange: (value: string) => void; recruiterPicker?: ReactNode}) {
    const id = `application-${question.key}`;
    const className = question.dependsOnKey ? `${styles.question} ${styles.conditionalQuestion}` : styles.question;
    const helpText = recruiterPicker ? null : question.inputType === "WEEKLY_AVAILABILITY"
        ? "Times are in UTC. Turn on the days you are available, then choose a start and end time."
        : question.inputType === "REGION" ? question.helpText || "Choose the broad region where you live. This helps us match you with a mentor."
            : question.inputType === "TIMEZONE" ? question.helpText || "Choose your current UTC offset, use your browser suggestion, or enter the time on your clock."
                : question.helpText;
    const describedBy = recruiterPicker ? `${id}-feedback`
        : [helpText ? `${id}-help` : "", error ? `${id}-error` : ""].filter(Boolean).join(" ") || undefined;
    return <fieldset className={className} aria-describedby={describedBy}>
        <legend id={`${id}-label`}><span>{String(index + 1).padStart(2, "0")}</span>{question.prompt}</legend>
        {question.inputType === "WEEKLY_AVAILABILITY"
            ? <p id={`${id}-help`} className={styles.help}>Times are in UTC. Turn on the days you are available, then choose a start and end time.</p>
            : helpText ? <p id={`${id}-help`} className={styles.help}>{helpText}</p> : null}
        {recruiterPicker ?? (question.inputType === "YES_NO" ? <div className={styles.choiceRow}>{["yes", "no"].map(option => <label key={option}><input id={option === "yes" ? id : undefined} type="radio" name={question.key} value={option} aria-describedby={describedBy} checked={value === option} onChange={() => onChange(option)}/><span>{option === "yes" ? "Yes" : "No"}</span></label>)}</div>
            : question.inputType === "WEEKLY_AVAILABILITY" ? <WeeklyAvailabilityEditor id={id} value={value} onChange={onChange}/>
                : question.inputType === "REGION" ? <RegionInput id={id} value={value} describedBy={describedBy} invalid={Boolean(error)} onChange={onChange}/>
                    : question.inputType === "TIMEZONE" ? <TimezoneInput id={id} value={value} describedBy={describedBy} invalid={Boolean(error)} onChange={onChange}/>
                : (
                    <input
                        id={id}
                        aria-labelledby={`${id}-label`}
                        aria-describedby={describedBy}
                        aria-invalid={Boolean(error)}
                        type={question.inputType === "POSITIVE_INTEGER" ? "number" : "text"}
                        min={question.inputType === "POSITIVE_INTEGER" ? 1 : undefined}
                        value={value}
                        onChange={event => onChange(event.target.value)}
                    />
                ))}
        {error && !recruiterPicker ? <p id={`${id}-error`} className={styles.fieldError} role="alert">{error}</p> : null}
    </fieldset>;
}

function RestartConfirmation({busy, onCancel, onConfirm}: {busy: boolean; onCancel: () => void; onConfirm: () => void}) {
    return <div className={styles.modalBackdrop} role="presentation"><section className={styles.confirmation} role="alertdialog" aria-modal="true" aria-labelledby="restart-title">
        <p className={styles.eyebrow}>Start over</p><h2 id="restart-title">Restart the entire application in Discord?</h2>
        <p>This permanently discards the website draft and all answers entered here. Discord starts a new application from question one; it cannot resume this website progress.</p>
        <div><button type="button" className={styles.secondary} disabled={busy} onClick={onCancel}>Keep website application</button><button type="button" className={styles.danger} disabled={busy} onClick={onConfirm}>{busy ? "Restarting…" : "Discard draft and restart"}</button></div>
    </section></div>;
}

function State({title, detail, loading, error}: {title: string; detail: string; loading?: boolean; error?: string}) {
    return <main className={styles.page}><section className={styles.stateCard}>{loading ? <span className={styles.spinner}/> : null}<h1>{title}</h1><p>{detail}</p>{error ? <p className={styles.error} role="alert">{error}</p> : null}</section></main>;
}
