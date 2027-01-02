// Everything that touches a Vercel Sandbox. Adapted from Compute-Container-Test: sandboxes are driven from outside,
// never call back, and get their network policy when they are created. Workflow steps pass sandboxes by name.
import { APIError, Sandbox, Snapshot, type ExecutionContext, type NetworkPolicy } from "@vercel/sandbox";
import type { Package } from "../../shared/runs.ts";
import { BASE_HOSTS, SOLVE_HOSTS, YAK_HOSTS, allow, baseName } from "./policy.ts";
import { vmAssets, vmVersion } from "./vm-assets.gen.ts";

const MINUTE = 60_000;
/** Counted from when a sandbox last started from the snapshot. A run builds an expired one again. */
const SNAPSHOT_UNUSED_FOR = 30 * 24 * 60 * MINUTE;
const VM_SOURCE = "/opt/nodepen-vm";
const HOME = "/home/solver";
export const RUN_DIR = `${HOME}/run`;
export const LOGS = { install: "/var/log/rhino-install.log", compute: `${HOME}/compute.log`, solve: `${RUN_DIR}/solve.log` };

const env = (name: string) => {
  const value = process.env[name];
  if (!value) throw new CommandError("settings", `${name} is not set`);
  return value;
};
const vcpus = () => Number(process.env.SANDBOX_VCPUS ?? 1);
export const tail = (text: string, length = 4000) => (text.length > length ? text.slice(-length) : text);

/** A command in a sandbox failed. Doing it again won't help, so workflows don't retry it. */
export class CommandError extends Error {
  constructor(step: string, detail: unknown) {
    super(`${step} failed: ${typeof detail === "string" ? detail : JSON.stringify(detail)}`);
  }
}

/** Runs a bash script. Pass secrets in `env`, never in `script`. */
async function sh(context: ExecutionContext, step: string, script: string, env?: Record<string, string>) {
  const result = await context.runCommand({ cmd: "bash", args: ["-c", script], env });
  const stdout = await result.stdout();
  if (result.exitCode !== 0) throw new CommandError(step, { exitCode: result.exitCode, stderr: tail(await result.stderr()), stdout: tail(stdout) });
  return stdout;
}

const isMissing = (error: unknown) => error instanceof APIError && error.response.status === 404;
const getBox = (name: string) => Sandbox.get({ name, resume: false });

export async function removeSandbox(name: string) {
  try {
    await (await getBox(name)).delete({ deleteOrphanSnapshots: true });
  } catch (error) {
    if (!isMissing(error)) throw error;
  }
}

/** The snapshot of a finished stage, or null. A sandbox still names its snapshot after that expired, so check both. */
export async function findSnapshot(name: string) {
  try {
    const id = (await getBox(name)).currentSnapshotId;
    const snapshot = id ? await Snapshot.get({ snapshotId: id }) : null;
    return snapshot?.status === "created" ? { id: snapshot.snapshotId, sizeBytes: snapshot.sizeBytes } : null;
  } catch (error) {
    if (isMissing(error)) return null;
    throw error;
  }
}

/** Since when a snapshot is gone, or null while Vercel still has it. */
export async function snapshotGoneAt(id: string) {
  try {
    const snapshot = await Snapshot.get({ snapshotId: id });
    return snapshot.status === "created" ? null : snapshot.updatedAt;
  } catch (error) {
    if (isMissing(error)) return new Date();
    throw error;
  }
}

async function snapshotOf(name: string) {
  const snapshot = await findSnapshot(name);
  if (!snapshot) throw new CommandError("snapshot lookup", `${name} has no snapshot`);
  return snapshot.id;
}

/** Stands in for a workspace in the records of the base snapshot, which all of them use. */
export const SHARED = "_shared";

/** Who a sandbox is for. Usage and spend are split by these tags. */
export type Owner = { workspaceId: string; runId: string; /** Who pays, if that isn't simply the workspace's owner. */ userId?: string | null };
const tagsFor = ({ workspaceId, runId, userId }: Owner): Record<string, string> => ({ workspace: workspaceId, run: runId, ...(userId && { user: userId }) });

export type SandboxRecord = {
  name: string;
  workspaceId: string;
  runId: string | null;
  userId: string | null;
  createdAt: number;
  region: string;
  vcpus: number;
  memoryMb: number;
  activeCpuMs: number;
  durationMs: number | null;
  isStopped: boolean;
};
type Reported = { name: string; createdAt: number | Date; region?: string; vcpus?: number; memory?: number; totalActiveCpuDurationMs?: number; totalDurationMs?: number; status: string; tags?: Record<string, string> };

const toRecord = (box: Reported): SandboxRecord => {
  const cores = box.vcpus ?? vcpus();
  return {
    name: box.name,
    workspaceId: box.tags?.workspace ?? SHARED,
    runId: box.tags?.run ?? null,
    userId: box.tags?.user ?? null,
    createdAt: new Date(box.createdAt).getTime(),
    region: box.region ?? "iad1",
    vcpus: cores,
    memoryMb: box.memory ?? cores * 2048,
    activeCpuMs: Math.round(box.totalActiveCpuDurationMs ?? 0),
    durationMs: box.totalDurationMs == null ? null : Math.round(box.totalDurationMs),
    isStopped: !["pending", "running", "stopping", "snapshotting"].includes(box.status),
  };
};

/** A workspace's sandboxes, newest first. */
export async function* listSandboxes(workspaceId: string): AsyncGenerator<SandboxRecord> {
  const found = await Sandbox.list({ tags: { workspace: workspaceId }, sortBy: "createdAt", sortOrder: "desc", limit: 50 });
  for await (const box of found) yield toRecord(box);
}

/** Stops a sandbox for good, without a snapshot, and says what it used. Null when it is gone already. */
export async function endSandbox(name: string): Promise<SandboxRecord | null> {
  try {
    const box = await getBox(name);
    if (!toRecord(box).isStopped) {
      if (box.persistent) await box.update({ persistent: false });
      await box.stop();
    }
    return await settled(name);
  } catch (error) {
    if (isMissing(error)) return null;
    throw error;
  }
}

/** Vercel has the final numbers a moment after a stop. */
async function settled(name: string) {
  for (let tries = 0; ; tries++) {
    const record = toRecord(await getBox(name));
    if ((record.isStopped && record.durationMs !== null) || tries === 10) return record;
    await new Promise((resolve) => setTimeout(resolve, 1000));
  }
}

// ---- Building snapshots ------------------------------------------------------------------------

/** A persistent sandbox: stopping it saves its snapshot. An older one of that name has to be gone. */
async function createStage(name: string, owner: Owner, networkPolicy: NetworkPolicy, minutes: number, from: { image: string } | { stage: string }) {
  const options = { name, tags: tagsFor(owner), networkPolicy, timeout: minutes * MINUTE, resources: { vcpus: vcpus() }, persistent: true, snapshotExpiration: SNAPSHOT_UNUSED_FOR, keepLastSnapshots: { count: 1 } };
  return "image" in from
    ? Sandbox.create({ ...options, image: from.image })
    : Sandbox.create({ ...options, source: { type: "snapshot", snapshotId: await snapshotOf(from.stage) } });
}

export const saveStage = async (name: string) => void (await (await getBox(name)).stop());

/** Starts vm/install.sh, and returns while it is still running. */
export async function startBase(runId: string) {
  const name = baseName(vmVersion);
  const box = await createStage(name, { workspaceId: SHARED, runId }, allow(BASE_HOSTS), 45, { image: env("BASE_IMAGE") });
  await box.writeFiles(Object.entries(vmAssets).map(([path, content]) => ({ path: `${VM_SOURCE}/${path}`, content })));
  await box.createUser("solver");
  const command = await box.runCommand({
    cmd: "bash",
    args: ["-c", `set -o pipefail; bash ${VM_SOURCE}/install.sh 2>&1 | tee ${LOGS.install}`],
    sudo: true,
    detached: true,
  });
  return command.cmdId;
}

export const createPackagesStage = async (name: string, owner: Owner) =>
  void (await createStage(name, owner, allow(YAK_HOSTS), 30, { stage: baseName(vmVersion) }));

/** Installs as `solver`, because Compute runs as that user. */
export async function installPackage(name: string, { name: id, version }: Package) {
  const result = await (await getBox(name)).asUser("solver").runCommand({ cmd: "yak", args: ["install", id, version] });
  const output = tail((await result.stdout()) + (await result.stderr()));
  if (result.exitCode !== 0) throw new CommandError(`yak install ${id} ${version}`, output);
  return output;
}

/** `yak install` also takes a file, and then puts a plugin where Rhino looks for it on this platform. */
export async function installPlugin(name: string, fileName: string, content: Buffer) {
  const solver = (await getBox(name)).asUser("solver");
  const path = `${HOME}/${fileName}`;
  await solver.writeFiles([{ path, content }]);
  const result = await solver.runCommand({ cmd: "yak", args: ["install", path] });
  const output = tail((await result.stdout()) + (await result.stderr()));
  if (result.exitCode !== 0) throw new CommandError(`yak install ${fileName}`, output);
  await sh(solver, "clean up", 'rm -f "$FILE"', { FILE: path });
  return output;
}

// ---- Solving ------------------------------------------------------------------------------------

/** A throwaway sandbox, booted from a snapshot. It can't change that snapshot. */
export async function createRun(name: string, image: string, owner: Owner) {
  await Sandbox.create({
    name,
    tags: tagsFor(owner),
    source: { type: "snapshot", snapshotId: await snapshotOf(image) },
    networkPolicy: allow(SOLVE_HOSTS),
    persistent: false,
    resources: { vcpus: vcpus() },
    timeout: Number(process.env.SOLVE_TIMEOUT_MIN ?? 45) * MINUTE,
  });
}

/** Starts Compute and waits for its health check. The licence token is written now, so it is never in a snapshot. */
export async function startCompute(name: string) {
  const box = await getBox(name);
  await sh(box, "write compute settings", `
    set -eu
    umask 027
    printf 'RHINO_TOKEN=%s\\nRHINO_COMPUTE_KEY=%s\\n' "$RHINO_TOKEN" "$COMPUTE_KEY" > /etc/rhino-compute/environment
    chgrp solver /etc/rhino-compute/environment
  `, { RHINO_TOKEN: env("CORE_HOUR_BILLING_TOKEN"), COMPUTE_KEY: crypto.randomUUID() });
  const solver = box.asUser("solver");
  await solver.runCommand({ cmd: "bash", args: ["/opt/scripts/run-compute.sh"], detached: true });
  await sh(solver, "rhino startup", "/opt/scripts/wait-healthy.sh");
}

export async function startSolve(name: string, document: string, templates: string) {
  const solver = (await getBox(name)).asUser("solver");
  await sh(solver, "prepare run folder", `mkdir -p -m 700 ${RUN_DIR}`);
  await solver.writeFiles([
    { path: `${RUN_DIR}/document.json`, content: document },
    { path: `${RUN_DIR}/templates.json`, content: templates },
  ]);
  const command = await solver.runCommand({ cmd: "bash", args: ["/opt/scripts/solve.sh", RUN_DIR], detached: true });
  return command.cmdId;
}

/** Asks Grasshopper which components it has loaded. The answer is in library.json. */
export async function startLibrary(name: string) {
  const solver = (await getBox(name)).asUser("solver");
  await sh(solver, "prepare run folder", `mkdir -p -m 700 ${RUN_DIR}`);
  return (await solver.runCommand({ cmd: "bash", args: ["/opt/scripts/solve.sh", "--library", RUN_DIR], detached: true })).cmdId;
}

export async function readRunFile(name: string, file: string) {
  return (await (await getBox(name)).asUser("solver").readFileToBuffer({ path: `${RUN_DIR}/${file}` }))?.toString() ?? null;
}

/** Stops the sandbox, and with it Compute and its billing. */
// Throws when Vercel can't be reached: until it is stopped or reaches its time limit, Rhino goes on billing. So try again.
export const stopRun = async (name: string) => void (await endSandbox(name));

// ---- Following a command ---------------------------------------------------------------------------

/** The exit code, or null while it runs. `exitCode` on the command itself can stay null, so this asks `wait`. */
export async function exitCodeOf(name: string, commandId: string) {
  const command = await (await getBox(name)).getCommand(commandId);
  try {
    return (await command.wait({ signal: AbortSignal.timeout(5000) })).exitCode;
  } catch (error) {
    if (["TimeoutError", "AbortError"].includes((error as Error).name)) return null;
    throw error;
  }
}

/** The complete lines that were added to a log since `offset`, at most 64 KB per call. */
export async function readLog(name: string, path: string, offset: number) {
  const text = await sh(await getBox(name), "read log", 'tail -c +$((OFFSET + 1)) "$LOG" 2>/dev/null | head -c 65536 || true', {
    LOG: path,
    OFFSET: String(offset),
  });
  const end = text.lastIndexOf("\n");
  const chunk = end === -1 ? (Buffer.byteLength(text) >= 65536 ? text : "") : text.slice(0, end + 1);
  return { lines: chunk.split("\n").filter((line) => line.trim()), offset: offset + Buffer.byteLength(chunk) };
}
