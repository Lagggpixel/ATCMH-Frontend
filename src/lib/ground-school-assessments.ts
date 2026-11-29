export const GROUND_SCHOOL_PASS_MARK = 80;
export const GROUND_SCHOOL_FINAL_COURSE_ID = "c390bcce-88d0-42cb-945d-5f40338d1072";
const finalQuizzes = ["269db9b0-da1c-4f84-a84e-3de132757d64", "06a11765-8860-4f28-904b-9a62b2bcd7c8"];

// Published required quiz links verified in Ground School course management.
const assessmentCourses: ReadonlyMap<string, string> = new Map([
  ["d0e2e1a9-8b55-43a7-b476-c8091d3497d1", "a1000000-0000-4000-8000-000000000001"], // 1. Ground
  ["b7e8d5ca-9675-43a7-b944-9089936af63b", "917ff654-eb6c-42a7-99cd-ec8791e9286f"], // Mock Set A
  ...finalQuizzes.map(quiz => [quiz, GROUND_SCHOOL_FINAL_COURSE_ID] as const),
]);

export function groundSchoolAssessmentCourse(quizId: string): string | undefined {
  return assessmentCourses.get(quizId.toLowerCase());
}

export function finishedGroundSchool(course: {
  id: string;
  enrollment?: {status: string} | null;
  quizProgress: readonly {quizId: string; bestPercentage: number}[];
}) {
  return course.id === GROUND_SCHOOL_FINAL_COURSE_ID && course.enrollment?.status === "completed"
    && finalQuizzes.every(quizId => course.quizProgress.some(progress =>
      progress.quizId === quizId && progress.bestPercentage >= GROUND_SCHOOL_PASS_MARK));
}
