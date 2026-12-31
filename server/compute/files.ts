// Plugins and run results: in a private Vercel Blob store when there is one, and otherwise in the database. Every path
// starts with its workspace, so that storage can be added up and removed per workspace.
import { del, get, list, put } from "@vercel/blob";
import { inArray, sql } from "drizzle-orm";
import { useDb } from "../db/index.ts";
import { files } from "../db/schema.ts";

export const hasBlobStore = () => !!(process.env.BLOB_STORE_ID || process.env.BLOB_READ_WRITE_TOKEN);

export const workspaceFolder = (workspaceId: string) => `workspaces/${workspaceId}/`;
export const pluginPath = (workspaceId: string, pluginId: string) => `${workspaceFolder(workspaceId)}plugins/${pluginId}`;
export const runPath = (run: { id: string; workspaceId: string }, file: "output.json" | "definition.ghx") => `${workspaceFolder(run.workspaceId)}runs/${run.id}/${file}`;

/** Writes a file, and replaces the one that a retried step already wrote. */
// @lat: [[storage#Storage#Files]]
export async function putFile(path: string, content: string | Buffer) {
  if (hasBlobStore()) {
    await put(path, content, { access: "private", allowOverwrite: true, addRandomSuffix: false, contentType: "application/octet-stream" });
    return;
  }
  const bytes = Buffer.from(content as string);
  await (await useDb()).insert(files).values({ path, content: bytes, size: bytes.length })
    .onConflictDoUpdate({ target: files.path, set: { content: bytes, size: bytes.length } });
}

export async function readFile(path: string): Promise<Buffer | null> {
  if (hasBlobStore()) {
    const file = await get(path, { access: "private", useCache: false });
    return file?.stream ? Buffer.from(await new Response(file.stream).arrayBuffer()) : null;
  }
  const [file] = await (await useDb()).select({ content: files.content }).from(files).where(inArray(files.path, [path]));
  return file?.content ?? null;
}

export async function removeFiles(paths: string[]) {
  for (let i = 0; i < paths.length; i += 500) {
    const some = paths.slice(i, i + 500);
    if (hasBlobStore()) await del(some);
    else await (await useDb()).delete(files).where(inArray(files.path, some));
  }
}

const inFolder = (folder: string) => sql`starts_with(${files.path}, ${folder})`;

async function* blobsIn(folder: string) {
  let cursor: string | undefined;
  do {
    const page = await list({ prefix: folder, cursor });
    yield page.blobs;
    cursor = page.hasMore ? page.cursor : undefined;
  } while (cursor);
}

export async function removeFolder(folder: string) {
  if (hasBlobStore()) for await (const blobs of blobsIn(folder)) await removeFiles(blobs.map((blob) => blob.pathname));
  else await (await useDb()).delete(files).where(inFolder(folder));
}

/** In bytes. */
export async function folderSize(folder: string) {
  let size = 0;
  if (hasBlobStore()) for await (const blobs of blobsIn(folder)) for (const blob of blobs) size += blob.size;
  else {
    const [row] = await (await useDb()).select({ size: sql`coalesce(sum(${files.size}), 0)`.mapWith(Number) }).from(files).where(inFolder(folder));
    size = row!.size;
  }
  return size;
}
