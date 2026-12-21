// What happens when things go wrong: a provider is slow, drops the
// connection, answers with nothing, runs out of funds, or the monthly limit
// is reached by two questions at once.
import test from "node:test";
import assert from "node:assert/strict";
import { mkdtemp, readFile, writeFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { createProviders, runPipeline } from "../src/pipeline.js";
import { loadPrices } from "../src/cost.js";
import { execFile } from "node:child_process";
import { symlink } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import { dataDirProblem } from "../server.js";
import { summariseCost } from "../src/pipeline.js";
import { PERMISSION_FLAG } from "../eval/lib/sandbox.js";
import { checkAnswer } from "../eval/lib/check.js";
import { renderMarkdown } from "../public/markdown.js";
import { runEval } from "../eval/run.js";
import { buildReport, summarise } from "../eval/report.js";
import { parseEnv } from "../src/envfile.js";
import { lastUserText, startFakeUpstream } from "./helpers/fake-upstream.js";
import { post, readEvents, startApp } from "./helpers/app.js";

const prices = loadPrices();
const SUM = [{ role: "user", content: "Kiek bus 17 * 23?" }];
const NO_FUNDS = { status: 429, errorBody: { error: { message: "You exceeded your current quota, please check your plan and billing details.", type: "insufficient_quota", code: "insufficient_quota" } } };
const CLAUDE_NO_FUNDS = { status: 400, errorBody: { type: "error", error: { type: "invalid_request_error", message: "Your credit balance is too low to access the Anthropic API." } } };
const on = (steps, rule) => (step) => ([steps].flat().includes(step) ? rule : null);

async function run(t, behaviour, modeId, { depth = "balanced", messages = [{ role: "user", content: "Kas yra Trijulė?" }], ...rest } = {}) {
  const upstream = await startFakeUpstream(behaviour);
  t.after(upstream.close);
  const events = [];
  const result = await runPipeline({
    // No retries: a failure is reported at once instead of after a backoff.
    providers: createProviders({ ...upstream.env, API_MAX_RETRIES: "0" }),
    prices,
    modeId,
    depth,
    messages,
    emit: (name, data) => events.push({ name, ...data }),
    signal: new AbortController().signal,
    random: () => 0.999,
    ...rest,
  });
  return {
    upstream,
    events,
    result,
    answer: events.filter((e) => e.name === "final_delta").map((e) => e.text).join(""),
    find: (name, where = () => true) => events.find((e) => e.name === name && where(e)),
    all: (name) => events.filter((e) => e.name === name),
  };
}

// ---------- slow ----------

test("slow: a lead that never starts is replaced within the time limit", async (t) => {
  const started = Date.now();
  const r = await run(t, { openai: on("fuse", { delayMs: 3000 }) }, "chat", { stepTimeoutMs: 300 });
  assert.deepEqual([r.find("lead_failed").id, r.find("lead_failed").error], ["chatgpt", "neatsakė per skirtą laiką"]);
  assert.equal(r.find("done").lead, "claude");
  assert.equal(r.answer, "Atsakymas iš anthropic.");
  assert.ok(Date.now() - started < 2500, "must not wait for the slow model");
});

test("slow: a lead that stalls half-way keeps what it wrote and is not replaced", async (t) => {
  const r = await run(t, { openai: on("fuse", { stallAfter: 1 }) }, "chat", { stepTimeoutMs: 300 });
  assert.equal(r.answer, "Atsakymas iš");
  assert.equal(r.find("error").message, "Atsakymas nutrūko: neatsakė per skirtą laiką");
  assert.equal(r.find("lead"), undefined);
  assert.equal(r.find("done"), undefined);
  assert.equal(r.result.answered, false);
});

test("slow: an advisor that stalls half-way still contributes what it had written", async (t) => {
  const r = await run(t, { anthropic: on("advise", { text: "Pirma mintis svarbi. Antra mintis nesuspėta.", stallAfter: 2 }) }, "chat", { stepTimeoutMs: 300 });
  assert.equal(r.find("draft", (e) => e.id === "claude" && e.state === "done") !== undefined, true);
  assert.match(lastUserText(r.upstream.requests.openai[0].body), /<answer label="B">\nPirma mintis svarbi\. /);
  assert.equal(r.answer, "Atsakymas iš openai.");
});

test("slow: when every model is too slow the user is told which and why", async (t) => {
  const slow = { delayMs: 3000 };
  const r = await run(t, { openai: slow, anthropic: slow, xai: slow }, "chat", { stepTimeoutMs: 200 });
  assert.match(r.find("error").message, /^Nė vienas modelis neatsakė \(chatgpt: neatsakė per skirtą laiką; claude: neatsakė per skirtą laiką; grok: neatsakė per skirtą laiką\)\.$/);
  assert.equal(r.result.answered, false);
});

test("slow: a slow router is not waited for", async (t) => {
  const messages = [{ role: "user", content: "Kokį šunį rinktis šeimai su mažais vaikais?" }];
  const r = await run(t, { openai: on("route", { delayMs: 3000 }) }, "chat", { depth: "auto", messages, routerTimeoutMs: 150 });
  assert.deepEqual([r.find("route").depth, r.find("route").by], ["balanced", "rules"]);
  assert.equal(r.answer, "Atsakymas iš openai.");
});

// ---------- cut off ----------

test("cut off: a draft lost mid-stream is dropped and the answer still comes", async (t) => {
  const r = await run(t, { xai: on("advise", { cutAfter: 1 }) }, "chat");
  const failed = r.find("draft", (e) => e.state === "error");
  assert.deepEqual([failed.id, failed.error], ["grok", "nepavyko pasiekti tiekėjo arba ryšys nutrūko"]);
  // Half a draft from a broken connection is not passed on as if complete.
  assert.doesNotMatch(lastUserText(r.upstream.requests.openai[0].body), /<answer label="C">/);
  assert.equal(r.answer, "Atsakymas iš openai.");
});

test("cut off: an answer lost mid-stream is reported, not silently replaced", async (t) => {
  const r = await run(t, { openai: on("fuse", { cutAfter: 1 }) }, "chat");
  assert.equal(r.answer, "Atsakymas iš");
  assert.equal(r.find("error").message, "Atsakymas nutrūko: nepavyko pasiekti tiekėjo arba ryšys nutrūko");
  assert.equal(r.find("done"), undefined);
});

test("cut off: losing the verifier or a reviewer does not lose the answer", async (t) => {
  const r = await run(t, { anthropic: on(["verify", "critique"], { cutAfter: 0 }) }, "chat", { depth: "deep", messages: SUM });
  assert.equal(r.find("critique", (e) => e.id === "claude" && e.state === "error") !== undefined, true);
  assert.equal(r.all("critique").filter((e) => e.state === "done").length, 2);
  assert.equal(r.find("stage", (e) => e.stage === "verify" && e.state === "error").reason, "nepavyko pasiekti tiekėjo arba ryšys nutrūko");
  assert.equal(r.find("checks"), undefined);
  assert.equal(r.answer, "Atsakymas iš openai.");
  // The lead is told that verification did not run, and gets two reviews.
  const decide = lastUserText(r.upstream.requests.openai.at(-1).body);
  assert.match(decide, /no verification results, because that step did not run/);
  assert.equal(decide.match(/<review by=/g).length, 2);
});

// ---------- empty ----------

test("empty: a draft with nothing in it is reported and not passed on", async (t) => {
  const r = await run(t, { anthropic: on("advise", { text: "" }), xai: on("advise", { text: "   \n " }) }, "chat");
  assert.deepEqual(r.all("draft").filter((e) => e.state === "error").map((e) => [e.id, e.error]).sort(), [
    ["claude", "grąžino tuščią atsakymą"],
    ["grok", "grąžino tuščią atsakymą"],
  ]);
  // With no drafts the lead simply answers alone.
  assert.equal(r.upstream.steps("openai").at(-1), "solo");
  assert.equal(r.answer, "Atsakymas iš openai.");
});

test("empty: a lead that answers with nothing is replaced", async (t) => {
  const r = await run(t, { openai: on("fuse", { text: "" }) }, "chat");
  assert.deepEqual([r.find("lead_failed").id, r.find("lead_failed").error], ["chatgpt", "grąžino tuščią atsakymą"]);
  assert.equal(r.find("done").lead, "claude");
  assert.equal(r.answer, "Atsakymas iš anthropic.");
});

test("empty: a reply that is only a verdict, with no answer before it, counts as empty", async (t) => {
  const onlyVerdict = '<<<VERDIKTAS>>>\n{"confidence":"high","reason":"x","disagreements":[]}';
  const r = await run(t, { openai: on("fuse", { text: onlyVerdict }), anthropic: on("fuse", { text: `\n\n${onlyVerdict}` }) }, "chat");
  assert.deepEqual(r.all("lead_failed").map((e) => e.id), ["chatgpt", "claude"]);
  assert.equal(r.find("done").lead, "grok");
  assert.equal(r.find("verdict").confidence, "high");
});

test("empty: when every model answers with nothing the user gets an explanation, not a blank", async (t) => {
  const nothing = { text: "" };
  const r = await run(t, { openai: nothing, anthropic: nothing, xai: nothing }, "chat", { depth: "fast" });
  assert.match(r.find("error").message, /^Nė vienas modelis neatsakė \(chatgpt: grąžino tuščią atsakymą; claude: grąžino tuščią atsakymą; grok: grąžino tuščią atsakymą\)\.$/);
});

// ---------- out of funds ----------

test("funds: an advisor without credit is named as such and skipped", async (t) => {
  const r = await run(t, { anthropic: CLAUDE_NO_FUNDS }, "chat");
  const failed = r.find("draft", (e) => e.state === "error");
  assert.deepEqual([failed.id, failed.error], ["claude", "raktas tinkamas, bet paskyroje nėra lėšų arba išnaudotas limitas"]);
  assert.equal(r.answer, "Atsakymas iš openai.");
});

test("funds: a lead without credit hands over, and with no credit anywhere the user is told so", async (t) => {
  const handover = await run(t, { openai: NO_FUNDS }, "chat");
  assert.match(handover.find("lead_failed").error, /paskyroje nėra lėšų/);
  assert.equal(handover.find("done").lead, "claude");

  const broke = await run(t, { openai: NO_FUNDS, anthropic: CLAUDE_NO_FUNDS, xai: NO_FUNDS }, "chat");
  assert.equal(broke.find("error").message.match(/paskyroje nėra lėšų/g).length, 3);
  // Nothing was charged, so nothing is recorded as spent.
  assert.deepEqual(broke.result.calls, []);
});

test("funds: credit running out half-way through a deep answer still ends in an answer", async (t) => {
  // Claude drafts, then its account is empty for the review and the check.
  const r = await run(t, { anthropic: (step) => (step === "draft" ? null : CLAUDE_NO_FUNDS) }, "chat", { depth: "deep", messages: SUM });
  assert.equal(r.all("draft").filter((e) => e.state === "done").length, 3);
  assert.match(r.find("stage", (e) => e.stage === "verify" && e.state === "error").reason, /paskyroje nėra lėšų/);
  assert.equal(r.answer, "Atsakymas iš openai.");
  assert.equal(r.result.calls.filter((call) => call.id === "claude").length, 1);
});

// ---------- the monthly limit, at the server ----------

const ask = (url, depth, content = "Kiek bus 17 * 23?") => post(url, { mode: "chat", depth, messages: [{ role: "user", content }] });

test("limit: two questions asked at once share what is left of the month", async (t) => {
  const upstream = await startFakeUpstream({ openai: { delayMs: 150 }, anthropic: { delayMs: 150 }, xai: { delayMs: 30 } });
  t.after(upstream.close);
  // Each deep answer alone would stay under 0.028 after its drafts (0.0272)
  // and go on to the reviews. With the other answer's spending counted (at
  // least its Grok draft, which finishes first) they are over it.
  const url = await startApp(t, { ...upstream.env, MONTHLY_BUDGET_USD: "0.028" });
  const [first, second] = await Promise.all([ask(url, "deep"), ask(url, "deep")]);
  assert.deepEqual([first.status, second.status], [200, 200]);
  const [a, b] = await Promise.all([readEvents(first), readEvents(second)]);

  for (const events of [a, b]) {
    const skipped = events.filter((e) => e.name === "stage" && e.data.state === "skipped");
    assert.deepEqual(skipped.map((e) => [e.data.stage, e.data.reason]), [
      ["critique", "pasiekta mėnesio išlaidų riba"],
      ["verify", "pasiekta mėnesio išlaidų riba"],
    ]);
    assert.equal(events.filter((e) => e.name === "final_delta").map((e) => e.data.text).join(""), "Atsakymas iš openai.");
  }
  // Both costs are in the ledger: neither write overwrote the other.
  const each = 0.0272 + 0.016;
  const ledger = JSON.parse(await readFile(path.join(url.dataDir, "ledger.json"), "utf8"));
  const [month] = Object.values(ledger.months);
  assert.equal(month.requests, 2);
  assert.ok(Math.abs(month.usd - 2 * each) < 1e-9, String(month.usd));
  assert.equal((await ask(url, "fast")).status, 402);
});

test("limit: a question arriving while another has already used up the month is refused", async (t) => {
  const upstream = await startFakeUpstream({ openai: { delayMs: 200 }, anthropic: { delayMs: 200 }, xai: { delayMs: 200 } });
  t.after(upstream.close);
  const url = await startApp(t, { ...upstream.env, MONTHLY_BUDGET_USD: "0.02" });
  const first = await ask(url, "deep");
  // After the three drafts (0.0272) the first answer is over the limit,
  // though nothing is in the ledger yet.
  await new Promise((resolve) => setTimeout(resolve, 300));
  const second = await ask(url, "fast");
  assert.equal(second.status, 402);
  assert.match((await second.json()).error, /išlaidų riba/);
  const events = await readEvents(first);
  assert.ok(events.some((e) => e.name === "done"));
});

test("limit: a reader who leaves mid-answer stops the spending, and what was spent is recorded", async (t) => {
  const upstream = await startFakeUpstream({ openai: { delayMs: 300 }, anthropic: { delayMs: 50 }, xai: { delayMs: 50 } });
  t.after(upstream.close);
  const url = await startApp(t, upstream.env);
  const controller = new AbortController();
  const response = await fetch(`${url}/api/chat`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ mode: "chat", depth: "balanced", messages: [{ role: "user", content: "Klausimas" }] }),
    signal: controller.signal,
  });
  // The two advisors finish in 50 ms; the lead is still writing at 180 ms.
  setTimeout(() => controller.abort(), 180);
  await response.text().catch(() => {});
  await new Promise((resolve) => setTimeout(resolve, 400));
  const ledger = JSON.parse(await readFile(path.join(url.dataDir, "ledger.json"), "utf8"));
  const [month] = Object.values(ledger.months);
  // sonnet 0.004 + grok 0.0032; the lead's unfinished call is not counted.
  assert.ok(Math.abs(month.usd - 0.0072) < 1e-9, String(month.usd));
});

// ---------- other things that break ----------

test("a failing memory step does not touch the answer", async (t) => {
  const upstream = await startFakeUpstream({ openai: on("memory", { status: 500 }) });
  t.after(upstream.close);
  const url = await startApp(t, { ...upstream.env, API_MAX_RETRIES: "0" });
  const events = await readEvents(await ask(url, "balanced", "Aš dirbu mokytoja. Kas yra akcizas?"));
  assert.ok(upstream.requests.openai.some((r) => r.step === "memory"));
  assert.ok(events.some((e) => e.name === "done"));
  assert.equal(events.some((e) => e.name === "memory" || e.name === "error"), false);
  assert.deepEqual((await (await fetch(`${url}/api/memory`)).json()).items, []);
});

test("a damaged PDF is refused with a clear message", async (t) => {
  const url = await startApp(t, {});
  const response = await fetch(`${url}/api/files`, {
    method: "POST",
    headers: { "Content-Type": "application/octet-stream", "X-File-Name": "sugadintas.pdf" },
    body: Buffer.from("%PDF-1.7\nthis is not really a pdf at all, just some bytes\n%%EOF"),
  });
  assert.equal(response.status, 400);
  assert.match((await response.json()).error, /Nepavyko perskaityti PDF failo/);
});

test("two keys saved at the same moment both reach the .env file", async (t) => {
  const upstream = await startFakeUpstream({ openai: { delayMs: 60 }, xai: { delayMs: 20 }, anthropic: { delayMs: 40 } });
  t.after(upstream.close);
  const dir = await mkdtemp(path.join(os.tmpdir(), "trijule-env-"));
  const envFile = path.join(dir, ".env");
  await writeFile(envFile, "PORT=3000\n");
  const { OPENAI_BASE_URL, ANTHROPIC_BASE_URL, XAI_BASE_URL } = upstream.env;
  const url = await startApp(t, { OPENAI_BASE_URL, ANTHROPIC_BASE_URL, XAI_BASE_URL }, { envFile });
  const save = (provider, key) => fetch(`${url}/api/setup/key`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ provider, key }) });
  const replies = await Promise.all([save("chatgpt", "key-one-0123456789"), save("claude", "key-two-0123456789"), save("grok", "key-three-0123456789")]);
  assert.deepEqual(await Promise.all(replies.map(async (r) => (await r.json()).saved)), [true, true, true]);
  assert.deepEqual(parseEnv(await readFile(envFile, "utf8")), {
    PORT: "3000",
    OPENAI_API_KEY: "key-one-0123456789",
    ANTHROPIC_API_KEY: "key-two-0123456789",
    XAI_API_KEY: "key-three-0123456789",
  });
});

test("an unusable data folder is explained at start", async () => {
  const dir = await mkdtemp(path.join(os.tmpdir(), "trijule-data-"));
  assert.equal(dataDirProblem(path.join(dir, "nauja", "gili")), null);
  const file = path.join(dir, "failas.txt");
  await writeFile(file, "x");
  assert.match(dataDirProblem(path.join(file, "data")), /Nepavyko paruošti duomenų aplanko .*DATA_DIR/);
});

test("measurement: a provider that fails every call is counted as errors, and an empty run still reports", async (t) => {
  const task = {
    id: "math-lt-01", category: "math", lang: "lt", difficulty: "easy",
    prompt: "Kiek bus 6 * 7? Paskutinėje eilutėje parašyk „Atsakymas: <skaičius>“.",
    check: { type: "number", value: 42, tolerance: 0, compute: "6*7" },
  };
  const upstream = await startFakeUpstream({ openai: { text: "Atsakymas: 42" }, anthropic: CLAUDE_NO_FUNDS, xai: { cutAfter: 0 } });
  t.after(upstream.close);
  const providers = createProviders({ ...upstream.env, API_MAX_RETRIES: "0" });
  const results = await runEval({ tasks: [task], providers, prices, systemNames: ["single:chatgpt", "single:claude", "single:grok", "trijule:fast"] });
  const { systems } = summarise(results);
  assert.deepEqual(systems.map((s) => [s.id, s.score.mean, s.errors]), [
    ["single:chatgpt", 1, 0],
    ["single:claude", 0, 1],
    ["single:grok", 0, 1],
    ["trijule:fast", 1, 0],
  ]);
  assert.match(results.rows.find((r) => r.system === "single:claude").error, /nėra lėšų/);
  assert.match(buildReport(results), /\| Claude vienas \(claude-opus-5-5\) \| 0\.0 % .* \| 1 \|/);

  // Stopped before a single task finished: the report says so and has no claims.
  const none = await runEval({ tasks: [task], providers, prices, systemNames: ["single:chatgpt", "trijule:fast"], maxUsd: 0 });
  assert.deepEqual([none.rows.length, none.meta.taskCount, none.meta.stoppedForBudget], [0, 0, true]);
  const report = buildReport(none, { small: true });
  assert.match(report, /Nė viena užduotis neatlikta iki galo: pasiekta išlaidų riba \(0 USD\)\. Lyginti nėra ko\./);
  assert.doesNotMatch(report, /NaN|undefined|geresnė|\|/);
});

// ---------- found by review ----------

test("a call that was cut short is counted as a call of unknown cost", async (t) => {
  const r = await run(t, { anthropic: on("advise", { delayMs: 2000 }) }, "chat", { stepTimeoutMs: 200 });
  const cost = summariseCost(r.result.calls);
  // Three requests reached the providers; the one that timed out may have
  // been billed, so it is reported instead of silently left out.
  assert.deepEqual([cost.calls, cost.unpricedCalls], [3, 1]);
  const claude = cost.models.find((m) => m.id === "claude");
  assert.deepEqual([claude.model, claude.unpriced, claude.usd], ["claude-sonnet-5-5", 1, 0]);
  assert.ok(Math.abs(cost.usd - 0.0072) < 1e-9);
});

test("the server starts when its folder is reached through a link", async (t) => {
  const dir = await mkdtemp(path.join(os.tmpdir(), "trijule-link-"));
  const link = path.join(dir, "nuoroda");
  // A junction needs no special rights on Windows; elsewhere it is a symlink.
  await symlink(fileURLToPath(new URL("..", import.meta.url)), link, "junction");
  const child = execFile(process.execPath, [path.join(link, "server.js")], {
    env: { ...process.env, PORT: "0", DATA_DIR: path.join(dir, "data"), HOST: "", ACCESS_PASSWORD: "" },
  });
  t.after(() => child.kill());
  const output = await new Promise((resolve) => {
    let text = "";
    const done = () => resolve(text);
    child.stdout.on("data", (chunk) => {
      text += chunk;
      if (text.includes("Trijulė veikia")) done();
    });
    child.on("exit", done);
    setTimeout(done, 5000);
  });
  assert.match(output, /Trijulė veikia/);
});

test("the code runner uses a permission switch this Node accepts", async () => {
  assert.ok(process.allowedNodeEnvironmentFlags.has(PERMISSION_FLAG));
  const code = { check: { type: "code", entry: "f", tests: [{ args: [2], expect: 4 }] } };
  assert.equal((await checkAnswer(code, "```js\nfunction f(x) { return x * 2; }\n```")).score, 1);
});

test("answers written with emphasis around the word are still read", async () => {
  const number = { check: { type: "number", value: 42, tolerance: 0 } };
  for (const line of ["**Answer**: 42", "**Atsakymas**: 42", "_Answer_: 42", "**Answer:** 42", "Atsakymas : 42"]) {
    assert.equal((await checkAnswer(number, `Skaičiuoju.\n${line}`)).score, 1, line);
  }
});

test("a link whose text is code is rendered as a link", () => {
  const html = renderMarkdown("Žr. [`fs.rename`](https://nodejs.org/api/fs.html) ir `x`.");
  assert.match(html, /<a href="https:\/\/nodejs\.org\/api\/fs\.html"[^>]*><code>fs\.rename<\/code><\/a>/);
  assert.doesNotMatch(html, /\u0000|>0</);
});

test("measurement: answers no judge scored are reported, not silently dropped", async (t) => {
  const task = {
    id: "writing-en-01", category: "writing", lang: "en", difficulty: "easy",
    prompt: "Write a two-sentence thank-you note to a colleague.",
    check: { type: "rubric", criteria: ["Warm", "Specific", "Two sentences"] },
  };
  const upstream = await startFakeUpstream({ openai: (step) => (step === "judge" ? { status: 429, errorBody: { error: { message: "Rate limit reached", type: "rate_limit_error" } } } : { text: "Thank you. It helped." }) });
  t.after(upstream.close);
  const { OPENAI_API_KEY, OPENAI_BASE_URL } = upstream.env;
  const results = await runEval({ tasks: [task], providers: createProviders({ OPENAI_API_KEY, OPENAI_BASE_URL, API_MAX_RETRIES: "0" }), prices, systemNames: ["single:chatgpt"] });
  assert.equal(results.rows[0].score, null);
  assert.match(buildReport(results), /\*\*ChatGPT vienas \(gpt-6\.2-astra\): 1 atsakymų liko neįvertinta\*\*, nes neatsakė nė vienas vertintojas/);
});
