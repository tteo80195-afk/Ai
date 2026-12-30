// The final version: one window, one model on this computer, no keys.
import test from "node:test";
import assert from "node:assert/strict";
import http from "node:http";
import { createLocal, isCloudModel } from "../src/providers/local.js";
import { localAddress, localEnv } from "../src/local/settings.js";
import { startApp } from "./helpers/app.js";
import { ask, startModel } from "./helpers/local-model.js";

const DEFAULT = "qwen2.5-coder:7b";

// A stand-in for Ollama with these models installed.
async function installed(t, models, content = "Labas!") {
  const requests = [];
  const server = http.createServer(async (req, res) => {
    if (req.url === "/api/tags") return res.end(JSON.stringify({ models }));
    const chunks = [];
    for await (const chunk of req) chunks.push(chunk);
    requests.push(JSON.parse(Buffer.concat(chunks).toString("utf8")));
    res.end(JSON.stringify({ message: { content }, done: true }) + "\n");
  });
  await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
  t.after(() => new Promise((resolve) => (server.closeAllConnections(), server.close(resolve))));
  return { requests, url: `http://127.0.0.1:${server.address().port}` };
}

const get = async (url, path) => fetch(url + path);

test("only an Ollama on this computer is used, and no key is carried along", () => {
  for (const [given, used] of [[undefined, "http://127.0.0.1:11434"], ["localhost:5000", "http://localhost:5000"], ["http://[::1]:7/", "http://[::1]:7"], ["http://evil.example:11434", "http://127.0.0.1:11434"], ["http://10.0.0.5:11434", "http://127.0.0.1:11434"], ["https://127.0.0.1.evil.example", "http://127.0.0.1:11434"], ["http://127.0.0.1@evil.example", "http://127.0.0.1:11434"], ["::", "http://127.0.0.1:11434"]]) {
    assert.equal(localAddress(given), used, String(given));
  }
  const kept = localEnv({ OPENAI_API_KEY: "sk-a", ANTHROPIC_API_KEY: "sk-b", XAI_API_KEY: "x", GITHUB_TOKEN: "g", ACCESS_PASSWORD: "p", HOST: "0.0.0.0" });
  assert.deepEqual(kept, { OLLAMA_URL: "http://127.0.0.1:11434", OLLAMA_MODEL: DEFAULT, OLLAMA_NUM_CTX: "12288", HOST: "127.0.0.1" });
});

test("a cloud model is never used, installed or asked for", async (t) => {
  for (const entry of [{ name: "gpt-oss:120b-cloud" }, { name: "qwen3-coder:cloud" }, { name: "x:latest", remote_host: "https://ollama.com:443" }, { name: "y:7b", remote_model: "z" }]) assert.ok(isCloudModel(entry), entry.name);
  for (const entry of [{ name: DEFAULT }, { name: "cloudy:7b" }, { name: "my-cloud-helper:3b" }]) assert.ok(!isCloudModel(entry), entry.name);

  const only = await installed(t, [{ name: "gpt-oss:120b-cloud" }, { name: "x:latest", remote_host: "https://ollama.com" }]);
  assert.equal((await createLocal({ OLLAMA_URL: only.url }).status()).model, null);
  assert.equal((await createLocal({ OLLAMA_URL: only.url, OLLAMA_MODEL: "gpt-oss:120b-cloud" }).status()).model, null);
  await assert.rejects(createLocal({ OLLAMA_URL: only.url, OLLAMA_MODEL: "gpt-oss:120b-cloud" }, { required: true }).run({ system: "s", messages: [{ role: "user", content: "u" }] }));
  assert.equal(only.requests.length, 0);
});

test("the one model is the one asked for, and no other stands in for it", async (t) => {
  const other = await installed(t, [{ name: "llama3:latest" }]);
  const url = await startApp(t, { OLLAMA_URL: other.url }, { galutine: true });
  const config = await (await get(url, "/api/config")).json();
  assert.deepEqual(config.local, { reachable: true, model: null, wanted: DEFAULT });
  const { events } = await ask(url, "Labas, kaip sekasi?");
  assert.match(JSON.stringify(events), /qwen2\.5-coder:7b“ neatsisiųstas/);
  assert.equal(other.requests.length, 0);
});

test("every request gives the model the same memory, set by us", async (t) => {
  const model = await installed(t, [{ name: DEFAULT }]);
  const url = await startApp(t, { OLLAMA_URL: model.url }, { galutine: true });
  await ask(url, "Labas, kaip sekasi?");
  await ask(url, "už 3 bilietus sumokėjau 21 eurą, kiek kainuoja vienas");
  assert.ok(model.requests.length >= 2);
  for (const request of model.requests) {
    assert.equal(request.model, DEFAULT);
    assert.equal(request.options.num_ctx, 12288);
    assert.equal(request.keep_alive, "30m");
  }
  // the translator leaves nothing to chance
  const translator = model.requests.find((request) => request.messages.at(-1).content.startsWith("Klausimas: "));
  assert.equal(translator?.options.temperature, 0);
});

test("old messages are left out before the model would silently lose them", async (t) => {
  const model = await installed(t, [{ name: DEFAULT }]);
  const local = createLocal({ OLLAMA_URL: model.url, OLLAMA_NUM_CTX: "4096" });
  const long = (n) => ({ role: n % 2 ? "assistant" : "user", content: `${n} ${"žodis ".repeat(500)}` });
  await local.run({ system: "s", messages: [long(0), long(1), long(2), long(3), { role: "user", content: "paskutinis" }] });
  const sent = model.requests[0].messages;
  assert.equal(sent[0].role, "system");
  assert.equal(sent.at(-1).content, "paskutinis");
  assert.ok(sent.length < 6 && sent.length >= 2, String(sent.length));
  await assert.rejects(local.run({ system: "s", messages: [{ role: "user", content: "a".repeat(20000) }] }), /per ilga/);
  assert.equal(model.requests.length, 1);
});

test("one window: four parts, each shown only inside our own page", async (t) => {
  const url = await startApp(t, { OLLAMA_URL: "http://127.0.0.1:9" }, { galutine: true });
  const shell = await (await get(url, "/")).text();
  for (const part of ["/skaiciuotuvas.html", "/index.html", "/kurti.html", "/projektai.html"]) assert.ok(shell.includes(`data-src="${part}"`), part);
  for (const path of ["/index.html", "/skaiciuotuvas.html", "/zaidimai.html"]) {
    const response = await get(url, path);
    assert.match(response.headers.get("content-security-policy"), /frame-ancestors 'self'/, path);
    assert.equal(response.headers.get("x-frame-options"), "SAMEORIGIN", path);
  }
  // the setup page for keys does not exist here
  assert.equal((await get(url, "/api/setup")).status, 404);
  const config = await (await get(url, "/api/config")).json();
  assert.equal(config.offline, true);
  assert.equal(config.setup, false);
});

test("outside the final version nothing changes", async (t) => {
  const url = await startApp(t, {}, {});
  assert.match((await get(url, "/")).headers.get("content-security-policy"), /frame-ancestors 'none'/);
  assert.equal((await (await get(url, "/api/config")).json()).galutine, undefined);
});
