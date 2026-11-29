import assert from "node:assert/strict";
import test from "node:test";
import {
    buildChatListItems,
    formatChatDayLabel,
    formatSenderRoleBadge,
    MAX_CHAT_ATTACHMENT_BYTES,
    mergeChatMessages,
    shouldShowGroundSchoolChat,
    validateChatImageFile,
    type ChatMessage,
} from "./ground-school-chat-client";

const sampleMessage = (overrides: Partial<ChatMessage> = {}): ChatMessage => ({
    id: 1,
    learnerDiscordId: "111",
    discordThreadId: "999",
    discordMessageId: "m-1",
    source: "WEBSITE",
    senderRole: "LEARNER",
    authorDiscordId: "111",
    authorDisplayName: "CaptainReid",
    authorAvatarUrl: null,
    content: "Hello",
    createdAt: "2026-11-23T12:00:00Z",
    editedAt: null,
    deleted: false,
    attachments: [],
    ...overrides,
});

test("Ground School support chat appears on Ground School pages and course-linked quizzes only", () => {
    assert.equal(shouldShowGroundSchoolChat("/ground-school", null), true);
    assert.equal(shouldShowGroundSchoolChat("/ground-school/course-123", null), true);
    assert.equal(shouldShowGroundSchoolChat("/exams/quizzes/quiz-1", "course-123"), true);
    assert.equal(shouldShowGroundSchoolChat("/exams/quizzes/quiz-1/attempt", "course-123"), true);
    assert.equal(shouldShowGroundSchoolChat("/exams/quizzes/quiz-1", null), false);
    assert.equal(shouldShowGroundSchoolChat("/exams", null), false);
    assert.equal(shouldShowGroundSchoolChat("/", null), false);
});

test("image attachment validator enforces allowed types and 8 MB limit", () => {
    assert.equal(validateChatImageFile({type: "image/png", size: 1024, name: "shot.png"}), null);
    assert.equal(validateChatImageFile({type: "image/jpeg", size: MAX_CHAT_ATTACHMENT_BYTES, name: "shot.jpg"}), null);
    assert.match(validateChatImageFile({type: "image/png", size: MAX_CHAT_ATTACHMENT_BYTES + 1, name: "huge.png"}) ?? "", /8 MB/);
    assert.match(validateChatImageFile({type: "application/pdf", size: 100, name: "doc.pdf"}) ?? "", /PNG, JPEG, WEBP, and GIF/);
    assert.match(validateChatImageFile({type: "image/png", size: 0, name: "empty.png"}) ?? "", /empty/);
});

test("mergeChatMessages deduplicates, preserves older history, and applies edits and deletions", () => {
    const existing = [
        sampleMessage({id: 1, content: "Older message"}),
        sampleMessage({id: 2, senderRole: "MENTOR", content: "Original reply"}),
    ];
    const incoming = [
        sampleMessage({id: 2, senderRole: "MENTOR", content: "Edited reply", editedAt: "2026-11-23T12:05:00Z"}),
        sampleMessage({id: 3, senderRole: "MODERATOR", content: "", deleted: true}),
    ];
    const merged = mergeChatMessages(existing, incoming);
    assert.deepEqual(merged.map(m => m.id), [1, 2, 3]);
    assert.equal(merged[0].content, "Older message");
    assert.equal(merged[1].content, "Edited reply");
    assert.equal(merged[1].editedAt, "2026-11-23T12:05:00Z");
    assert.equal(merged[2].deleted, true);
});

test("role badges format staff roles cleanly and omit learner/system", () => {
    assert.equal(formatSenderRoleBadge("MENTOR"), "Mentor");
    assert.equal(formatSenderRoleBadge("MODERATOR"), "Mod");
    assert.equal(formatSenderRoleBadge("ADMIN"), "Admin");
    assert.equal(formatSenderRoleBadge("LEARNER"), null);
    assert.equal(formatSenderRoleBadge("SYSTEM"), null);
});

test("chat list groups consecutive messages by author within five minutes and adds day dividers", () => {
    const now = new Date(2026, 10, 23, 18, 30);
    const at = (day: number, hour: number, minute: number) => new Date(2026, 10, day, hour, minute).toISOString();
    const items = buildChatListItems([
        sampleMessage({id: 1, createdAt: at(22, 21, 14)}),
        sampleMessage({id: 2, createdAt: at(23, 18, 2)}),
        sampleMessage({id: 3, createdAt: at(23, 18, 4)}),
        sampleMessage({id: 4, createdAt: at(23, 18, 9), senderRole: "MENTOR", authorDiscordId: "222", authorDisplayName: "Maya", source: "DISCORD"}),
        sampleMessage({id: 5, createdAt: at(23, 18, 10), senderRole: "MENTOR", authorDiscordId: "222", authorDisplayName: "Maya", source: "DISCORD"}),
        sampleMessage({id: 6, createdAt: at(23, 18, 11), senderRole: "SYSTEM", source: "SYSTEM", content: "Thread reopened"}),
        sampleMessage({id: 7, createdAt: at(23, 18, 12), senderRole: "MENTOR", authorDiscordId: "222", authorDisplayName: "Maya", source: "DISCORD"}),
        sampleMessage({id: 8, createdAt: at(23, 18, 30)}),
        sampleMessage({id: 9, createdAt: at(23, 18, 36)}),
    ], now);
    assert.deepEqual(items.map(item => item.kind === "day" ? `day:${item.label}`
        : item.kind === "system" ? `system:${item.message.id}`
        : `${item.mine ? "me" : "staff"}:${item.messages.map(message => message.id).join(",")}`), [
        "day:Yesterday", "me:1",
        "day:Today", "me:2,3", "staff:4,5", "system:6", "staff:7", "me:8", "me:9",
    ]);
});

test("chat day labels say Today, Yesterday, or a short date", () => {
    const now = new Date(2026, 10, 23, 9, 0);
    assert.equal(formatChatDayLabel(new Date(2026, 10, 23, 1, 0).toISOString(), now), "Today");
    assert.equal(formatChatDayLabel(new Date(2026, 10, 22, 23, 0).toISOString(), now), "Yesterday");
    assert.match(formatChatDayLabel(new Date(2026, 10, 12, 12, 0).toISOString(), now), /12/);
    assert.match(formatChatDayLabel(new Date(2025, 0, 3, 12, 0).toISOString(), now), /2025/);
    assert.equal(formatChatDayLabel("not a date", now), "");
});
