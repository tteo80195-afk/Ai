// Runs one program and says how it ended. Arguments are passed as a list,
// never through a shell.
import { spawn } from "node:child_process";

const KEEP = 200000; // characters of output kept

export function run(command, args, { cwd, env, timeoutMs = 60000, signal } = {}) {
  return new Promise((resolve) => {
    let output = "";
    let timedOut = false;
    let child;
    const started = Date.now();
    const done = (more) => {
      clearTimeout(timer);
      signal?.removeEventListener("abort", stop);
      resolve({ code: null, timedOut, spawnError: null, output, seconds: (Date.now() - started) / 1000, ...more });
    };
    // The whole family: a test starts servers and browsers of its own.
    const stop = () => {
      if (!child?.pid) return;
      if (process.platform === "win32") spawn("taskkill", ["/pid", String(child.pid), "/t", "/f"], { stdio: "ignore" }).on("error", () => {});
      else
        try {
          process.kill(-child.pid, "SIGKILL");
        } catch {}
    };
    const timer = setTimeout(() => {
      timedOut = true;
      stop();
    }, timeoutMs);
    try {
      child = spawn(command, args, { cwd, env, stdio: ["ignore", "pipe", "pipe"], detached: process.platform !== "win32", windowsHide: true });
    } catch (err) {
      return done({ spawnError: err.code ?? err.message });
    }
    signal?.addEventListener("abort", stop, { once: true });
    for (const stream of [child.stdout, child.stderr]) {
      stream.setEncoding("utf8");
      stream.on("data", (piece) => {
        output += piece;
        if (output.length > KEEP * 2) output = output.slice(-KEEP);
      });
    }
    child.on("error", (err) => done({ spawnError: err.code ?? err.message }));
    // A grandchild may keep the pipes open after the program has ended.
    child.on("exit", (code) => {
      const finish = () => done({ code });
      const grace = setTimeout(() => {
        stop();
        finish();
      }, 3000);
      child.once("close", () => {
        clearTimeout(grace);
        finish();
      });
    });
  });
}
