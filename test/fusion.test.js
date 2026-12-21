import test from "node:test";
import assert from "node:assert/strict";
import { createProviders, runFusion } from "../src/fusion.js";
import { startFakeUpstream } from "./fake-upstream.js";

const QUESTION = [{ role: "user", content: "Kas yra Trijulė?" }];

async function fuse(upstream, modeId, { env = upstream.env, messages = QUESTION, ...rest } = {}) {
  const events = [];
  await runFusion({
    providers: createProviders(env),
    modeId,
    messages,
    emit: (name, data) => events.push({ name, ...data }),
    signal: new AbortController().signal,
    ...rest,
  });
  const text = (name, id) =>
    events
      .filter((e) => e.name === name && (id === undefined || e.id === id))
      .map((e) => e.text)
      .join("");
  return {
    events,
    answer: text("final_delta"),
    draft: (id) => text("advisor_delta", id),
    find: (name) => events.find((e) => e.name === name),
  };
}

// The text the lead model was sent as the latest user message.
function lastUserText(request) {
  const list = request.body.messages ?? request.body.input;
  return list.at(-1).content;
}

test("chat mode: ChatGPT leads and reads both advisors' drafts", async (t) => {
  const upstream = await startFakeUpstream();
  t.after(upstream.close);
  const run = await fuse(upstream, "chat");

  assert.deepEqual(run.find("plan"), {
    name: "plan",
    mode: "chat",
    lead: "chatgpt",
    advisors: ["claude", "grok"],
  });
  assert.equal(run.draft("claude"), "Atsakymas iš anthropic.");
  assert.equal(run.draft("grok"), "Atsakymas iš xai.");
  assert.equal(run.answer, "Atsakymas iš openai.");
  assert.deepEqual(run.find("done"), { name: "done", lead: "chatgpt", truncated: false });

  assert.equal(upstream.requests.openai.length, 1);
  const leadInput = lastUserText(upstream.requests.openai[0]);
  assert.match(leadInput, /^Kas yra Trijulė\?/);
  assert.match(leadInput, /<draft model="Claude">\nAtsakymas iš anthropic\.\n<\/draft>/);
  assert.match(leadInput, /<draft model="Grok">\nAtsakymas iš xai\.\n<\/draft>/);

  // Advisors see the plain question and no search tools.
  assert.equal(lastUserText(upstream.requests.anthropic[0]), "Kas yra Trijulė?");
  assert.equal(upstream.requests.anthropic[0].body.tools, undefined);
  assert.equal(upstream.requests.xai[0].body.tools, undefined);
  assert.equal(upstream.requests.openai[0].body.store, false);
});

test("code mode: Claude leads at high effort with refusal fallback enabled", async (t) => {
  const upstream = await startFakeUpstream();
  t.after(upstream.close);
  const run = await fuse(upstream, "code");

  assert.equal(run.find("plan").lead, "claude");
  assert.equal(run.answer, "Atsakymas iš anthropic.");
  const { body, headers } = upstream.requests.anthropic[0];
  assert.equal(body.model, "claude-opus-5-5");
  assert.deepEqual(body.output_config, { effort: "high" });
  assert.deepEqual(body.thinking, { type: "adaptive" });
  assert.equal(body.fallbacks, "default");
  assert.match(headers["anthropic-beta"], /server-side-fallback-2026-07-01/);
  assert.match(lastUserText(upstream.requests.anthropic[0]), /<draft model="ChatGPT">/);
});

test("live mode: Grok leads and every model searches", async (t) => {
  const upstream = await startFakeUpstream();
  t.after(upstream.close);
  const run = await fuse(upstream, "live");

  assert.equal(run.find("plan").lead, "grok");
  assert.deepEqual(upstream.requests.xai[0].body.tools, [
    { type: "web_search" },
    { type: "x_search" },
  ]);
  assert.deepEqual(upstream.requests.openai[0].body.tools, [{ type: "web_search" }]);
  assert.deepEqual(upstream.requests.anthropic[0].body.tools, [
    { type: "web_search_20260318", name: "web_search", max_uses: 5 },
  ]);
  assert.match(upstream.requests.xai[0].body.instructions, /Today's date is \d{4}-\d{2}-\d{2}/);
});

test("earlier turns are sent to every model", async (t) => {
  const upstream = await startFakeUpstream();
  t.after(upstream.close);
  const messages = [
    { role: "user", content: "Labas" },
    { role: "assistant", content: "Sveiki!" },
    { role: "user", content: "Kaip sekasi?" },
  ];
  await fuse(upstream, "chat", { messages });
  assert.deepEqual(
    upstream.requests.anthropic[0].body.messages.map((m) => m.role),
    ["user", "assistant", "user"],
  );
  assert.deepEqual(upstream.requests.xai[0].body.input.slice(0, 2), messages.slice(0, 2));
});

test("a failing advisor does not stop the answer", async (t) => {
  const upstream = await startFakeUpstream({ xai: { status: 400 } });
  t.after(upstream.close);
  const run = await fuse(upstream, "chat");

  const failed = run.events.find((e) => e.name === "advisor" && e.state === "error");
  assert.equal(failed.id, "grok");
  assert.equal(run.answer, "Atsakymas iš openai.");
  const leadInput = lastUserText(upstream.requests.openai[0]);
  assert.match(leadInput, /<draft model="Claude">/);
  assert.doesNotMatch(leadInput, /<draft model="Grok">/);
});

test("a slow advisor is dropped after the time limit", async (t) => {
  const upstream = await startFakeUpstream({ anthropic: { delayMs: 1500 } });
  t.after(upstream.close);
  const run = await fuse(upstream, "chat", { advisorTimeoutMs: 200 });

  const failed = run.events.find((e) => e.name === "advisor" && e.state === "error");
  assert.equal(failed.id, "claude");
  assert.equal(failed.error, "neatsakė per skirtą laiką");
  assert.equal(run.answer, "Atsakymas iš openai.");
});

test("when the lead fails, the next model takes over", async (t) => {
  const upstream = await startFakeUpstream({ openai: { status: 400 } });
  t.after(upstream.close);
  const run = await fuse(upstream, "chat");

  assert.equal(run.find("lead_failed").id, "chatgpt");
  assert.equal(run.find("lead").id, "claude");
  assert.deepEqual(run.find("done"), { name: "done", lead: "claude", truncated: false });
  // Claude answered twice: once as advisor, once as the new lead, and the
  // second time it read Grok's draft but not its own.
  assert.equal(upstream.requests.anthropic.length, 2);
  const leadInput = lastUserText(upstream.requests.anthropic[1]);
  assert.match(leadInput, /<draft model="Grok">/);
  assert.doesNotMatch(leadInput, /<draft model="Claude">/);
});

test("a wrong API key is reported in plain words", async (t) => {
  const upstream = await startFakeUpstream({ xai: { status: 401 } });
  t.after(upstream.close);
  const run = await fuse(upstream, "chat");
  const failed = run.events.find((e) => e.name === "advisor" && e.state === "error");
  assert.equal(failed.error, "neteisingas API raktas (XAI_API_KEY)");
});

test("a Claude refusal before any text hands over to the next model", async (t) => {
  const upstream = await startFakeUpstream({ anthropic: { stopReason: "refusal", text: "" } });
  t.after(upstream.close);
  const run = await fuse(upstream, "code");
  assert.equal(run.find("lead_failed").id, "claude");
  assert.equal(run.find("done").lead, "chatgpt");
});

test("a failure in the middle of the answer is reported, not retried", async (t) => {
  const upstream = await startFakeUpstream({ anthropic: { stopReason: "refusal" } });
  t.after(upstream.close);
  const run = await fuse(upstream, "code");
  assert.equal(run.answer, "Atsakymas iš anthropic.");
  assert.match(run.find("error").message, /^Atsakymas nutrūko/);
  assert.equal(run.find("done"), undefined);
});

test("an answer cut off at the length limit is flagged", async (t) => {
  const upstream = await startFakeUpstream({ anthropic: { stopReason: "max_tokens" } });
  t.after(upstream.close);
  const run = await fuse(upstream, "code");
  assert.equal(run.find("done").truncated, true);
});

test("with one key the model answers alone", async (t) => {
  const upstream = await startFakeUpstream();
  t.after(upstream.close);
  const { ANTHROPIC_API_KEY, ANTHROPIC_BASE_URL } = upstream.env;
  const run = await fuse(upstream, "chat", { env: { ANTHROPIC_API_KEY, ANTHROPIC_BASE_URL } });

  assert.deepEqual(run.find("plan"), { name: "plan", mode: "chat", lead: "claude", advisors: [] });
  assert.equal(run.answer, "Atsakymas iš anthropic.");
  assert.equal(lastUserText(upstream.requests.anthropic[0]), "Kas yra Trijulė?");
  assert.doesNotMatch(upstream.requests.anthropic[0].body.system, /advisor_drafts/);
  assert.equal(upstream.requests.openai.length + upstream.requests.xai.length, 0);
});

test("with no keys the user is told what to do", async (t) => {
  const upstream = await startFakeUpstream();
  t.after(upstream.close);
  const run = await fuse(upstream, "chat", { env: {} });
  assert.match(run.find("error").message, /API raktą/);
});
