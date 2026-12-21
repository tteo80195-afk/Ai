import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import path from "node:path";
import { startupProblem } from "../server.js";
import { startFakeUpstream } from "./helpers/fake-upstream.js";
import { post, readEvents, startApp } from "./helpers/app.js";

test("serves the page and reports which models are connected", async (t) => {
  const upstream = await startFakeUpstream();
  t.after(upstream.close);
  const { XAI_API_KEY, XAI_BASE_URL, ...withoutGrok } = upstream.env;
  const url = await startApp(t, withoutGrok);

  const page = await fetch(url);
  assert.equal(page.status, 200);
  assert.match(await page.text(), /<title>Trijulė<\/title>/);

  const config = await (await fetch(`${url}/api/config`)).json();
  assert.deepEqual(
    config.providers.map((p) => [p.id, p.configured, p.model]),
    [
      ["chatgpt", true, "gpt-6.2-sol"],
      ["claude", true, "claude-sonnet-5-5"],
      ["grok", false, null],
    ],
  );
  // Grok is missing, so the live mode falls to the next model in its order.
  assert.deepEqual(
    config.modes.map((m) => [m.id, m.lead]),
    [
      ["chat", "chatgpt"],
      ["code", "claude"],
      ["live", "chatgpt"],
      ["learn", "chatgpt"],
      ["texts", "claude"],
    ],
  );
});

test("streams a fused answer with its cost and records it in the month's ledger", async (t) => {
  const upstream = await startFakeUpstream();
  t.after(upstream.close);
  const url = await startApp(t, { ...upstream.env, MONTHLY_BUDGET_USD: "5" });

  const response = await post(url, {
    mode: "code",
    depth: "balanced",
    messages: [{ role: "user", content: "Parašyk funkciją" }],
  });
  assert.equal(response.status, 200);
  assert.match(response.headers.get("content-type"), /text\/event-stream/);

  const events = await readEvents(response);
  const answer = events.filter((e) => e.name === "final_delta").map((e) => e.data.text).join("");
  assert.equal(answer, "Atsakymas iš anthropic.");
  assert.deepEqual(events.find((e) => e.name === "done").data, { lead: "claude", depth: "balanced", truncated: false });

  // 3 calls of 1000 in + 200 out: sonnet 0.004, sol 0.004, grok 0.0032
  const cost = events.at(-1);
  assert.equal(cost.name, "cost");
  assert.equal(cost.data.calls, 3);
  assert.ok(Math.abs(cost.data.usd - 0.0112) < 1e-9);
  assert.ok(Math.abs(cost.data.month.spentUsd - 0.0112) < 1e-9);
  assert.equal(cost.data.month.limitUsd, 5);

  const ledger = JSON.parse(await readFile(path.join(url.dataDir, "ledger.json"), "utf8"));
  const [month] = Object.values(ledger.months);
  assert.equal(month.requests, 1);
  const config = await (await fetch(`${url}/api/config`)).json();
  assert.ok(Math.abs(config.budget.remainingUsd - (5 - 0.0112)) < 1e-9);
});

test("refuses new questions once the month's limit is reached", async (t) => {
  const upstream = await startFakeUpstream();
  t.after(upstream.close);
  const url = await startApp(t, { ...upstream.env, MONTHLY_BUDGET_USD: "0.01" });
  const ask = () => post(url, { mode: "chat", depth: "balanced", messages: [{ role: "user", content: "Klausimas" }] });

  const first = await ask();
  assert.equal(first.status, 200);
  await first.text(); // the cost is recorded when the answer ends
  const refused = await ask();
  assert.equal(refused.status, 402);
  assert.match((await refused.json()).error, /išlaidų riba \(0\.01 USD\)/);
  assert.equal(upstream.requests.openai.length, 1);
});

test("rejects malformed requests", async (t) => {
  const url = await startApp(t, {});
  const cases = [
    "not json",
    { mode: "nope", messages: [{ role: "user", content: "x" }] },
    { mode: "chat", messages: [] },
    { mode: "chat", messages: [{ role: "system", content: "x" }] },
    { mode: "chat", messages: [{ role: "user", content: "  " }] },
    { mode: "chat", messages: [{ role: "assistant", content: "x" }] },
    { mode: "constructor", messages: [{ role: "user", content: "x" }] },
    { mode: "chat", depth: "bottomless", messages: [{ role: "user", content: "x" }] },
  ];
  for (const body of cases) {
    const response = await post(url, body);
    assert.equal(response.status, 400, JSON.stringify(body));
    assert.ok((await response.json()).error);
  }
});

test("does not serve files outside the public folder", async (t) => {
  const url = await startApp(t, {});
  for (const path of ["/../server.js", "/%2e%2e/package.json", "/..%2f.env.example"]) {
    const response = await fetch(url + path);
    assert.equal(response.status, 404, path);
  }
});

test("asks for the password when one is set", async (t) => {
  const url = await startApp(t, { ACCESS_PASSWORD: "slaptas" });
  assert.equal((await fetch(`${url}/api/config`)).status, 401);
  assert.equal(
    (await fetch(`${url}/api/config`, { headers: { Authorization: "Bearer blogas" } })).status,
    401,
  );
  assert.equal(
    (await fetch(`${url}/api/config`, { headers: { Authorization: "Bearer slaptas" } })).status,
    200,
  );
  // The page itself stays reachable so it can ask for the password.
  assert.equal((await fetch(url)).status, 200);
});

test("refuses to be reachable from other machines without a password", () => {
  assert.equal(startupProblem({}), null);
  assert.equal(startupProblem({ HOST: "localhost" }), null);
  assert.match(startupProblem({ HOST: "0.0.0.0" }), /ACCESS_PASSWORD/);
  assert.match(startupProblem({ HOST: "192.168.1.5" }), /ACCESS_PASSWORD/);
  assert.equal(startupProblem({ HOST: "0.0.0.0", ACCESS_PASSWORD: "slaptas" }), null);
});
