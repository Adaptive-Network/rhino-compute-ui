import { Readable } from "node:stream";
import { eq } from "drizzle-orm";

/** Streamed, because Vercel limits other responses to 4.5 MB and meshes can be larger than that. */
export default defineEventHandler(async (event) => {
  const [run] = await (await useDb()).select({ output: tables.runs.output }).from(tables.runs).where(eq(tables.runs.id, uuidParam(event)));
  if (!run?.output) throw notFound("Output");
  const bytes = Buffer.from(JSON.stringify(run.output));
  setHeader(event, "Content-Type", "application/json");
  return sendStream(event, Readable.from((function* () {
    for (let i = 0; i < bytes.length; i += 65536) yield bytes.subarray(i, i + 65536);
  })()));
});
