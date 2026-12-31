import test from "node:test";
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { startFakeUpstream } from "./helpers/fake-upstream.js";
import { post, startApp } from "./helpers/app.js";
import { noRepository } from "./helpers/git.js";

const ROOT = fileURLToPath(new URL("..", import.meta.url));

test("no API key or private key is committed", { skip: noRepository }, () => {
  const tracked = execFileSync("git", ["ls-files", "-z"], { cwd: ROOT, encoding: "utf8" }).split("\0").filter(Boolean);
  assert.ok(tracked.length > 10);
  assert.ok(!tracked.includes(".env"), ".env must not be tracked");
  assert.ok(!tracked.some((file) => file.startsWith("data/")), "data/ must not be tracked");

  const ignored = readFileSync(`${ROOT}.gitignore`, "utf8").split("\n");
  for (const entry of [".env", "data/"]) assert.ok(ignored.includes(entry), `${entry} must be in .gitignore`);

  const secrets = [
    /sk-ant-[A-Za-z0-9_-]{20,}/,
    /sk-(proj-)?[A-Za-z0-9_-]{32,}/,
    /xai-[A-Za-z0-9]{32,}/,
    /AKIA[0-9A-Z]{16}/,
    /gh[pousr]_[A-Za-z0-9]{30,}/,
    /-----BEGIN [A-Z ]*PRIVATE KEY-----/,
  ];
  for (const file of tracked) {
    if (/\.(png|ico|jpg|webp)$/.test(file)) continue;
    const text = readFileSync(ROOT + file, "utf8");
    for (const pattern of secrets) assert.doesNotMatch(text, pattern, `${file} looks like it contains a secret`);
  }
});

test("keys never reach the browser", async (t) => {
  const upstream = await startFakeUpstream();
  t.after(upstream.close);
  const url = await startApp(t, { ...upstream.env, OPENAI_API_KEY: "sk-test-SECRET-VALUE" });
  for (const path of ["/", "/app.js", "/api/config"]) {
    assert.doesNotMatch(await (await fetch(url + path)).text(), /SECRET-VALUE|test-key/);
  }
});

test("every response carries the browser protections", async (t) => {
  const url = await startApp(t, {});
  for (const path of ["/", "/api/config", "/missing"]) {
    const { headers } = await fetch(url + path);
    assert.match(headers.get("content-security-policy"), /default-src 'self'.*frame-ancestors 'none'/);
    assert.equal(headers.get("x-content-type-options"), "nosniff");
    assert.equal(headers.get("referrer-policy"), "no-referrer");
  }
  const page = await (await fetch(url)).text();
  // Nothing inline for the policy to forbid.
  assert.doesNotMatch(page, /<script(?![^>]*\bsrc=)|\son\w+=|style="/i);
});

test("requests made by other websites are refused", async (t) => {
  const upstream = await startFakeUpstream();
  t.after(upstream.close);
  const url = await startApp(t, upstream.env);
  const body = { mode: "chat", depth: "fast", messages: [{ role: "user", content: "x" }] };

  const cases = [
    { Origin: "https://evil.example" },
    { "Sec-Fetch-Site": "cross-site" },
    { "Sec-Fetch-Site": "same-site" },
    { Origin: "null" },
    // A form post or no-cors fetch can only send these content types.
    { "Content-Type": "text/plain" },
    { "Content-Type": "application/x-www-form-urlencoded" },
  ];
  for (const headers of cases) {
    const response = await post(url, body, headers);
    assert.equal(response.status, 403, JSON.stringify(headers));
  }
  assert.equal(upstream.requests.openai.length, 0);

  const sameOrigin = await post(url, body, { Origin: url, "Sec-Fetch-Site": "same-origin" });
  assert.equal(sameOrigin.status, 200);
});

test("without a password, a request addressed to another host name is refused", async (t) => {
  const url = await startApp(t, {});
  const port = new URL(url).port;
  const viaRebinding = await fetch(`${url}/api/config`, { headers: { Host: `evil.example:${port}` } }).catch(() => null);
  // fetch() does not allow overriding Host, so talk HTTP directly.
  const http = await import("node:http");
  const status = (host) =>
    new Promise((resolve) => {
      http.get({ host: "127.0.0.1", port, path: "/api/config", headers: { Host: host } }, (res) => resolve(res.statusCode)).on("error", () => resolve(0));
    });
  assert.equal(await status(`evil.example:${port}`), 403);
  assert.equal(await status(`localhost:${port}`), 200);
  assert.equal(await status(`127.0.0.1:${port}`), 200);
  assert.ok(viaRebinding === null || viaRebinding.status !== 500);

  // With a password the host name is the deployment's own business.
  const guarded = await startApp(t, { ACCESS_PASSWORD: "slaptas" });
  const guardedPort = new URL(guarded).port;
  const guardedStatus = await new Promise((resolve) => {
    http.get(
      { host: "127.0.0.1", port: guardedPort, path: "/api/config", headers: { Host: "trijule.example", Authorization: "Bearer slaptas" } },
      (res) => resolve(res.statusCode),
    );
  });
  assert.equal(guardedStatus, 200);
});

test("requests are rate limited", async (t) => {
  const upstream = await startFakeUpstream();
  t.after(upstream.close);
  const url = await startApp(t, upstream.env, { rateLimits: { chat: 2, upload: 1, other: 600 } });
  const ask = () => post(url, { mode: "chat", depth: "fast", messages: [{ role: "user", content: "x" }] });
  const statuses = [];
  for (let i = 0; i < 3; i++) {
    const response = await ask();
    statuses.push(response.status);
    await response.text();
  }
  assert.deepEqual(statuses, [200, 200, 429]);
  // Other parts of the app keep working.
  assert.equal((await fetch(`${url}/api/config`)).status, 200);
});

test("a JSON body of the wrong kind is refused with 400 on every route, never a server error", async (t) => {
  const { mkdtemp } = await import("node:fs/promises");
  const os = await import("node:os");
  const path = await import("node:path");
  const dir = await mkdtemp(path.join(os.tmpdir(), "trijule-env-"));
  const url = await startApp(t, {}, { envFile: path.join(dir, ".env") });
  const routes = [
    ["POST", "/api/chat"],
    ["POST", "/api/memory"],
    ["PUT", "/api/memory"],
    ["POST", "/api/setup/key"],
    ["POST", "/api/setup/check"],
    ["POST", "/api/setup/diagnose"],
    ["PUT", "/api/setup/budget"],
  ];
  const bodies = ["null", "[]", "[1,2]", '"tekstas"', "42", "true", "", "{", '{"a":'];
  for (const [method, route] of routes) {
    for (const body of bodies) {
      const response = await fetch(url + route, { method, headers: { "Content-Type": "application/json" }, body });
      assert.equal(response.status, 400, `${method} ${route} with ${body || "(empty)"}`);
      assert.ok((await response.json()).error);
    }
  }
  // Objects with fields of the wrong type are refused too, not crashed on.
  const odd = [
    ["POST", "/api/chat", { mode: "chat", messages: "labas" }],
    ["POST", "/api/chat", { mode: "chat", messages: [null] }],
    ["POST", "/api/chat", { mode: "chat", messages: [{ role: "user", content: ["x"] }] }],
    ["POST", "/api/chat", { mode: "chat", messages: [{ role: "user", content: "x", attachments: "abc" }] }],
    ["POST", "/api/chat", { mode: ["chat"], messages: [{ role: "user", content: "x" }] }],
    ["POST", "/api/chat", { mode: "chat", depth: 5, messages: [{ role: "user", content: "x" }] }],
    ["POST", "/api/memory", { text: { a: 1 } }],
    ["POST", "/api/memory", { text: 7 }],
    ["POST", "/api/setup/key", { provider: {}, key: [] }],
    ["POST", "/api/setup/diagnose", { provider: ["chatgpt"] }],
  ];
  for (const [method, route, body] of odd) {
    const response = await fetch(url + route, { method, headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
    assert.ok(response.status === 400 || (route === "/api/setup/key" && response.status === 200), `${method} ${route} ${JSON.stringify(body)} gave ${response.status}`);
  }
  // These accept odd values by design: they mean "off" and "no limit".
  assert.equal((await fetch(`${url}/api/memory`, { method: "PUT", headers: { "Content-Type": "application/json" }, body: '{"enabled":"taip"}' })).status, 200);
  assert.equal((await fetch(`${url}/api/setup/budget`, { method: "PUT", headers: { "Content-Type": "application/json" }, body: '{"usd":"daug"}' })).status, 200);
  assert.equal((await (await fetch(`${url}/api/setup`)).json()).budgetUsd, null);
  assert.equal((await fetch(`${url}/api/config`)).status, 200);
});
