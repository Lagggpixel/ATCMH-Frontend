import type {Metadata, Viewport} from "next";
import type {GroundSchoolStatus, LearnerCourseSummary} from "@/src/dashboard/types/Course";
import {listGroundSchoolCatalogue} from "@/src/lib/course-api-client";
import CourseCatalogue from "@/src/learning/CourseCatalogue";
import GroundSchoolCompletion from "@/src/ground-school/GroundSchoolCompletion";
import DashboardExamSessionBootstrap from "@/src/app/exams/(learner)/DashboardExamSessionBootstrap";

export const dynamic = "force-dynamic";
const description = "Interactive courses on air traffic control fundamentals for Infinite Flight, with Mentors and Moderators on hand in your private Discord support thread.";
const previewImage = "https://atcmh.org/og/ground-school.jpg";

export const metadata: Metadata = {
    title: "Ground School",
    description,
    openGraph: {
        title: "Ground School",
        description,
        siteName: "ATC Mentorship Hub",
        url: "https://atcmh.org/ground-school",
        type: "website",
        images: [{url: previewImage, width: 1200, height: 630, alt: "ATCMH Ground School"}],
    },
    twitter: {card: "summary_large_image", site: "@ATCMH", images: [previewImage]},
};
export const viewport: Viewport = {themeColor: "#0869ee"};

export default async function GroundSchoolPage() {
    let courses: LearnerCourseSummary[] = [];
    let groundSchool: GroundSchoolStatus | undefined;
    let unavailable = false;
    let mentorshipReady = false;
    try {
        const result = await listGroundSchoolCatalogue();
        courses = result.courses;
        groundSchool = result.groundSchool;
        mentorshipReady = result.mentorshipReady;
    } catch {
        unavailable = true;
    }
    return <>
        <DashboardExamSessionBootstrap/>
        <CourseCatalogue courses={courses} groundSchool={groundSchool} unavailable={unavailable}
            nextStep={mentorshipReady ? <GroundSchoolCompletion/> : undefined}/>
    </>;
}
