// Runs a definition on a Rhino.Compute that you started yourself (LOCAL_COMPUTE_URL), with the same .NET program that
// runs in a sandbox. There is no isolation, so this is only for development.
import { spawn } from "node:child_process";
import { mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { createInterface } from "node:readline";
import type { SolveOutput } from "../../shared/runs.ts";

const TOOL = "vm/nodepen-solve/bin/Release/net10.0/nodepen-solve.dll"; // from `pnpm vm:build`

export async function solveLocally(document: string, templates: string, onLine: (line: string) => Promise<void>) {
  const folder = await mkdtemp(join(tmpdir(), "nodepen-"));
  try {
    await writeFile(join(folder, "document.json"), document);
    await writeFile(join(folder, "templates.json"), templates);
    const child = spawn("dotnet", [join(process.cwd(), TOOL), folder], {
      env: { ...process.env, COMPUTE_URL: process.env.LOCAL_COMPUTE_URL },
      stdio: ["ignore", "pipe", "pipe"],
    });
    let errors = "";
    child.stderr.on("data", (chunk) => (errors += chunk));
    const exit = new Promise<number | null>((resolve, reject) => child.on("error", reject).on("close", resolve));
    exit.catch(() => {}); // Awaited below, after the output has ended.
    for await (const line of createInterface({ input: child.stdout })) await onLine(line);
    await exit;
    const output = await readFile(join(folder, "out.json"), "utf8").catch(() => {
      throw new Error(`nodepen-solve gave no result. Did you run \`pnpm vm:build\`? ${errors.slice(-2000)}`);
    });
    return { output: JSON.parse(output) as SolveOutput, ghx: await readFile(join(folder, "definition.ghx"), "utf8").catch(() => null) };
  } finally {
    await rm(folder, { recursive: true, force: true });
  }
}
