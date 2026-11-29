import {type FormEvent, type ReactNode, useEffect, useId, useMemo, useRef, useState} from "react";
import {AirplaneIcon} from "@phosphor-icons/react/Airplane";
import {ArrowLeftIcon} from "@phosphor-icons/react/ArrowLeft";
import {CaretRightIcon} from "@phosphor-icons/react/CaretRight";
import {CheckIcon} from "@phosphor-icons/react/Check";
import {CircleIcon} from "@phosphor-icons/react/Circle";
import {CopyIcon} from "@phosphor-icons/react/Copy";
import {DiscordLogoIcon} from "@phosphor-icons/react/DiscordLogo";
import {DotsThreeIcon} from "@phosphor-icons/react/DotsThree";
import {MagnifyingGlassIcon} from "@phosphor-icons/react/MagnifyingGlass";
import {useSearchParams} from "@/src/dashboard/next-navigation";
import type {AccountDetail, AccountIdentity, AccountSummary, AdminMutationPreview, AdminOperation} from "../../types/Account.ts";
import type {AdminUser} from "../../types/AdminUser.ts";
import type {AdminMentee} from "../../types/AdminMentee.ts";
import type {AtcmhUser} from "../../types/AtcmhUser.ts";
import type {UserNote} from "../../types/UserNote.ts";
import type {GroundSchoolAction} from "../../types/AccountGroundSchool.ts";
import {ApiUtils} from "../../utils/ApiUtils.ts";
import {archivedMergeIdentityOptions, buildMutationRequest, createMutationUiState, describeMutationPreview, mergeIdentityOptions, mutationUiReducer, operationTitle, type MutationDraft} from "../../utils/AccountMutationUtils.ts";
import {formatDay, groundSchoolSummary, isEnrolled} from "../../utils/AccountGroundSchoolModel.ts";
import {availableUserName} from "@/src/lib/user-display-name";
import AdminUnauthorizedScreen from "./AdminUnauthorizedScreen.tsx";
import AdminLoadingScreen from "./AdminLoadingScreen.tsx";
import AccountMentorApplications from "./AccountMentorApplications";
import AccountAuditLogs from "./AccountAuditLogs";
import {AccountDialog, DialogCallout} from "./AccountDialog.tsx";
import {ActionMenu, GroundSchoolActionDialog, GroundSchoolAttention, GroundSchoolCourseTable, GroundSchoolPanel, MenuItem, StatusPill, actionDoneMessage, useAccountGroundSchool, type GroundSchoolIntent} from "./AccountGroundSchool.tsx";
import styles from "./AdminAccounts.module.css";
import profile from "./AccountProfile.module.css";

const subject = (identity: AccountIdentity) => identity.providerSubject ?? identity.subject;
const identityLabel = (identity: AccountIdentity) => availableUserName(identity.displayName) ?? subject(identity);
const formatCell = (value: unknown) => value == null ? "—" : typeof value === "object" ? JSON.stringify(value) : String(value);
const statusLabel = (status: string) => status.charAt(0).toUpperCase() + status.slice(1).toLowerCase();
const accountName = (account: AccountSummary) => {
    const active = account.identities.filter(identity => identity.active !== false);
    return active.map(identity => availableUserName(identity.displayName)).find(Boolean) ?? (active[0] ? identityLabel(active[0]) : "Unlinked account");
};
const activeDiscordId = (account: AccountSummary) => {
    const discord = account.identities.find(identity => identity.active !== false && identity.provider.toLowerCase() === "discord");
    return discord ? subject(discord) : null;
};
const initials = (name: string) => name.replace(/[^\p{L}\p{N} ]/gu, "").split(/\s+/).filter(Boolean).map(part => part[0]).join("").slice(0, 2).toUpperCase() || "?";
const statusTone = (status: string) => status === "ACTIVE" ? "ok" : status === "SUSPENDED" || status === "DELETED" ? "bad" : "info";
const menteeStateLabel: Record<string, string> = {awaiting_written: "Awaiting written", waitlisted: "Waitlisted", picked_up: "Picked up", passed: "Passed", terminated: "Terminated"};
const lastLoginTime = (account: AccountDetail) => {
    const times = account.loginHistory.map(row => new Date(String(row.createdAt ?? row.occurredAt ?? "")).getTime()).filter(Number.isFinite);
    return times.length ? Math.max(...times) : null;
};
const toDate = (value: string | number | null | undefined) => value == null || value === "" ? null : new Date(typeof value === "number" && value < 1e12 ? value * 1000 : value);

const detailTabs = [
    {id: "overview", label: "Overview"}, {id: "ground-school", label: "Ground School"}, {id: "mentorship", label: "Mentorship"},
    {id: "notes", label: "Notes"}, {id: "security", label: "Sign-ins & security"}, {id: "audit", label: "Audit log"},
] as const;
type DetailTab = typeof detailTabs[number]["id"];

function StatusBadge({status}: {status: string}) {
    return <span className={styles.status} data-status={status.toUpperCase()}><CircleIcon size={8} weight="fill" aria-hidden="true"/>{statusLabel(status)}</span>;
}

function ProviderIcon({provider}: {provider: string}) {
    return <span className={styles.providerIcon} data-provider={provider.toLowerCase()}>{provider.toLowerCase() === "discord" ? <DiscordLogoIcon size={21} weight="fill" aria-hidden="true"/> : <AirplaneIcon size={21} weight="fill" aria-hidden="true"/>}</span>;
}

export function AccountOverview({account, canViewIpAddresses}: {account: AccountDetail; canViewIpAddresses: boolean}) {
    const last = lastLoginTime(account);
    const lastLogin = last != null ? new Date(last).toLocaleString() : "No recorded logins";
    const lastAddress = canViewIpAddresses ? account.ipAddresses?.reduce<NonNullable<AccountDetail["ipAddresses"]>[number] | undefined>((latest, address) => !latest || new Date(address.lastSeen) > new Date(latest.lastSeen) ? address : latest, undefined) : undefined;
    return <dl className={styles.overview}><div><dt>Account ID</dt><dd>{account.id}</dd></div><div><dt>Status</dt><dd><StatusBadge status={account.status}/></dd></div><div><dt>Created</dt><dd>{new Date(account.createdAt).toLocaleString()}</dd></div><div><dt>Last login</dt><dd>{lastLogin}</dd></div>{canViewIpAddresses ? <div><dt>Last seen IP</dt><dd>{lastAddress?.ip ?? "No recorded IP addresses"}</dd></div> : null}<div><dt>Linked identities</dt><dd>{account.identities.filter(identity => identity.active !== false).length}</dd></div>{account.mergeTargetAccountId ? <div><dt>Merged into</dt><dd>{account.mergeTargetAccountId}</dd></div> : null}<div><dt>Updated</dt><dd>{new Date(account.updatedAt).toLocaleString()}</dd></div><div><dt>Version</dt><dd>{account.version}</dd></div></dl>;
}

export function AccountResultsTable({accounts, selectedId, openingId, onOpen}: {accounts: AccountSummary[]; selectedId?: string; openingId?: string | null; onOpen: (id: string) => void}) {
    return <table className={styles.accountTable}><thead><tr><th scope="col">Account</th><th scope="col">Discord identity</th><th scope="col">IFC identity</th><th scope="col">Status</th><th scope="col"><span className={styles.srOnly}>View account</span></th></tr></thead><tbody>{accounts.map(account => {
        const providerIdentity = (provider: string) => account.identities.find(identity => identity.provider.toLowerCase() === provider && identity.active !== false);
        const discord = providerIdentity("discord");
        const ifc = providerIdentity("ifc");
        return <tr key={account.id} data-selected={selectedId === account.id} onClick={() => { if (openingId !== account.id) onOpen(account.id); }}>
            <td><button type="button" aria-label={`View ${accountName(account)}, account ${account.id}`} aria-current={selectedId === account.id ? "true" : undefined} disabled={openingId === account.id}><strong>{accountName(account)}</strong><small>Account ID: {account.id}</small></button></td>
            <td data-label="Discord">{discord ? <div className={styles.tableIdentity}><ProviderIcon provider="discord"/><div><span>{identityLabel(discord)}</span><small title={subject(discord)}>{subject(discord)}</small></div></div> : <span className={styles.muted}>Not linked</span>}</td>
            <td data-label="IFC">{ifc ? <div className={styles.tableIdentity}><ProviderIcon provider="ifc"/><div><span>{identityLabel(ifc)}</span><small title={subject(ifc)}>{subject(ifc)}</small></div></div> : <span className={styles.muted}>Not linked</span>}</td>
            <td><StatusBadge status={account.status}/></td><td><CaretRightIcon size={18} aria-hidden="true"/></td>
        </tr>;
    })}</tbody></table>;
}

function RecordList({title, rows}: {title: string; rows: Record<string, unknown>[]}) {
    return <section className={styles.recordSection}><h3>{title} <span>{rows.length}</span></h3>{rows.length ? <div className={styles.recordList}>{rows.map((row, index) => <details key={`${title}-${index}`}><summary>{formatCell(row.action ?? row.operation ?? row.outcome ?? row.kind ?? row.application ?? row.id)}{row.occurredAt ? ` · ${new Date(String(row.occurredAt)).toLocaleString()}` : ""}</summary><dl>{Object.entries(row).map(([key, value]) => <div key={key}><dt>{key}</dt><dd>{formatCell(value)}</dd></div>)}</dl></details>)}</div> : <p className={styles.muted}>No records.</p>}</section>;
}

export function AccountIpAddresses({addresses, canView}: {addresses: AccountDetail["ipAddresses"]; canView: boolean}) {
    if (!canView) return null;
    return <section className={styles.recordSection}><h3>IP addresses <span>{addresses?.length ?? 0}</span></h3>{addresses?.length ? <div className={styles.ipTableWrap}><table className={styles.ipTable}><thead><tr><th scope="col">IP address</th><th scope="col">First seen</th><th scope="col">Last seen</th><th scope="col">Events</th></tr></thead><tbody>{addresses.map(address => <tr key={address.ip}><td><code>{address.ip}</code></td><td>{new Date(address.firstSeen).toLocaleString()}</td><td>{new Date(address.lastSeen).toLocaleString()}</td><td>{address.count}</td></tr>)}</tbody></table></div> : <p className={styles.muted}>No recorded IP addresses.</p>}</section>;
}

export function AccountRequestError({error}: {error: string | null}) {
    return error ? <div className={styles.error} role="alert"><strong>Request not completed</strong><span>{error}</span><small>A conflict or stale preview never changes account ownership. Reload the account before trying again.</small></div> : null;
}

export function AccountMutationConfirmation({preview, reason, onReason, onCommit, onCancel, busy = false}: {preview: AdminMutationPreview | null; reason: string; onReason: (value: string) => void; onCommit: () => void; onCancel: () => void; busy?: boolean}) {
    if (!preview) return null;
    const danger = ["DELETE", "SUSPEND", "MERGE", "UNLINK"].includes(preview.operation);
    return <section className={styles.preview} aria-label="Confirmation preview"><p className={styles.eyebrow}>What happens</p><h3>{operationTitle(preview.operation)}</h3><ul className={profile.summaryList}>{describeMutationPreview(preview).map(line => <li key={line}>{line}</li>)}</ul><p className={styles.hint}>This preview expires at {new Date(preview.expiresAt).toLocaleTimeString()}. If the account changes before then, nothing is saved.</p><label>Reason (required, saved to the audit log)<textarea required maxLength={512} value={reason} placeholder="Explain why this account change is needed." onChange={event => onReason(event.target.value)}/></label><div><button type="button" className={danger ? styles.dangerButton : undefined} disabled={busy || !reason.trim()} onClick={onCommit}>{busy ? "Confirming…" : "Confirm"}</button><button type="button" disabled={busy} onClick={onCancel}>Cancel</button></div></section>;
}

type ManageOperation = Exclude<AdminOperation, "IMPERSONATE_EXAMS">;
const noFieldOperations: ManageOperation[] = ["LOGOUT_ALL", "RESTORE", "DELETE", "IMPERSONATE_DASHBOARD"];
const suspendPresets = [{id: "24h", label: "24 hours", hours: 24}, {id: "7d", label: "7 days", hours: 168}, {id: "30d", label: "30 days", hours: 720}, {id: "none", label: "Until restored", hours: 0}, {id: "custom", label: "Pick a date…", hours: -1}] as const;
const localInputValue = (date: Date) => new Date(date.getTime() - date.getTimezoneOffset() * 60000).toISOString().slice(0, 16);

export default function AdminAccounts({csrfToken, adminUser, loaded, onSessionChanged, users, mentees, userNotes, onUserNoteChanged}: {
    csrfToken: string | null; adminUser?: AdminUser; loaded: boolean; onSessionChanged: () => Promise<void>;
    users?: AtcmhUser[]; mentees?: AdminMentee[]; userNotes?: UserNote[]; onUserNoteChanged?: (note: UserNote) => void;
}) {
    const [searchParams] = useSearchParams();
    const linkedAccountId = searchParams.get("accountId") ?? "";
    const [filters, setFilters] = useState({accountId: linkedAccountId, discord: "", ifc: "", status: "", identityActive: ""});
    const [accounts, setAccounts] = useState<AccountSummary[]>([]);
    const [selected, setSelected] = useState<AccountDetail | null>(null);
    const [mutation, setMutation] = useState(() => createMutationUiState());
    const {draft, preview, reason} = mutation;
    const editDraft = (patch: Partial<MutationDraft>) => setMutation(current => mutationUiReducer(current, {type: "EDIT_DRAFT", patch}));
    const [manageOpen, setManageOpen] = useState(false);
    const [suspendPreset, setSuspendPreset] = useState<typeof suspendPresets[number]["id"]>("7d");
    const [mergeTarget, setMergeTarget] = useState<AccountDetail | null>(null);
    const [mergeTargetError, setMergeTargetError] = useState<string | null>(null);
    const [error, setError] = useState<string | null>(null);
    const [dialogError, setDialogError] = useState<string | null>(null);
    const [notice, setNotice] = useState<string | null>(null);
    const [loading, setLoading] = useState(false);
    const [filtersOpen, setFiltersOpen] = useState(false);
    const [activeTab, setActiveTab] = useState<DetailTab>("overview");
    const [openingId, setOpeningId] = useState<string | null>(null);
    const [actionBusy, setActionBusy] = useState(false);
    const [copied, setCopied] = useState(false);
    const [gsIntent, setGsIntent] = useState<GroundSchoolIntent | null>(null);
    const [noteDraft, setNoteDraft] = useState("");
    const [noteBusy, setNoteBusy] = useState(false);
    const [noteError, setNoteError] = useState<string | null>(null);
    const selectionRequest = useRef(0);
    const searchRequest = useRef(0);
    const detailHeading = useRef<HTMLHeadingElement>(null);
    const copyTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
    const manageTitleId = useId();
    const groundSchool = useAccountGroundSchool(csrfToken, selected?.id);
    const usersById = useMemo(() => new Map((users ?? []).map(user => [user.id, user])), [users]);

    useEffect(() => { setCopied(false); setNotice(null); if (selected) detailHeading.current?.focus(); }, [selected?.id]); // eslint-disable-line react-hooks/exhaustive-deps
    useEffect(() => () => { if (copyTimer.current) clearTimeout(copyTimer.current); }, []);
    const copyAccountId = async () => {
        if (!selected) return;
        try {
            await navigator.clipboard.writeText(selected.id);
            setCopied(true);
            if (copyTimer.current) clearTimeout(copyTimer.current);
            copyTimer.current = setTimeout(() => setCopied(false), 2000);
        } catch { setError("The account ID could not be copied. Select the ID and copy it manually."); }
    };
    const closeDetail = () => {
        selectionRequest.current += 1;
        setOpeningId(null); setSelected(null); setMutation(createMutationUiState()); setManageOpen(false); setGsIntent(null);
        setMergeTarget(null); setMergeTargetError(null); setActiveTab("overview"); setNotice(null); setError(null);
    };

    const search = async () => {
        if (!csrfToken) return;
        const request = ++searchRequest.current;
        setLoading(true); setError(null);
        try { const results = await ApiUtils.searchAccounts(csrfToken, filters); if (request === searchRequest.current) setAccounts(results); }
        catch (cause) { if (request === searchRequest.current) setError(cause instanceof Error ? cause.message : String(cause)); }
        finally { if (request === searchRequest.current) setLoading(false); }
    };
    useEffect(() => { if (adminUser?.canManageAccounts) void search(); }, [adminUser?.canManageAccounts, csrfToken]); // eslint-disable-line react-hooks/exhaustive-deps
    const open = async (id: string, preserveTab = false) => {
        if (!csrfToken) return;
        const request = ++selectionRequest.current;
        setError(null);
        setOpeningId(id);
        try {
            const detail = await ApiUtils.getAccount(csrfToken, id);
            if (request !== selectionRequest.current) return;
            setSelected(detail); if (!preserveTab) setActiveTab("overview"); setMergeTarget(null); setMergeTargetError(null);
            setMutation(current => mutationUiReducer(current, {type: "SELECT_ACCOUNT", accountId: id}));
        }
        catch (cause) { if (request === selectionRequest.current) setError(cause instanceof Error ? cause.message : String(cause)); }
        finally { if (request === selectionRequest.current) setOpeningId(null); }
    };

    useEffect(() => {
        if (!adminUser?.canManageAccounts || !csrfToken || !linkedAccountId) return;
        void open(linkedAccountId);
    }, [adminUser?.canManageAccounts, csrfToken, linkedAccountId]); // eslint-disable-line react-hooks/exhaustive-deps

    const startManage = (operation: ManageOperation) => {
        if (!selected) return;
        setDialogError(null);
        setMutation(createMutationUiState(selected.id));
        const patch: Partial<MutationDraft> = operation === "SWAP_MERGE_IDENTITY" ? {operation, targetAccountId: selected.mergeTargetAccountId ?? ""} : {operation};
        if (operation === "SUSPEND") { setSuspendPreset("7d"); patch.suspensionUntil = localInputValue(new Date(Date.now() + 168 * 3600000)); }
        setMutation(current => mutationUiReducer(current, {type: "EDIT_DRAFT", patch}));
        setManageOpen(true);
        if (noFieldOperations.includes(operation)) void requestPreview({...createMutationUiState(selected.id).draft, ...patch});
    };
    const closeManage = () => { if (actionBusy) return; setManageOpen(false); setDialogError(null); setMutation(current => mutationUiReducer(current, {type: "CANCEL_PREVIEW"})); };
    const requestPreview = async (source: MutationDraft = draft) => {
        if (!csrfToken || actionBusy) return;
        setActionBusy(true); setDialogError(null);
        try { const nextPreview = await ApiUtils.previewAccountMutation(csrfToken, buildMutationRequest(source)); setMutation(current => mutationUiReducer(current, {type: "PREVIEW_RECEIVED", preview: nextPreview})); }
        catch (cause) { setDialogError(cause instanceof Error ? cause.message : String(cause)); }
        finally { setActionBusy(false); }
    };
    const submitPreview = (event: FormEvent) => { event.preventDefault(); void requestPreview(); };
    const commit = async () => {
        if (!csrfToken || !preview || !reason.trim() || actionBusy) return;
        setActionBusy(true); setDialogError(null);
        try {
            const result = await ApiUtils.commitAccountMutation(csrfToken, preview.token, reason.trim());
            if (result.operation === "IMPERSONATE_DASHBOARD" || result.operation === "IMPERSONATE_EXAMS") { await onSessionChanged(); window.location.assign("/account"); return; }
            setManageOpen(false);
            setNotice(`${operationTitle(result.operation)}: done.`);
            setMutation(current => mutationUiReducer(current, {type: "CANCEL_PREVIEW"})); await search(); await open(draft.sourceAccountId, true);
        } catch (cause) { setDialogError(cause instanceof Error ? cause.message : String(cause)); }
        finally { setActionBusy(false); }
    };
    const runGroundSchool = async (action: GroundSchoolAction, actionReason: string) => {
        if (!csrfToken || !selected || actionBusy) return;
        setActionBusy(true); setDialogError(null);
        try {
            const result = await ApiUtils.runAccountGroundSchoolAction(csrfToken, selected.id, action, actionReason);
            setNotice(actionDoneMessage(action, groundSchool.data, result));
            setGsIntent(null);
            await groundSchool.reload();
        } catch (cause) { setDialogError(cause instanceof Error ? cause.message : String(cause)); }
        finally { setActionBusy(false); }
    };
    const openGroundSchoolIntent = (intent: GroundSchoolIntent) => { setDialogError(null); setGsIntent(intent); };

    useEffect(() => {
        setMergeTarget(null); setMergeTargetError(null);
        if (!["MERGE", "SWAP_MERGE_IDENTITY"].includes(draft.operation) || !csrfToken || !draft.targetAccountId || draft.targetAccountId === draft.sourceAccountId) return;
        let current = true;
        const timer = window.setTimeout(() => void ApiUtils.getAccount(csrfToken, draft.targetAccountId).then(detail => {if (current) setMergeTarget(detail);}).catch(cause => {if (current) setMergeTargetError(cause instanceof Error ? cause.message : String(cause));}), 250);
        return () => {current = false; window.clearTimeout(timer);};
    }, [csrfToken, draft.operation, draft.sourceAccountId, draft.targetAccountId]);
    const discordMergeOptions = useMemo(() => selected ? mergeIdentityOptions(selected, mergeTarget, "discord") : [], [mergeTarget, selected]);
    const ifcMergeOptions = useMemo(() => selected ? mergeIdentityOptions(selected, mergeTarget, "ifc") : [], [mergeTarget, selected]);
    const swapIdentityOptions = useMemo(() => selected ? archivedMergeIdentityOptions(selected, mergeTarget, draft.provider.toLowerCase() as "discord" | "ifc") : [], [draft.provider, mergeTarget, selected]);
    const mergeReady = draft.operation !== "MERGE" || (mergeTarget != null && !mergeTargetError && Boolean(draft.discordSubject) && Boolean(draft.ifcSubject));
    const swapReady = draft.operation !== "SWAP_MERGE_IDENTITY" || (selected?.status === "MERGED" && draft.targetAccountId === selected.mergeTargetAccountId && mergeTarget != null && !mergeTargetError && Boolean(draft.subject));
    const actionReady = draft.operation === "MERGE" ? mergeReady : draft.operation === "SWAP_MERGE_IDENTITY" ? swapReady : draft.operation === "SUSPEND" ? suspendPreset !== "custom" || Boolean(draft.suspensionUntil) : true;

    if (!loaded) return <AdminLoadingScreen/>;
    if (!adminUser?.canManageAccounts) return <AdminUnauthorizedScreen/>;

    if (!selected) return <main className={styles.page} data-detail-open={false}>
        <AccountRequestError error={error}/>
        <div className={styles.directory}>
        <header className={styles.heading}><h2>Accounts</h2><p>Find a user’s account to see their identities, Ground School progress, mentorship and history, and to manage it.</p></header>
        <form className={styles.filters} onSubmit={event => {event.preventDefault(); void search();}}>
            <label>Account ID<input placeholder="Enter an account ID" value={filters.accountId} onChange={e => setFilters({...filters, accountId: e.target.value})}/></label>
            <label>Discord ID or name<input placeholder="Discord ID or username" value={filters.discord} onChange={e => setFilters({...filters, discord: e.target.value})}/></label>
            <div id="account-extra-filters" className={styles.secondaryFilters} data-open={filtersOpen}>
            <label>IFC ID or name<input placeholder="IFC ID or username" value={filters.ifc} onChange={e => setFilters({...filters, ifc: e.target.value})}/></label>
            <label>Status<select value={filters.status} onChange={e => setFilters({...filters, status: e.target.value})}><option value="">Any status</option>{["ACTIVE", "SUSPENDED", "DELETED", "MERGED"].map(value => <option key={value} value={value}>{statusLabel(value)}</option>)}</select></label>
            <label>Identity<select value={filters.identityActive} onChange={e => setFilters({...filters, identityActive: e.target.value})}><option value="">Any</option><option value="true">Active</option><option value="false">Archived</option></select></label>
            </div>
            <button type="button" className={styles.mobileFiltersToggle} aria-expanded={filtersOpen} aria-controls="account-extra-filters" onClick={() => setFiltersOpen(open => !open)}>{filtersOpen ? "Hide filters" : "More filters"}</button>
            <button type="submit" disabled={loading}>{loading ? "Searching…" : "Search accounts"}</button>
        </form>
        <div className={styles.layout}>
            <section className={styles.results} aria-label="Account search results" aria-busy={loading || openingId != null}>
                <div className={styles.resultsHeading}><p className={styles.srOnly} role="status">{loading ? "Searching accounts…" : `${accounts.length} search result${accounts.length === 1 ? "" : "s"}`}</p>{openingId ? <span role="status">Opening account…</span> : null}</div>
                {accounts.length ? <div className={styles.tableScroll} tabIndex={0} aria-label="Scrollable account directory"><AccountResultsTable accounts={accounts} openingId={openingId} onOpen={id => { if (!actionBusy) void open(id); }}/></div> : <div className={styles.emptyResults}><MagnifyingGlassIcon size={28} aria-hidden="true"/><strong>{loading ? "Finding accounts" : "No matching accounts"}</strong><p>{loading ? "Your search results will appear here." : "Try a different account ID, username or filter."}</p></div>}
            </section>
        </div>
        </div>
    </main>;

    const name = accountName(selected);
    const discordId = activeDiscordId(selected);
    const mentee = discordId ? [...(mentees ?? [])].filter(item => item.mentee === discordId).sort((a, b) => (toDate(b.waitlistTime)?.getTime() ?? 0) - (toDate(a.waitlistTime)?.getTime() ?? 0))[0] : undefined;
    const notes = discordId ? (userNotes ?? []).filter(note => note.user === discordId).sort((a, b) => new Date(b.time).getTime() - new Date(a.time).getTime()) : [];
    const activeNotes = notes.filter(note => note.active);
    const gs = groundSchool.data;
    const gsSummary = gs ? groundSchoolSummary(gs) : null;
    const last = lastLoginTime(selected);
    const canSuspend = selected.status === "ACTIVE";
    const canRestore = selected.status === "SUSPENDED" || selected.status === "DELETED";
    const staffName = (id: string) => usersById.get(id)?.username ?? id;
    const tabCount = (tab: DetailTab): ReactNode => tab === "ground-school" && gsSummary ? <span className={profile.count}>{gsSummary.enrolled}</span> : tab === "notes" && activeNotes.length ? <span className={profile.count}>{activeNotes.length}</span> : null;
    const addNote = async (event: FormEvent) => {
        event.preventDefault();
        if (!csrfToken || !discordId || !noteDraft.trim() || noteBusy) return;
        setNoteBusy(true); setNoteError(null);
        try { const created = await ApiUtils.createUserNote(csrfToken, discordId, noteDraft.trim()); if (created) onUserNoteChanged?.(created); setNoteDraft(""); setNotice("Note added."); }
        catch (cause) { setNoteError(cause instanceof Error ? cause.message : String(cause)); }
        finally { setNoteBusy(false); }
    };
    const activity = [
        ...selected.loginHistory.map(row => ({time: String(row.createdAt ?? row.occurredAt ?? ""), kind: "Sign-in", tone: "neutral" as const, text: formatCell(row.outcome ?? row.action ?? row.kind ?? "Signed in")})),
        ...selected.managementAudits.map(row => ({time: String(row.createdAt ?? row.occurredAt ?? row.committedAt ?? ""), kind: "Admin", tone: "warn" as const, text: `${operationTitle(String(row.operation ?? row.action ?? "") as AdminOperation)}${row.reason ? ` · “${formatCell(row.reason)}”` : ""}`})),
    ].filter(item => Number.isFinite(new Date(item.time).getTime())).sort((a, b) => new Date(b.time).getTime() - new Date(a.time).getTime()).slice(0, 8);

    const manageFields = !preview && !noFieldOperations.includes(draft.operation as ManageOperation) ? <form id="manage-form" className={styles.mutation} onSubmit={submitPreview}><fieldset disabled={actionBusy}>
        {["LINK", "REASSIGN", "UNLINK"].includes(draft.operation) ? <div className={styles.formRow}><label>Provider<select value={draft.provider} onChange={e => editDraft({provider: e.target.value as "DISCORD" | "IFC", subject: ""})}><option value="DISCORD">Discord</option><option value="IFC">IFC</option></select></label><label>{draft.operation === "UNLINK" ? "Identity to unlink" : "Provider ID"}{draft.operation === "UNLINK" ? <select required value={draft.subject} onChange={e => editDraft({subject: e.target.value})}><option value="">Select identity</option>{selected.identities.filter(identity => identity.active !== false && identity.provider.toUpperCase() === draft.provider).map(identity => <option key={subject(identity)} value={subject(identity)}>{identityLabel(identity)} · {subject(identity)}</option>)}</select> : <input required value={draft.subject} onChange={e => editDraft({subject: e.target.value})}/>}</label>{draft.operation === "UNLINK" ? null : <label>Display name<input value={draft.displayName} onChange={e => editDraft({displayName: e.target.value})}/></label>}</div> : null}
        {["MERGE", "REASSIGN", "SWAP_MERGE_IDENTITY"].includes(draft.operation) ? <label>{draft.operation === "MERGE" ? "Account to keep (ID)" : draft.operation === "SWAP_MERGE_IDENTITY" ? "Merged into account" : "Account that has it now (ID)"}<input required readOnly={draft.operation === "SWAP_MERGE_IDENTITY"} value={draft.targetAccountId} onChange={e => editDraft({targetAccountId: e.target.value})}/></label> : null}
        {draft.operation === "MERGE" ? <div className={styles.mergeChoices}>{mergeTargetError ? <p role="alert" className={styles.warning}>{mergeTargetError}</p> : draft.targetAccountId && !mergeTarget ? <p className={styles.hint}>Loading the other account…</p> : null}{mergeTarget ? <><p className={styles.hint}>Account {selected.id} is merged into account {mergeTarget.id}. Pick the identity to keep for each provider.</p><div className={styles.mergeOwners}>{[selected, mergeTarget].map(account => <article key={account.id}><strong>Account {account.id}{account.id === mergeTarget.id ? " (kept)" : " (merged)"}</strong>{account.identities.filter(identity => identity.active !== false).map(identity => <span key={`${identity.provider}-${subject(identity)}`}>{String(identity.provider).toUpperCase()}: {identityLabel(identity)} <small>{subject(identity)}</small></span>)}</article>)}</div></> : null}<div className={styles.formRow}><label>Keep Discord identity<select required value={draft.discordSubject} onChange={e => editDraft({discordSubject: e.target.value})}><option value="">Select identity</option>{discordMergeOptions.map(option => <option key={`${option.value}-${option.accountId ?? "none"}`} value={option.value}>{option.label}</option>)}</select></label><label>Keep IFC identity<select required value={draft.ifcSubject} onChange={e => editDraft({ifcSubject: e.target.value})}><option value="">Select identity</option>{ifcMergeOptions.map(option => <option key={`${option.value}-${option.accountId ?? "none"}`} value={option.value}>{option.label}</option>)}</select></label></div></div> : null}
        {draft.operation === "SWAP_MERGE_IDENTITY" ? <div className={styles.mergeChoices}>{mergeTargetError ? <p role="alert" className={styles.warning}>{mergeTargetError}</p> : !mergeTarget ? <p className={styles.hint}>Loading merged identities…</p> : null}<p className={styles.hint}>Makes one archived identity active on account {draft.targetAccountId}. Its current {draft.provider === "IFC" ? "IFC" : "Discord"} identity is archived. This doesn’t undo the merge.</p><div className={styles.formRow}><label>Provider<select value={draft.provider} onChange={e => editDraft({provider: e.target.value as "DISCORD" | "IFC", subject: ""})}><option value="DISCORD">Discord</option><option value="IFC">IFC</option></select></label><label>Archived identity<select required disabled={!swapIdentityOptions.length} value={draft.subject} onChange={e => editDraft({subject: e.target.value})}><option value="">Select archived identity</option>{swapIdentityOptions.map(option => <option key={`${option.value}-${option.accountId ?? "none"}`} value={option.value}>{option.label}</option>)}</select></label></div>{!swapIdentityOptions.length ? <p className={styles.warning}>No archived identities are available on either merged account.</p> : null}</div> : null}
        {draft.operation === "SUSPEND" ? <>
            <div className={profile.group} role="group" aria-label="How long"><span className={profile.groupTitle}>How long</span><div className={profile.presets}>{suspendPresets.map(preset => <button key={preset.id} type="button" className={profile.button} data-size="small" aria-pressed={suspendPreset === preset.id} onClick={() => { setSuspendPreset(preset.id); if (preset.hours > 0) editDraft({suspensionUntil: localInputValue(new Date(Date.now() + preset.hours * 3600000))}); else if (preset.hours === 0) editDraft({suspensionUntil: ""}); }}>{preset.label}</button>)}</div>
                {suspendPreset === "custom" ? <label>Suspended until<input type="datetime-local" required value={draft.suspensionUntil} onChange={e => editDraft({suspensionUntil: e.target.value})}/></label> : <p className={styles.hint}>{draft.suspensionUntil ? `Ends ${new Date(draft.suspensionUntil).toLocaleString()} your time.` : "Lasts until someone restores the account."}</p>}</div>
            <label>Message saved with the suspension<textarea maxLength={512} rows={2} value={draft.suspensionMessage} placeholder="For example: Suspended while we review a report. Contact staff on Discord." onChange={e => editDraft({suspensionMessage: e.target.value})}/><small className={styles.hint}>Returned with their account status when they sign in. If empty, your reason on the next step is used.</small></label>
        </> : null}
    </fieldset></form> : null;

    return <main className={profile.profile}>
        <button type="button" className={profile.backLink} disabled={actionBusy} onClick={closeDetail}><ArrowLeftIcon size={18} aria-hidden="true"/>Back to accounts</button>
        <AccountRequestError error={error}/>
        {notice ? <p className={profile.callout} data-tone="info" role="status">{notice}</p> : null}
        <section className={`${profile.card} ${profile.header}`} aria-label="Account summary">
            <div className={profile.identity}>
                <div className={profile.avatar} aria-hidden="true">{initials(name)}</div>
                <div className={profile.identityText}>
                    <div className={profile.titleRow}><h2 ref={detailHeading} tabIndex={-1}>{name}</h2><StatusPill tone={statusTone(selected.status)}>{statusLabel(selected.status)}</StatusPill>{mentee ? <StatusPill tone="info">Mentee · {menteeStateLabel[mentee.state] ?? mentee.state}</StatusPill> : null}</div>
                    <div className={profile.metaRow}><span>Account ID <code>{selected.id}</code></span><button type="button" className={profile.copyButton} aria-label={copied ? "Account ID copied" : "Copy account ID"} onClick={() => void copyAccountId()}>{copied ? <CheckIcon size={16}/> : <CopyIcon size={16}/>}</button><span className={profile.srOnly} role="status">{copied ? "Account ID copied" : ""}</span><span>Joined {formatDay(selected.createdAt)}</span><span>{last != null ? `Last signed in ${new Date(last).toLocaleString()}` : "No recorded sign-ins"}</span></div>
                    <div className={profile.chips}>{selected.identities.length ? selected.identities.map(identity => <span key={`${identity.provider}-${subject(identity)}-${identity.id ?? ""}`} className={profile.chip} data-provider={identity.provider.toLowerCase()} data-archived={identity.active === false} title={identity.active === false ? "Archived identity" : undefined}>{identity.provider.toLowerCase() === "discord" ? <DiscordLogoIcon size={14} weight="fill" aria-hidden="true"/> : <AirplaneIcon size={14} weight="fill" aria-hidden="true"/>}{identity.provider.toLowerCase() === "discord" ? "Discord" : "IFC"} · {identityLabel(identity)}{identityLabel(identity) !== subject(identity) ? ` · ${subject(identity)}` : ""}{identity.active === false ? " (archived)" : ""}</span>) : <span className={profile.muted}>No linked identities</span>}</div>
                </div>
            </div>
            <div className={profile.headerActions}>
                <button type="button" className={profile.button} onClick={() => { setActiveTab("notes"); }}>Add note</button>
                <button type="button" className={profile.button} disabled={actionBusy} onClick={() => startManage("LOGOUT_ALL")}>Sign out everywhere</button>
                {canSuspend ? <button type="button" className={profile.button} disabled={actionBusy} onClick={() => startManage("SUSPEND")}>Suspend…</button> : canRestore ? <button type="button" className={profile.button} disabled={actionBusy} onClick={() => startManage("RESTORE")}>Restore…</button> : null}
                <ActionMenu label="More actions" buttonContent={<><DotsThreeIcon size={18} weight="bold" aria-hidden="true"/>More</>}>{close => <>
                    <div className={profile.menuLabel}>Sign-in &amp; identities</div>
                    <MenuItem detail="Add a Discord or IFC sign-in" onSelect={() => { close(); startManage("LINK"); }}>Link an identity</MenuItem>
                    <MenuItem detail="Remove Discord or IFC from this account" onSelect={() => { close(); startManage("UNLINK"); }}>Unlink an identity</MenuItem>
                    <MenuItem detail="Take it from another account" onSelect={() => { close(); startManage("REASSIGN"); }}>Move an identity here</MenuItem>
                    {selected.status === "MERGED" && selected.mergeTargetAccountId ? <MenuItem detail="Promote an archived identity" onSelect={() => { close(); startManage("SWAP_MERGE_IDENTITY"); }}>Switch merged identity</MenuItem> : null}
                    {adminUser.canImpersonate ? <><div className={profile.menuDivider}/><div className={profile.menuLabel}>Access</div><MenuItem detail="15 minute session as this account" onSelect={() => { close(); startManage("IMPERSONATE_DASHBOARD"); }}>View the site as {name}</MenuItem></> : null}
                    {gs?.discordId ? <><div className={profile.menuDivider}/><div className={profile.menuLabel}>Ground School</div>
                        <MenuItem danger disabled={!gs.courses.some(isEnrolled)} detail="Every enrolled course, keeps enrollments" onSelect={() => { close(); openGroundSchoolIntent({kind: "reset", courseId: "*"}); }}>Reset all Ground School progress</MenuItem>
                        <MenuItem danger disabled={!gs.courses.some(isEnrolled)} detail="Optionally lock their Ground School chat" onSelect={() => { close(); openGroundSchoolIntent({kind: "unenroll", courseId: "*"}); }}>Unenroll from all courses</MenuItem></> : null}
                    <div className={profile.menuDivider}/><div className={profile.menuLabel}>Account</div>
                    <MenuItem detail="Pick which Discord and IFC to keep" disabled={selected.status === "MERGED"} onSelect={() => { close(); startManage("MERGE"); }}>Merge into another account</MenuItem>
                    {canRestore && canSuspend ? null : null}
                    <MenuItem danger disabled={selected.status === "DELETED"} detail="Soft delete, can be restored" onSelect={() => { close(); startManage("DELETE"); }}>Delete account</MenuItem>
                </>}</ActionMenu>
            </div>
        </section>
        {selected.suspensionReason || selected.status === "SUSPENDED" ? <DialogCallout>Suspended{selected.suspendedUntil ? ` until ${new Date(selected.suspendedUntil).toLocaleString()}` : " until restored"}{selected.suspensionReason ? `: ${selected.suspensionReason}` : "."}</DialogCallout> : null}
        {selected.mergeTargetAccountId ? <DialogCallout tone="info">Merged into account {selected.mergeTargetAccountId}.</DialogCallout> : null}

        <div className={profile.tabs} role="tablist" aria-label="Account sections">{detailTabs.map((tab, index) => <button key={tab.id} id={`account-tab-${tab.id}`} type="button" role="tab" className={profile.tab} aria-selected={activeTab === tab.id} aria-controls={`account-panel-${tab.id}`} tabIndex={activeTab === tab.id ? 0 : -1} onClick={() => setActiveTab(tab.id)} onKeyDown={event => {
            const next = event.key === "ArrowRight" ? (index + 1) % detailTabs.length : event.key === "ArrowLeft" ? (index + detailTabs.length - 1) % detailTabs.length : event.key === "Home" ? 0 : event.key === "End" ? detailTabs.length - 1 : null;
            if (next != null) { event.preventDefault(); setActiveTab(detailTabs[next].id); document.getElementById(`account-tab-${detailTabs[next].id}`)?.focus(); }
        }}>{tab.label}{tabCount(tab.id)}</button>)}</div>

        <div id={`account-panel-${activeTab}`} role="tabpanel" aria-labelledby={`account-tab-${activeTab}`} className={profile.panel} tabIndex={0}>
        {activeTab === "overview" ? <>
            <div className={profile.tiles}>
                <div className={`${profile.card} ${profile.tile}`}><span>Ground School</span>{gs && gsSummary ? <><strong>{gs.discordId ? `${gsSummary.completed} of ${gsSummary.enrolled} complete` : "No Discord"}</strong><p>{gs.discordId ? gs.mentorshipReady ? "Ready for mentorship" : "Not mentorship ready yet" : "Progress needs a Discord identity"}</p></> : <><strong>{groundSchool.error ? "Unavailable" : "Loading…"}</strong><p>{groundSchool.error ? "Open the Ground School tab to retry" : ""}</p></>}</div>
                <div className={`${profile.card} ${profile.tile}`}><span>Mentorship</span><strong>{mentee ? menteeStateLabel[mentee.state] ?? mentee.state : "Not a mentee"}</strong><p>{mentee ? `Since ${formatDay(toDate(mentee.waitlistTime)?.toISOString())}${mentee.practicalMentor ? ` · mentor ${staffName(mentee.practicalMentor)}` : ""}` : "No mentorship record"}</p>{mentee ? <a className={profile.small} href={`/dashboard/mentees/${mentee.id}`}>Open mentee profile</a> : null}</div>
                <div className={`${profile.card} ${profile.tile}`}><span>Notes</span><strong>{activeNotes.length ? `${activeNotes.length} active` : "None"}</strong><p>{notes.length > activeNotes.length ? `${notes.length - activeNotes.length} inactive` : "Staff notes about this person"}</p></div>
                <div className={`${profile.card} ${profile.tile}`}><span>Last sign-in</span><strong>{last != null ? formatDay(new Date(last).toISOString()) : "Never"}</strong><p>{selected.identities.filter(identity => identity.active !== false).length} linked identities</p></div>
            </div>
            {gs ? <GroundSchoolAttention data={gs} canAct onIntent={openGroundSchoolIntent}/> : null}
            <section className={profile.card} aria-labelledby="overview-gs-heading">
                <div className={profile.sectionHead}><h3 id="overview-gs-heading">Ground School</h3><button type="button" className={profile.textButton} onClick={() => setActiveTab("ground-school")}>See all courses and actions</button></div>
                {gs ? gs.discordId ? <GroundSchoolCourseTable data={gs} canAct={false} compact onIntent={openGroundSchoolIntent} onOpenCourse={() => setActiveTab("ground-school")}/> : <p className={profile.empty}>This account has no linked Discord identity, so it has no Ground School progress.</p> : <p className={profile.empty} role="status">{groundSchool.error ?? "Loading Ground School progress…"}</p>}
            </section>
            <section className={profile.card} aria-labelledby="overview-notes-heading">
                <div className={profile.sectionHead}><h3 id="overview-notes-heading">Notes</h3><button type="button" className={profile.textButton} onClick={() => setActiveTab("notes")}>{activeNotes.length ? "All notes" : "Add a note"}</button></div>
                {activeNotes.length ? activeNotes.slice(0, 2).map(note => <div className={profile.note} key={note.id}><div className={`${profile.muted} ${profile.small}`}>{staffName(note.staff)} · {formatDay(note.time)}</div><p>{note.note}</p></div>) : <p className={profile.empty}>No active notes.</p>}
            </section>
            <section className={profile.card} aria-labelledby="overview-activity-heading">
                <div className={profile.sectionHead}><h3 id="overview-activity-heading">Recent sign-ins and admin changes</h3><button type="button" className={profile.textButton} onClick={() => setActiveTab("audit")}>Full audit log</button></div>
                {activity.length ? <ol className={profile.timeline}>{activity.map((item, index) => <li key={`${item.time}-${index}`}><span className={`${profile.muted} ${profile.small}`}>{new Date(item.time).toLocaleString()}</span><StatusPill tone={item.tone}>{item.kind}</StatusPill><span>{item.text}</span></li>)}</ol> : <p className={profile.empty}>No recorded sign-ins or admin changes.</p>}
            </section>
            <section className={profile.card} aria-labelledby="overview-details-heading">
                <div className={profile.sectionHead}><h3 id="overview-details-heading">Account details</h3></div>
                <div className={profile.sectionBody}><AccountOverview account={selected} canViewIpAddresses={adminUser.canViewIpAddresses === true}/></div>
            </section>
        </> : null}
        {activeTab === "ground-school" ? <GroundSchoolPanel data={gs} error={groundSchool.error} loading={groundSchool.loading} canAct onIntent={openGroundSchoolIntent} onRetry={() => void groundSchool.reload()}/> : null}
        {activeTab === "mentorship" ? <>
            <section className={profile.card} aria-labelledby="mentee-heading">
                <div className={profile.sectionHead}><h3 id="mentee-heading">Mentee record</h3>{mentee ? <a className={profile.small} href={`/dashboard/mentees/${mentee.id}`}>Open mentee profile</a> : null}</div>
                {mentee ? <div className={profile.rows}>
                    <div className={profile.row}><div><span className={profile.muted}>Status</span><StatusPill tone={mentee.state === "terminated" ? "bad" : mentee.state === "passed" ? "ok" : "info"}>{menteeStateLabel[mentee.state] ?? mentee.state}</StatusPill></div></div>
                    <div className={profile.row}><div><span className={profile.muted}>Waitlisted</span><span>{toDate(mentee.waitlistTime)?.toLocaleString() ?? "—"}</span></div></div>
                    {mentee.practicalMentor ? <div className={profile.row}><div><span className={profile.muted}>Mentor</span><span>{staffName(mentee.practicalMentor)}</span></div></div> : null}
                    <div className={profile.row}><div><span className={profile.muted}>Sessions</span><span>{mentee.sessions.length}</span></div></div>
                    {mentee.terminationReason ? <div className={profile.row}><div><span className={profile.muted}>Termination reason</span><span>{mentee.terminationReason}</span></div></div> : null}
                </div> : <p className={profile.empty}>{discordId ? "They don’t have a mentorship record." : "This account has no linked Discord identity."}</p>}
            </section>
            {csrfToken && adminUser.canReviewMentorApplications ? <section className={profile.card}><div className={profile.sectionBody}><AccountMentorApplications key={selected.id} accountId={selected.id} name={name} token={csrfToken}/></div></section> : null}
        </> : null}
        {activeTab === "notes" ? <section className={profile.card} aria-labelledby="notes-heading">
            <div className={profile.sectionHead}><h3 id="notes-heading">Notes</h3><p>Visible to staff only. Notes are saved against their Discord account.</p></div>
            {discordId ? <form className={profile.sectionBody} onSubmit={event => void addNote(event)} style={{display: "grid", gap: 10}}>
                <label className={profile.field}>New note<textarea rows={3} maxLength={2000} value={noteDraft} onChange={event => setNoteDraft(event.target.value)} placeholder="Something other staff should know about this person"/></label>
                {noteError ? <p className={profile.error} role="alert">{noteError}</p> : null}
                <div><button type="submit" className={profile.button} data-variant="primary" disabled={noteBusy || !noteDraft.trim()}>{noteBusy ? "Saving…" : "Add note"}</button></div>
            </form> : <p className={profile.empty}>Notes need a linked Discord identity.</p>}
            {notes.map(note => <div className={profile.note} key={note.id}><div className={`${profile.muted} ${profile.small}`}>{staffName(note.staff)} · {new Date(note.time).toLocaleString()}{note.active ? "" : " · inactive"}</div><p>{note.note}</p></div>)}
        </section> : null}
        {activeTab === "security" ? <section className={profile.card}><div className={profile.sectionBody}><div className={styles.sectionHeading}><h3>Security history</h3><p>Sessions, sign-ins and administrative changes for this account.</p></div><AccountIpAddresses addresses={selected.ipAddresses} canView={adminUser.canViewIpAddresses === true}/><div className={styles.historyGrid}><RecordList title="Sessions" rows={selected.sessions}/><RecordList title="Link and conflict history" rows={selected.linkHistory}/><RecordList title="Login history" rows={selected.loginHistory}/><RecordList title="Recent access history" rows={selected.accessHistory ?? []}/><RecordList title="Management audits" rows={selected.managementAudits}/></div></div></section> : null}
        {activeTab === "audit" && csrfToken ? <section className={profile.card}><div className={profile.sectionBody}>{adminUser.canViewAuditLogs ? <AccountAuditLogs key={selected.id} accountId={selected.id} token={csrfToken}/> : <p>You do not have access to audit logs.</p>}</div></section> : null}
        </div>

        {manageOpen ? <AccountDialog titleId={manageTitleId} eyebrow={name} title={operationTitle(draft.operation)} size={draft.operation === "MERGE" ? "large" : undefined} busy={actionBusy} onClose={closeManage}
            footer={preview ? <span className={profile.muted}>Review the change, add a reason, then confirm.</span> : <><button type="button" className={profile.button} disabled={actionBusy} onClick={closeManage}>Cancel</button>{noFieldOperations.includes(draft.operation as ManageOperation) ? null : <button type="submit" form="manage-form" className={profile.button} data-variant="primary" disabled={actionBusy || !actionReady}>{actionBusy ? "Checking…" : "Continue"}</button>}</>}>
            {manageFields}
            {!preview && noFieldOperations.includes(draft.operation as ManageOperation) ? <p className={profile.muted} role="status">{actionBusy ? "Preparing…" : dialogError ? "" : "Preparing…"}</p> : null}
            <AccountMutationConfirmation preview={preview} reason={reason} busy={actionBusy} onReason={value => setMutation(current => mutationUiReducer(current, {type: "SET_REASON", reason: value}))} onCommit={() => void commit()} onCancel={closeManage}/>
            {dialogError ? <p className={profile.error} role="alert">{dialogError}<br/><small>A conflict or expired preview never changes the account. Close this and try again.</small></p> : null}
        </AccountDialog> : null}
        {gsIntent && gs ? <GroundSchoolActionDialog key={JSON.stringify(gsIntent)} intent={gsIntent} data={gs} accountName={name} busy={actionBusy} error={dialogError} onCancel={() => { if (!actionBusy) { setGsIntent(null); setDialogError(null); } }} onSubmit={(action, actionReason) => void runGroundSchool(action, actionReason)}/> : null}
    </main>;
}
