// The version without internet: no cloud model is contacted, a model on this
// computer answers if there is one, and the game workshop works regardless.
import test from "node:test";
import assert from "node:assert/strict";
import http from "node:http";
import { createProviders, runPipeline } from "../src/pipeline.js";
import { loadPrices } from "../src/cost.js";
import { startFakeUpstream } from "./helpers/fake-upstream.js";
import { post, readEvents, startApp } from "./helpers/app.js";

// A stand-in for Ollama's local API: /api/tags and a streamed /api/chat.
async function startFakeOllama({ models = ["vietinis:latest"], reply = "Atsakymas iš vietinio modelio.", cut = false, chatStatus = 200 } = {}) {
  const requests = [];
  const server = http.createServer(async (req, res) => {
    if (req.url === "/api/tags") {
      res.writeHead(200, { "Content-Type": "application/json" });
      res.end(JSON.stringify({ models: models.map((name) => ({ name })) }));
      return;
    }
    const chunks = [];
    for await (const chunk of req) chunks.push(chunk);
    const body = JSON.parse(Buffer.concat(chunks).toString("utf8"));
    requests.push(body);
    if (chatStatus !== 200) {
      res.writeHead(chatStatus).end('{"error":"model not found"}');
      return;
    }
    res.writeHead(200, { "Content-Type": "application/x-ndjson" });
    const pieces = reply.match(/.{1,9}/gs) ?? [];
    for (const [index, piece] of pieces.entries()) {
      if (cut && index === 1) return res.write("", () => res.destroy());
      res.write(JSON.stringify({ model: body.model, message: { role: "assistant", content: piece }, done: false }) + "\n");
    }
    res.end(JSON.stringify({ model: body.model, message: { role: "assistant", content: "" }, done: true, done_reason: "stop", prompt_eval_count: 40, eval_count: 12 }) + "\n");
  });
  await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
  return {
    requests,
    url: `http://127.0.0.1:${server.address().port}`,
    close: () => new Promise((resolve) => (server.closeAllConnections(), server.close(resolve))),
  };
}

async function run(t, ollama, { modeId = "chat", depth = "fast", messages = [{ role: "user", content: "Labas" }] } = {}) {
  const events = [];
  const result = await runPipeline({
    providers: createProviders({ OLLAMA_URL: ollama.url, OPENAI_API_KEY: "must-not-be-used" }, { offline: true }),
    prices: loadPrices(),
    modeId,
    depth,
    messages,
    allowSearch: false,
    emit: (name, data) => events.push({ name, ...data }),
    signal: new AbortController().signal,
  });
  return { events, result, answer: events.filter((e) => e.name === "final_delta").map((e) => e.text).join(""), find: (name, where = () => true) => events.find((e) => e.name === name && where(e)) };
}

test("offline: the local model answers alone, at no cost", async (t) => {
  const ollama = await startFakeOllama();
  t.after(ollama.close);
  const r = await run(t, ollama);
  assert.deepEqual(r.find("plan"), { name: "plan", mode: "chat", lead: "local", members: [], depth: "fast" });
  assert.equal(r.answer, "Atsakymas iš vietinio modelio.");
  assert.deepEqual(r.find("done"), { name: "done", lead: "local", depth: "fast", truncated: false });
  const [call] = r.result.calls;
  assert.deepEqual([call.id, call.model, call.usd, call.usage.inputTokens, call.usage.outputTokens], ["local", "vietinis:latest", 0, 40, 12]);
  // The request: the first installed model, the system prompt, the question.
  const [request] = ollama.requests;
  assert.deepEqual([request.model, request.stream, request.messages.map((m) => m.role)], ["vietinis:latest", true, ["system", "user"]]);
  assert.match(request.messages[1].content, /^Labas\n\n\n=== Trijulė step ===/);
});

test("offline: pictures are named as left out and a PDF arrives as its text", async (t) => {
  const ollama = await startFakeOllama();
  t.after(ollama.close);
  await run(t, ollama, {
    messages: [
      {
        role: "user",
        content: [
          { type: "image", mediaType: "image/png", data: "AAAA", attachment: true },
          { type: "pdf", name: "a.pdf", data: "AAAA", text: "Sąskaitos suma 120 EUR", attachment: true },
          { type: "text", text: "Kokia suma?" },
        ],
      },
    ],
  });
  const sent = ollama.requests[0].messages[1].content;
  assert.match(sent, /^\[Nuotrauka praleista: vietinis modelis jos nemato\.\]\nSąskaitos suma 120 EUR\nKokia suma\?/);
  assert.doesNotMatch(JSON.stringify(ollama.requests[0]), /AAAA/);
});

test("offline: the deep path drafts and decides but has nothing to verify with", async (t) => {
  const ollama = await startFakeOllama({ reply: 'Atsakymas: 391\n<<<VERDIKTAS>>>\n{"confidence":"medium","reason":"Nepatikrinta kodu.","disagreements":[]}' });
  t.after(ollama.close);
  const r = await run(t, ollama, { depth: "deep", messages: [{ role: "user", content: "Kiek bus 17 * 23?" }] });
  assert.equal(ollama.requests.length, 2);
  assert.match(r.find("stage", (e) => e.stage === "verify").reason, /vietinis modelis negali vykdyti kodo/);
  assert.equal(r.answer, "Atsakymas: 391");
  assert.equal(r.find("verdict").confidence, "medium");
});

test("offline: a missing program, a missing model and a dropped stream are each explained", async (t) => {
  const none = await run(t, { url: "http://127.0.0.1:9" });
  assert.match(none.find("error").message, /vietinis modelis nepasiekiamas – ar paleista programa „Ollama“\?/);

  const empty = await startFakeOllama({ models: [] });
  t.after(empty.close);
  assert.match((await run(t, empty)).find("error").message, /nėra nė vieno atsisiųsto modelio/);

  const missing = await startFakeOllama({ chatStatus: 404 });
  t.after(missing.close);
  assert.match((await run(t, missing)).find("error").message, /modelis „vietinis:latest“ neatsisiųstas/);

  const dropped = await startFakeOllama({ cut: true });
  t.after(dropped.close);
  const r = await run(t, dropped);
  assert.match(r.find("error").message, /ryšys su vietiniu modeliu nutrūko/);
  assert.equal(r.find("done"), undefined);
});

test("offline server: keys are ignored, nothing reaches the cloud, the workshop works", async (t) => {
  const cloud = await startFakeUpstream();
  t.after(cloud.close);
  const ollama = await startFakeOllama({ models: ["pirmas", "antras"] });
  t.after(ollama.close);
  // Real-looking keys are present, and must not be used.
  const url = await startApp(t, { ...cloud.env, OLLAMA_URL: ollama.url, OLLAMA_MODEL: "antras" }, { offline: true });

  const config = await (await fetch(`${url}/api/config`)).json();
  assert.equal(config.offline, true);
  assert.deepEqual(config.providers, [{ id: "local", label: "Vietinis modelis", configured: true, model: "antras", deepModel: "antras", priced: true }]);
  // No search without internet, so the search mode is not offered.
  assert.deepEqual(config.modes.map((mode) => [mode.id, mode.lead]), [["chat", "local"], ["code", "local"], ["learn", "local"], ["texts", "local"]]);

  const events = await readEvents(await post(url, { mode: "code", messages: [{ role: "user", content: "Aš dirbu mokytoja. Kiek bus 17 * 23 ir kodėl?" }] }));
  assert.equal(events.filter((e) => e.name === "final_delta").map((e) => e.data.text).join(""), "Atsakymas iš vietinio modelio.");
  // "Auto" does not spend a slow local call on judging the question, and
  // nothing is learned into memory.
  assert.equal(events.find((e) => e.name === "route").data.depth, "fast");
  assert.equal(ollama.requests.length, 1);
  assert.equal(ollama.requests[0].model, "antras");
  assert.deepEqual([events.at(-1).name, events.at(-1).data.usd, events.at(-1).data.unpricedCalls], ["cost", 0, 0]);
  assert.equal(cloud.requests.openai.length + cloud.requests.anthropic.length + cloud.requests.xai.length, 0);

  const built = await (await fetch(`${url}/api/games/build`, { method: "POST", headers: { "Content-Type": "application/json" }, body: '{"type":"memory","options":{}}' })).json();
  assert.match(built.html, /^<!DOCTYPE html>/);
});

test("offline server with no local model: the page is told, and the workshop still builds", async (t) => {
  const url = await startApp(t, { OLLAMA_URL: "http://127.0.0.1:9" }, { offline: true });
  const config = await (await fetch(`${url}/api/config`)).json();
  assert.deepEqual([config.offline, config.providers[0].configured, config.modes[0].lead], [true, false, null]);
  const events = await readEvents(await post(url, { mode: "chat", messages: [{ role: "user", content: "Labas" }] }));
  assert.match(events.find((e) => e.name === "error").data.message, /ar paleista programa „Ollama“/);
  assert.equal((await fetch(`${url}/api/games`)).status, 200);
});
