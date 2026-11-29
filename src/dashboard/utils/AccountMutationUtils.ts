import type {AccountDetail, AccountIdentity, AdminMutationPreview, AdminMutationRequest, AdminOperation, IdentityProvider} from "../types/Account.ts";
import {availableUserName} from "@/src/lib/user-display-name";

export interface MutationDraft {
    operation: AdminOperation;
    sourceAccountId: string;
    targetAccountId: string;
    provider: "DISCORD" | "IFC";
    subject: string;
    displayName: string;
    suspensionUntil: string;
    suspensionMessage: string;
    discordSubject: string;
    ifcSubject: string;
}

export const createMutationDraft = (accountId = ""): MutationDraft => ({operation: "LINK", sourceAccountId: accountId, targetAccountId: "", provider: "DISCORD", subject: "", displayName: "", suspensionUntil: "", suspensionMessage: "", discordSubject: "", ifcSubject: ""});

export interface MutationUiState {draft: MutationDraft; preview: AdminMutationPreview | null; reason: string}
export type MutationUiAction = {type: "EDIT_DRAFT"; patch: Partial<MutationDraft>} | {type: "SELECT_ACCOUNT"; accountId: string} |
    {type: "PREVIEW_RECEIVED"; preview: AdminMutationPreview} | {type: "SET_REASON"; reason: string} | {type: "CANCEL_PREVIEW"};
export const createMutationUiState = (accountId = ""): MutationUiState => ({draft: createMutationDraft(accountId), preview: null, reason: ""});
export const mutationUiReducer = (state: MutationUiState, action: MutationUiAction): MutationUiState => {
    switch (action.type) {
        case "EDIT_DRAFT": {
            const targetChanged = action.patch.targetAccountId != null && action.patch.targetAccountId !== state.draft.targetAccountId;
            return {draft: {...state.draft, ...action.patch, ...(targetChanged ? {discordSubject: "", ifcSubject: ""} : {})}, preview: null, reason: ""};
        }
        case "SELECT_ACCOUNT": return createMutationUiState(action.accountId);
        case "PREVIEW_RECEIVED": return {...state, preview: action.preview, reason: ""};
        case "SET_REASON": return {...state, reason: action.reason};
        case "CANCEL_PREVIEW": return {...state, preview: null, reason: ""};
    }
};

export interface MergeIdentityOption {value: string; label: string; accountId?: string}
const identitySubject = (identity: AccountIdentity) => identity.providerSubject ?? identity.subject;
export const mergeIdentityOptions = (source: AccountDetail, target: AccountDetail | null, provider: IdentityProvider): MergeIdentityOption[] => {
    const identities = [source, target].filter((account): account is AccountDetail => account != null)
        .flatMap(account => account.identities.filter(identity => identity.active !== false && String(identity.provider).toLowerCase() === provider)
            .map(identity => ({value: identitySubject(identity), label: `${availableUserName(identity.displayName) ?? identitySubject(identity)} — account ${account.id}`, accountId: account.id})));
    return identities.length ? identities : [{value: "NONE", label: `No active ${provider.toUpperCase()} identity`}];
};

export const archivedMergeIdentityOptions = (source: AccountDetail, target: AccountDetail | null, provider: IdentityProvider): MergeIdentityOption[] =>
    [source, target].filter((account): account is AccountDetail => account != null)
        .flatMap(account => account.identities.filter(identity => identity.active === false && String(identity.provider).toLowerCase() === provider)
            .map(identity => ({value: identitySubject(identity), label: `${availableUserName(identity.displayName) ?? identitySubject(identity)} — archived — account ${account.id}`, accountId: account.id})));

export const buildMutationRequest = (draft: MutationDraft): AdminMutationRequest => {
    const parameters: Record<string, string> = {};
    if (["LINK", "REASSIGN", "UNLINK", "SWAP_MERGE_IDENTITY"].includes(draft.operation)) {
        parameters.provider = draft.provider;
        parameters.subject = draft.subject.trim();
        if (draft.displayName.trim()) parameters.displayName = draft.displayName.trim();
    }
    if (draft.operation === "SUSPEND" && draft.suspensionUntil) {
        parameters.until = new Date(draft.suspensionUntil).toISOString();
    }
    if (draft.operation === "SUSPEND" && draft.suspensionMessage.trim()) {
        parameters.suspensionReason = draft.suspensionMessage.trim();
    }
    if (draft.operation === "MERGE") {
        parameters.discordSubject = draft.discordSubject || "NONE";
        parameters.ifcSubject = draft.ifcSubject || "NONE";
    }
    return {
        operation: draft.operation,
        sourceAccountId: draft.sourceAccountId,
        targetAccountId: ["MERGE", "REASSIGN", "SWAP_MERGE_IDENTITY"].includes(draft.operation) ? draft.targetAccountId : null,
        parameters,
    };
};

const operationTitles: Record<AdminOperation, string> = {
    LINK: "Link an identity", REASSIGN: "Move an identity here", UNLINK: "Unlink an identity", MERGE: "Merge into another account",
    SUSPEND: "Suspend account", RESTORE: "Restore account", DELETE: "Delete account", LOGOUT_ALL: "Sign out everywhere",
    SWAP_MERGE_IDENTITY: "Switch merged identity", IMPERSONATE_DASHBOARD: "View the site as this account", IMPERSONATE_EXAMS: "View exams as this account",
};
export const operationTitle = (operation: AdminOperation) => operationTitles[operation] ?? operation.replace(/_/g, " ").toLowerCase();

const providerName = (provider: string | undefined) => String(provider ?? "").toUpperCase() === "IFC" ? "IFC" : "Discord";

/** Plain-English lines for a confirmation preview, so staff never read raw JSON. */
export function describeMutationPreview(preview: AdminMutationPreview): string[] {
    const p = preview.parameters ?? {};
    const lines: string[] = [];
    switch (preview.operation) {
        case "LINK": lines.push(`Link ${providerName(p.provider)} ${p.displayName ? `${p.displayName} (${p.subject})` : p.subject} to account ${preview.sourceAccountId}.`); break;
        case "UNLINK": lines.push(`Unlink ${providerName(p.provider)} ${p.subject} from account ${preview.sourceAccountId}. It stays in history as archived.`); break;
        case "REASSIGN": lines.push(`Move ${providerName(p.provider)} ${p.subject} from account ${preview.targetAccountId} to account ${preview.sourceAccountId}.`); break;
        case "MERGE":
            lines.push(`Merge account ${preview.sourceAccountId} into account ${preview.targetAccountId}. Account ${preview.sourceAccountId} stops working.`);
            lines.push(`Keep Discord: ${p.discordSubject === "NONE" ? "none" : p.discordSubject}. Keep IFC: ${p.ifcSubject === "NONE" ? "none" : p.ifcSubject}.`);
            break;
        case "SWAP_MERGE_IDENTITY": lines.push(`Make archived ${providerName(p.provider)} ${p.subject} the active identity on account ${preview.targetAccountId}. The current one is archived.`); break;
        case "SUSPEND":
            lines.push(p.until ? `Suspend until ${new Date(p.until).toLocaleString()}.` : "Suspend until someone restores the account.");
            lines.push("Every session is signed out now.");
            if (p.suspensionReason) lines.push(`Message saved with the suspension: “${p.suspensionReason}”`);
            break;
        case "RESTORE": lines.push("Restore the account so they can sign in again. Archived identities that were active before are restored."); break;
        case "DELETE": lines.push("Soft delete the account and sign out every session. It can be restored later."); break;
        case "LOGOUT_ALL": lines.push("Sign out every session on every device. They can sign in again straight away."); break;
        case "IMPERSONATE_DASHBOARD": case "IMPERSONATE_EXAMS": lines.push("Start a 15 minute session as this account. You’ll be signed in as them until you exit."); break;
    }
    return lines;
}
