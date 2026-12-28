// Places where the code could be broken without any other test noticing, found
// by breaking it on purpose during the review.
import test from "node:test";
import assert from "node:assert/strict";
import { writeFile } from "node:fs/promises";
import path from "node:path";
import { answerQuestion } from "../src/calc/answer.js";
import { calculate, calculatorPage, calculatorPolicy, isCalculation } from "../src/calc/index.js";
import { createEngine } from "../src/calc/sources.js";
import { post, readEvents, startApp } from "./helpers/app.js";
import { startModel } from "./helpers/local-model.js";

const SK = createEngine();
const head = (question) => {
  const got = answerQuestion(SK, question);
  return got.understood ? got.text.split("\n")[0].replace(/\*\*/g, "").replace(/[\u00a0\u2009\u202f]/g, " ") : `refused: ${got.reason}`;
};
const NO_MODEL = { OLLAMA_URL: "http://127.0.0.1:9" };
const said = (events) => events.filter((event) => event.name === "final_delta").map((event) => event.data.text).join("");

// ---------- which message is answered, and by whom ----------

test("offline chat answers the last message of a conversation", async (t) => {
  const url = await startApp(t, NO_MODEL, { offline: true });
  const messages = [{ role: "user", content: "2+2" }, { role: "assistant", content: "4" }, { role: "user", content: "15% nuo 200" }];
  assert.match(said(await readEvents(await post(url, { mode: "chat", messages }))), /^\*\*30\*\*/);
});

test("offline chat gives a question with a file to the model, which can read the file", async (t) => {
  const model = await startModel(t, "Faile parašyta labas.");
  const url = await startApp(t, { OLLAMA_URL: model.url }, { offline: true });
  const file = await (await fetch(`${url}/api/files`, { method: "POST", headers: { "Content-Type": "application/octet-stream", "X-File-Name": "a.txt" }, body: "labas" })).json();
  const events = await readEvents(await post(url, { mode: "chat", messages: [{ role: "user", content: "kiek yra 2+2 šiame faile", attachments: [file.id] }] }));
  assert.equal(model.requests.length, 1);
  assert.equal(events.find((event) => event.name === "plan").data.lead, "local");
});

test("a spent budget does not stop the calculator, which costs nothing", async (t) => {
  const url = await startApp(t, { ...NO_MODEL, MONTHLY_BUDGET_USD: "1" }, { offline: true });
  const month = new Date().toISOString().slice(0, 7);
  await writeFile(path.join(url.dataDir, "ledger.json"), JSON.stringify({ months: { [month]: { usd: 2, requests: 1, unpricedCalls: 0 } } }));
  assert.equal((await post(url, { mode: "chat", messages: [{ role: "user", content: "Labas" }] })).status, 402);
  const response = await post(url, { mode: "chat", messages: [{ role: "user", content: "2+2" }] });
  assert.equal(response.status, 200);
  assert.match(said(await readEvents(response)), /^\*\*4\*\*/);
});

test("a model that fails to explain leaves the result standing", async (t) => {
  const http = await import("node:http");
  const broken = http.createServer((req, res) => (req.url === "/api/tags" ? res.end(JSON.stringify({ models: [{ name: "vietinis:latest" }] })) : res.writeHead(500).end("{}")));
  await new Promise((resolve) => broken.listen(0, "127.0.0.1", resolve));
  t.after(() => new Promise((resolve) => (broken.closeAllConnections(), broken.close(resolve))));
  const url = await startApp(t, { OLLAMA_URL: `http://127.0.0.1:${broken.address().port}` }, { offline: true });
  const events = await readEvents(await post(url, { mode: "chat", messages: [{ role: "user", content: "15% nuo 200" }] }));
  assert.match(said(events), /^\*\*30\*\*.*Paaiškinimo nėra/s);
  assert.equal(events.filter((event) => event.name === "error").length, 0);
  assert.ok(events.some((event) => event.name === "done"));
});

test("programming questions, long texts and worded sums go where they should", () => {
  assert.equal(isCalculation("Kaip SQL suskaičiuoti 15 % nuo 200?"), false);
  assert.equal(isCalculation(`Kiek yra 2+2? ${"žodis ".repeat(400)}`), false);
  assert.equal(isCalculation("5 plius 7"), true);
  assert.match(head("2 kauliukai suma 7, kodėl ne 12?"), /^refused/);
});

// ---------- refusals that rest on counting the numbers ----------

test("a number the calculator has no use for is not silently left out", () => {
  for (const question of [
    "3 kauliukai suma bent 10 daugiausia 12",
    "10 monetų bent 3 herbai ir 8",
    "15 % nuo 200 ir 50",
    "loterija 6 iš 48, 3 bilietai",
    "kauliukai suma 7",
    "su 15 kortų kas rečiau flush 8 ar su 20 kortų straight 10",
  ]) assert.match(head(question), /^refused/, question);
});

// ---------- numbers written as words ----------

test("a number written as a word means the same as in digits", () => {
  const words = {
    5: ["penkias", "penkiomis", "penkių"], 6: ["šešias", "šešiomis", "šešių"], 7: ["septynias", "septyniomis", "septynių"], 8: ["aštuonias", "aštuoniomis", "aštuonių"],
    9: ["devynias", "devyniomis", "devynių"], 10: ["dešimt"], 11: ["vienuolika"], 12: ["dvylika"], 13: ["trylika"], 14: ["keturiolika"], 15: ["penkiolika"],
    16: ["šešiolika"], 17: ["septyniolika"], 18: ["aštuoniolika"], 19: ["devyniolika"], 20: ["dvidešimt"], 30: ["trisdešimt"],
  };
  for (const [digits, forms] of Object.entries(words)) {
    const expected = head(`su ${digits} kortų flush 5`);
    for (const word of forms) assert.equal(head(`su ${word} kortų flush 5`), expected, word);
  }
});

// ---------- kinds of question that had no expected value ----------

test("each kind of question gives its own value", () => {
  for (const [question, first] of [
    ["5 kauliukai tiksliai 3 vienodi", "19,29 %"],
    ["3 kauliukai suma ne daugiau kaip 7", "16,204 %"],
    ["10 bandymų, tikimybė 30 %, kokia tikimybė sėkmės", "97,175 %"],
    ["10 bandymų, tikimybė 2,5 %, bent 1 sėkmė", "22,367 %"],
    ["200 eur pabrango 10 %", "220"],
    ["palūkanos 1000 eurų 5% 3 metai", "1 157,63"],
  ]) assert.equal(head(question), first, question);
  for (const [question, chance] of [
    ["su 15 kortų iš 54 kortų kaladės, 2 kaladės, flush 8", "9,0305 %"],
    ["su 7 kortom iš 36 kortų kaladės straight 5", "12,285 %"],
    ["su 40 kortų straight 5", "99,9999342 %"],
  ]) assert.ok(head(question).includes(chance), `${question}: ${head(question)}`);
});

// ---------- limits ----------

test("a calculation past its time is stopped then, not when it would have finished", async () => {
  const started = performance.now();
  const got = await calculate("su 60 kortų 4 kaladės 4 džokeriai 1 pora", { timeoutMs: 300 });
  assert.match(got.reason, /per ilgai/);
  assert.ok(performance.now() - started < 4000);
});

test("an answer too long for the chat says that it is cut", () => {
  assert.match(answerQuestion(SK, "1000!").text, /visus skaitmenis rodo skaičiuotuvo puslapis/);
});

test("the calculator page allows its own two scripts and one style, and nothing else", () => {
  const policy = calculatorPolicy(calculatorPage()).replace(/'sha256-[^']+'/g, "#");
  assert.equal(policy, "default-src 'none'; script-src # #; style-src #; img-src data:; worker-src blob:; base-uri 'none'; form-action 'none'; frame-ancestors 'none'");
});
