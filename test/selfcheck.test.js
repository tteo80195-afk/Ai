// The full check must be able to tell a working program from a broken one:
// each task is given a right answer and a wrong one by a stand-in model.
import test from "node:test";
import assert from "node:assert/strict";
import { existsSync } from "node:fs";
import { mkdtemp, readFile, rm } from "node:fs/promises";
import http from "node:http";
import os from "node:os";
import path from "node:path";
import { TASKS, hasNumber, runTask } from "../src/local/tasks.js";
import { scrubber, selfcheck, testSummary } from "../src/local/selfcheck.js";
import { browser, skip } from "./helpers/browser.js";
import { startApp } from "./helpers/app.js";

const PAGE = (body, script = "") => `<!doctype html>\n<html lang="lt"><head><meta charset="utf-8"><title>x</title></head><body>\n${body}\n<script>\n${script}\n</script>\n</body></html>\n`;
const sum = (ids, label, formula) => PAGE(`${ids.map((id) => `<input id="${id}" type="number">`).join("")}<button onclick="go()">${label}</button><p id="r"></p>`, `function go() { const v = (id) => Number(document.getElementById(id).value); document.getElementById("r").textContent = "Atsakymas: " + (${formula}); }`);
const counter = (step) => PAGE(`<h1 id="n">0</h1><button id="a">Pridėti</button><button id="z">Nunulinti</button>`, `let n = 0; a.onclick = () => { n += ${step}; document.getElementById("n").textContent = n; }; z.onclick = () => { n = 0; document.getElementById("n").textContent = n; };`);
const todo = (add) => PAGE(`<input id="t"><button id="a">Pridėti</button><ul id="l"></ul>`, `a.onclick = () => { ${add} };`);
const red = (colour) => PAGE(`<button onclick="document.body.style.background='${colour}'">Paraudonink</button>`);
const bakery = (contacts) => PAGE(`<h1>Kepykla „Rytas“</h1><ul><li>Duona 2 €</li><li>Bandelė 1 €</li><li>Pyragas 5 €</li></ul>${contacts}`);
const watch = (stop) => PAGE(`<p id="s">0.0 s</p><button id="go">Pradėti</button><button id="end">Sustabdyti</button>`, `let t, from; go.onclick = () => { from = Date.now(); t = setInterval(() => { s.textContent = ((Date.now() - from) / 1000).toFixed(1) + " s"; }, 100); }; end.onclick = () => { ${stop} };`);

// In the order of TASKS: [right, wrong].
const ANSWERS = [
  [counter(1), counter(2)],
  [todo(`const li = document.createElement("li"); li.textContent = t.value; l.append(li); t.value = "";`), todo(`l.textContent = t.value;`)],
  [sum(["a", "b"], "Sudėti", 'v("a") + v("b")'), sum(["a", "b"], "Sudėti", 'document.getElementById("a").value + document.getElementById("b").value')],
  [red("red"), red("blue")],
  [sum(["c"], "Keisti", 'v("c") * 9 / 5 + 32'), sum(["c"], "Keisti", 'v("c") * 9 / 5')],
  [sum(["s", "z"], "Skaičiuoti", 'v("s") / v("z")'), sum(["s", "z"], "Skaičiuoti", 'v("s") * v("z")')],
  [bakery("<h2>Kontaktai</h2><p>Vilnius</p>"), bakery("")],
  [watch("clearInterval(t);"), watch("")],
];

test("a number is matched whole", () => {
  for (const text of ["15", "Atsakymas: 15.00 €", "15,0", "= 15."]) assert.ok(hasNumber(text, 15), text);
  for (const text of ["150", "0.15", "15,5", "215", "1,15"]) assert.equal(hasNumber(text, 15), false, text);
});

test("the report keeps no names or folders", () => {
  const scrub = scrubber({ folders: ["C:\\Users\\Jonas Petraitis\\Trijule"], names: ["Jonas Petraitis", "JONO-PC"] });
  const out = scrub("C:\\Users\\Jonas Petraitis\\Trijule\\data ir C:/Users/Jonas Petraitis/Trijule/x, jono-pc, D:\\Users\\kitas\\a");
  assert.doesNotMatch(out, /Jonas|jono|Petraitis|kitas/i);
  // as module errors write it, for a folder that is not under „Users“
  const elsewhere = scrubber({ folders: ["D:\\Jono Petraičio\\Trijulė"], names: [] });
  assert.equal(elsewhere("at file:///D:/Jono%20Petrai%C4%8Dio/Trijul%C4%97/server.js:1:2"), "at file:///<aplankas>/server.js:1:2");
});

test("the test run's summary is read", () => {
  const read = testSummary("ok 1 - a\nnot ok 2 - b\n# tests 2\n# pass 1\n# fail 1\n# skipped 0\n");
  assert.deepEqual([read.tests, read.pass, read.fail, read.skipped, read.failures], [2, 1, 1, 0, ["not ok 2 - b"]]);
});

test("each of the eight tasks passes a working program and fails a broken one", { skip, timeout: 240000 }, async (t) => {
  assert.equal(TASKS.length, ANSWERS.length);
  assert.ok(TASKS.length >= 8);
  let answer = "";
  const model = http.createServer(async (req, res) => {
    if (req.url === "/api/tags") return res.end(JSON.stringify({ models: [{ name: "qwen2.5-coder:7b" }] }));
    for await (const chunk of req) void chunk;
    res.write(`${JSON.stringify({ message: { content: `### index.html\n\`\`\`html\n${answer}\`\`\`` }, done: false })}\n`);
    res.end(`${JSON.stringify({ message: { content: "" }, done: true })}\n`);
  });
  await new Promise((resolve) => model.listen(0, "127.0.0.1", resolve));
  t.after(() => new Promise((resolve) => (model.closeAllConnections(), model.close(resolve))));
  const home = await mkdtemp(path.join(os.tmpdir(), "uzduotys-"));
  t.after(() => rm(home, { recursive: true, force: true, maxRetries: 5 }));
  const url = await startApp(t, { OLLAMA_URL: `http://127.0.0.1:${model.address().port}`, KURINIAI_DIR: home }, { galutine: true });
  const chrome = await browser(t);

  for (const [at, task] of TASKS.entries()) {
    answer = ANSWERS[at][0];
    const right = await runTask(url, task, chrome);
    assert.equal(right.ok, true, `${task.title}: ${right.why}`);
    answer = ANSWERS[at][1];
    const wrong = await runTask(url, task, chrome);
    assert.equal(wrong.ok, false, `${task.title}: the broken program passed`);
    assert.doesNotMatch(wrong.why, /nesukurta/, task.title);
  }
});

test("a part that fails does not stop the others, and each is in the file", async (t) => {
  const home = await mkdtemp(path.join(os.tmpdir(), "patikra-"));
  t.after(() => rm(home, { recursive: true, force: true }));
  const out = path.join(home, "r.txt");
  const outcomes = await selfcheck({
    env: {},
    out,
    say: () => {},
    parts: {
      tests: async () => "PRAĖJO",
      ollama: async () => {
        throw new Error("sprogo");
      },
      translator: async () => "IŠMATUOTA",
      create: async () => "IŠBANDYTA",
      checker: async () => "VEIKIA",
    },
  });
  assert.equal(outcomes.length, 5);
  assert.match(outcomes[1], /NEPAVYKO/);
  assert.match(outcomes[4], /VEIKIA/);
  assert.ok(existsSync(out));
  const text = await readFile(out, "utf8");
  assert.match(text, /sprogo[\s\S]*IŠMATUOTA[\s\S]*=== SUVESTINĖ ===/);
  assert.doesNotMatch(text.replace(/\r\n/g, ""), /\n/);
});
