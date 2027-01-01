export type LessonState = "new" | "started" | "done";

export const lessonState = (progress: { completedAt: unknown } | null | undefined): LessonState => (!progress ? "new" : progress.completedAt ? "done" : "started");

/** Where a student goes on: the first lesson that isn't done, or the first one when all are. */
export const nextLesson = <T extends { state: LessonState }>(lessons: T[]) => lessons.find((lesson) => lesson.state !== "done") ?? lessons[0];
