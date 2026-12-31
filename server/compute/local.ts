// Runs a definition on a Rhino.Compute that you started yourself (LOCAL_COMPUTE_URL), with the same .NET program that
// runs in a sandbox. There is no isolation, so this is only for development.
import { spawn } from "node:child_process";
import { mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { createInterface } from "node:readline";
import type { SolveOutput } from "../../shared/runs.ts";

const TOOL = "vm/nodepen-solve/bin/Release/net10.0/nodepen-solve.dll"; // from `pnpm vm:build`

type OnLine = (line: string) => Promise<void>;

export const solveLocally = (document: string, templates: string, onLine: OnLine) =>
  inFolder(async (folder) => {
    await writeFile(join(folder, "document.json"), document);
    await writeFile(join(folder, "templates.json"), templates);
    return { output: await run([folder], onLine), ghx: await readFile(join(folder, "definition.ghx"), "utf8").catch(() => null) };
  });

export const readLibraryLocally = (onLine: OnLine) =>
  inFolder(async (folder) => ({ output: await run(["--library", folder], onLine), library: await readFile(join(folder, "library.json"), "utf8").catch(() => null) }));

async function inFolder<T>(work: (folder: string) => Promise<T>) {
  const folder = await mkdtemp(join(tmpdir(), "nodepen-"));
  try {
    return await work(folder);
  } finally {
    await rm(folder, { recursive: true, force: true });
  }
}

/** The last argument is the folder. */
async function run(args: string[], onLine: OnLine) {
  const child = spawn("dotnet", [join(process.cwd(), TOOL), ...args], {
    env: { ...process.env, COMPUTE_URL: process.env.LOCAL_COMPUTE_URL },
    stdio: ["ignore", "pipe", "pipe"],
  });
  let errors = "";
  child.stderr.on("data", (chunk) => (errors += chunk));
  const exit = new Promise<number | null>((resolve, reject) => child.on("error", reject).on("close", resolve));
  exit.catch(() => {}); // Awaited below, after the output has ended.
  for await (const line of createInterface({ input: child.stdout })) await onLine(line);
  await exit;
  const output = await readFile(join(args.at(-1)!, "out.json"), "utf8").catch(() => {
    throw new Error(`nodepen-solve gave no result. Did you run \`pnpm vm:build\`? ${errors.slice(-2000)}`);
  });
  return JSON.parse(output) as SolveOutput;
}
