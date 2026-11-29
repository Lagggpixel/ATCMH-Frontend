import Link from "next/link";
import type {ReactNode} from "react";
import type {CourseActivity, CourseActivityProgress, CourseQuizProgress} from "@/src/dashboard/types/Course";
import type {QuizSummary} from "@/src/lib/exams-repository";
import {parseCourseDocument, type CourseDocumentV1, type CourseMediaBlock} from "@/src/lib/course-document";
import {parseCourseMarkdown, type CourseMarkdownBlock} from "@/src/lib/course-markdown";
import {courseQuizHref} from "@/src/lib/course-navigation";
import {ApiUtils} from "@/src/dashboard/utils/ApiUtils";
import CourseActivityCard from "./CourseActivityCard";
import CourseSectionNav from "./CourseSectionNav";
import CourseKnowledgeCheck from "./CourseKnowledgeCheck";
import CourseDiagram from "./CourseDiagram";
import styles from "./CourseReader.module.css";

function safeHref(value: string) {
  return /^https?:\/\//i.test(value) || (value.startsWith("/") && !value.startsWith("//")) ? value : undefined;
}

function renderInline(text: string): ReactNode[] {
  const tokens = /(\*\*[^*]+\*\*|`[^`]+`|\[([^\]]+)\]\(([^)]+)\))/g;
  const children: ReactNode[] = [];
  let cursor = 0;
  let match: RegExpExecArray | null;
  let key = 0;
  while ((match = tokens.exec(text))) {
    if (match.index > cursor) children.push(text.slice(cursor, match.index));
    const token = match[0];
    if (token.startsWith("**")) children.push(<strong key={key++}>{token.slice(2, -2)}</strong>);
    else if (token.startsWith("`")) children.push(<code key={key++}>{token.slice(1, -1)}</code>);
    else {
      const href = safeHref(match[3]);
      children.push(href ? <a key={key++} href={href} target={href.startsWith("http") ? "_blank" : undefined} rel={href.startsWith("http") ? "noreferrer" : undefined}>{match[2]}</a> : match[2]);
    }
    cursor = match.index + token.length;
  }
  if (cursor < text.length) children.push(text.slice(cursor));
  return children;
}

interface CourseMarkdownProps {
  courseId: string;
  sectionId?: string;
  blocks?: CourseMarkdownBlock[];
  document?: CourseDocumentV1 | string | null;
  quizzes: Map<string, QuizSummary>;
  quizProgress: CourseQuizProgress[];
  activities?: CourseActivity[];
  activityProgress?: CourseActivityProgress[];
  mode?: "learner" | "admin";
  suppressHeading?: string;
  readerLayout?: boolean;
}

function mediaSource(courseId: string, mediaId: string, mode: "learner" | "admin") {
  return mode === "admin"
    ? ApiUtils.apiOrigin + "/admin/courses/" + encodeURIComponent(courseId) + "/media/" + encodeURIComponent(mediaId)
    : "/api/dashboard/courses/media/" + encodeURIComponent(mediaId);
}

/** Short, factual card copy for quizzes without an authored description. */
export function quizFallbackDescription(required: boolean, passPercent?: number, timeLimitSeconds?: number): string {
  const minutes = timeLimitSeconds && timeLimitSeconds > 0 ? Math.max(1, Math.round(timeLimitSeconds / 60)) : 0;
  const timing = minutes ? `${minutes} min time limit. ` : "";
  if (passPercent !== undefined) return `${timing}Score ${passPercent}% or higher to pass${required ? " and finish this course" : ""}.`;
  if (required) return `${timing}Complete this quiz to finish the course.`;
  return `${timing}An optional check on what this course covered.`;
}

function renderQuiz(courseId: string, sectionId: string, block: {quizId: string; required: boolean; passPercent?: number; passPercentage?: number}, quizzes: Map<string, QuizSummary>, quizProgress: CourseQuizProgress[], key: string, mode: "learner" | "admin") {
  const quiz = quizzes.get(block.quizId);
  const progress = quizProgress.find(item => item.quizId === block.quizId);
  const taken = Boolean(progress && progress.attemptCount > 0);
  const passPercent = block.passPercent ?? block.passPercentage;
  const passed = taken && (passPercent === undefined || (progress?.bestPercentage ?? 0) >= passPercent);
  return <aside className={styles.quizCard} key={key} aria-label={block.required ? "Required quiz" : "Course quiz"}>
    <div><p className={styles.quizEyebrow}>{block.required ? passPercent === undefined ? "Required checkpoint" : `Required · pass ${passPercent}%` : "Knowledge check"}</p><h3>{quiz?.title ?? "Linked quiz unavailable"}</h3><p>{quiz?.description?.trim() || quizFallbackDescription(block.required, passPercent, quiz?.timeLimitSeconds)}</p>{taken ? <span className={passed ? styles.quizComplete : styles.quizIncomplete}>{passPercent === undefined ? "Attempt recorded" : passed ? `Passed · best score ${progress?.bestPercentage ?? 0}%` : `Best score ${progress?.bestPercentage ?? 0}% · need ${passPercent}%`}</span> : null}</div>
    {quiz && mode === "admin" ? <button type="button" className={styles.quizAction} disabled title="Quiz attempts are not recorded in preview">Take quiz</button> : quiz ? <Link className={styles.quizAction} prefetch={false} href={`${courseQuizHref(courseId, sectionId, quiz.id)}#course-quiz`}>{passed ? "Review quiz" : taken ? "Retake quiz" : "Take quiz"}<span className={styles.quizActionArrow} aria-hidden="true">→</span></Link> : null}
  </aside>;
}

function renderMedia(courseId: string, block: CourseMediaBlock, mode: "learner" | "admin", key: string) {
  const src = mediaSource(courseId, block.mediaId, mode);
  const className = `${styles.media} ${styles[`media${block.width[0].toUpperCase()}${block.width.slice(1)}`] ?? ""} ${styles[`align${block.align[0].toUpperCase()}${block.align.slice(1)}`] ?? ""}`;
  return <figure className={className} key={key}>{block.kind === "image" ? <img src={src} alt={block.alt || "Course image"} loading="lazy"/> : <video src={src} controls={block.controls ?? true} poster={block.posterMediaId ? mediaSource(courseId, block.posterMediaId, mode) : undefined} preload="metadata">Your browser does not support embedded video.</video>}{block.caption ? <figcaption>{block.caption}</figcaption> : null}</figure>;
}

function renderLegacy(courseId: string, sectionId: string, blocks: CourseMarkdownBlock[], quizzes: Map<string, QuizSummary>, quizProgress: CourseQuizProgress[], activities: CourseActivity[], activityProgress: CourseActivityProgress[], mode: "learner" | "admin", prefix: string, suppressHeading?: string): ReactNode[] {
  return blocks.map((block, index) => {
    const key = `${prefix}-${index}`;
    if (block.type === "table") return <div className={styles.tableScroll} key={key} role="region" aria-label="Course comparison table" tabIndex={0}><table><thead><tr>{block.headers.map((header, i) => <th scope="col" key={i}>{renderInline(header)}</th>)}</tr></thead><tbody>{block.rows.map((row, i) => <tr key={i}>{row.map((cell, j) => <td key={j}>{renderInline(cell)}</td>)}</tr>)}</tbody></table></div>;
    if (block.type === "heading") {
      if (index === 0 && suppressHeading?.trim().toLowerCase() === block.text.trim().toLowerCase()) return null;
      const Heading = block.level <= 1 ? "h2" : block.level === 2 ? "h3" : "h4";
      return <Heading id={`course-heading-${key}`} className={/^\d+\.\s/.test(block.text) ? styles.lessonHeading : undefined} key={key}>{renderInline(block.text)}</Heading>;
    }
    if (block.type === "list") return <ul key={key}>{block.items.map((item, itemIndex) => <li key={`${key}-${itemIndex}`}>{renderInline(item)}</li>)}</ul>;
    if (block.type === "media") return block.mediaId ? renderMedia(courseId, {id: key, type: "media", mediaId: block.mediaId, kind: block.kind, alt: "Course attachment", width: "content", align: "center"}, mode, key) : null;
    if (block.type === "quiz") return renderQuiz(courseId, sectionId, block, quizzes, quizProgress, key, mode);
    if (block.type === "activity") {
      const activity = activities.find(item => item.id === block.activityId);
      return activity ? <CourseActivityCard key={key} courseId={courseId} activity={{...activity, required: block.required, passPercentage: block.passPercentage ?? activity.passPercentage}} progress={activityProgress.find(item => item.activityId === block.activityId)} mode={mode}/> : <aside className={styles.activityCard} key={key}><p className={styles.activityEyebrow}>{block.required ? "Required activity" : "Activity"}</p><h3>Course activity</h3><p>Complete the linked activity before continuing.</p></aside>;
    }
    if (block.type === "diagram") return <CourseDiagram key={key} block={{id: key, type: "diagram", diagramId: block.diagramId}}/>;
    return <p key={key}>{block.lines.map((line, lineIndex) => <span key={`${key}-${lineIndex}`}>{lineIndex > 0 ? <br/> : null}{renderInline(line)}</span>)}</p>;
  });
}

export default function CourseMarkdown({courseId, sectionId = courseId, blocks = [], document, quizzes, quizProgress, activities = [], activityProgress = [], mode = "learner", readerLayout = false, suppressHeading}: CourseMarkdownProps) {
  const parsedDocument = parseCourseDocument(document);
  const activityMap = new Map(activities.map(activity => [activity.id, activity]));
  const progressMap = new Map(activityProgress.map(progress => [progress.activityId, progress]));
  const renderedByBlock = parsedDocument?.blocks.map((block, index): ReactNode[] => {
    const key = `${sectionId}-document-${index}-${block.id}`;
    if (block.type === "check") return [<CourseKnowledgeCheck key={`${key}-${JSON.stringify(block)}`} block={block} images={(block.images ?? []).map(image => ({...image, src: mediaSource(courseId, image.mediaId, mode)}))}/>];
    if (block.type === "text") return renderLegacy(courseId, sectionId, parseCourseMarkdownSafe(block.markdown), quizzes, quizProgress, activities, activityProgress, mode, key, index === 0 ? suppressHeading : undefined);
    if (block.type === "media") return block.mediaId ? [renderMedia(courseId, block, mode, key)] : [];
    if (block.type === "quiz") return [renderQuiz(courseId, sectionId, block, quizzes, quizProgress, key, mode)];
    if (block.type === "activity") {
      const activity = activityMap.get(block.activityId);
      return [activity ? <CourseActivityCard key={key} courseId={courseId} activity={{...activity, required: block.required, passPercentage: block.passPercent ?? activity.passPercentage}} progress={progressMap.get(block.activityId)} mode={mode}/> : <aside className={styles.activityCard} key={key}><p className={styles.activityEyebrow}>Required activity</p><h3>Activity unavailable</h3><p>The linked activity is not available yet.</p></aside>];
    }
    if (block.type === "diagram") return [<CourseDiagram key={key} block={block}/>];
    return [<aside className={`${styles.callout} ${styles[`callout${block.tone[0].toUpperCase()}${block.tone.slice(1)}`] ?? ""}`} key={key}><p className={styles.calloutLabel}>{block.tone}</p><h3>{block.title}</h3><div>{renderLegacy(courseId, sectionId, parseCourseMarkdownSafe(block.markdown), quizzes, quizProgress, activities, activityProgress, mode, key)}</div></aside>];
  });
  let rendered: ReactNode = renderedByBlock?.flat() ?? renderLegacy(courseId, sectionId, blocks, quizzes, quizProgress, activities, activityProgress, mode, "legacy", suppressHeading);
  const visualIndex = parsedDocument?.blocks.findIndex(block => block.type === "media" && block.kind === "image" && block.width === "content") ?? -1;
  if (readerLayout && parsedDocument && renderedByBlock && visualIndex > 0 && parsedDocument.blocks.slice(0, visualIndex).every(block => block.type === "text")) {
    const first = parsedDocument.blocks[0];
    const lead = visualIndex > 1 && first.type === "text" && parseCourseMarkdownSafe(first.markdown).length === 1 && parseCourseMarkdownSafe(first.markdown)[0].type === "paragraph";
    rendered = <>{lead ? <div className={styles.lessonLead}>{renderedByBlock[0]}</div> : null}<div className={styles.lessonContent}><div className={styles.lessonProse}>{renderedByBlock.slice(lead ? 1 : 0, visualIndex).flat()}</div><div className={styles.lessonVisual}>{renderedByBlock[visualIndex]}</div></div>{renderedByBlock.slice(visualIndex + 1).flat()}</>;
  }
  const lessons = parsedDocument?.blocks.flatMap((block, index) => block.type === "text" ? parseCourseMarkdownSafe(block.markdown).flatMap((item, headingIndex) => item.type === "heading" && (/^\d+\.\s/.test(item.text) || item.text === "Quick Revision Sheet") ? [{label: item.text, id: `course-heading-${sectionId}-document-${index}-${block.id}-${headingIndex}`}] : []) : []) ?? [];
  return <div className={styles.markdown}>{lessons.length > 1 ? <CourseSectionNav lessons={lessons}/> : null}{rendered}</div>;
}

function parseCourseMarkdownSafe(markdown: string): CourseMarkdownBlock[] {
  try {
    // The parser is deliberately the small safe Markdown dialect already used by courses.
    // It never evaluates HTML or arbitrary component markup.
    return parseCourseMarkdown(markdown);
  } catch {
    return [{type: "paragraph", lines: [markdown]}];
  }
}
