import test from "node:test";
import assert from "node:assert/strict";
import http from "node:http";
import { mkdtemp, readFile, readdir, stat, writeFile } from "node:fs/promises";
import os from "node:os";
import zlib from "node:zlib";
import path from "node:path";
import { startFakeUpstream } from "./helpers/fake-upstream.js";
import { post, readEvents, startApp } from "./helpers/app.js";
import { parseEnv } from "../src/envfile.js";
import { scrub } from "../src/setup.js";
import { redSquarePng } from "../src/diagnose.js";
import { MINI, pickMiniTasks } from "../eval/mini.js";
import { loadTasks } from "../eval/validate.js";

const json = (method, body) => ({ method, headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });

// How the fake providers treat each test key.
const KEYS = {
  good: "sk-good-0123456789abcdef",
  bad: "sk-bad-0123456789abcdef",
  poor: "sk-poor-0123456789abcdef",
};

function byKey(api) {
  return (step, body, headers) => {
    const sent = `${headers.authorization ?? ""} ${headers["x-api-key"] ?? ""}`;
    if (sent.includes(KEYS.bad)) {
      return { status: 401, errorBody: { error: { message: `Incorrect API key provided: ${KEYS.bad}.`, type: "invalid_request_error", code: "invalid_api_key" } } };
    }
    if (sent.includes(KEYS.poor)) {
      return api === "anthropic"
        ? { status: 400, errorBody: { type: "error", error: { type: "invalid_request_error", message: "Your credit balance is too low to access the Anthropic API." } } }
        : { status: 429, errorBody: { error: { message: "You exceeded your current quota, please check your plan and billing details.", type: "insufficient_quota", code: "insufficient_quota" } } };
    }
    return null;
  };
}

async function startSetup(t, { env = {}, envText, options = {} } = {}) {
  const upstream = await startFakeUpstream({ openai: byKey("openai"), anthropic: byKey("anthropic"), xai: byKey("openai") });
  t.after(upstream.close);
  const dir = await mkdtemp(path.join(os.tmpdir(), "trijule-env-"));
  const envFile = path.join(dir, ".env");
  if (envText !== undefined) await writeFile(envFile, envText);
  const { OPENAI_BASE_URL, ANTHROPIC_BASE_URL, XAI_BASE_URL } = upstream.env;
  const url = await startApp(t, { OPENAI_BASE_URL, ANTHROPIC_BASE_URL, XAI_BASE_URL, ...env }, { envFile, ...options });
  return { url, upstream, envFile, dir };
}

const save = async (url, provider, key) => (await fetch(`${url}/api/setup/key`, json("POST", { provider, key }))).json();

test("setup: a working key is checked, saved to .env only, and used at once", async (t) => {
  const { url, upstream, envFile } = await startSetup(t, { envText: "# Mano nustatymai\nPORT=3000\n" });

  assert.equal((await (await fetch(`${url}/api/config`)).json()).setup, true);
  const before = await (await fetch(`${url}/api/setup`)).json();
  assert.deepEqual(Object.values(before.keys).map((key) => key.set), [false, false, false]);
  assert.equal(before.keys.chatgpt.keysUrl, "https://platform.openai.com/api-keys");

  const result = await save(url, "chatgpt", `  ${KEYS.good}\n`);
  assert.deepEqual([result.status, result.saved], ["ok", true]);
  assert.match(result.message, /^Veikia: OpenAI priėmė raktą ir modelis gpt-6-luna atsakė\. Raktas išsaugotas\.$/);
  // The check was one small request to the cheap model with that key.
  assert.equal(upstream.requests.openai.length, 1);
  assert.equal(upstream.requests.openai[0].headers.authorization, `Bearer ${KEYS.good}`);
  assert.equal(upstream.requests.openai[0].body.model, "gpt-6-luna");

  // Written to the file, next to what was already there, readable by the owner only.
  assert.equal(await readFile(envFile, "utf8"), `# Mano nustatymai\nPORT=3000\nOPENAI_API_KEY=${KEYS.good}\n`);
  if (process.platform !== "win32") assert.equal((await stat(envFile)).mode & 0o777, 0o600);

  // The running server uses it without a restart.
  const config = await (await fetch(`${url}/api/config`)).json();
  assert.deepEqual(config.providers.map((p) => p.configured), [true, false, false]);
  const answer = await readEvents(await post(url, { mode: "chat", depth: "fast", messages: [{ role: "user", content: "Labas" }] }));
  assert.equal(answer.filter((e) => e.name === "final_delta").map((e) => e.data.text).join(""), "Atsakymas iš openai.");

  // The key never comes back: not in the status, the config, the page or any reply above.
  const after = await (await fetch(`${url}/api/setup`)).text();
  assert.equal(JSON.parse(after).keys.chatgpt.set, true);
  for (const text of [after, JSON.stringify(config), JSON.stringify(result), JSON.stringify(answer), await (await fetch(`${url}/nustatymai.html`)).text()]) {
    assert.doesNotMatch(text, /sk-good/);
  }
});

test("setup: each kind of failure is explained in plain words", async (t) => {
  const { url, envFile } = await startSetup(t);

  const rejected = await save(url, "chatgpt", KEYS.bad);
  assert.deepEqual([rejected.status, rejected.saved], ["auth", false]);
  assert.match(rejected.message, /^Raktas netinka: OpenAI jo nepriima\..*Raktas neišsaugotas\.$/);
  assert.doesNotMatch(JSON.stringify(rejected), /sk-bad/);

  const noFunds = await save(url, "chatgpt", KEYS.poor);
  assert.deepEqual([noFunds.status, noFunds.saved], ["funds", true]);
  assert.match(noFunds.message, /^Raktas tinkamas, bet OpenAI paskyroje nėra lėšų arba išnaudotas limitas\..*Raktas išsaugotas\.$/);

  const claudeNoFunds = await save(url, "claude", KEYS.poor);
  assert.deepEqual([claudeNoFunds.status, claudeNoFunds.saved], ["funds", true]);
  const claudeRejected = await save(url, "claude", KEYS.bad);
  assert.equal(claudeRejected.status, "auth");

  // Only the recognised keys reached the file.
  assert.deepEqual(parseEnv(await readFile(envFile, "utf8")), { OPENAI_API_KEY: KEYS.poor, ANTHROPIC_API_KEY: KEYS.poor });

  // Checking a saved key again, without retyping it.
  const recheck = await (await fetch(`${url}/api/setup/check`, json("POST", { provider: "claude" }))).json();
  assert.equal(recheck.status, "funds");
  assert.equal((await (await fetch(`${url}/api/setup/check`, json("POST", { provider: "grok" }))).json()).status, "missing");

  // Things that are not keys never leave the server.
  for (const key of ["trumpas", "has space in the middle", 'quote"inside-0123456789', "line\nACCESS_PASSWORD=x-0123456789", 12345, null]) {
    const result = await save(url, "grok", key);
    assert.deepEqual([result.status, result.saved], ["invalid", false], String(key));
  }
  assert.equal((await save(url, "bogus", KEYS.good)).status, "invalid");
});

test("setup: Grok's own wording for a bad key, and an unreachable provider", async (t) => {
  const upstream = await startFakeUpstream({
    xai: () => ({ status: 400, errorBody: { code: "invalid-argument", error: "Incorrect API key provided. You can obtain an API key from https://console.x.ai." } }),
  });
  t.after(upstream.close);
  const dir = await mkdtemp(path.join(os.tmpdir(), "trijule-env-"));
  const url = await startApp(t, { XAI_BASE_URL: upstream.env.XAI_BASE_URL, OPENAI_BASE_URL: "http://127.0.0.1:9/v1" }, { envFile: path.join(dir, ".env") });

  const grok = await save(url, "grok", "xai-0123456789abcdef");
  assert.deepEqual([grok.status, grok.saved], ["auth", false]);
  assert.match(grok.message, /^Raktas netinka: xAI jo nepriima\./);

  // The key itself was not rejected, so it is kept and can be checked later.
  const offline = await save(url, "chatgpt", KEYS.good);
  assert.deepEqual([offline.status, offline.saved], ["network", true]);
  assert.match(offline.message, /^Nepavyko pasiekti OpenAI, todėl raktas nepatikrintas\..*Raktas išsaugotas\.$/);
});

test("setup: removing a key and changing the monthly limit", async (t) => {
  const { url, envFile } = await startSetup(t, { envText: "PORT=3000\r\n# komentaras\r\n" });
  await save(url, "claude", KEYS.good);
  await save(url, "grok", KEYS.good);

  const removed = await (await fetch(`${url}/api/setup/key/claude`, { method: "DELETE" })).json();
  assert.deepEqual([removed.keys.claude.set, removed.keys.grok.set], [false, true]);
  assert.deepEqual((await (await fetch(`${url}/api/config`)).json()).providers.map((p) => p.configured), [false, false, true]);

  let status = await (await fetch(`${url}/api/setup/budget`, json("PUT", { usd: 7.5 }))).json();
  assert.equal(status.budgetUsd, 7.5);
  assert.equal((await (await fetch(`${url}/api/config`)).json()).budget.limitUsd, 7.5);
  // Windows line endings and the comment survive every edit.
  assert.equal(await readFile(envFile, "utf8"), `PORT=3000\r\n# komentaras\r\nXAI_API_KEY=${KEYS.good}\r\nMONTHLY_BUDGET_USD=7.5\r\n`);

  status = await (await fetch(`${url}/api/setup/budget`, json("PUT", { usd: null }))).json();
  assert.equal(status.budgetUsd, null);
  assert.equal((await (await fetch(`${url}/api/config`)).json()).budget.limitUsd, null);
  assert.equal((await fetch(`${url}/api/setup/key/nobody`, { method: "DELETE" })).status, 404);
});

test("setup is reachable only from the same computer", async (t) => {
  const { url } = await startSetup(t, { env: { ACCESS_PASSWORD: "slaptas" } });
  const port = new URL(url).port;
  const request = (headers, method = "GET", requestPath = "/api/setup") =>
    new Promise((resolve) => {
      const req = http.request({ host: "127.0.0.1", port, path: requestPath, method, headers: { Authorization: "Bearer slaptas", ...headers } }, (res) => {
        let body = "";
        res.on("data", (chunk) => (body += chunk));
        res.on("end", () => resolve({ status: res.statusCode, body }));
      });
      req.end(method === "GET" ? undefined : "{}");
    });

  assert.equal((await request({ Host: `localhost:${port}` })).status, 200);
  // Passed on by a reverse proxy, or addressed to a public name: refused.
  for (const headers of [
    { Host: `localhost:${port}`, "X-Forwarded-For": "203.0.113.5" },
    { Host: `localhost:${port}`, Forwarded: "for=203.0.113.5" },
    { Host: "trijule.example" },
  ]) {
    const refused = await request(headers);
    assert.equal(refused.status, 403, JSON.stringify(headers));
    assert.match(refused.body, /tik iš to kompiuterio/);
    const write = await request({ ...headers, "Content-Type": "application/json" }, "POST", "/api/setup/key");
    assert.equal(write.status, 403);
  }
  const config = await request({ Host: "trijule.example" }, "GET", "/api/config");
  assert.equal(JSON.parse(config.body).setup, false);

  // A server started without a settings file has no setup at all.
  const plain = await startApp(t, {});
  assert.equal((await fetch(`${plain}/api/setup`)).status, 404);
  assert.equal((await (await fetch(`${plain}/api/config`)).json()).setup, false);
});

test("scrub removes keys from text that leaves the server", () => {
  assert.equal(scrub("Incorrect API key provided: sk-proj-abc123DEF456.", []), "Incorrect API key provided: •••.");
  assert.equal(scrub("key my-odd-key-000 rejected", ["my-odd-key-000"]), "key ••• rejected");
  assert.equal(scrub("x".repeat(500)).length, 300);
});

async function finished(url) {
  for (;;) {
    const status = await (await fetch(`${url}/api/setup/eval`)).json();
    if (status.state !== "running") return status;
    await new Promise((resolve) => setTimeout(resolve, 100));
  }
}

test("small measurement: twenty balanced tasks, cost shown first, plain report", async (t) => {
  const tasks = pickMiniTasks(await loadTasks());
  assert.equal(tasks.length, 20);
  assert.deepEqual(
    Object.fromEntries(Object.keys(MINI.perCategory).map((category) => [category, tasks.filter((task) => task.category === category).length])),
    MINI.perCategory,
  );
  assert.ok(Math.abs(tasks.filter((task) => task.lang === "lt").length - 10) <= 1);

  const resultsDir = await mkdtemp(path.join(os.tmpdir(), "trijule-results-"));
  const { url, upstream } = await startSetup(t, { options: { miniEvalOptions: { resultsDir } } });
  assert.equal((await (await fetch(`${url}/api/setup/eval`)).json()).available, false);
  assert.equal((await fetch(`${url}/api/setup/eval`, json("POST", {}))).status, 400);
  await save(url, "chatgpt", KEYS.good);
  await save(url, "claude", KEYS.good);

  // Before anything is spent the page is told the most it can cost.
  const before = await (await fetch(`${url}/api/setup/eval`)).json();
  assert.deepEqual([before.state, before.available, before.limitUsd], ["idle", true, 3]);
  assert.ok(before.overshootUsd > 0 && Math.abs(before.maxUsd - (3 + before.overshootUsd)) < 1e-9);

  const started = await (await fetch(`${url}/api/setup/eval`, json("POST", {}))).json();
  assert.equal(started.state, "running");
  const done = await finished(url);
  assert.equal(done.state, "done");
  // Two keys: each model alone, and Trijulė's balanced path.
  assert.equal(done.total, 20 * 3);
  assert.deepEqual([done.tasks, done.finishedTasks], [20, 20]);
  assert.match(done.report, /Atskiri modeliai: kasdieniai \(ne stipriausi\), pastangų lygis \(effort\) – medium/);
  // The models alone are the everyday ones at medium effort, and the judges
  // are capped like every other request of the run.
  // (The very first request to each provider is the key check, on the cheap model.)
  const keyCheck = (r) => r.body.model === "gpt-6-luna" || r.body.model === "claude-haiku-5-5";
  const alone = upstream.requests.openai.find((r) => r.step === "plain" && !keyCheck(r)).body;
  assert.deepEqual([alone.model, alone.reasoning.effort, alone.max_output_tokens], ["gpt-6.2-sol", "medium", MINI.maxOutputTokens]);
  assert.ok(upstream.requests.openai.filter((r) => r.step === "judge").every((r) => r.body.max_output_tokens === MINI.maxOutputTokens));
  assert.ok(upstream.requests.openai.every((r) => r.body.model !== "gpt-6.2-astra"));
  assert.match(done.report, /\*\*Mažas bandymas, ne įrodymas\.\*\* 20 užduočių per mažai/);
  assert.match(done.report, /## Trumpai/);
  assert.match(done.report, /tokio dydžio skirtumas išvadai nepakankamas/);
  assert.match(done.report, /palyginta per mažai užduočių, kad būtų galima daryti išvadą/);
  assert.doesNotMatch(done.report, /patikimai geresnė/);
  assert.doesNotMatch(JSON.stringify(done), /sk-good/);

  // Bounded: no search, capped replies, and no request to a model without a key.
  const sent = [...upstream.requests.openai, ...upstream.requests.anthropic];
  assert.ok(sent.every((r) => !r.body.tools?.some((tool) => /search/.test(tool.type ?? tool.name))));
  assert.ok(upstream.requests.anthropic.filter((r) => !keyCheck(r)).every((r) => r.body.max_tokens === MINI.maxOutputTokens));
  assert.equal(upstream.requests.xai.length, 0);

  // Saved to disk and counted in the month's spending.
  const [folder] = await readdir(resultsDir);
  assert.match(folder, /-mazas$/);
  assert.deepEqual((await readdir(path.join(resultsDir, folder))).sort(), ["report.md", "results.json"]);
  // Recorded as it went, not only at the end; the two key checks add a little.
  const month = (await (await fetch(`${url}/api/config`)).json()).budget;
  // (Compared with a tolerance: the ledger adds the same amounts in smaller steps.)
  assert.ok(done.spentUsd > 0 && month.spentUsd > done.spentUsd - 1e-9 && month.spentUsd < done.spentUsd + 0.01);
  assert.ok(month.requests > 20);
});

test("small measurement: stops at its spending limit and says so", async (t) => {
  const resultsDir = await mkdtemp(path.join(os.tmpdir(), "trijule-results-"));
  const { url } = await startSetup(t, { options: { miniEvalOptions: { resultsDir, limitUsd: 0.2 } } });
  await save(url, "chatgpt", KEYS.good);
  await save(url, "claude", KEYS.good);
  await save(url, "grok", KEYS.good);
  await fetch(`${url}/api/setup/eval`, json("POST", {}));
  const done = await finished(url);
  assert.equal(done.state, "done");
  assert.match(done.report, /\*\*Nutraukta pasiekus išlaidų ribą\*\* \(0\.2 USD\): iš 20 numatytų užduočių iki galo atlikta \d+\./);
  // Never more than the limit plus what was already in flight.
  assert.ok(done.spentUsd <= done.maxUsd, `${done.spentUsd} > ${done.maxUsd}`);
  assert.ok(done.spentUsd >= 0.2 && done.done < done.total);
});

test("small measurement can be stopped by hand", async (t) => {
  const resultsDir = await mkdtemp(path.join(os.tmpdir(), "trijule-results-"));
  const { url } = await startSetup(t, { options: { miniEvalOptions: { resultsDir } } });
  await save(url, "grok", KEYS.good);
  await fetch(`${url}/api/setup/eval`, json("POST", {}));
  await fetch(`${url}/api/setup/eval`, { method: "DELETE" });
  const done = await finished(url);
  assert.equal(done.state, "done");
  assert.match(done.report, /[Ss]ustabdyta?s? rankiniu būdu/);
});

test("full check: every feature is tried separately and reported on its own", async (t) => {
  const upstream = await startFakeUpstream({
    openai: (step, body) => {
      const text = JSON.stringify(body.input);
      if (body.tools?.some((tool) => tool.type === "code_interpreter")) {
        return { status: 400, errorBody: { error: { message: "Unsupported tool for key sk-live-abcdef123456: code_interpreter", type: "invalid_request_error" } } };
      }
      if (text.includes("input_image")) return { text: "Red." };
      if (text.includes("input_file")) return { text: "1284.50" };
      return { text: "OK" };
    },
  });
  t.after(upstream.close);
  const dir = await mkdtemp(path.join(os.tmpdir(), "trijule-env-"));
  const url = await startApp(t, { OPENAI_BASE_URL: upstream.env.OPENAI_BASE_URL }, { envFile: path.join(dir, ".env") });
  assert.equal((await fetch(`${url}/api/setup/diagnose`, json("POST", { provider: "chatgpt" }))).status, 400);
  await save(url, "chatgpt", KEYS.good);

  const report = await (await fetch(`${url}/api/setup/diagnose`, json("POST", { provider: "chatgpt" }))).json();
  assert.deepEqual(
    report.results.map((r) => [r.name, r.state]),
    [
      ["Pigus modelis smulkiems darbams (gpt-6-luna)", "ok"],
      ["Kasdienis modelis (gpt-6.2-sol)", "ok"],
      ["Stipriausias modelis giliam keliui (gpt-6.2-astra)", "ok"],
      ["Nuotraukos", "ok"],
      ["PDF failai", "ok"],
      ["Paieška internete", "ok"],
      ["Kodo vykdymas (naudojamas atsakymams tikrinti)", "fail"],
    ],
  );
  // The provider's own words are passed on, minus anything key-like.
  assert.equal(report.results.at(-1).detail, "API klaida 400: Unsupported tool for key •••: code_interpreter");
  assert.ok(report.usd > 0);
  assert.doesNotMatch(JSON.stringify(report), /sk-good|sk-live/);

  // The picture sent to the models really is a PNG of the stated size.
  const png = redSquarePng();
  assert.deepEqual([...png.subarray(0, 8)], [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
  assert.deepEqual([png.readUInt32BE(16), png.readUInt32BE(20)], [64, 64]);
  const idatLength = png.readUInt32BE(33);
  assert.equal(zlib.inflateSync(png.subarray(41, 41 + idatLength)).length, 64 * (1 + 64 * 3));
  assert.equal(png.readUInt32BE(29), zlib.crc32(png.subarray(12, 29)));
});

test("full check: a reply that does not prove the feature worked is flagged, and a dead key stops early", async (t) => {
  const { url } = await startSetup(t);
  await save(url, "grok", KEYS.good);
  // The stand-in answers every request with the same sentence.
  const vague = await (await fetch(`${url}/api/setup/diagnose`, json("POST", { provider: "grok" }))).json();
  const states = Object.fromEntries(vague.results.map((r) => [r.name, r.state]));
  assert.equal(states["Nuotraukos"], "warn");
  assert.equal(states["Paieška internete"], "ok");
  assert.match(vague.results.find((r) => r.name === "Nuotraukos").detail, /spalvos neatpažino \(atsakymas: „Atsakymas iš xai\.“\)/);
  // Grok uses one model for both tiers, so it is checked once.
  assert.equal(vague.results.filter((r) => r.name.includes("modelis")).length, 2);

  await save(url, "claude", KEYS.poor);
  const broke = await (await fetch(`${url}/api/setup/diagnose`, json("POST", { provider: "claude" }))).json();
  assert.deepEqual(broke.results.map((r) => r.state), ["fail"]);
  assert.match(broke.results[0].detail, /paskyroje nėra lėšų/);
});

test("setup: a key is kept when the trial request fails for a reason that is not the key", async (t) => {
  const upstream = await startFakeUpstream({
    openai: () => ({ status: 400, errorBody: { error: { message: "Unsupported parameter: 'reasoning.effort' is not supported with this model.", type: "invalid_request_error" } } }),
    anthropic: () => ({ status: 529, errorBody: { type: "error", error: { type: "overloaded_error", message: "Overloaded" } } }),
  });
  t.after(upstream.close);
  const dir = await mkdtemp(path.join(os.tmpdir(), "trijule-env-"));
  const { OPENAI_BASE_URL, ANTHROPIC_BASE_URL } = upstream.env;
  const url = await startApp(t, { OPENAI_BASE_URL, ANTHROPIC_BASE_URL, API_MAX_RETRIES: "0" }, { envFile: path.join(dir, ".env") });

  const odd = await save(url, "chatgpt", KEYS.good);
  assert.deepEqual([odd.status, odd.saved], ["other", true]);
  assert.match(odd.message, /^Rakto OpenAI neatmetė, bet bandomoji užklausa nepavyko: API klaida 400: Unsupported parameter.*Išsamią patikrą.*Raktas išsaugotas\.$/);
  const busy = await save(url, "claude", KEYS.good);
  assert.deepEqual([busy.status, busy.saved], ["provider", true]);
  // With the key kept, the fuller check can be run and shows what fails.
  const report = await (await fetch(`${url}/api/setup/diagnose`, json("POST", { provider: "chatgpt" }))).json();
  assert.ok(report.results.every((r) => r.state === "fail" && /Unsupported parameter/.test(r.detail)));
});

test("small measurement never plans to spend more than is left of the month", async (t) => {
  const resultsDir = await mkdtemp(path.join(os.tmpdir(), "trijule-results-"));
  const { url } = await startSetup(t, { env: { MONTHLY_BUDGET_USD: "1" }, options: { miniEvalOptions: { resultsDir } } });
  await save(url, "chatgpt", KEYS.good);
  const before = await (await fetch(`${url}/api/setup/eval`)).json();
  assert.ok(before.limitUsd <= 1 && before.limitUsd > 0.9);
  assert.ok(Math.abs(before.maxUsd - (before.limitUsd + before.overshootUsd)) < 0.011);
  await fetch(`${url}/api/setup/eval`, json("POST", {}));
  const done = await finished(url);
  const month = (await (await fetch(`${url}/api/config`)).json()).budget;
  assert.ok(month.spentUsd <= 1 + before.overshootUsd, String(month.spentUsd));
  assert.equal(done.state, "done");
});
