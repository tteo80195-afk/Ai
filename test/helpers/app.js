// Starts the real server on a free port with its data in a fresh folder.
import { mkdtemp } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { createServer } from "../../server.js";

export async function startApp(t, env, options = {}) {
  const dataDir = await mkdtemp(path.join(os.tmpdir(), "trijule-test-"));
  const server = createServer({ env: { DATA_DIR: dataDir, ...env }, wrongPasswordDelayMs: 0, random: () => 0.999, ...options });
  await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
  t.after(() => new Promise((resolve) => server.close(resolve)));
  const url = `http://127.0.0.1:${server.address().port}`;
  return Object.assign(url, { dataDir });
}

export async function readEvents(response) {
  return (await response.text())
    .split("\n\n")
    .filter((block) => block.startsWith("event: "))
    .map((block) => {
      const [first, second] = block.split("\n");
      return { name: first.slice(7), data: JSON.parse(second.slice(6)) };
    });
}

export function post(url, body, headers = {}) {
  return fetch(`${url}/api/chat`, {
    method: "POST",
    headers: { "Content-Type": "application/json", ...headers },
    body: typeof body === "string" ? body : JSON.stringify(body),
  });
}
