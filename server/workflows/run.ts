// The durable workflows behind "Run" and "Build snapshot". Workflow bodies only decide what comes next: every read,
// write and sandbox call is a step. They pass ids and names, never documents, because everything a step takes or
// returns is stored in the run's history.
import { FatalError, getWorkflowMetadata, getWritable, sleep } from "workflow";
import type { LibraryTemplate } from "../../shared/nodepen.ts";
import type { Package, RunEvent, RunTimings, SolveOutput } from "../../shared/runs.ts";
import { readLibraryLocally, solveLocally } from "../compute/local.ts";
import { baseName, imageName, runName } from "../compute/policy.ts";
import { toYak } from "../compute/plugin.ts";
import { settleRuns } from "../compute/credit.ts";
import * as sandbox from "../compute/sandbox.ts";
import { beginRun, claimImage, finishRun, isImageReady, loadPlugins, loadRun, markReady, readPlugin, releaseImages, removeOldImages, saveLibrary, templatesOf } from "../compute/store.ts";
import { computeTarget } from "../compute/target.ts";
import { putFile, runPath } from "../compute/files.ts";
import { recordRhinoStart, recordSnapshot, retireSandbox, syncSandboxes } from "../compute/usage.ts";
import { vmVersion } from "../compute/vm-assets.gen.ts";

type LogSource = Extract<RunEvent, { type: "Log" }>["source"];
type Log = { path: string; source: LogSource; offset: number };
type Plugin = { id: string; workspaceId: string; fileName: string };
type Plan = { target: "vercel" | "local"; workspaceId: string; userId: string | null; packages: Package[]; plugins: Plugin[]; base: string; image: string; box: string };

// @lat: [[runs#Runs#Solve]]
export async function solveDefinition(runId: string) {
  "use workflow";
  const startedAt = Date.now();
  let plan: Plan | null = null;
  try {
    plan = await planStep(runId);
    if (!plan) return;
    if (plan.target === "local") {
      await localSolveStep(runId, startedAt);
      return;
    }
    await ensureImage(runId, plan);
    const { box: name, workspaceId, userId } = plan;
    await createRunStep(name, plan.image, { workspaceId, runId, userId });
    const sandboxMs = Date.now() - startedAt;
    const rhinoMs = await startComputeStep(name);
    const command = await startSolveStep(name, runId);
    await follow(name, command, [
      { path: sandbox.LOGS.compute, source: "compute", offset: 0 },
      { path: sandbox.LOGS.solve, source: "solve", offset: 0 },
    ]);
    await collectStep(name, runId, startedAt, { sandboxMs, rhinoMs });
  } catch (error) {
    await failStep(runId, messageOf(error), startedAt);
  } finally {
    await endSteps(runId, plan);
  }
}

/** Installs a workspace's packages and plugins in its snapshot, then starts that once to read which components it has. */
// @lat: [[workspaces#Workspaces#Building]]
export async function buildWorkspace(runId: string) {
  "use workflow";
  const startedAt = Date.now();
  let plan: Plan | null = null;
  try {
    plan = await planStep(runId);
    if (!plan) return;
    if (plan.target === "local") {
      await localLibraryStep(runId, plan.workspaceId, startedAt);
      return;
    }
    await ensureImage(runId, plan);
    const { box: name, workspaceId, userId } = plan;
    await createRunStep(name, plan.image, { workspaceId, runId, userId });
    const sandboxMs = Date.now() - startedAt;
    const rhinoMs = await startComputeStep(name);
    const command = await startLibraryStep(name);
    await follow(name, command, [
      { path: sandbox.LOGS.compute, source: "compute", offset: 0 },
      { path: sandbox.LOGS.solve, source: "solve", offset: 0 },
    ]);
    await collectLibraryStep(name, runId, plan, startedAt, { sandboxMs, rhinoMs });
    await cleanUpStep(workspaceId, plan.image);
  } catch (error) {
    await failStep(runId, messageOf(error), startedAt);
  } finally {
    await endSteps(runId, plan);
  }
}

/** Stops the sandbox, and settles the run even when that didn't work. The daily clean-up then tries again. */
async function endSteps(runId: string, plan: Plan | null) {
  try {
    if (plan?.target === "vercel") await stopRunStep(plan.box, plan.workspaceId);
  } finally {
    await closeStep(runId);
  }
}

// ---- Snapshots: the base, then the workspace's packages on top -----------------------------------------

async function ensureImage(runId: string, plan: Plan) {
  // A workspace's snapshot holds everything, so its base may have expired since.
  if (plan.image !== plan.base && (await isReadyStep(plan.image))) return;
  await ensureStage(runId, plan.base, null, "base", async () => {
    const command = await startBaseStep(plan.base, runId);
    const exitCode = await follow(plan.base, command, [{ path: sandbox.LOGS.install, source: "install", offset: 0 }]);
    if (exitCode !== 0) throw new Error(`vm/install.sh exited with ${exitCode}. The log says why.`);
  });
  if (plan.image === plan.base) return;
  await ensureStage(runId, plan.image, plan.workspaceId, "workspace", async () => {
    await createPackagesStep(plan.image, { workspaceId: plan.workspaceId, runId });
    for (const item of plan.packages) await installPackageStep(plan.image, item);
    for (const plugin of plan.plugins) await installPluginStep(plan.image, plugin);
  });
}

async function ensureStage(runId: string, name: string, workspaceId: string | null, stage: string, build: () => Promise<void>) {
  for (let waited = false; ; waited = true) {
    const claim = await claimStep(name, runId, workspaceId, waited);
    if (claim === "ready") return;
    if (claim === "mine") break;
    await sleep("15s");
  }
  const startedAt = Date.now();
  await emitStep({ type: "StageStarted", timestamp: startedAt, stage });
  await build();
  await saveStageStep(name, runId, workspaceId ?? sandbox.SHARED);
  await emitStep({ type: "StageFinished", timestamp: Date.now(), stage, durationMs: Date.now() - startedAt });
}

/** Waits for a command and forwards its logs. The workflow is suspended between polls, so waiting costs nothing. */
async function follow(box: string, command: string, logs: Log[]) {
  for (let delay = 2; ; delay = Math.min(delay * 2, 15)) {
    const poll = await pollStep(box, command, logs);
    if (poll.exitCode !== null) return poll.exitCode;
    logs = poll.logs;
    await sleep(`${delay}s`);
  }
}

// ---- Steps ---------------------------------------------------------------------------------------------

const messageOf = (error: unknown) => (error instanceof Error ? error.message : String(error));

/** A failed command fails again, so don't let the engine repeat the step. Network errors still get their retries. */
const final = (error: unknown): never => {
  throw error instanceof sandbox.CommandError ? new FatalError(error.message) : error;
};

async function emit(...events: RunEvent[]) {
  const writer = getWritable<RunEvent>().getWriter();
  try {
    for (const event of events) await writer.write(event);
  } finally {
    writer.releaseLock();
  }
}
const toLogs = (source: LogSource, lines: string[]): RunEvent[] => lines.map((line) => ({ type: "Log", timestamp: Date.now(), source, line }));

async function emitStep(...events: RunEvent[]) {
  "use step";
  await emit(...events);
}

async function closeStep(runId: string) {
  "use step";
  await settleRuns([runId], true);
  await getWritable().close();
}

/** Null when the run was cancelled or given up before it got here. */
async function planStep(runId: string): Promise<Plan | null> {
  "use step";
  if (!(await beginRun(runId, getWorkflowMetadata().workflowRunId))) return null;
  const { run, workspace } = await loadRun(runId);
  const plugins = await loadPlugins(workspace.id);
  return {
    target: computeTarget(),
    workspaceId: workspace.id,
    userId: run.payerId ?? run.userId,
    packages: workspace.packages,
    plugins: plugins.map(({ id, fileName }) => ({ id, workspaceId: workspace.id, fileName })),
    base: baseName(vmVersion),
    image: imageName(vmVersion, { ...workspace, plugins }),
    box: runName(runId),
  };
}

async function isReadyStep(name: string) {
  "use step";
  return isImageReady(name);
}

async function claimStep(name: string, runId: string, workspaceId: string | null, hasWaited: boolean) {
  "use step";
  const claim = await claimImage(name, runId, workspaceId);
  if (claim === "busy" && !hasWaited) await emit(...toLogs("install", [`another run is building ${name}, waiting for it`]));
  return claim;
}

async function startBaseStep(name: string, runId: string) {
  "use step";
  await retireSandbox(name);
  const command = await sandbox.startBase(runId).catch(final);
  await emit({ type: "SandboxReady", timestamp: Date.now(), sandbox: name });
  return command;
}

async function createPackagesStep(name: string, owner: sandbox.Owner) {
  "use step";
  await retireSandbox(name);
  await sandbox.createPackagesStage(name, owner).catch(final);
  await emit({ type: "SandboxReady", timestamp: Date.now(), sandbox: name });
}

async function installPackageStep(name: string, item: Package) {
  "use step";
  const output = await sandbox.installPackage(name, item).catch(final);
  await emit(...toLogs("yak", output.split("\n").filter((line) => line.trim())));
}

async function installPluginStep(name: string, { id, workspaceId, fileName }: Plugin) {
  "use step";
  const file = toYak(fileName, await readPlugin(workspaceId, id), id);
  const output = await sandbox.installPlugin(name, file.fileName, Buffer.from(file.content)).catch(final);
  await emit(...toLogs("yak", output.split("\n").filter((line) => line.trim())));
}

async function saveStageStep(name: string, runId: string, workspaceId: string) {
  "use step";
  await sandbox.saveStage(name);
  await recordSnapshot(name, workspaceId);
  await markReady(name, runId);
}

async function pollStep(box: string, command: string, logs: Log[]) {
  "use step";
  // The status first, so that the logs of a finished command are complete.
  const exitCode = await sandbox.exitCodeOf(box, command);
  const next: Log[] = [];
  for (const log of logs) {
    let { offset } = log;
    for (;;) {
      const chunk = await sandbox.readLog(box, log.path, offset);
      if (chunk.lines.length) await emit(...toLogs(log.source, chunk.lines));
      const isDone = exitCode === null || chunk.offset === offset;
      offset = chunk.offset;
      if (isDone) break;
    }
    next.push({ ...log, offset });
  }
  return { exitCode, logs: next };
}

async function createRunStep(box: string, image: string, owner: sandbox.Owner) {
  "use step";
  await retireSandbox(box); // Only there when this step is repeated.
  await sandbox.createRun(box, image, owner).catch(final);
  await emit({ type: "SandboxReady", timestamp: Date.now(), sandbox: box });
}

async function startComputeStep(box: string) {
  "use step";
  const startedAt = Date.now();
  await emit({ type: "RhinoStarting", timestamp: startedAt });
  await recordRhinoStart(box);
  await sandbox.startCompute(box).catch(final);
  const startupMs = Date.now() - startedAt;
  await emit({ type: "RhinoReady", timestamp: Date.now(), startupMs });
  return startupMs;
}

async function startSolveStep(box: string, runId: string) {
  "use step";
  const input = await solveInput(runId);
  const command = await sandbox.startSolve(box, input.document, input.templates).catch(final);
  await emit({ type: "SolveStarted", timestamp: Date.now() });
  return command;
}

async function collectStep(box: string, runId: string, startedAt: number, timings: RunTimings) {
  "use step";
  const [text, ghx, log] = await Promise.all([
    sandbox.readRunFile(box, "out.json"),
    sandbox.readRunFile(box, "definition.ghx").catch(() => null),
    sandbox.readRunFile(box, "solve.log").catch(() => null),
  ]);
  if (!text) throw new FatalError(`nodepen-solve gave no result. ${sandbox.tail(log ?? "", 2000)}`);
  await store(runId, JSON.parse(text) as SolveOutput, ghx, startedAt, timings);
}

async function startLibraryStep(box: string) {
  "use step";
  const command = await sandbox.startLibrary(box).catch(final);
  await emit({ type: "LibraryStarted", timestamp: Date.now() });
  return command;
}

async function collectLibraryStep(box: string, runId: string, plan: Plan, startedAt: number, timings: RunTimings) {
  "use step";
  const [text, library] = await Promise.all([sandbox.readRunFile(box, "out.json"), sandbox.readRunFile(box, "library.json").catch(() => null)]);
  if (!text) throw new FatalError("nodepen-solve gave no result");
  await storeLibrary(runId, plan.workspaceId, plan.image, JSON.parse(text) as SolveOutput, library, startedAt, timings);
}

async function cleanUpStep(workspaceId: string, image: string) {
  "use step";
  await removeOldImages(workspaceId, image);
}

async function localLibraryStep(runId: string, workspaceId: string, startedAt: number) {
  "use step";
  await emit({ type: "LibraryStarted", timestamp: Date.now() });
  const { output, library } = await readLibraryLocally((line) => emit(...toLogs("solve", [line])));
  await storeLibrary(runId, workspaceId, "local", output, library, startedAt, {});
}
localLibraryStep.maxRetries = 0;

async function storeLibrary(runId: string, workspaceId: string, image: string, output: SolveOutput, text: string | null, startedAt: number, timings: RunTimings) {
  const all = { ...timings, solveMs: output.solveMs, totalMs: Date.now() - startedAt };
  if (output.error || !text) {
    const error = `The components couldn't be read: ${output.error ?? "there is no list"}`;
    await emit({ type: "Failed", timestamp: Date.now(), error });
    await finishRun(runId, { status: "failed", error, timings: all });
    return;
  }
  const library = JSON.parse(text) as LibraryTemplate[];
  await saveLibrary(workspaceId, library, image);
  const added = library.filter((template) => template.isPlugin);
  await emit({ type: "LibraryFinished", timestamp: Date.now(), components: library.length, fromPlugins: added.length, marked: added.filter((template) => template.isMarked).length });
  await finishRun(runId, { status: "succeeded", timings: all });
}

/** One step, without retries: it is for development, and the result may take a while. */
async function localSolveStep(runId: string, startedAt: number) {
  "use step";
  const input = await solveInput(runId);
  await emit({ type: "SolveStarted", timestamp: Date.now() });
  const { output, ghx } = await solveLocally(input.document, input.templates, (line) => emit(...toLogs("solve", [line])));
  await store(runId, output, ghx, startedAt, {});
}
localSolveStep.maxRetries = 0;

async function solveInput(runId: string) {
  const { run, workspace } = await loadRun(runId);
  // Only what the converter needs: the components in this document, without their icons.
  const used = new Set(Object.values(run.document?.nodes ?? {}).map((node) => node.templateId));
  const templates = templatesOf(workspace).filter((template) => used.has(template.guid)).map(({ icon: _, ...template }) => template);
  return { document: JSON.stringify(run.document), templates: JSON.stringify(templates) };
}

async function store(runId: string, output: SolveOutput, ghx: string | null, startedAt: number, timings: RunTimings) {
  const { run } = await loadRun(runId);
  await Promise.all([
    putFile(runPath(run, "output.json"), JSON.stringify(output)),
    ghx && putFile(runPath(run, "definition.ghx"), ghx),
  ]);
  const files = { hasOutput: true, hasGhx: !!ghx };
  const all = { ...timings, solveMs: output.solveMs, totalMs: Date.now() - startedAt };
  if (output.error) {
    await emit({ type: "Failed", timestamp: Date.now(), error: output.error });
    await finishRun(runId, { status: "failed", error: output.error, ...files, timings: all });
  } else {
    await emit({ type: "SolveFinished", timestamp: Date.now(), durationMs: output.solveMs ?? 0 });
    await finishRun(runId, { status: "succeeded", ...files, timings: all });
  }
}

async function failStep(runId: string, error: string, startedAt: number) {
  "use step";
  await finishRun(runId, { status: "failed", error, timings: { totalMs: Date.now() - startedAt } });
  await emit({ type: "Failed", timestamp: Date.now(), error });
  await releaseImages(runId);
}

async function stopRunStep(box: string, workspaceId: string) {
  "use step";
  await sandbox.stopRun(box);
  // For usage and spend. If Vercel doesn't answer, they are read again later.
  await Promise.allSettled([workspaceId, sandbox.SHARED].map((id) => syncSandboxes(id)));
}
// More than the usual three: what isn't stopped goes on costing money.
stopRunStep.maxRetries = 8;
