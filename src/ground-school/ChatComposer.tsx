"use client";
/* eslint-disable @next/next/no-img-element -- Authenticated private chat attachment endpoints cannot use next/image optimization. */

import {useRef, useState, type ClipboardEvent, type KeyboardEvent} from "react";
import {ArrowRightIcon} from "@phosphor-icons/react/ArrowRight";
import {ImageIcon} from "@phosphor-icons/react/Image";
import {XIcon} from "@phosphor-icons/react/X";
import {MAX_CHAT_ATTACHMENTS_PER_MESSAGE} from "./ground-school-chat-client";
import type {useChatAttachments} from "./useChatAttachments";
import styles from "./GroundSchoolChatWidget.module.css";

const MAX_LENGTH = 2000;
const COUNT_FROM = 1800;

interface Props {
    attachments: ReturnType<typeof useChatAttachments>;
    sending: boolean;
    onSend: (text: string, attachmentIds: string[]) => Promise<boolean>;
}

export default function ChatComposer({attachments, sending, onSend}: Props) {
    const [draft, setDraft] = useState("");
    const [focused, setFocused] = useState(false);
    const fileInputRef = useRef<HTMLInputElement>(null);
    const textareaRef = useRef<HTMLTextAreaElement>(null);
    const {pending, uploadingCount, full, uploadFiles, remove, clear} = attachments;
    const canSend = !sending && uploadingCount === 0 && (draft.trim().length > 0 || pending.length > 0);

    const send = async () => {
        if (!canSend) return;
        const sent = await onSend(draft, pending.map(item => item.id));
        if (!sent) return;
        setDraft("");
        clear();
        if (textareaRef.current) textareaRef.current.style.height = "auto";
    };

    const handleKeyDown = (event: KeyboardEvent<HTMLTextAreaElement>) => {
        if (event.key === "Enter" && !event.shiftKey) {
            event.preventDefault();
            void send();
        }
    };

    const handlePaste = (event: ClipboardEvent<HTMLTextAreaElement>) => {
        const imageFiles = Array.from(event.clipboardData?.items ?? [])
            .filter(item => item.kind === "file" && item.type.startsWith("image/"))
            .map(item => item.getAsFile())
            .filter((file): file is File => Boolean(file));
        if (imageFiles.length > 0) {
            event.preventDefault();
            void uploadFiles(imageFiles);
        }
    };

    const attachedCount = pending.length + uploadingCount;

    return <footer className={styles.composer}>
        <div className={styles.field}>
            {attachedCount > 0 ? (
                <div className={styles.pendingStrip}>
                    {pending.map(att => (
                        <div key={att.id} className={styles.pendingThumb}>
                            <img src={att.url} alt={att.filename}/>
                            <button type="button" aria-label={`Remove ${att.filename}`} onClick={() => remove(att.id)}>
                                <XIcon size={11} weight="bold"/>
                            </button>
                        </div>
                    ))}
                    {Array.from({length: uploadingCount}, (_, index) => (
                        <div key={`uploading-${index}`} className={`${styles.pendingThumb} ${styles.pendingUploading}`} role="status" aria-label="Uploading image">
                            <span className={styles.spinner}/>
                        </div>
                    ))}
                </div>
            ) : null}
            <div className={styles.fieldRow}>
                <input
                    ref={fileInputRef}
                    type="file"
                    accept="image/png,image/jpeg,image/webp,image/gif"
                    multiple
                    hidden
                    onChange={event => {
                        const files = Array.from(event.target.files ?? []);
                        event.target.value = "";
                        if (files.length > 0) void uploadFiles(files);
                    }}
                />
                <button
                    type="button"
                    className={styles.iconButton}
                    disabled={sending || full}
                    onClick={() => fileInputRef.current?.click()}
                    aria-label="Attach screenshot"
                    title="Attach screenshot (PNG, JPEG, WEBP, GIF)"
                >
                    <ImageIcon size={20}/>
                </button>
                <textarea
                    ref={textareaRef}
                    className={styles.input}
                    rows={1}
                    maxLength={MAX_LENGTH}
                    value={draft}
                    placeholder="Ask a question or paste a screenshot…"
                    aria-label="Message"
                    disabled={sending}
                    onPaste={handlePaste}
                    onKeyDown={handleKeyDown}
                    onFocus={() => setFocused(true)}
                    onBlur={() => setFocused(false)}
                    onChange={event => {
                        setDraft(event.target.value);
                        event.target.style.height = "auto";
                        event.target.style.height = `${Math.min(event.target.scrollHeight, 120)}px`;
                    }}
                />
                <button type="button" className={styles.sendButton} disabled={!canSend} onClick={() => void send()} aria-label="Send message">
                    <ArrowRightIcon size={18} weight="bold"/>
                </button>
            </div>
            {focused || attachedCount > 0 || draft.length >= COUNT_FROM ? (
                <div className={styles.hintRow}>
                    <span>{attachedCount > 0 ? `${attachedCount} of ${MAX_CHAT_ATTACHMENTS_PER_MESSAGE} images` : ""}</span>
                    <span>{draft.length >= COUNT_FROM
                        ? `${draft.length.toLocaleString()} / ${MAX_LENGTH.toLocaleString()}`
                        : "Shift + Enter for a new line"}</span>
                </div>
            ) : null}
        </div>
    </footer>;
}
