"use client";
/* eslint-disable @next/next/no-img-element -- Authenticated private chat attachment endpoints cannot use next/image optimization. */

import {useCallback, useEffect, useState, type CSSProperties, type DragEvent} from "react";
import {ArrowSquareOutIcon} from "@phosphor-icons/react/ArrowSquareOut";
import {CaretDownIcon} from "@phosphor-icons/react/CaretDown";
import {ChatCircleDotsIcon} from "@phosphor-icons/react/ChatCircleDots";
import {ImageIcon} from "@phosphor-icons/react/Image";
import {WarningIcon} from "@phosphor-icons/react/Warning";
import {XIcon} from "@phosphor-icons/react/X";
import {discordUrl} from "@/src/marketing/SiteHeader";
import {usePortalAuth} from "@/src/platform/auth/PortalAuthProvider";
import ChatComposer from "./ChatComposer";
import {GROUND_SCHOOL_CHAT_OPEN_EVENT} from "./ground-school-chat-client";
import ChatMessageList from "./ChatMessageList";
import ChatNotice from "./ChatNotice";
import {useChatAttachments} from "./useChatAttachments";
import {useGroundSchoolChat} from "./useGroundSchoolChat";
import {useLauncherLift} from "./useLauncherLift";
import styles from "./GroundSchoolChatWidget.module.css";

type LightboxImage = {url: string; filename: string};

export default function GroundSchoolChatWidget() {
    const {session} = usePortalAuth();
    const csrfToken = session?.csrfToken ?? "";
    const [open, setOpen] = useState(false);
    const [dragging, setDragging] = useState(false);
    const [lightbox, setLightbox] = useState<LightboxImage | null>(null);
    const [viewportHeight, setViewportHeight] = useState<number | null>(null);
    const [launcher, setLauncher] = useState<HTMLButtonElement | null>(null);
    const launcherLift = useLauncherLift(launcher);

    const chat = useGroundSchoolChat(Boolean(session), csrfToken, open);
    const {setError} = chat;
    const onAttachmentError = useCallback((message: string | undefined) => setError(message), [setError]);
    const attachments = useChatAttachments(csrfToken, onAttachmentError);

    // Other parts of the page, such as the quiz's "Ask a mentor", open the panel with an event.
    const syncChat = chat.syncChat;
    useEffect(() => {
        const onOpenRequest = () => {
            setOpen(true);
            void syncChat();
        };
        window.addEventListener(GROUND_SCHOOL_CHAT_OPEN_EVENT, onOpenRequest);
        return () => window.removeEventListener(GROUND_SCHOOL_CHAT_OPEN_EVENT, onOpenRequest);
    }, [syncChat]);

    // Phone keyboards shrink the visual viewport; Escape closes the lightbox first, then the panel.
    useEffect(() => {
        if (!open) return;
        const updateViewport = () => {
            if (window.visualViewport) setViewportHeight(Math.round(window.visualViewport.height));
        };
        const onKeyDown = (event: globalThis.KeyboardEvent) => {
            if (event.key !== "Escape") return;
            if (lightbox) setLightbox(null);
            else setOpen(false);
        };
        window.visualViewport?.addEventListener("resize", updateViewport);
        window.addEventListener("keydown", onKeyDown);
        return () => {
            window.visualViewport?.removeEventListener("resize", updateViewport);
            window.removeEventListener("keydown", onKeyDown);
        };
    }, [open, lightbox]);

    if (!session || !chat.chatState?.enrolled) return null;

    const {chatState, composerBlock} = chat;
    const unreadCount = chatState.unreadCount ?? 0;
    const threadUrl = chatState.thread?.url || null;
    const canDrop = composerBlock === null;

    const handleDrop = (event: DragEvent<HTMLElement>) => {
        event.preventDefault();
        setDragging(false);
        if (!canDrop) return;
        const files = Array.from(event.dataTransfer?.files ?? []).filter(file => file.type.startsWith("image/"));
        if (files.length > 0) void attachments.uploadFiles(files);
    };

    return <>
        {!open ? (
            <button
                ref={setLauncher}
                type="button"
                className={styles.launcher}
                style={launcherLift ? {"--launcher-lift": `${launcherLift}px`} as CSSProperties : undefined}
                onClick={() => {
                    setOpen(true);
                    void chat.syncChat();
                }}
                aria-label={unreadCount > 0 ? `Open Ground School support chat (${unreadCount} unread)` : "Open Ground School support chat"}
            >
                <ChatCircleDotsIcon size={22} weight="fill"/>
                <span className={styles.launcherLabel}>Support</span>
                {unreadCount > 0 ? <span className={styles.unreadBadge} aria-hidden="true">{unreadCount > 99 ? "99+" : unreadCount}</span> : null}
            </button>
        ) : (
            <div className={styles.backdrop} onClick={event => { if (event.target === event.currentTarget) setOpen(false); }}>
                <section
                    className={styles.panel}
                    role="dialog"
                    aria-label="Ground School support chat"
                    style={viewportHeight ? {"--gs-chat-vh": `${viewportHeight}px`} as CSSProperties : undefined}
                    onDragOver={event => { if (!canDrop) return; event.preventDefault(); setDragging(true); }}
                    onDragLeave={event => { if (!event.currentTarget.contains(event.relatedTarget as Node | null)) setDragging(false); }}
                    onDrop={handleDrop}
                >
                    <span className={styles.grabHandle} aria-hidden="true"/>
                    <header className={styles.header}>
                        <div className={styles.headerText}>
                            <h2>Ground School support</h2>
                            <a href={threadUrl ?? discordUrl} target="_blank" rel="noopener noreferrer" className={styles.threadLink}>
                                <ArrowSquareOutIcon size={13} weight="bold"/>
                                {threadUrl ? "Open your thread in Discord" : "Open the ATCMH Discord"}
                            </a>
                        </div>
                        <button type="button" className={styles.minimizeButton} onClick={() => setOpen(false)} aria-label="Minimize support chat" title="Minimize">
                            <CaretDownIcon size={18} weight="bold"/>
                        </button>
                    </header>

                    <ChatMessageList
                        messages={chat.messages}
                        hasMore={chat.hasMore}
                        loadingOlder={chat.loadingOlder}
                        onLoadOlder={() => void chat.loadOlder()}
                        onOpenImage={setLightbox}
                    />

                    {chat.error ? (
                        <div className={styles.inlineError} role="alert">
                            <WarningIcon size={16}/>
                            <span>{chat.error}</span>
                            <button type="button" onClick={() => setError(undefined)} aria-label="Dismiss message"><XIcon size={14}/></button>
                        </div>
                    ) : null}

                    {composerBlock
                        ? <ChatNotice block={composerBlock} checkingDiscord={chat.checkingDiscord} onRecheckDiscord={() => void chat.recheckDiscord()}/>
                        : <ChatComposer attachments={attachments} sending={chat.sending} onSend={chat.send}/>}

                    {dragging ? (
                        <div className={styles.dropOverlay} aria-hidden="true">
                            <ImageIcon size={20}/>Drop images to attach
                        </div>
                    ) : null}
                </section>
            </div>
        )}

        {lightbox ? (
            <div className={styles.lightbox} role="dialog" aria-label={lightbox.filename} onClick={() => setLightbox(null)}>
                <button type="button" className={styles.lightboxClose} onClick={() => setLightbox(null)} aria-label="Close image preview">
                    <XIcon size={22}/>
                </button>
                <figure onClick={event => event.stopPropagation()}>
                    <img src={lightbox.url} alt={lightbox.filename}/>
                    <figcaption>{lightbox.filename}</figcaption>
                </figure>
            </div>
        ) : null}
    </>;
}
