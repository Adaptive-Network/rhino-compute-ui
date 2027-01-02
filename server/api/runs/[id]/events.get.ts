import { and, eq } from "drizzle-orm";
import { getRun } from "workflow/api";
import type { RunEvent } from "#shared/runs";
import type { Db } from "../../../db/index";

/** The run's events as server-sent events, and `end` after the last one. A browser that reconnects continues where it was. */
export default defineEventHandler(async (event) => {
  const look = (db: Db) => db.select({ workflowRunId: tables.runs.workflowRunId, status: tables.runs.status }).from(tables.runs).where(and(eq(tables.runs.id, uuidParam(event)), runsOf(db, requireUser(event))));
  const [run] = await asUser(event, look);
  const mayRead = stillFinds(event, look);
  if (!run?.workflowRunId) throw notFound("Run");
  const seen = getHeader(event, "last-event-id");
  let index = seen ? Number(seen) + 1 : 0;
  if (!Number.isInteger(index) || index < 0) throw invalid("Bad Last-Event-ID");

  const stream = createEventStream(event);
  const events = getRun(run.workflowRunId).getReadable<RunEvent>({ startIndex: index });
  // A cancelled workflow never closes its events, so stop after the last one.
  const last = run.status === "cancelled" ? await events.getTailIndex() : Infinity;
  const reader = events.getReader();
  stream.onClosed(async () => {
    await reader.cancel().catch(() => {});
    await stream.close();
  });
  void (async () => {
    try {
      while (index <= last) {
        const { done, value } = await reader.read();
        if (done) break;
        // A browser that comes back then gets the same answer as for any run that it may not see.
        if (!(await mayRead())) return;
        await stream.push({ id: String(index++), data: JSON.stringify(value) });
      }
      await stream.push({ event: "end", data: "{}" });
    } catch {
      // Closing the stream makes the browser reconnect.
    } finally {
      await stream.close();
    }
  })();
  return stream.send();
});
