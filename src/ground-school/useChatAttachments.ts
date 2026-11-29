"use client";

import {useCallback, useState} from "react";
import {
    MAX_CHAT_ATTACHMENTS_PER_MESSAGE,
    uploadGroundSchoolChatAttachment,
    validateChatImageFile,
    type ChatAttachmentSummary,
} from "./ground-school-chat-client";

/** Pending screenshots for the next message: picker, paste and drop all go through uploadFiles. */
export function useChatAttachments(csrfToken: string, onError: (message: string | undefined) => void) {
    const [pending, setPending] = useState<ChatAttachmentSummary[]>([]);
    const [uploadingCount, setUploadingCount] = useState(0);

    const uploadFiles = useCallback(async (files: File[]) => {
        if (!csrfToken || files.length === 0) return;
        const remainingSlots = MAX_CHAT_ATTACHMENTS_PER_MESSAGE - pending.length - uploadingCount;
        if (remainingSlots <= 0) {
            onError(`You can attach up to ${MAX_CHAT_ATTACHMENTS_PER_MESSAGE} images per message.`);
            return;
        }
        const batch = files.slice(0, remainingSlots);
        onError(undefined);
        setUploadingCount(count => count + batch.length);
        let settled = 0;
        try {
            for (const file of batch) {
                const validation = validateChatImageFile(file);
                if (validation) {
                    onError(validation);
                } else {
                    const uploaded = await uploadGroundSchoolChatAttachment(file, csrfToken);
                    setPending(prev => [...prev, uploaded]);
                }
                settled += 1;
                setUploadingCount(count => Math.max(0, count - 1));
            }
        } catch (reason) {
            onError(reason instanceof Error ? reason.message : "Image upload failed.");
            const unsettled = batch.length - settled;
            setUploadingCount(count => Math.max(0, count - unsettled));
        }
    }, [csrfToken, pending.length, uploadingCount, onError]);

    const remove = useCallback((id: string) => setPending(prev => prev.filter(item => item.id !== id)), []);
    const clear = useCallback(() => setPending([]), []);

    return {
        pending,
        uploadingCount,
        full: pending.length + uploadingCount >= MAX_CHAT_ATTACHMENTS_PER_MESSAGE,
        uploadFiles,
        remove,
        clear,
    };
}
