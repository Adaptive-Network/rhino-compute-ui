import { Readable } from "node:stream";
import type { H3Event } from "h3";

/** A value, or the bytes of a JSON file. Streamed, because Vercel limits other responses to 4.5 MB. */
export function sendJson(event: H3Event, value: unknown) {
  const bytes = Buffer.isBuffer(value) ? value : Buffer.from(JSON.stringify(value));
  setHeader(event, "Content-Type", "application/json");
  return sendStream(event, Readable.from((function* () {
    for (let i = 0; i < bytes.length; i += 65536) yield bytes.subarray(i, i + 65536);
  })()));
}
