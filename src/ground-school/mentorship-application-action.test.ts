import assert from "node:assert/strict";
import test from "node:test";
import {mentorshipApplicationAction} from "./mentorship-application-action.ts";
import type {WebsiteApplicationState} from "../dashboard/types/ApplicationQuestion.ts";

const application = (status: WebsiteApplicationState["status"], waitlistChannelId?: string): WebsiteApplicationState => ({
  applicationType: "mentor", status, waitlistChannelId, answers: {}, superAdminBypassActive: false,
});

test("Ground School completion offers the next action for new, draft and submitted applications", () => {
  assert.deepEqual(mentorshipApplicationAction(application("READY")),
    {label: "Start Mentorship application", href: "/apply?type=mentor"});
  assert.deepEqual(mentorshipApplicationAction(application("DRAFT")),
    {label: "Continue application", href: "/apply?type=mentor"});
  assert.deepEqual(mentorshipApplicationAction(application("ACTIVE_MENTORSHIP", "123456789012345678")),
    {label: "Open your Discord channel", href: "https://discord.com/channels/1210021410110447637/123456789012345678"});
});
