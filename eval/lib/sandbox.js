// Runs model-written JavaScript against test cases without trusting it.
//
// The code runs in a separate Node process started with the permission model
// (no file writes, no child processes, no workers, no native add-ons; reading
// is limited to the runner script), inside an empty VM context with no
// `process`, `require` or `fetch`, under a time and memory limit. Network
// access is not blocked by Node 22's permission model itself; it is out of
// reach only because nothing network-capable exists inside the VM context.
import { spawn } from "node:child_process";
import { fileURLToPath } from "node:url";

const RUNNER = fileURLToPath(new URL("./sandbox-runner.mjs", import.meta.url));

// The permission model's switch lost its "experimental" prefix in newer Node
// versions, which then reject the old spelling.
export const PERMISSION_FLAG = process.allowedNodeEnvironmentFlags.has("--permission") ? "--permission" : "--experimental-permission";

export function runTests({ code, entry, tests }, { timeoutMs = 10000 } = {}) {
  return new Promise((resolve) => {
    const child = spawn(
      process.execPath,
      [
        PERMISSION_FLAG,
        `--allow-fs-read=${RUNNER}`,
        "--max-old-space-size=128",
        "--no-warnings",
        RUNNER,
      ],
      // An empty environment, except that Windows cannot start a process
      // without knowing where the system lives.
      { stdio: ["pipe", "pipe", "pipe"], env: process.platform === "win32" ? { SystemRoot: process.env.SystemRoot ?? "" } : {} },
    );
    let out = "";
    let err = "";
    const timer = setTimeout(() => child.kill("SIGKILL"), timeoutMs);
    child.stdout.on("data", (chunk) => (out += chunk));
    child.stderr.on("data", (chunk) => (err += chunk));
    child.on("close", (exitCode, signal) => {
      clearTimeout(timer);
      if (signal) return resolve({ error: "timed out" });
      try {
        resolve(JSON.parse(out));
      } catch {
        resolve({ error: `runner failed (exit ${exitCode}): ${err.slice(0, 300)}` });
      }
    });
    child.stdin.on("error", () => {});
    child.stdin.end(JSON.stringify({ code, entry, tests }));
  });
}
