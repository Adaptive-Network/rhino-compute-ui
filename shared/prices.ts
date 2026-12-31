// List prices in US dollars, read on 2026-12-31. Neither service reports what one sandbox cost: Vercel's billing API
// only has totals per project and day, and McNeel has none. So this multiplies measured use by these prices.

/** Per hour of active CPU, and per GB of memory and hour. https://vercel.com/docs/sandbox/pricing */
const SANDBOX: Record<string, { cpu: number; memory: number }> = {
  arn1: { cpu: 0.16, memory: 0.0266 }, bom1: { cpu: 0.14, memory: 0.0232 }, cdg1: { cpu: 0.177, memory: 0.0292 },
  cle1: { cpu: 0.128, memory: 0.0212 }, cpt1: { cpu: 0.2, memory: 0.0332 }, dub1: { cpu: 0.168, memory: 0.0278 },
  fra1: { cpu: 0.184, memory: 0.0304 }, gru1: { cpu: 0.221, memory: 0.0366 }, hkg1: { cpu: 0.176, memory: 0.0292 },
  hnd1: { cpu: 0.202, memory: 0.0334 }, iad1: { cpu: 0.128, memory: 0.0212 }, icn1: { cpu: 0.169, memory: 0.028 },
  kix1: { cpu: 0.202, memory: 0.0334 }, lhr1: { cpu: 0.177, memory: 0.0292 }, pdx1: { cpu: 0.128, memory: 0.0212 },
  sfo1: { cpu: 0.177, memory: 0.0294 }, sin1: { cpu: 0.16, memory: 0.0266 }, syd1: { cpu: 0.18, memory: 0.0298 },
  yul1: { cpu: 0.147, memory: 0.0243 },
};
const SANDBOX_CREATION = 0.6 / 1e6;
/** Per GB and month, in every region. */
const SNAPSHOT_STORAGE = 0.08;
/** Per core and hour while Rhino runs. https://developer.rhino3d.com/guides/compute/core-hour-billing/ */
const RHINO_CORE_HOUR = 0.1;

const HOUR = 3_600_000;
const MONTH = 30 * 24 * HOUR;
/** Both bill by the minute, and a started one counts. */
const billedHours = (ms: number) => Math.ceil(Math.max(ms, 0) / 60_000) / 60;

export type SandboxUse = { region: string; durationMs: number; activeCpuMs: number; memoryMb: number };

export function sandboxUsd({ region, durationMs, activeCpuMs, memoryMb }: SandboxUse) {
  const price = SANDBOX[region] ?? SANDBOX.iad1!;
  return (activeCpuMs / HOUR) * price.cpu + billedHours(durationMs) * (memoryMb / 1024) * price.memory + SANDBOX_CREATION;
}

/** McNeel doesn't say what a core is in a virtual machine. This takes every vCPU for one, the higher reading. */
export const rhinoUsd = (vcpus: number, ms: number) => vcpus * billedHours(ms) * RHINO_CORE_HOUR;

export const snapshotUsd = (bytes: number, ms: number) => (bytes / 1e9) * (Math.max(ms, 0) / MONTH) * SNAPSHOT_STORAGE;
