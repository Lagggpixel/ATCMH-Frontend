export type LearnerCourseStatus = "not_enrolled" | "in_progress" | "completed";

export interface LearnerSection {id: string; title: string; sortOrder: number; completedAt: string | null}
export interface LearnerActivity {id: string; title: string; required: boolean; passPercentage: number; attemptCount: number; bestScore: number; passed: boolean; lastAttemptAt: string | null}
/** retryAt is epoch seconds; 0 means no cooldown. */
export interface LearnerQuiz {id: string; title: string; required: boolean; passPercentage: number | null; attemptCount: number; bestPercentage: number; lastAttemptAt: string | null; retryAt: number; failureNumber: number}

export interface LearnerCourse {
    id: string;
    title: string;
    isPublished: boolean;
    status: LearnerCourseStatus | string;
    locked: boolean;
    prerequisiteIds: string[];
    dependentIds: string[];
    startedAt: string | null;
    lastAccessedAt: string | null;
    completedAt: string | null;
    sections: LearnerSection[];
    activities: LearnerActivity[];
    quizzes: LearnerQuiz[];
}

export interface LearnerThread {id: string; url: string; locked: boolean; archived: boolean; deleted: boolean; closedAfterPractical: boolean; unreadCount: number}

export interface AccountGroundSchool {
    accountId: string;
    discordId: string | null;
    mentorshipReady: boolean;
    discordMembership: "MEMBER" | "NOT_MEMBER" | "UNAVAILABLE" | string;
    thread: LearnerThread | null;
    courses: LearnerCourse[];
}

export type GroundSchoolAction =
    | {kind: "reset"; courseId: string; includeDependents: boolean; clearSections: boolean; clearActivities: boolean; resetQuizzes: boolean; clearCooldowns: boolean; notify: boolean}
    | {kind: "unenroll"; courseId: string; removeProgress: boolean; lockChat: boolean; notify: boolean}
    | {kind: "enroll"; courseId: string}
    | {kind: "complete"; courseId: string}
    | {kind: "cooldown"; quizId: string}
    | {kind: "chat"; locked: boolean};
