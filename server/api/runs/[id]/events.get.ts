import { eq } from "drizzle-orm";
import { getRun } from "workflow/api";
import type { RunEvent } from "#shared/runs";

/** The run's events as server-sent events, and `end` after the last one. A browser that reconnects continues where it was. */
export default defineEventHandler(async (event) => {
  const [run] = await (await useDb()).select({ workflowRunId: tables.runs.workflowRunId }).from(tables.runs).where(eq(tables.runs.id, uuidParam(event)));
  if (!run?.workflowRunId) throw notFound("Run");
  const last = getHeader(event, "last-event-id");
  let index = last ? Number(last) + 1 : 0;
  if (!Number.isInteger(index) || index < 0) throw invalid("Bad Last-Event-ID");

  const stream = createEventStream(event);
  const reader = getRun(run.workflowRunId).getReadable<RunEvent>({ startIndex: index }).getReader();
  stream.onClosed(async () => {
    await reader.cancel().catch(() => {});
    await stream.close();
  });
  void (async () => {
    try {
      for (;;) {
        const { done, value } = await reader.read();
        if (done) break;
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
