import assert from "node:assert/strict";
import test from "node:test";
import type {AccountGroundSchool, LearnerCourse, LearnerQuiz} from "../types/AccountGroundSchool.ts";
import {attentionItems, courseProgress, courseStatus, dependentCourses, groundSchoolSummary, quizPassed} from "./AccountGroundSchoolModel.ts";

const quiz = (overrides: Partial<LearnerQuiz> = {}): LearnerQuiz => ({id: "q1", title: "Ground quiz", required: true, passPercentage: null, attemptCount: 1, bestPercentage: 60, lastAttemptAt: null, retryAt: 0, failureNumber: 1, ...overrides});
const course = (id: string, overrides: Partial<LearnerCourse> = {}): LearnerCourse => ({
    id, title: id, isPublished: true, status: "in_progress", locked: false, prerequisiteIds: [], dependentIds: [],
    startedAt: null, lastAccessedAt: null, completedAt: null, sections: [], activities: [], quizzes: [], ...overrides,
});
const account = (courses: LearnerCourse[], overrides: Partial<AccountGroundSchool> = {}): AccountGroundSchool => ({accountId: "a", discordId: "1", mentorshipReady: false, discordMembership: "MEMBER", thread: null, courses, ...overrides});

test("course progress counts completed sections and treats a completed empty course as done", () => {
    const sections = [{id: "s1", title: "One", sortOrder: 1, completedAt: "2026-11-01T00:00:00Z"}, {id: "s2", title: "Two", sortOrder: 2, completedAt: null}];
    assert.deepEqual(courseProgress(course("a", {sections})), {done: 1, total: 2, percent: 50});
    assert.equal(courseProgress(course("b", {status: "completed"})).percent, 100);
    assert.equal(courseStatus(course("c", {status: "not_enrolled"})).label, "Not enrolled");
});

test("required quizzes without a pass mark need 80 percent", () => {
    assert.equal(quizPassed(quiz({bestPercentage: 79})), false);
    assert.equal(quizPassed(quiz({bestPercentage: 80})), true);
    assert.equal(quizPassed(quiz({attemptCount: 0, required: false})), false);
});

test("attention lists active cooldowns, unread chat and a missing Discord membership", () => {
    const data = account([course("a", {quizzes: [quiz({retryAt: 2_000}), quiz({id: "q2", retryAt: 500})]})], {
        discordMembership: "NOT_MEMBER",
        thread: {id: "t", url: "", locked: false, archived: false, deleted: false, closedAfterPractical: false, unreadCount: 2},
    });
    assert.deepEqual(attentionItems(data, 1_000).map(item => item.kind), ["discord", "cooldown", "chat"]);
});

test("dependent courses follow the chain without repeating or looping", () => {
    const data = account([course("a", {dependentIds: ["b"]}), course("b", {dependentIds: ["c", "a"]}), course("c", {dependentIds: ["b"]})]);
    assert.deepEqual(dependentCourses(data, "a").map(item => item.id), ["b", "c"]);
    assert.deepEqual(groundSchoolSummary(account([course("a", {status: "completed"}), course("b", {status: "not_enrolled"})])), {enrolled: 1, completed: 1});
});
