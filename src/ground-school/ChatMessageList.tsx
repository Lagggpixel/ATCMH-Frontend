"use client";
/* eslint-disable @next/next/no-img-element -- Authenticated private chat attachment endpoints and Discord avatars cannot use next/image optimization. */

import {useEffect, useMemo, useRef, type ReactNode} from "react";
import {FileIcon} from "@phosphor-icons/react/File";
import {
    buildChatListItems,
    formatSenderRoleBadge,
    type ChatMessage,
} from "./ground-school-chat-client";
import styles from "./GroundSchoolChatWidget.module.css";

const URL_PATTERN = /(https?:\/\/[^\s<]+)/g;

function renderTextWithLinks(text: string): ReactNode {
    return text.split(URL_PATTERN).map((part, index) => /^https?:\/\/[^\s<]+$/.test(part)
        ? <a key={index} href={part} target="_blank" rel="noopener noreferrer" className={styles.messageLink}>{part}</a>
        : part);
}

function formatMessageTime(iso: string): string {
    const parsed = new Date(iso);
    return Number.isNaN(parsed.getTime()) ? "" : parsed.toLocaleTimeString([], {hour: "2-digit", minute: "2-digit"});
}

interface Props {
    messages: ChatMessage[];
    hasMore: boolean;
    loadingOlder: boolean;
    onLoadOlder: () => void;
    onOpenImage: (image: {url: string; filename: string}) => void;
}

export default function ChatMessageList({messages, hasMore, loadingOlder, onLoadOlder, onOpenImage}: Props) {
    const listRef = useRef<HTMLDivElement>(null);
    const stickToBottomRef = useRef(true);
    const previousCountRef = useRef(0);
    const items = useMemo(() => buildChatListItems(messages), [messages]);

    // Same rule as before the redesign: jump to the bottom on open, on new messages, and on edits while near the bottom.
    useEffect(() => {
        const container = listRef.current;
        if (!container) return;
        const added = messages.length > previousCountRef.current;
        const first = previousCountRef.current === 0;
        previousCountRef.current = messages.length;
        if (first || added || stickToBottomRef.current) container.scrollTop = container.scrollHeight;
    }, [messages]);

    const handleScroll = () => {
        const container = listRef.current;
        if (!container) return;
        stickToBottomRef.current = container.scrollHeight - container.scrollTop - container.clientHeight < 80;
    };

    return <div ref={listRef} className={styles.messages} onScroll={handleScroll}>
        {hasMore ? (
            <button type="button" className={styles.loadOlder} disabled={loadingOlder} onClick={onLoadOlder}>
                {loadingOlder ? "Loading…" : "Show earlier messages"}
            </button>
        ) : null}

        {messages.length === 0 ? (
            <div className={styles.emptyState}>
                <strong>Ask a Mentor or Moderator</strong>
                <p>Your questions go to your private Ground School thread on Discord. Replies show up here.</p>
            </div>
        ) : items.map(item => {
            if (item.kind === "day") return <p key={item.key} className={styles.dayDivider}>{item.label}</p>;
            if (item.kind === "system") return <p key={item.key} className={styles.systemLine}>{item.message.content}</p>;
            const first = item.messages[0];
            const last = item.messages[item.messages.length - 1];
            const roleBadge = formatSenderRoleBadge(first.senderRole);
            return <article key={item.key} className={`${styles.group} ${item.mine ? styles.groupMine : styles.groupStaff}`}>
                {!item.mine ? (
                    last.authorAvatarUrl
                        ? <img className={styles.avatar} src={last.authorAvatarUrl} alt="" width={28} height={28}/>
                        : <span className={styles.avatar} aria-hidden="true">{last.authorDisplayName.slice(0, 1).toUpperCase()}</span>
                ) : null}
                <div className={styles.groupBody}>
                    {!item.mine ? (
                        <p className={styles.author}>
                            {first.authorDisplayName}
                            {roleBadge ? <span className={styles.roleBadge}>{roleBadge}</span> : null}
                        </p>
                    ) : null}
                    {item.messages.map(message => <div key={message.id} className={`${styles.bubble} ${message.deleted ? styles.bubbleDeleted : ""}`}>
                        {message.deleted ? <em>Message deleted</em> : <>
                            {message.content ? <p className={styles.text}>{renderTextWithLinks(message.content)}</p> : null}
                            {message.attachments.length > 0 ? (
                                <div className={styles.attachmentGrid}>
                                    {message.attachments.map(att => att.image ? (
                                        <button
                                            key={att.id}
                                            type="button"
                                            className={styles.imageButton}
                                            onClick={() => onOpenImage({url: att.url, filename: att.filename})}
                                            aria-label={`View image ${att.filename}`}
                                        >
                                            <img src={att.url} alt={att.filename} loading="lazy"/>
                                        </button>
                                    ) : (
                                        <a key={att.id} href={att.url} target="_blank" rel="noopener noreferrer" className={styles.fileChip}>
                                            <FileIcon size={16}/><span>{att.filename}</span>
                                        </a>
                                    ))}
                                </div>
                            ) : null}
                            {message.editedAt ? <span className={styles.editedTag}>(edited)</span> : null}
                        </>}
                    </div>)}
                    <time className={styles.timestamp} dateTime={last.createdAt}>{formatMessageTime(last.createdAt)}</time>
                </div>
            </article>;
        })}
    </div>;
}
