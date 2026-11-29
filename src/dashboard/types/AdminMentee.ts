import type {Session} from "./Session.ts";

export type MenteeState = "awaiting_written" | "waitlisted" | "picked_up" | "passed" | "terminated";
export type ApiTimestamp = string | number;

export interface AdminMentee {
    id: number;
    mentee: string;
    channel: string;
    recruiter?: string;
    region?: string | null;
    timezone?: string | null;
    availability?: string | null;
    practicalMentor?: string;
    waitlistTime: ApiTimestamp;
    practicalWaitlistTime?: ApiTimestamp | null;
    pickupTime?: ApiTimestamp;
    passedTime?: ApiTimestamp;
    terminatedTime?: ApiTimestamp;
    terminationReason?: string;
    state: MenteeState;
    ifcId?: string;
    ifcName?: string;
    sessions: Session[];
}
