// Starts a real OpenFGA that keeps everything in memory, for all tests together. Uses `openfga` if it is installed, and
// Docker otherwise. Set TEST_OPENFGA_URL to use one that is running.
import { type ChildProcess, execFileSync, spawn } from "node:child_process";
import { readFileSync } from "node:fs";
import { createServer } from "node:net";

const freePort = () => new Promise<number>((resolve, reject) => {
  const server = createServer().once("error", reject).listen(0, "127.0.0.1", () => {
    const { port } = server.address() as { port: number };
    server.close(() => resolve(port));
  });
});
const has = (command: string, ...args: string[]) => {
  try { return execFileSync(command, args, { stdio: "ignore" }), true; } catch { return false; }
};

export default async function setup() {
  if (process.env.TEST_OPENFGA_URL) return void (process.env.OPENFGA_URL = process.env.TEST_OPENFGA_URL);
  const port = await freePort();
  let started: ChildProcess;
  if (has("openfga", "version"))
    started = spawn("openfga", ["run", "--http-addr", `127.0.0.1:${port}`, "--grpc-addr", `127.0.0.1:${await freePort()}`, "--playground-enabled=false", "--metrics-enabled=false"], { stdio: "ignore" });
  else if (has("docker", "info")) {
    const image = /FROM (openfga\/openfga:\S+)/.exec(readFileSync(new URL("../openfga/Dockerfile", import.meta.url), "utf8"))![1]!;
    started = spawn("docker", ["run", "--rm", "--init", "-p", `127.0.0.1:${port}:8080`, image, "run", "--playground-enabled=false"], { stdio: "ignore" });
  } else throw new Error("The tests need OpenFGA: install `openfga`, or start Docker");

  process.env.OPENFGA_URL = `http://127.0.0.1:${port}/`;
  for (let i = 0; ; i++) {
    if (await fetch(`${process.env.OPENFGA_URL}healthz`).then((response) => response.ok, () => false)) break;
    if (i > 600 || started.exitCode !== null) throw new Error("OpenFGA didn't start");
    await new Promise((resolve) => setTimeout(resolve, 100));
  }
  return () => void started.kill("SIGTERM");
}
