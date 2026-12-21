import test from "node:test";
import assert from "node:assert/strict";
import { createProviders, createVerdictSplitter, runPipeline, summariseCost } from "../src/pipeline.js";
import { loadPrices } from "../src/cost.js";
import { STEP_MARK, VERDICT_MARK } from "../src/modes.js";
import { lastUserText, startFakeUpstream } from "./helpers/fake-upstream.js";

const QUESTION = [{ role: "user", content: "Kas yra Trijulė?" }];
// A question the rules recognise as something that can be verified.
const SUM = [{ role: "user", content: "Kiek bus 17 * 23?" }];
const prices = loadPrices();

async function run(t, behaviour, modeId, { env, depth = "balanced", messages = QUESTION, ...rest } = {}) {
  const upstream = await startFakeUpstream(behaviour);
  t.after(upstream.close);
  const events = [];
  const result = await runPipeline({
    providers: createProviders(env ? env(upstream.env) : upstream.env),
    prices,
    modeId,
    depth,
    messages,
    emit: (name, data) => events.push({ name, ...data }),
    signal: new AbortController().signal,
    random: () => 0.999, // keeps the A/B/C labels in the mode's lead order
    ...rest,
  });
  const join = (name, id) =>
    events
      .filter((e) => e.name === name && (id === undefined || e.id === id))
      .map((e) => e.text)
      .join("");
  return {
    upstream,
    events,
    result,
    answer: join("final_delta"),
    draft: (id) => join("draft_delta", id),
    find: (name, where = () => true) => events.find((e) => e.name === name && where(e)),
    all: (name) => events.filter((e) => e.name === name),
  };
}

test("fast: the lead answers alone in one call", async (t) => {
  const r = await run(t, {}, "chat", { depth: "fast" });
  assert.deepEqual(r.find("plan"), { name: "plan", mode: "chat", lead: "chatgpt", members: [], depth: "fast" });
  assert.equal(r.answer, "Atsakymas iš openai.");
  assert.deepEqual(r.upstream.steps("openai"), ["solo"]);
  assert.equal(r.upstream.requests.anthropic.length + r.upstream.requests.xai.length, 0);
  assert.equal(r.upstream.requests.openai[0].body.reasoning.effort, "low");
  assert.equal(r.find("verdict"), undefined);
  assert.deepEqual(r.find("done"), { name: "done", lead: "chatgpt", depth: "fast", truncated: false });
});

test("balanced: two advisors draft, the lead fuses and gives a verdict", async (t) => {
  const r = await run(t, {}, "chat");
  assert.deepEqual(r.find("plan").members, ["claude", "grok"]);
  assert.equal(r.draft("claude"), "Juodraštis iš anthropic.");
  assert.equal(r.draft("grok"), "Juodraštis iš xai.");
  assert.deepEqual(r.upstream.steps("openai"), ["fuse"]);
  assert.deepEqual(r.upstream.steps("anthropic"), ["advise"]);
  // Everyday depths run on the everyday models.
  assert.deepEqual(
    [r.upstream.requests.openai[0].body.model, r.upstream.requests.anthropic[0].body.model, r.upstream.requests.xai[0].body.model],
    ["gpt-6.2-sol", "claude-sonnet-5-5", "grok-4.7"],
  );

  // The verdict is cut out of the visible answer, even though the marker
  // arrives split across stream chunks.
  assert.equal(r.answer, "Atsakymas iš openai.");
  assert.deepEqual(r.find("verdict"), {
    name: "verdict",
    confidence: "high",
    reason: "Atsakymai sutampa.",
    disagreements: [],
  });

  const leadInput = lastUserText(r.upstream.requests.openai[0].body);
  assert.match(leadInput, /^Kas yra Trijulė\?\n\n=== Trijulė step ===\nWrite the reply the user sees/);
  // Labels follow the shuffled order chatgpt=A, claude=B, grok=C.
  assert.match(leadInput, /<answer label="B">\nJuodraštis iš anthropic\.\n<\/answer>/);
  assert.match(leadInput, /<answer label="C">\nJuodraštis iš xai\.\n<\/answer>/);
  assert.doesNotMatch(leadInput, /ChatGPT|Claude|Grok/);
});

test("deep: independent answers, cross-review, verification, decision", async (t) => {
  const verdict = {
    confidence: "medium",
    reason: "Vienas teiginys patvirtintas skaičiavimu.",
    disagreements: [
      {
        topic: "Suma",
        positions: [
          { answer: "A", claim: "4" },
          { answer: "b", claim: "5" },
          { answer: "Z", claim: "nėra tokio" },
        ],
        resolution: "Teisus A.",
      },
    ],
  };
  const r = await run(
    t,
    { anthropic: (step) => (step === "decide" ? { text: `Galutinis.\n${VERDICT_MARK}\n\`\`\`json\n${JSON.stringify(verdict)}\n\`\`\`` } : null) },
    "code",
    { depth: "deep", messages: SUM },
  );

  // Claude leads code mode: it drafts, reviews, verifies and decides.
  assert.deepEqual(r.upstream.steps("anthropic"), ["draft", "critique", "verify", "decide"]);
  assert.deepEqual(r.upstream.steps("openai"), ["draft", "critique"]);
  assert.deepEqual(r.upstream.steps("xai"), ["draft", "critique"]);

  const requests = Object.fromEntries(r.upstream.requests.anthropic.map((q) => [q.step, q.body]));
  // Drafts are independent: nobody sees another model's answer.
  assert.doesNotMatch(lastUserText(requests.draft), /<answer/);
  // Each reviewer sees all three answers, its own marked. Labels: claude=A.
  const review = lastUserText(requests.critique);
  assert.match(review, /<answer label="A" yours="true">\nJuodraštis iš anthropic\./);
  assert.match(review, /<answer label="B">\nJuodraštis iš openai\./);
  assert.match(review, /<answer label="C">\nJuodraštis iš xai\./);
  // The verifier gets the reviews and a code execution tool, at high effort.
  assert.match(lastUserText(requests.verify), /<review by="B">\nKritika iš openai\.\n<\/review>/);
  assert.deepEqual(requests.verify.tools, [{ type: "code_execution_20260521", name: "code_execution" }]);
  assert.deepEqual(requests.verify.output_config, { effort: "high" });
  // The deep path uses each provider's strongest model for every step.
  assert.deepEqual([...new Set(r.upstream.requests.anthropic.map((q) => q.body.model))], ["claude-opus-5-5"]);
  assert.deepEqual([...new Set(r.upstream.requests.openai.map((q) => q.body.model))], ["gpt-6.2-astra"]);
  assert.equal(requests.draft.tools, undefined);
  // The decider gets answers, reviews and the check results.
  const decide = lastUserText(requests.decide);
  assert.match(decide, /the results of verification/);
  assert.match(decide, /<checks>\n\[\n \{\n {2}"claim": "2\+2=4"/);

  assert.deepEqual(r.find("checks"), {
    name: "checks",
    by: "claude",
    checks: [
      {
        claim: "2+2=4",
        method: "computed",
        result: "confirmed",
        detail: "Paleistas kodas.",
        answers: [
          { id: "claude", right: true },
          { id: "chatgpt", right: false },
        ],
      },
    ],
  });
  assert.equal(r.answer, "Galutinis.");
  // Letters in the verdict are turned back into models; unknown ones dropped.
  assert.deepEqual(r.find("verdict").disagreements[0].positions, [
    { id: "claude", claim: "4" },
    { id: "chatgpt", claim: "5" },
  ]);
  assert.deepEqual(
    r.all("stage").map((e) => `${e.stage}:${e.state}`),
    ["drafts:start", "drafts:done", "critique:start", "critique:done", "verify:start", "verify:done", "final:start", "final:done"],
  );
  assert.equal(r.all("critique").filter((e) => e.state === "done").length, 3);
});

test("every step of one answer shares a cacheable prefix", async (t) => {
  const r = await run(t, {}, "code", { depth: "deep" });
  const bodies = r.upstream.requests.anthropic.map((q) => q.body);
  assert.equal(new Set(bodies.map((b) => b.system)).size, 1);
  for (const body of bodies) {
    const blocks = body.messages.at(-1).content;
    assert.deepEqual(blocks[0], { type: "text", text: "Kas yra Trijulė?", cache_control: { type: "ephemeral" } });
    assert.ok(blocks[1].text.startsWith(`\n\n${STEP_MARK}\n`));
    assert.equal(blocks[1].cache_control, undefined);
  }
  const openai = r.upstream.requests.openai.map((q) => q.body);
  assert.equal(new Set(openai.map((b) => b.instructions)).size, 1);
});

test("deep: a question with nothing to compute skips verification", async (t) => {
  const r = await run(t, { openai: (step) => (step === "route" ? { text: '{"depth":"deep","kind":"writing","search":false}' } : null) }, "chat", {
    depth: "auto",
    messages: [{ role: "user", content: "Parašyk trumpą sveikinimą kolegei gimtadienio proga" }],
  });
  assert.equal(r.find("route").depth, "deep");
  assert.equal(r.find("route").by, "model");
  assert.equal(r.find("stage", (e) => e.stage === "verify").state, "skipped");
  assert.ok(!r.upstream.steps("anthropic").includes("verify"));
  assert.match(lastUserText(r.upstream.requests.openai.at(-1).body), /no verification results, because that step did not run/);
});

test("deep: an unusable verifier reply is reported and the answer still comes", async (t) => {
  const r = await run(t, { anthropic: (step) => (step === "verify" ? { text: "Nieko nepatikrinau." } : null) }, "chat", { depth: "deep", messages: SUM });
  const stage = r.find("stage", (e) => e.stage === "verify" && e.state === "error");
  assert.match(stage.reason, /sutartu formatu/);
  assert.equal(r.find("checks"), undefined);
  assert.equal(r.answer, "Atsakymas iš openai.");
});

test("deep with one model: it drafts, verifies and decides without a review", async (t) => {
  const r = await run(t, {}, "chat", {
    depth: "deep",
    messages: SUM,
    env: ({ ANTHROPIC_API_KEY, ANTHROPIC_BASE_URL }) => ({ ANTHROPIC_API_KEY, ANTHROPIC_BASE_URL }),
  });
  assert.deepEqual(r.upstream.steps("anthropic"), ["draft", "verify", "decide"]);
  assert.equal(r.find("stage", (e) => e.stage === "critique").state, "skipped");
});

test("auto: rules settle clear cases without asking a model", async (t) => {
  const greeting = await run(t, {}, "chat", { depth: "auto", messages: [{ role: "user", content: "Labas!" }] });
  assert.equal(greeting.find("route").depth, "fast");
  assert.equal(greeting.find("route").by, "rules");
  assert.deepEqual(greeting.upstream.steps("openai"), ["solo"]);

  const hard = await run(t, {}, "chat", {
    depth: "auto",
    messages: [{ role: "user", content: "Apskaičiuok, kiek bus 17 * 23 + 5 %, ir palygink su 400. Kodėl skiriasi?" }],
  });
  assert.equal(hard.find("route").depth, "deep");
  assert.equal(hard.find("route").by, "rules");
  assert.ok(hard.upstream.steps("anthropic").includes("verify"));
});

test("auto: unclear cases go to the cheap model, and its failure falls back to balanced", async (t) => {
  const messages = [{ role: "user", content: "Kokį šunį rinktis šeimai su mažais vaikais?" }];
  const asked = await run(t, {}, "chat", { depth: "auto", messages });
  const triage = asked.upstream.requests.openai[0];
  assert.equal(triage.step, "route");
  assert.equal(triage.body.model, "gpt-6-luna");
  assert.match(lastUserText(triage.body), /<message>\nKokį šunį rinktis šeimai su mažais vaikais\?\n<\/message>/);
  assert.equal(asked.find("route").by, "model");

  const broken = await run(t, { openai: (step) => (step === "route" ? { text: "nežinau" } : null) }, "chat", { depth: "auto", messages });
  assert.equal(broken.find("route").depth, "balanced");
  assert.equal(broken.find("route").by, "rules");
  assert.equal(broken.answer, "Atsakymas iš openai.");
});

test("live mode: every model searches and the sources are merged", async (t) => {
  const r = await run(t, {}, "live");
  assert.equal(r.find("plan").lead, "grok");
  assert.deepEqual(r.upstream.requests.xai[0].body.tools, [{ type: "web_search" }, { type: "x_search" }]);
  assert.deepEqual(r.upstream.requests.xai[0].body.include, ["web_search_call.action.sources"]);
  assert.deepEqual(r.upstream.requests.openai[0].body.tools, [{ type: "web_search" }]);
  assert.deepEqual(r.upstream.requests.anthropic[0].body.tools, [
    { type: "web_search_20260318", name: "web_search", max_uses: 5 },
  ]);
  assert.match(r.upstream.requests.xai[0].body.instructions, /Today's date is \d{4}-\d{2}-\d{2}/);
  assert.deepEqual(r.find("sources").sources, [
    { url: "https://example.com/bendras", title: "Bendras šaltinis", by: ["claude", "chatgpt", "grok"] },
    { url: "https://example.com/openai", title: "", by: ["chatgpt"] },
    { url: "https://example.com/xai", title: "", by: ["grok"] },
  ]);
  assert.equal(r.result.calls.find((c) => c.id === "claude").usage.webSearches, 1);
});

test("earlier turns are sent to every model", async (t) => {
  const messages = [
    { role: "user", content: "Labas" },
    { role: "assistant", content: "Sveiki!" },
    { role: "user", content: "Kaip sekasi?" },
  ];
  const r = await run(t, {}, "chat", { messages });
  assert.deepEqual(r.upstream.requests.anthropic[0].body.messages.map((m) => m.role), ["user", "assistant", "user"]);
  assert.deepEqual(r.upstream.requests.xai[0].body.input.slice(0, 2), messages.slice(0, 2));
});

test("a failing advisor does not stop the answer", async (t) => {
  const r = await run(t, { xai: { status: 400 } }, "chat");
  assert.equal(r.find("draft", (e) => e.state === "error").id, "grok");
  assert.equal(r.answer, "Atsakymas iš openai.");
  const leadInput = lastUserText(r.upstream.requests.openai[0].body);
  assert.match(leadInput, /<answer label="B">/);
  assert.doesNotMatch(leadInput, /<answer label="C">/);
});

test("a slow step is dropped after the time limit", async (t) => {
  const r = await run(t, { anthropic: { delayMs: 1500 } }, "chat", { stepTimeoutMs: 200 });
  const failed = r.find("draft", (e) => e.state === "error");
  assert.equal(failed.id, "claude");
  assert.equal(failed.error, "neatsakė per skirtą laiką");
  assert.equal(r.answer, "Atsakymas iš openai.");
});

test("when the lead fails, the next model takes over", async (t) => {
  const r = await run(t, { openai: { status: 400 } }, "chat");
  assert.equal(r.find("lead_failed").id, "chatgpt");
  assert.equal(r.find("lead").id, "claude");
  assert.equal(r.find("done").lead, "claude");
  // Claude answered twice: as advisor, then as the new lead, reading Grok's
  // draft but not its own.
  assert.deepEqual(r.upstream.steps("anthropic"), ["advise", "fuse"]);
  const leadInput = lastUserText(r.upstream.requests.anthropic[1].body);
  assert.match(leadInput, /<answer label="C">/);
  assert.doesNotMatch(leadInput, /<answer label="B"/);
});

test("a wrong API key is reported in plain words", async (t) => {
  const r = await run(t, { xai: { status: 401 } }, "chat");
  assert.equal(r.find("draft", (e) => e.state === "error").error, "neteisingas API raktas (XAI_API_KEY)");
});

test("a Claude refusal before any text hands over to the next model", async (t) => {
  const r = await run(t, { anthropic: (step) => (step === "fuse" ? { stopReason: "refusal", text: "" } : null) }, "code");
  assert.equal(r.find("lead_failed").id, "claude");
  assert.equal(r.find("done").lead, "chatgpt");
});

test("a failure in the middle of the answer is reported, not retried", async (t) => {
  const r = await run(t, { anthropic: (step) => (step === "fuse" ? { stopReason: "refusal" } : null) }, "code");
  assert.match(r.find("error").message, /^Atsakymas nutrūko/);
  assert.equal(r.find("done"), undefined);
  assert.equal(r.result.answered, false);
});

test("an answer cut off at the length limit is flagged", async (t) => {
  const r = await run(t, { anthropic: (step) => (step === "fuse" ? { stopReason: "max_tokens" } : null) }, "code");
  assert.equal(r.find("done").truncated, true);
});

test("with one key the model answers alone, with no keys the user is told what to do", async (t) => {
  const one = await run(t, {}, "chat", {
    env: ({ ANTHROPIC_API_KEY, ANTHROPIC_BASE_URL }) => ({ ANTHROPIC_API_KEY, ANTHROPIC_BASE_URL }),
  });
  assert.equal(one.find("plan").depth, "fast");
  assert.deepEqual(one.upstream.steps("anthropic"), ["solo"]);
  assert.equal(one.answer, "Atsakymas iš anthropic.");

  const none = await run(t, {}, "chat", { env: () => ({}) });
  assert.match(none.find("error").message, /API raktą/);
});

test("deep: optional steps are skipped once the month's budget is used up", async (t) => {
  const r = await run(t, {}, "chat", { depth: "deep", messages: SUM, budgetLeftUsd: 0.001 });
  assert.equal(r.find("stage", (e) => e.stage === "critique").reason, "pasiekta mėnesio išlaidų riba");
  assert.equal(r.find("stage", (e) => e.stage === "verify").reason, "pasiekta mėnesio išlaidų riba");
  assert.equal(r.answer, "Atsakymas iš openai.");
});

test("cost: tokens are priced per model, unknown models are counted as unpriced", async (t) => {
  const r = await run(t, { xai: { costTicks: 123_000_000 }, anthropic: { cachedTokens: 500 } }, "chat", {
    env: (env) => ({ ...env, ANTHROPIC_MODEL: "claude-experimental" }),
  });
  const cost = summariseCost(r.result.calls);
  const by = Object.fromEntries(cost.models.map((m) => [m.id, m]));
  // gpt-6.2-sol: 1000 in × $2/M + 200 out × $10/M
  assert.ok(Math.abs(by.chatgpt.usd - 0.004) < 1e-12);
  // Grok reports its own cost: 123e6 ticks / 1e10
  assert.ok(Math.abs(by.grok.usd - 0.0123) < 1e-12);
  assert.equal(by.claude.priced, false);
  assert.equal(by.claude.inputTokens, 1500);
  assert.equal(cost.unpricedCalls, 1);
  assert.ok(Math.abs(cost.usd - 0.0163) < 1e-12);
});

test("the verdict splitter never shows a partial marker", () => {
  for (const size of [1, 3, 7, 50]) {
    const shown = [];
    const splitter = createVerdictSplitter((text) => shown.push(text));
    const full = `Atsakymas su < ir << ženklais.\n\n${VERDICT_MARK}\n{"confidence":"low"}`;
    for (let i = 0; i < full.length; i += size) splitter.push(full.slice(i, i + size));
    assert.deepEqual(splitter.finish(), { confidence: "low" });
    assert.equal(shown.join(""), "Atsakymas su < ir << ženklais.");
  }
  const shown = [];
  const plain = createVerdictSplitter((text) => shown.push(text));
  plain.push("Be verdikto <<<");
  assert.equal(plain.finish(), null);
  assert.equal(shown.join(""), "Be verdikto <<<");
});

test("a spending limit stops further calls, and replies can be capped in length", async (t) => {
  let allowed = 3;
  const r = await run(t, {}, "chat", { depth: "deep", messages: SUM, canSpend: () => allowed-- > 0, maxOutputTokens: 6000, allowSearch: false });
  // Three drafts were started; nothing after them was.
  assert.equal(r.upstream.requests.openai.length + r.upstream.requests.anthropic.length + r.upstream.requests.xai.length, 3);
  assert.match(r.find("error").message, /pasiekta išlaidų riba/);
  assert.equal(r.upstream.requests.anthropic[0].body.max_tokens, 6000);
  assert.equal(r.upstream.requests.openai[0].body.max_output_tokens, 6000);

  const live = await run(t, {}, "live", { allowSearch: false });
  assert.equal(live.upstream.requests.xai[0].body.tools, undefined);
});

test("learn mode: ChatGPT teaches in steps and ends with a check question", async (t) => {
  const r = await run(t, {}, "learn");
  assert.deepEqual(r.find("plan"), { name: "plan", mode: "learn", lead: "chatgpt", members: ["claude", "grok"], depth: "balanced" });
  const lead = lastUserText(r.upstream.requests.openai[0].body);
  assert.match(lead, /You are the teacher\./);
  assert.match(lead, /End every reply with exactly one check question/);
  assert.match(lead, /you must not give its answer/);
  // The advisors look for misconceptions and for the plainest explanation.
  assert.match(lastUserText(r.upstream.requests.anthropic[0].body), /where a learner is most likely to go wrong/);
  assert.match(lastUserText(r.upstream.requests.xai[0].body), /the shortest honest explanation/);
  assert.equal(r.upstream.requests.openai[0].body.tools, undefined);
});

test("texts mode: Claude edits, and the deep path does not try to verify prose", async (t) => {
  const messages = [{ role: "user", content: "Sutrumpink: „Pardavimai 2024 m. išaugo 12 %, t. y. 3 * 4 procentiniais punktais, palyginti su 2023 m.“" }];
  const r = await run(t, {}, "texts", { depth: "deep", messages });
  assert.equal(r.find("plan").lead, "claude");
  assert.equal(r.find("route").kind, "writing");
  // Figures inside the text are not a calculation to check.
  assert.equal(r.find("stage", (e) => e.stage === "verify").state, "skipped");
  assert.deepEqual(r.upstream.steps("anthropic"), ["draft", "critique", "decide"]);
  const decide = lastUserText(r.upstream.requests.anthropic.at(-1).body);
  assert.match(decide, /You are the editor of the user's text\./);
  assert.match(decide, /Keep every fact, name, number and date exactly as given/);
  assert.match(decide, /Give the finished text first, ready to copy/);

  // On auto, the rules do not mistake the figures for arithmetic either.
  const auto = await run(t, { openai: (step) => (step === "route" ? { text: '{"depth":"balanced","kind":"math","search":false}' } : null) }, "texts", { depth: "auto", messages });
  assert.equal(auto.find("route").kind, "writing");
});

test("every mode has a lead, a fallback order and a role for each model", async (t) => {
  const { MODES } = await import("../src/modes.js");
  assert.deepEqual(Object.keys(MODES), ["chat", "code", "live", "learn", "texts"]);
  assert.deepEqual(Object.fromEntries(Object.values(MODES).map((mode) => [mode.id, mode.leadOrder[0]])), {
    chat: "chatgpt",
    code: "claude",
    live: "grok",
    learn: "chatgpt",
    texts: "claude",
  });
  for (const mode of Object.values(MODES)) {
    assert.deepEqual([...mode.leadOrder].sort(), ["chatgpt", "claude", "grok"], mode.id);
    assert.deepEqual(Object.keys(mode.advisors).sort(), ["chatgpt", "claude", "grok"], mode.id);
    assert.ok(mode.label && mode.hint && mode.lead.length > 80, mode.id);
  }
  // With its lead missing, each mode falls to the next model in its order.
  for (const [modeId, expected] of [["learn", "claude"], ["texts", "chatgpt"]]) {
    const r = await run(t, {}, modeId, {
      env: (env) => Object.fromEntries(Object.entries(env).filter(([name]) => !name.startsWith(modeId === "learn" ? "OPENAI" : "ANTHROPIC"))),
    });
    assert.equal(r.find("plan").lead, expected, modeId);
  }
});
