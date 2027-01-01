import { HOLDS, type Kind, pathTo } from "#shared/courses";

/** Adds a chapter, lesson or step at the end of `parentId`, or of the course. */
export default defineEventHandler(async (event) => {
  const { id: courseId } = await taughtCourse(event, uuidParam(event));
  const body = await readObject(event);
  const title = toName(body.title);
  const kind = body.kind as Kind;
  if (!["chapter", "lesson", "step"].includes(kind)) throw invalid("The kind must be chapter, lesson or step");
  const { chapters, lessons, steps } = tables;
  return asUser(event, async (db) => {
    const tree = await courseTree(db, courseId);
    const parent = body.parentId ? pathTo(tree, toUuid(body.parentId, "The parent")).at(-1) : undefined;
    if (body.parentId && !parent) throw notFound("Parent");
    if (!HOLDS[parent?.kind ?? "course"].includes(kind)) throw invalid(`A ${kind} can't be there`);
    // Positions can have gaps, but what is there is in order.
    await saveOrder(db, courseId, tree);
    const position = (parent?.items ?? tree).length;
    const [added] = kind === "chapter" ? await db.insert(chapters).values({ courseId, title, position }).returning({ id: chapters.id })
      : kind === "lesson" ? await db.insert(lessons).values({ courseId, chapterId: parent?.id, title, position }).returning({ id: lessons.id })
        : await db.insert(steps).values({ lessonId: parent!.id, title, position }).returning({ id: steps.id });
    return added;
  });
});
