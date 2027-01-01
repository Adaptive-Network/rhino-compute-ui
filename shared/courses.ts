import type { NodePenDocument } from "./nodepen";

export type LessonState = "new" | "started" | "done";

export const lessonState = (progress: { completedAt: unknown } | null | undefined): LessonState => (!progress ? "new" : progress.completedAt ? "done" : "started");

/** Where a student goes on: the first lesson that isn't done, or the first one when all are. */
export const nextLesson = <T extends { state: LessonState }>(lessons: T[]) => lessons.find((lesson) => lesson.state !== "done") ?? lessons[0];

/** The guids of the components in these scripts. A lesson offers students those of the instructor's. */
export const usedComponents = (...documents: (Pick<NodePenDocument, "nodes"> | undefined)[]) =>
  new Set(documents.flatMap((document) => Object.values(document?.nodes ?? {}).map((node) => node.templateId as string)));
