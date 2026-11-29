import type {WebsiteApplicationState} from "../dashboard/types/ApplicationQuestion.ts";

const mentorshipForm = "/apply?type=mentor";

export function applicationChannelHref(channelId?: string | null) {
  return channelId && /^\d{16,20}$/.test(channelId)
    ? `https://discord.com/channels/1210021410110447637/${channelId}`
    : null;
}

export function mentorshipApplicationAction(application: WebsiteApplicationState) {
  const channel = applicationChannelHref(application.waitlistChannelId);
  if (channel && (application.status === "ACTIVE_MENTORSHIP" || application.status === "SUBMITTED")) {
    return {label: "Open your Discord channel", href: channel};
  }
  if (application.status === "DRAFT" || application.status === "DELIVERY_FAILED"
    || application.status === "SUBMITTING" || application.status === "DIFFERENT_APPLICATION_IN_PROGRESS") {
    return {label: "Continue application", href: mentorshipForm};
  }
  if (application.status === "ACTIVE_MENTORSHIP" || application.status === "SUBMITTED") {
    return {label: "View application", href: mentorshipForm};
  }
  return {label: "Start Mentorship application", href: mentorshipForm};
}
