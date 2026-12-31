// The durable workflows behind "Run" and "Build snapshot". Workflow bodies only decide what comes next: every read,
// write and sandbox call is a step. They pass ids and names, never documents, because everything a step takes or
// returns is stored in the run's history.
import { FatalError, getWritable, sleep } from "workflow";
import type { Package, RunEvent, RunTimings, SolveOutput } from "../../shared/runs.ts";
import { solveLocally } from "../compute/local.ts";
import { baseName, imageName, runName } from "../compute/policy.ts";
import * as sandbox from "../compute/sandbox.ts";
import { claimImage, finishRun, loadRun, markReady, releaseImages } from "../compute/store.ts";
import { computeTarget } from "../compute/target.ts";
import { vmVersion } from "../compute/vm-assets.gen.ts";

type LogSource = Extract<RunEvent, { type: "Log" }>["source"];
type Log = { path: string; source: LogSource; offset: number };
type Plan = { target: "vercel" | "local"; packages: Package[]; base: string; image: string; box: string };

// @lat: [[runs#Runs#Solve]]
export async function solveDefinition(runId: string) {
  "use workflow";
  const startedAt = Date.now();
  let box: string | null = null;
  try {
    const plan = await planStep(runId);
    if (plan.target === "local") {
      await localSolveStep(runId, startedAt);
      return;
    }
    await ensureImage(runId, plan);
    box = plan.box;
    await createRunStep(box, plan.image);
    const sandboxMs = Date.now() - startedAt;
    const rhinoMs = await startComputeStep(box);
    const command = await startSolveStep(box, runId);
    await follow(box, command, [
      { path: sandbox.LOGS.compute, source: "compute", offset: 0 },
      { path: sandbox.LOGS.solve, source: "solve", offset: 0 },
    ]);
    await collectStep(box, runId, startedAt, { sandboxMs, rhinoMs });
  } catch (error) {
    await failStep(runId, messageOf(error), startedAt);
  } finally {
    if (box) await stopRunStep(box);
    await closeStep();
  }
}

/** Builds the snapshot of a node set ahead of time, so that its first run doesn't have to. */
export async function buildImage(runId: string) {
  "use workflow";
  const startedAt = Date.now();
  try {
    await ensureImage(runId, await planStep(runId));
    await succeedStep(runId, startedAt);
  } catch (error) {
    await failStep(runId, messageOf(error), startedAt);
  } finally {
    await closeStep();
  }
}

// ---- Snapshots: the base, then the node set's packages on top -----------------------------------------

async function ensureImage(runId: string, plan: Plan) {
  await ensureStage(runId, plan.base, "base", async () => {
    const command = await startBaseStep(plan.base);
    const exitCode = await follow(plan.base, command, [{ path: sandbox.LOGS.install, source: "install", offset: 0 }]);
    if (exitCode !== 0) throw new Error(`vm/install.sh exited with ${exitCode}. The log says why.`);
  });
  if (plan.image === plan.base) return;
  await ensureStage(runId, plan.image, "packages", async () => {
    await createPackagesStep(plan.image);
    for (const item of plan.packages) await installPackageStep(plan.image, item);
  });
}

async function ensureStage(runId: string, name: string, stage: string, build: () => Promise<void>) {
  for (let waited = false; ; waited = true) {
    const claim = await claimStep(name, runId, waited);
    if (claim === "ready") return;
    if (claim === "mine") break;
    await sleep("15s");
  }
  const startedAt = Date.now();
  await emitStep({ type: "StageStarted", timestamp: startedAt, stage });
  await build();
  await saveStageStep(name, runId);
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

async function closeStep() {
  "use step";
  await getWritable().close();
}

async function planStep(runId: string): Promise<Plan> {
  "use step";
  const { nodeSet } = await loadRun(runId);
  return {
    target: computeTarget(),
    packages: nodeSet.packages,
    base: baseName(vmVersion),
    image: imageName(vmVersion, nodeSet.packages),
    box: runName(runId),
  };
}

async function claimStep(name: string, runId: string, hasWaited: boolean) {
  "use step";
  const claim = await claimImage(name, runId);
  if (claim === "busy" && !hasWaited) await emit(...toLogs("install", [`another run is building ${name}, waiting for it`]));
  return claim;
}

async function startBaseStep(name: string) {
  "use step";
  const command = await sandbox.startBase().catch(final);
  await emit({ type: "SandboxReady", timestamp: Date.now(), sandbox: name });
  return command;
}

async function createPackagesStep(name: string) {
  "use step";
  await sandbox.createPackagesStage(name).catch(final);
  await emit({ type: "SandboxReady", timestamp: Date.now(), sandbox: name });
}

async function installPackageStep(name: string, item: Package) {
  "use step";
  const output = await sandbox.installPackage(name, item).catch(final);
  await emit(...toLogs("yak", output.split("\n").filter((line) => line.trim())));
}

async function saveStageStep(name: string, runId: string) {
  "use step";
  await sandbox.saveStage(name);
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

async function createRunStep(box: string, image: string) {
  "use step";
  await sandbox.createRun(box, image).catch(final);
  await emit({ type: "SandboxReady", timestamp: Date.now(), sandbox: box });
}

async function startComputeStep(box: string) {
  "use step";
  const startedAt = Date.now();
  await emit({ type: "RhinoStarting", timestamp: startedAt });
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
  const { run, nodeSet } = await loadRun(runId);
  // Icons are most of a template's size, and the converter doesn't use them.
  return { document: JSON.stringify(run.document), templates: JSON.stringify(nodeSet.templates.map(({ icon: _, ...template }) => template)) };
}

async function store(runId: string, output: SolveOutput, ghx: string | null, startedAt: number, timings: RunTimings) {
  const all = { ...timings, solveMs: output.solveMs, totalMs: Date.now() - startedAt };
  if (output.error) {
    await emit({ type: "Failed", timestamp: Date.now(), error: output.error });
    await finishRun(runId, { status: "failed", error: output.error, output, ghx, timings: all });
  } else {
    await emit({ type: "SolveFinished", timestamp: Date.now(), durationMs: output.solveMs ?? 0 });
    await finishRun(runId, { status: "succeeded", output, ghx, timings: all });
  }
}

async function succeedStep(runId: string, startedAt: number) {
  "use step";
  await finishRun(runId, { status: "succeeded", timings: { totalMs: Date.now() - startedAt } });
}

async function failStep(runId: string, error: string, startedAt: number) {
  "use step";
  await finishRun(runId, { status: "failed", error, timings: { totalMs: Date.now() - startedAt } });
  await emit({ type: "Failed", timestamp: Date.now(), error });
  await releaseImages(runId);
}

async function stopRunStep(box: string) {
  "use step";
  await sandbox.stopRun(box);
}
