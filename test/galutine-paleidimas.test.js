// What the owner double-clicks: the two batch files, the text beside them and
// what the start does when something is missing.
import test from "node:test";
import assert from "node:assert/strict";
import { existsSync, readFileSync, readdirSync } from "node:fs";
import http from "node:http";
import { fileURLToPath } from "node:url";
import { findOllama, hasModel, prepare, pull } from "../src/local/start.js";

const ROOT = fileURLToPath(new URL("..", import.meta.url));

for (const [file, script] of [["PALEISTI.bat", "node src\\local\\start.js"], ["PATIKRINTI-VISKA.bat", "node src\\local\\selfcheck.js"]]) {
  test(`${file} is shaped the way cmd.exe needs`, () => {
    const bytes = readFileSync(`${ROOT}${file}`);
    assert.notEqual(bytes[0], 0xef, "no byte-order mark");
    const lines = bytes.toString("utf8").split("\r\n");
    assert.equal(lines.at(-1), "");
    assert.ok(lines.every((line) => !line.includes("\n") && !line.includes("\r")));
    assert.equal(lines[0], "@echo off");
    assert.ok(lines.indexOf("chcp 65001 >nul") < lines.findIndex((line) => /[^\x00-\x7f]/.test(line)));
    for (const needed of ['cd /d "%~dp0"', script, "call npm ci --omit=dev --no-audit --no-fund", "pause"]) assert.ok(lines.includes(needed), needed);
    assert.ok(existsSync(`${ROOT}${script.slice("node ".length).replace(/\\/g, "/")}`));
    const labels = new Set(lines.filter((line) => /^:\w+$/.test(line)).map((line) => line.slice(1)));
    for (const line of lines) {
      const target = /\bgoto (\w+)$/.exec(line)?.[1];
      if (target) assert.ok(labels.has(target), `goto ${target}`);
      if (line.startsWith("echo ")) assert.doesNotMatch(line, /[&|<>^%!]/, line);
    }
  });
}

test("there is nothing else to double-click by mistake", () => {
  assert.deepEqual(readdirSync(ROOT).filter((name) => /\.(bat|cmd)$/i.test(name)).sort(), ["PALEISTI.bat", "PATIKRINTI-VISKA.bat"]);
});

test("the text beside them has no programmers' words", () => {
  const text = readFileSync(`${ROOT}SKAITYK-MANE.txt`, "utf8");
  assert.doesNotMatch(text, /npm|server|serveri|terminal|komandin|repozitorij|localhost|JavaScript|\bAPI\b|branch| šak[aąoeų]/i);
  for (const link of ["https://nodejs.org", "https://ollama.com/download", "https://git-scm.com/download/win", "PALEISTI", "PATIKRINTI-VISKA", "PATIKROS-REZULTATAS"]) assert.ok(text.includes(link), link);
});

async function ollama(t, { models = [], lines = [] } = {}) {
  const asked = [];
  const state = { models };
  const server = http.createServer(async (req, res) => {
    asked.push(req.url);
    if (req.url === "/api/version") return res.end('{"version":"1"}');
    if (req.url === "/api/tags") return res.end(JSON.stringify({ models: state.models.map((name) => ({ name })) }));
    for await (const chunk of req) void chunk;
    for (const line of lines) res.write(`${JSON.stringify(line)}\n`);
    if (lines.at(-1)?.status === "success") state.models = ["qwen2.5-coder:7b"];
    res.end();
  });
  await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
  t.after(() => new Promise((resolve) => (server.closeAllConnections(), server.close(resolve))));
  return { asked, url: `http://127.0.0.1:${server.address().port}` };
}

const git = async () => ({ code: 0 });

test("the model is fetched once, and only if it is not there", async (t) => {
  const lines = [{ status: "pulling", total: 4.7e9, completed: 0 }, { status: "pulling", total: 4.7e9, completed: 4.7e9 }, { status: "success" }];
  const o = await ollama(t, { lines });
  const said = [];
  const report = await prepare({ env: { OLLAMA_URL: o.url }, say: (line) => said.push(line), open: () => assert.fail("nothing to open"), git, disk: async () => 3 });
  assert.deepEqual(report, { ollama: true, model: true, git: true });
  assert.match(said.join("\n"), /atsisiųsta 100 %/);
  assert.match(said.join("\n"), /laisva tik 3\.0 GB/);
  o.asked.length = 0;
  await prepare({ env: { OLLAMA_URL: o.url }, say: () => {}, git });
  assert.equal(o.asked.includes("/api/pull"), false);
});

test("a download that breaks off is not taken for a model", async (t) => {
  for (const lines of [[{ status: "pulling", total: 4.7e9, completed: 1e9 }], [{ error: "no space left on device" }]]) {
    const o = await ollama(t, { lines });
    await assert.rejects(pull(o.url, "qwen2.5-coder:7b", { say: () => {} }), /nutrūko|no space/);
    const said = [];
    const report = await prepare({ env: { OLLAMA_URL: o.url }, say: (line) => said.push(line), git, disk: async () => null });
    assert.equal(report.model, false);
    assert.match(said.join("\n"), /nepavyko/);
    assert.equal(await hasModel(o.url, "qwen2.5-coder:7b"), false);
  }
});

test("what is missing is named, with where to get it", async () => {
  const said = [];
  const opened = [];
  const report = await prepare({
    env: { OLLAMA_URL: "http://127.0.0.1:9" },
    say: (line) => said.push(line),
    open: (url) => opened.push(url),
    find: () => null,
    git: async () => ({ code: null, spawnError: "ENOENT" }),
  });
  assert.deepEqual(report, { ollama: false, model: false, git: false });
  assert.match(said.join("\n"), /Nerasta nemokama programa „Ollama“[\s\S]*https:\/\/ollama\.com\/download/);
  assert.match(said.join("\n"), /Skaičiuotuvas veikia ir be jos/);
  assert.match(said.join("\n"), /https:\/\/git-scm\.com\/download\/win/);
  assert.deepEqual(opened, ["https://ollama.com/download"]);
  assert.equal(findOllama({ PATH: "/a:/b" }, "linux", (file) => file === "/b/ollama"), "/b/ollama");
  assert.match(findOllama({ LOCALAPPDATA: "C:\\L" }, "win32", (file) => file.includes("Programs")), /Ollama.ollama\.exe$/);
});
