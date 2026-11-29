"use client";

import {useCallback, useEffect, useRef, useState} from "react";
import {
    fetchGroundSchoolChat,
    getGroundSchoolStatus,
    GROUND_SCHOOL_ENROLLED_EVENT,
    markGroundSchoolChatRead,
    mergeChatMessages,
    sendGroundSchoolChatMessage,
    type ChatMessage,
    type ChatStateResponse,
} from "./ground-school-chat-client";

const OPEN_POLL_MS = 3000;
const MINIMIZED_POLL_MS = 15000;

export type ComposerBlock = "NOT_IN_DISCORD" | "IFC_REQUIRED" | "LOCKED" | null;

/**
 * Owns the Ground School chat data: adaptive polling (3 s open, 15 s minimised, paused while the tab is hidden),
 * read receipts, older history, sending and the Discord membership recheck.
 */
export function useGroundSchoolChat(hasSession: boolean, csrfToken: string, open: boolean) {
    const [chatState, setChatState] = useState<ChatStateResponse | null>(null);
    const [messages, setMessages] = useState<ChatMessage[]>([]);
    const [hasMore, setHasMore] = useState(false);
    const [loadingOlder, setLoadingOlder] = useState(false);
    const [sending, setSending] = useState(false);
    const [checkingDiscord, setCheckingDiscord] = useState(false);
    const [error, setError] = useState<string>();
    const lastReadSentRef = useRef(0);

    const syncChat = useCallback(async () => {
        if (!hasSession) return;
        try {
            const state = await fetchGroundSchoolChat();
            setChatState(state);
            if (!state.enrolled) {
                setMessages([]);
                setHasMore(false);
                return;
            }
            setMessages(prev => mergeChatMessages(prev, state.messages));
            setHasMore(prev => prev || state.hasMore);
        } catch {
            // Keep existing messages visible if a transient poll fails.
        }
    }, [hasSession]);

    useEffect(() => {
        if (!hasSession) return;
        const onEnrolled = () => { void syncChat(); };
        const initTimer = window.setTimeout(() => { void syncChat(); }, 0);
        window.addEventListener(GROUND_SCHOOL_ENROLLED_EVENT, onEnrolled);
        return () => {
            window.clearTimeout(initTimer);
            window.removeEventListener(GROUND_SCHOOL_ENROLLED_EVENT, onEnrolled);
        };
    }, [hasSession, syncChat]);

    useEffect(() => {
        if (!hasSession) return;
        let timer: number | undefined;
        let cancelled = false;
        const schedule = () => {
            if (cancelled || document.hidden) return;
            timer = window.setTimeout(async () => {
                if (cancelled || document.hidden) return;
                await syncChat();
                schedule();
            }, open ? OPEN_POLL_MS : MINIMIZED_POLL_MS);
        };
        const onVisibility = () => {
            if (timer !== undefined) window.clearTimeout(timer);
            if (!document.hidden && !cancelled) void syncChat().finally(schedule);
        };
        schedule();
        document.addEventListener("visibilitychange", onVisibility);
        window.addEventListener("focus", onVisibility);
        return () => {
            cancelled = true;
            if (timer !== undefined) window.clearTimeout(timer);
            document.removeEventListener("visibilitychange", onVisibility);
            window.removeEventListener("focus", onVisibility);
        };
    }, [hasSession, open, syncChat]);

    useEffect(() => {
        if (!open || !csrfToken || !chatState?.enrolled || messages.length === 0) return;
        const latestId = messages[messages.length - 1]?.id ?? 0;
        if (latestId <= lastReadSentRef.current) return;
        lastReadSentRef.current = latestId;
        void markGroundSchoolChatRead(latestId, csrfToken)
            .then(unreadCount => setChatState(prev => prev ? {...prev, unreadCount} : prev))
            .catch(() => { lastReadSentRef.current = 0; });
    }, [open, csrfToken, chatState?.enrolled, messages]);

    const loadOlder = useCallback(async () => {
        if (loadingOlder || messages.length === 0) return;
        setLoadingOlder(true);
        try {
            const page = await fetchGroundSchoolChat(messages[0].id);
            setMessages(prev => mergeChatMessages(page.messages, prev));
            setHasMore(page.hasMore);
        } catch {
            setError("Could not load older messages.");
        } finally {
            setLoadingOlder(false);
        }
    }, [loadingOlder, messages]);

    /** Resolves true once the message is stored, so the composer knows to clear itself. */
    const send = useCallback(async (text: string, attachmentIds: string[]): Promise<boolean> => {
        if (!csrfToken || sending) return false;
        const trimmed = text.trim();
        if (!trimmed && attachmentIds.length === 0) return false;
        setSending(true);
        setError(undefined);
        try {
            const sent = await sendGroundSchoolChatMessage(trimmed, attachmentIds, csrfToken);
            setMessages(prev => mergeChatMessages(prev, [sent]));
            lastReadSentRef.current = Math.max(lastReadSentRef.current, sent.id);
            return true;
        } catch (reason) {
            setError(reason instanceof Error ? reason.message : "Failed to send message.");
            void syncChat();
            return false;
        } finally {
            setSending(false);
        }
    }, [csrfToken, sending, syncChat]);

    const recheckDiscord = useCallback(async () => {
        setCheckingDiscord(true);
        setError(undefined);
        try {
            const status = await getGroundSchoolStatus(true);
            setChatState(prev => prev ? {...prev, inDiscord: status.inDiscord, discordUnavailable: status.discordUnavailable} : prev);
            if (status.inDiscord) await syncChat();
            else setError("We still don't see you in the ATCMH Discord server.");
        } catch {
            setError("Unable to check Discord membership right now.");
        } finally {
            setCheckingDiscord(false);
        }
    }, [syncChat]);

    const composerBlock: ComposerBlock = !chatState ? null
        : !chatState.inDiscord ? "NOT_IN_DISCORD"
        : chatState.hasIfc === false ? "IFC_REQUIRED"
        : chatState.thread?.locked ? "LOCKED"
        : null;

    return {
        chatState, messages, hasMore, loadingOlder, sending, checkingDiscord, error, composerBlock,
        setError, syncChat, loadOlder, send, recheckDiscord,
    };
}
