"use client";

import {usePathname} from "next/navigation";
import dynamic from "next/dynamic";
import {Navigate, DashboardNavigationProvider} from "./next-navigation";
import {resolveDashboardRoute} from "./route-map";
import {useDashboard} from "./DashboardProvider";
import AdminSessions from "./components/admin/AdminSessions";
import AdminStats from "./components/admin/AdminStats";
import AdminUserNotes from "./components/admin/AdminUserNotes";
import AdminMentees from "./components/admin/AdminMentees";
import AdminAssignments from "./components/admin/AdminAssignments";
import AdminAuditLogs from "./components/admin/AdminAuditLogs";
import AdminAssignmentGuide from "./components/admin/AdminAssignmentGuide";
import AdminManual from "./components/admin/AdminManual";
import ExamCenter from "./components/admin/ExamCenter";
import CourseCenter from "./components/admin/CourseCenter";
import AdminAccounts from "./components/admin/AdminAccounts";
import AdminRoles from "./components/admin/AdminRoles";
import AdminAltAccounts from "./components/admin/AdminAltAccounts";
import AdminMockQuestions from "./components/admin/AdminMockQuestions";
import AdminApplicationQuestions from "./components/admin/AdminApplicationQuestions";
import AdminMentorApplications from "./components/admin/AdminMentorApplications";
import AdminHealth from "./components/admin/AdminHealth";
import DashboardWorkspace from "./DashboardWorkspace";

const AdminPilotGuide = dynamic(() => import("./components/admin/AdminPilotGuide"));
const MentorshipChannels = dynamic(() => import("./components/admin/mentorship-channels/MentorshipChannels"));

const screenLabels = {
    sessions: "Sessions",
    stats: "Statistics",
    health: "System health",
    usernotes: "User notes",
    mentees: "Mentees",
    assignments: "Assignments",
    "assignment-guide": "Assignments guide",
    manual: "Mentor manual",
    "mock-questions": "Mock questions",
    "application-questions": "Application questions",
    "mentor-applications": "Mentor applications",
    "audit-logs": "Audit logs",
    accounts: "Accounts",
    roles: "Roles",
    "alt-accounts": "Alt-account evidence",
    exams: "Exam Center",
    courses: "Ground School",
    "pilot-guide": "Pilot Guide",
    "mentorship-channels": "Mentorship Channels",
} as const;

export default function DashboardRoute({frontendVersion}: {frontendVersion: string}) {
    const route = resolveDashboardRoute(usePathname());
    const state = useDashboard();
    if (route.screen === "redirect") return <Navigate to={route.destination} replace/>;
    if (route.screen === "not-found") return <main><h1>Dashboard page not found</h1></main>;
    const common = {loaded: state.loaded, loggedIn: state.token != null, error: state.error, adminUser: state.adminUser};
    let content;
    switch (route.screen) {
        case "sessions": content = <AdminSessions {...common} accountId={state.auth.session?.accountId} users={state.users} sessions={state.sessions} token={state.token} mentees={state.mentees} onSessionChanged={state.onSessionChanged}/>; break;
        case "stats": content = <AdminStats {...common} users={state.users} token={state.token}/>; break;
        case "health": content = <AdminHealth loaded={!state.auth.loading} loggedIn={state.token != null} adminUser={state.auth.session ? state.adminUser : undefined} token={state.token} frontendVersion={frontendVersion}/>; break;
        case "usernotes": content = <AdminUserNotes {...common} users={state.users} userNotes={state.userNotes} token={state.token} onUserNoteChanged={state.onUserNoteChanged}/>; break;
        case "mentees": content = <AdminMentees {...common} accountId={state.auth.session?.accountId} users={state.users} mentees={state.mentees} sessions={state.sessions} userNotes={state.userNotes} assignments={state.assignments} token={state.token} onMenteeChanged={state.onMenteeChanged} onSessionChanged={state.onSessionChanged} onSessionAssignmentSaved={state.onSessionAssignmentSaved}/>; break;
        case "assignments": content = <AdminAssignments {...common} users={state.users} assignments={state.assignments} token={state.token} onAssignmentChanged={state.onAssignmentChanged} onAssignmentDeleted={state.onAssignmentDeleted}/>; break;
        case "assignment-guide": content = <AdminAssignmentGuide {...common}/>; break;
        case "manual": content = <AdminManual {...common} token={state.token}/>; break;
        case "mock-questions": content = <AdminMockQuestions {...common} token={state.token}/>; break;
        case "application-questions": content = <AdminApplicationQuestions {...common} token={state.token}/>; break;
        case "mentor-applications": content = <AdminMentorApplications {...common} token={state.token}/>; break;
        case "audit-logs": content = <AdminAuditLogs {...common} users={state.users} token={state.token}/>; break;
        case "accounts": content = <AdminAccounts csrfToken={state.token} adminUser={state.adminUser} loaded={state.loaded} onSessionChanged={state.auth.refresh} users={state.users} mentees={state.mentees} userNotes={state.userNotes} onUserNoteChanged={state.onUserNoteChanged}/>; break;
        case "roles": content = <AdminRoles/>; break;
        case "alt-accounts": content = <AdminAltAccounts csrfToken={state.token} adminUser={state.adminUser} loaded={state.loaded}/>; break;
        case "pilot-guide": content = <AdminPilotGuide loaded={!state.auth.loading} loggedIn={state.token != null} adminUser={state.adminUser} token={state.token}/>; break;
        case "mentorship-channels": content = <MentorshipChannels loaded={!state.auth.loading && (state.token == null || state.loaded)} loggedIn={state.token != null} allowed={state.adminUser?.canViewMentorshipChannels === true}/>; break;
        case "exams": content = <ExamCenter token={state.token} users={state.users ?? []} view={route.view}/>; break;
        case "courses": content = <CourseCenter token={state.token} users={state.users ?? []} view={route.view} courseId={route.params?.courseId}/>; break;
    }
    return <DashboardNavigationProvider params={"params" in route ? route.params : undefined}>
        <DashboardWorkspace label={screenLabels[route.screen]}>
            {content}
        </DashboardWorkspace>
    </DashboardNavigationProvider>;
}
