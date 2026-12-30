// The measurement the owner runs with a real Ollama must count right: here the
// model is a stand-in that says what it is told to.
import test from "node:test";
import assert from "node:assert/strict";
import { execFile } from "node:child_process";
import { mkdtempSync, readFileSync, readdirSync, rmSync } from "node:fs";
import http from "node:http";
import { tmpdir } from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { measure, numberShown, readQuestions, refusedEvenIfRight, summary, wrongOnes } from "../eval/vertejas.js";
import { answerQuestion, cleanQuestion } from "../src/calc/answer.js";
import { isCalculation } from "../src/calc/index.js";
import { createEngine } from "../src/calc/sources.js";
import { mayAskModel, worthTranslating } from "../src/calc/translate.js";
import { createLocal } from "../src/providers/local.js";
import { startModel } from "./helpers/local-model.js";

const ROOT = fileURLToPath(new URL("..", import.meta.url));
const SK = createEngine();
const QUESTIONS = readQuestions();
const asked = (request) => request.messages.at(-1).content.replace(/^Klausimas: /, "");
const byText = (text) => QUESTIONS.find((q) => q.klausimas === text);

test("the set is fifty questions, a dozen of them without an answer, none used before", () => {
  assert.equal(QUESTIONS.length, 50);
  assert.equal(QUESTIONS.filter((q) => q.atsakymas === null).length, 12);
  assert.equal(new Set(QUESTIONS.map((q) => q.klausimas)).size, 50);
  const used = readFileSync(`${ROOT}test/translate.test.js`, "utf8");
  for (const { klausimas } of QUESTIONS) assert.ok(!used.includes(klausimas), klausimas);
});

// A question the calculator handles itself would measure nothing about the model.
test("every question reaches the model, as it would in the chat", () => {
  for (const { klausimas } of QUESTIONS) {
    const calculation = isCalculation(klausimas);
    assert.ok(calculation || worthTranslating(klausimas, { calculation: false }), klausimas);
    assert.ok(mayAskModel(klausimas, answerQuestion(SK, cleanQuestion(klausimas)), calculation), klausimas);
  }
});

test("each known answer agrees with the line written for it", () => {
  for (const { klausimas, atsakymas, eilute } of QUESTIONS.filter((q) => q.atsakymas !== null)) {
    const result = answerQuestion(SK, eilute);
    assert.ok(result.understood, eilute);
    assert.ok(Math.abs(numberShown(result.summary) - atsakymas) < 1e-3, `${klausimas}: ${eilute} → ${result.summary.split("\n")[0]}`);
  }
});

test("the number at the head of an answer is read whatever its shape", () => {
  for (const [line, value] of [["30 / 120", 0.25], ["170 / 3", 170 / 3], ["5 - 9", -4], ["1200 + 5%", 1260], ["2 kauliukai suma 12", 2.7778], ["su 5 kortom bent 2 tūzai", 4.1684]]) {
    assert.ok(Math.abs(numberShown(answerQuestion(SK, line).summary) - value) < 1e-6, line);
  }
  assert.equal(numberShown("Vienodai"), null);
});

async function counted(t, reply, options) {
  const model = await startModel(t, reply);
  return { model, rows: await measure(createLocal({ OLLAMA_URL: model.url }), QUESTIONS, options) };
}
const tally = (rows) => Object.fromEntries(["right", "wrong", "refused", "rejected", "silent", "calculator", "unasked"].map((o) => [o, rows.filter((r) => r.outcome === o).length]));

test("a model that writes every line right is counted so", async (t) => {
  const { rows } = await counted(t, (request) => byText(asked(request)).eilute ?? "NEŽINAU");
  const lost = refusedEvenIfRight(QUESTIONS);
  assert.deepEqual(tally(rows), { right: 38 - lost.length, wrong: 0, refused: 12, rejected: lost.length, silent: 0, calculator: 0, unasked: 0 });
  assert.match(summary(rows), new RegExp(`Pasielgė teisingai[^\\n]*: ${50 - lost.length} iš 50\\.`));
  assert.equal(wrongOnes(rows), "Neteisingų nėra.");
});

test("wrong, refused, rejected and silent are each counted as what they are", async (t) => {
  const [first, second, third, fourth, fifth] = QUESTIONS;
  const trap = QUESTIONS.find((q) => q.atsakymas === null);
  // Lines that keep the numbers of the question but ask for something else.
  assert.equal(first.klausimas.includes("24 bandeles"), true);
  const scripted = new Map([
    [first.klausimas, "24 * 4"], // computed, not what was asked
    [second.klausimas, second.eilute],
    [third.klausimas, "35 - 8"], // a changed number
    [fourth.klausimas, "NEŽINAU"],
    [fifth.klausimas, null], // never replies
    [trap.klausimas, "50 + 10%"], // a number where there should be none
  ]);
  const { rows } = await counted(t, (request) => (scripted.has(asked(request)) ? scripted.get(asked(request)) : "NEŽINAU"), { timeoutMs: 400 });
  assert.deepEqual(rows.slice(0, 5).map((r) => r.outcome), ["wrong", "right", "rejected", "refused", "silent"]);
  assert.deepEqual(tally(rows), { right: 1, wrong: 2, refused: 45, rejected: 1, silent: 1, calculator: 0, unasked: 0 });
  const table = summary(rows).split("\n");
  assert.deepEqual(table[1].trim().split(/\s+/).slice(-6), ["1", "1", "34", "1", "1", "38"]);
  assert.deepEqual(table[2].trim().split(/\s+/).slice(-6), ["–", "1", "11", "0", "0", "12"]);
  assert.match(summary(rows), /Pasielgė teisingai[^\n]*: 12 iš 50\./);
  assert.match(summary(rows), /Parodė neteisingą skaičių: 2 iš 50\./);
  const wrong = wrongOnes(rows);
  assert.ok(wrong.includes(first.klausimas) && wrong.includes("modelio eilutė: 24 * 4") && wrong.includes("parodyta: 96   teisinga: 6"), wrong);
  assert.ok(wrong.includes(trap.klausimas) && wrong.includes("teisinga: jokio skaičiaus"), wrong);
});

// ---------- the command itself ----------

function run(t, env) {
  const folder = mkdtempSync(path.join(tmpdir(), "matavimas-"));
  t.after(() => rmSync(folder, { recursive: true, force: true }));
  return new Promise((resolve) => {
    execFile(process.execPath, ["eval/vertejas.js"], { cwd: ROOT, env: { ...process.env, OLLAMA_MODEL: "", ...env, MATAVIMO_KATALOGAS: folder }, timeout: 120000 }, (err, stdout, stderr) => {
      const files = readdirSync(folder);
      resolve({ code: err?.code ?? 0, stdout, stderr, files, report: files.length ? readFileSync(path.join(folder, files[0]), "utf8") : "" });
    });
  });
}

test("without Ollama the command says so and writes nothing", async (t) => {
  const done = await run(t, { OLLAMA_URL: "http://127.0.0.1:9" });
  assert.equal(done.code, 1);
  assert.match(done.stdout, /Ollama nepasiekiama adresu http:\/\/127\.0\.0\.1:9\.\nPaleiskite programą „Ollama“/);
  assert.equal(done.stderr, "");
  assert.deepEqual(done.files, []);
});

test("with Ollama but no model the command says so", async (t) => {
  const empty = http.createServer((req, res) => res.end(JSON.stringify({ models: [] })));
  await new Promise((resolve) => empty.listen(0, "127.0.0.1", resolve));
  t.after(() => new Promise((resolve) => (empty.closeAllConnections(), empty.close(resolve))));
  const done = await run(t, { OLLAMA_URL: `http://127.0.0.1:${empty.address().port}` });
  assert.equal(done.code, 1);
  assert.match(done.stdout, /nėra nė vieno atsisiųsto modelio/);
  assert.deepEqual(done.files, []);
});

test("the command measures and writes a file that can be sent on", async (t) => {
  const model = await startModel(t, (request) => (byText(asked(request)) ? (byText(asked(request)).eilute ?? "NEŽINAU") : "labas"));
  const done = await run(t, { OLLAMA_URL: model.url });
  assert.equal(done.code, 0, done.stderr);
  assert.equal(done.files.length, 1);
  assert.match(done.files[0], /^vertejo-matavimas-\d{4}-\d\d-\d\d_\d{4}\.txt$/);
  assert.match(done.report, /Modelis: vietinis:latest/);
  assert.match(done.report, /50\. atsisakė/);
  assert.doesNotMatch(done.report, /NEBAIGTA/);
  assert.match(done.stdout, /Viskas įrašyta į failą:/);
  // one to load the model, then one for each question
  assert.equal(model.requests.length, 51);
  // Nothing about the person or the computer's folders goes into the file.
  assert.ok(!done.report.includes(ROOT));
});

test("matuoti-verteja.bat is shaped the way cmd.exe needs", () => {
  const bytes = readFileSync(`${ROOT}kita/matuoti-verteja.bat`);
  assert.notEqual(bytes[0], 0xef);
  const lines = bytes.toString("utf8").split("\r\n");
  assert.equal(lines.at(-1), "");
  assert.ok(lines.every((line) => !line.includes("\n")), "every line must end with CRLF");
  assert.ok(lines.indexOf("chcp 65001 >nul") < lines.findIndex((line) => /[^\x00-\x7f]/.test(line)));
  assert.ok(lines.includes('cd /d "%~dp0.."') && lines.includes("node eval\\vertejas.js") && lines.includes("pause"));
  const labels = new Set(lines.filter((line) => /^:\w+$/.test(line)).map((line) => line.slice(1)));
  for (const line of lines) {
    const target = /\bgoto (\w+)$/.exec(line)?.[1];
    if (target) assert.ok(labels.has(target), `goto ${target}`);
    if (line.startsWith("echo ")) assert.doesNotMatch(line, /[&|<>^%!]/);
  }
});
