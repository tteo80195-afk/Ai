// The calculator inside Trijulė: its page, and the chat without internet,
// where it answers calculations and a local model may only explain them.
import test from "node:test";
import assert from "node:assert/strict";
import http from "node:http";
import { createHash } from "node:crypto";
import { answerQuestion } from "../src/calc/answer.js";
import { isCalculation, keepsNumbers } from "../src/calc/index.js";
import { createEngine } from "../src/calc/sources.js";
import { startFakeUpstream } from "./helpers/fake-upstream.js";
import { post, readEvents, startApp } from "./helpers/app.js";

const SK = createEngine();
const TASK = "su 15 kortų kas rečiau full house 4+3 ar flush 8";
const HEADLINE = "**Rečiau – Flush 8: 1,9904\u00a0%** (Full house 4+3: 2,3215\u00a0%).";

// A stand-in for Ollama that replies with the given text.
async function startModel(t, reply) {
  const requests = [];
  const server = http.createServer(async (req, res) => {
    if (req.url === "/api/tags") return res.end(JSON.stringify({ models: [{ name: "vietinis:latest" }] }));
    const chunks = [];
    for await (const chunk of req) chunks.push(chunk);
    requests.push(JSON.parse(Buffer.concat(chunks).toString("utf8")));
    res.write(JSON.stringify({ message: { content: reply }, done: false }) + "\n");
    res.end(JSON.stringify({ message: { content: "" }, done: true }) + "\n");
  });
  await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
  t.after(() => new Promise((resolve) => (server.closeAllConnections(), server.close(resolve))));
  return { requests, url: `http://127.0.0.1:${server.address().port}` };
}

async function ask(url, content, mode = "chat") {
  const events = await readEvents(await post(url, { mode, messages: [{ role: "user", content }] }));
  return { events, text: events.filter((e) => e.name === "final_delta").map((e) => e.data.text).join("") };
}

test("the rarer combination is named, with both exact chances", () => {
  const result = answerQuestion(SK, TASK);
  assert.equal(result.understood, true);
  assert.ok(result.text.startsWith(HEADLINE), result.text);
  assert.match(result.text, /Supratau taip: 15 kortų iš 52 kortų kaladės; full house 4\+3; flush 8\./);
  assert.match(answerQuestion(SK, "su 15 kortų kas dažniau full house 4+3 ar flush 8").text, /^\*\*Dažniau – Full house 4\+3/);
  assert.match(answerQuestion(SK, "9 kortos, tiksliai 2 tūzai").text, /^\*\*Tiksliai 2 tūzai: 12,008/);
});

test("what is not understood is said so, never guessed", () => {
  for (const [question, reason] of [
    ["kokia tikimybė negauti nei vieno tūzo su 15 kortų", /Neiginio \(„negauti“\)/],
    ["su 15 kortų flush 8 be tūzų", /Neiginio \(„be“\)/],
    ["5 kauliukai suma ne 17", /Neiginio/],
    ["jei turiu 2 tūzus, kokia tikimybė flush 5 su 7 kortom", /Sąlyginės tikimybės/],
    ["kiek kortų reikia kad flush 8 tikimybė būtų 50%", /Atvirkštinio klausimo/],
    ["kokia tikimybė gauti flush", /kiek kortų rankoje/],
    ["metant kauliuką 3 kartus kokia tikimybė gauti 6", /nesupratau/i],
    ["Jonas turi 5 obuolius ir suvalgė 2. Kiek liko?", /neatpažino/],
    ["Iš 40 mokinių 3 komandos, kiek kombinacijų po 5?", /„/],
    ["10 monetų, 7 ar daugiau herbų", /ar daugiau/],
    ["2 kauliukai, kokia tikimybė kad suma iki 10", /„nuo“ ir „iki“/],
    ["su 15 kortų iki 2 tūzų", /„nuo“ ir „iki“/],
    ["3 kauliukai visi šešetai", /„visi“/],
    ["3 kauliukai, tik vienas šešetas", /„tik“/],
    ["kokia tikimybė su 15 kortų surinkti flush 8 iš eilės", /straight flush/],
  ]) {
    assert.ok(isCalculation(question), question);
    const result = answerQuestion(SK, question);
    assert.equal(result.understood, false, `${question}: ${result.text}`);
    assert.match(result.reason, reason, question);
  }
});

test("calculations are told apart from other questions", () => {
  for (const question of [TASK, "Kiek bus 17 * 23?", "1000!", "15% nuo 200", "3 kauliukai, suma bent 15", "kėliniai žodžio ANANASAS", "išspręsk x^2 = 16"]) {
    assert.ok(isCalculation(question), question);
  }
  for (const question of [
    "Labas",
    "Kada buvo Žalgirio mūšis?",
    "Kiek kainuoja banko kortelė?",
    "Susitikimas 2026-12-28, ką pasiimti?",
    "Parašyk laišką, kad skola 200 eurų ir 21% PVM",
    "Parašyk Python funkciją, kuri suskaičiuoja 5!",
    "Kiek kainuoja iPhone 15 Pro 256 GB?",
  ]) {
    assert.ok(!isCalculation(question), question);
  }
});

test("an explanation may not state a number of its own", () => {
  // The model is shown, and checked against, the answer without its steps.
  const source = answerQuestion(SK, TASK).summary;
  assert.ok(keepsNumbers("Flush 8 pasitaiko rečiau: 1,9904 % prieš 2,3215 %, nes reikia 8 vienos rūšies kortų iš 15.", source));
  assert.ok(keepsNumbers("1. Imama 15 kortų.\n2. Reikia 8 vienos rūšies.", source));
  for (const wrong of ["Maždaug 2 % atvejų.", "Tikimybė yra 1,99 %.", "Reikia 7 kortų.", "Flush 8: 8 %."]) {
    assert.ok(!keepsNumbers(wrong, source), wrong);
  }
});

test("offline chat without a model answers from the calculator alone", async (t) => {
  const url = await startApp(t, { OLLAMA_URL: "http://127.0.0.1:9" }, { offline: true });
  const { events, text } = await ask(url, TASK);
  assert.ok(text.startsWith(HEADLINE), text);
  assert.deepEqual(events.map((e) => e.name), ["plan", "final_delta", "calc", "done"]);
  assert.equal(events[0].data.lead, "calc");
});

test("offline chat: the model explains after the result and changes nothing", async (t) => {
  const model = await startModel(t, "Flush 8 retesnis: 1,9904 % prieš 2,3215 %.");
  const url = await startApp(t, { OLLAMA_URL: model.url }, { offline: true });
  const { events, text } = await ask(url, TASK, "code");
  assert.ok(text.startsWith(HEADLINE), text);
  assert.match(text, /Vietinio modelio paaiškinimas.*\n\nFlush 8 retesnis: 1,9904 % prieš 2,3215 %\.$/s);
  assert.equal(model.requests.length, 1);
  assert.match(model.requests[0].messages[1].content, /Skaičiuotuvo rezultatas:\n\*\*Rečiau – Flush 8/);
  assert.equal(events.at(-1).name, "cost");
  assert.equal(events.at(-1).data.usd, 0);
});

test("offline chat: the steps are the calculator's, whatever the model writes", async (t) => {
  const alone = answerQuestion(SK, TASK).text;
  // Every number here is in the answer, so only the arithmetic gives it away.
  const model = await startModel(t, "Flush 8 retesnis: 15 − 8 ir 1,9904 %.");
  const url = await startApp(t, { OLLAMA_URL: model.url }, { offline: true });
  const { text } = await ask(url, TASK);
  assert.ok(text.startsWith(`${alone}\n\n---\n\n`), text);
  assert.ok(!text.includes("retesnis: 15"), text);
  assert.match(text, /paaiškinimas neparodytas: jame buvo savas skaičiavimas/);
  assert.doesNotMatch(model.requests[0].messages[1].content, /Kaip skaičiavau/);
});

test("offline chat: an explanation with other numbers is not shown", async (t) => {
  const model = await startModel(t, "Full house retesnis, jo tikimybė apie 1,5 %.");
  const url = await startApp(t, { OLLAMA_URL: model.url }, { offline: true });
  const { text } = await ask(url, TASK);
  assert.ok(text.startsWith(HEADLINE), text);
  assert.doesNotMatch(text, /1,5 %|Full house retesnis/);
  assert.match(text, /paaiškinimas neparodytas/);
});

test("offline chat: numbers that could be read two ways are asked about, not sent to the model", async (t) => {
  const model = await startModel(t, "Atsakymas yra 7.");
  const url = await startApp(t, { OLLAMA_URL: model.url }, { offline: true });
  const { text } = await ask(url, "dbd 48 180");
  assert.match(text, /„dbd 48 ir 180“/);
  assert.equal(model.requests.length, 0);
});

test("offline chat: a calculation not understood never reaches the model", async (t) => {
  const model = await startModel(t, "Atsakymas yra 7.");
  const url = await startApp(t, { OLLAMA_URL: model.url }, { offline: true });
  const { text } = await ask(url, "kokia tikimybė negauti nei vieno tūzo su 15 kortų");
  assert.match(text, /nesupratau, todėl neskaičiuoju/);
  assert.equal(model.requests.length, 0);
  // Anything else still goes to the model.
  assert.equal((await ask(url, "Labas")).text, "Atsakymas yra 7.");
  assert.equal(model.requests.length, 1);
});

test("with internet the chat is as before", async (t) => {
  const upstream = await startFakeUpstream();
  t.after(upstream.close);
  const url = await startApp(t, upstream.env);
  const { events } = await ask(url, TASK);
  assert.notEqual(events.find((e) => e.name === "plan").data.lead, "calc");
});

test("the calculator page: its own scripts only, and no connections", async (t) => {
  const url = await startApp(t, {}, { offline: true });
  for (const path of ["/skaiciuotuvas.html", "/skaiciuotuvas"]) {
    const response = await fetch(url + path);
    assert.equal(response.status, 200);
    const policy = response.headers.get("content-security-policy");
    assert.match(policy, /^default-src 'none'; script-src 'sha256-/);
    assert.doesNotMatch(policy, /unsafe|connect-src|https?:/);
    const html = await response.text();
    const scripts = [...html.matchAll(/<script(?: [^>]*)?>([\s\S]*?)<\/script>/g)];
    assert.equal(scripts.length, 2);
    for (const [, body] of scripts) assert.ok(policy.includes(createHash("sha256").update(body).digest("base64")));
    assert.doesNotMatch(html, /<script[^>]*\bsrc=|<link[^>]*href="http/);
  }
});
