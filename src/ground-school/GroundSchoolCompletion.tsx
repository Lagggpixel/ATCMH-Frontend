import Link from "next/link";
import {getMentorshipApplication} from "@/src/lib/course-api-client";
import {mentorshipApplicationAction} from "./mentorship-application-action";
import styles from "./GroundSchoolCompletion.module.css";

export default async function GroundSchoolCompletion() {
  const application = await getMentorshipApplication().catch(() => null);
  const action = application
    ? mentorshipApplicationAction(application)
    : {label: "Open Mentorship applications", href: "/apply?type=mentor"};
  return <section className={styles.completion} aria-label="Ground School complete">
    <div>
      <h2>Ground School complete</h2>
      <p>You passed both mock quizzes and finished the course.</p>
    </div>
    <Link href={action.href} className={styles.action}>{action.label}</Link>
  </section>;
}
