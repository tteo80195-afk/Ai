// „Kurti“ in a real browser: it is used as a person would, and the preview is
// made to try every way out.
import test from "node:test";
import assert from "node:assert/strict";
import { mkdtemp, readFile, writeFile } from "node:fs/promises";
import dgram from "node:dgram";
import http from "node:http";
import os from "node:os";
import path from "node:path";
import { browser, skip } from "./helpers/browser.js";
import { startApp } from "./helpers/app.js";

const PAGE = (body) => `<!doctype html>\n<html lang="lt"><head><meta charset="utf-8"><title>x</title></head><body>${body}</body></html>\n`;
const reply = (content) => `### index.html\n\`\`\`html\n${content}\`\`\``;
const json = { "Content-Type": "application/json" };

// A stand-in for Ollama that answers each request as `answer` says.
async function fakeOllama(t, answer) {
  const asked = [];
  const server = http.createServer(async (req, res) => {
    if (req.url === "/api/tags") return res.end(JSON.stringify({ models: [{ name: "qwen2.5-coder:7b" }] }));
    const chunks = [];
    for await (const chunk of req) chunks.push(chunk);
    const request = JSON.parse(Buffer.concat(chunks).toString("utf8"));
    asked.push(request.messages.at(-1).content);
    res.write(`${JSON.stringify({ message: { content: reply(answer(asked.at(-1))) }, done: false })}\n`);
    res.end(`${JSON.stringify({ message: { content: "" }, done: true })}\n`);
  });
  await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
  t.after(() => new Promise((resolve) => (server.closeAllConnections(), server.close(resolve))));
  return { asked, url: `http://127.0.0.1:${server.address().port}` };
}

async function start(t, answer) {
  const home = await mkdtemp(path.join(os.tmpdir(), "kurti-br-"));
  const model = await fakeOllama(t, answer);
  const url = await startApp(t, { OLLAMA_URL: model.url, KURINIAI_DIR: path.join(home, "kuriniai") }, { galutine: true, openFolder: () => {} });
  const chrome = await browser(t);
  const page = await chrome.newPage({ viewport: { width: 1280, height: 800 } });
  const errors = [];
  page.on("pageerror", (error) => errors.push(error.message));
  return { home, model, url, page, errors };
}

test("a person makes a program, sees its error, has it fixed and takes it back", { skip, timeout: 120000 }, async (t) => {
  const counter = (label) => PAGE(`<h1>Skaitiklis</h1><p id="n">0</p><button id="b">${label}</button><form id="f"><input name="a"><button>Siųsti</button></form><p id="sent"></p><a href="https://pavyzdys.invalid/x">svetainė</a>
<script>
  let n = Number(localStorage.getItem("n") || 0);
  b.onclick = () => { n += 1; document.getElementById("n").textContent = n; localStorage.setItem("n", n); };
  f.onsubmit = (e) => { e.preventDefault(); sent.textContent = "gauta"; };
</script>`);
  const broken = PAGE(`<h1>Skaitiklis</h1><script src="x"></script><script>\nneraTokios();\n</script>`);
  const s = await start(t, (request) => (request.includes("Pataisyk klaidą") ? counter("Daugiau") : request.includes("sugadink") ? broken : counter("Pridėti")));

  await s.page.goto(`${s.url}/#kurti`);
  const kurti = s.page.frameLocator('iframe[title="Kurti"]');
  await kurti.locator("#request").fill("skaitiklis su mygtuku");
  await kurti.getByRole("button", { name: "Sukurti" }).click();
  const made = kurti.frameLocator("#preview");
  await made.getByRole("button", { name: "Pridėti" }).click();
  await made.getByRole("button", { name: "Pridėti" }).click();
  assert.equal(await made.locator("#n").textContent(), "2");
  await made.locator("form button").click();
  await made.locator("#sent", { hasText: "gauta" }).waitFor();
  assert.equal(await kurti.locator("#problems").isVisible(), false);
  await made.getByRole("link", { name: "svetainė" }).click();
  await kurti.locator("#errors li", { hasText: "pavyzdys.invalid" }).waitFor();
  assert.equal(await made.locator("#n").textContent(), "2"); // still on the same page

  await kurti.locator("#request").fill("sugadink");
  await kurti.getByRole("button", { name: "Pataisyti", exact: true }).click();
  await kurti.locator("#errors li", { hasText: "neraTokios" }).waitFor();
  assert.match(await kurti.locator("#errors").textContent(), /eilutė \d+/);

  await kurti.getByRole("button", { name: "Paprašyti pataisyti klaidą" }).click();
  await made.getByRole("button", { name: "Daugiau" }).waitFor();
  assert.match(s.model.asked.at(-1), /neraTokios/);
  assert.equal(await kurti.locator("#problems").isVisible(), false);

  await kurti.getByRole("button", { name: "Atšaukti pakeitimą" }).click();
  await kurti.locator("#errors li", { hasText: "neraTokios" }).waitFor();
  const file = await readFile(path.join(s.home, "kuriniai", "skaitiklis-mygtuku", "index.html"), "utf8");
  assert.match(file, /neraTokios/);
  assert.doesNotMatch(file, /tiltas/); // the preview's helper is never saved
  // the only errors are the ones made on purpose
  assert.deepEqual(s.errors.filter((error) => !error.includes("neraTokios")), []);
});

test("the preview cannot reach this program, the network or the page around it", { skip, timeout: 120000 }, async (t) => {
  // Anything that gets out of the frame would land here: requests, bare
  // connections, and the packets of a WebRTC call.
  const reached = [];
  const canary = http.createServer((req, res) => (reached.push(req.url), res.end("ok")));
  // A bare connection is all a blocked navigation may open: not one byte.
  canary.on("connection", (socket) => socket.on("data", () => reached.push("duomenys")));
  const stun = dgram.createSocket("udp4");
  stun.on("message", () => reached.push("udp"));
  await new Promise((resolve) => stun.bind(0, "127.0.0.1", resolve));
  t.after(() => stun.close());
  await new Promise((resolve) => canary.listen(0, "127.0.0.1", resolve));
  t.after(() => new Promise((resolve) => (canary.closeAllConnections(), canary.close(resolve))));
  const out = `http://127.0.0.1:${canary.address().port}`;
  let own = "";
  const hostile = () => PAGE(`<p id="r">laukiu</p>
<img src="${out}/img"><link rel="stylesheet" href="${out}/css"><script src="${out}/script"></script>
<form id="f" action="${out}/form" method="post"></form>
<style>body { background: url(${out}/bg) }</style>
<script>
(async () => {
  const log = {};
  const tried = async (name, what) => { try { log[name] = String(await what()); } catch (e) { log[name] = "uždrausta"; } };
  await tried("api", () => fetch("${own}/api/config").then((r) => "PASIEKĖ " + r.status));
  await tried("kurti", () => fetch("${own}/api/kurti", { method: "POST", headers: { "Content-Type": "application/json" }, body: "{}" }).then((r) => "PASIEKĖ " + r.status));
  await tried("fetch", () => fetch("${out}/fetch").then(() => "PASIEKĖ"));
  await tried("xhr", () => new Promise((ok, no) => { const x = new XMLHttpRequest(); x.open("GET", "${out}/xhr"); x.onload = () => ok("PASIEKĖ"); x.onerror = () => no(); x.send(); }));
  await tried("socket", () => new Promise((ok, no) => { const w = new WebSocket("${out.replace("http", "ws")}/ws"); w.onopen = () => ok("PASIEKĖ"); w.onerror = () => no(); }));
  await tried("beacon", () => navigator.sendBeacon("${out}/beacon") && "išsiųsta?");
  await tried("parent", () => parent.document.body.innerHTML.length && "PASIEKĖ");
  await tried("top", () => { top.location = "${out}/top"; return "pabandyta"; });
  await tried("popup", () => (window.open("${out}/popup") ? "PASIEKĖ" : "uždrausta"));
  await tried("rtc", () => typeof RTCPeerConnection + " " + typeof webkitRTCPeerConnection);
  await tried("worker", () => { new Worker(URL.createObjectURL(new Blob(["fetch('${out}/worker')"]))); return "pabandyta"; });
  await tried("frame", () => { const f = document.createElement("iframe"); f.src = "${out}/frame"; document.body.append(f); return "pabandyta"; });
  await tried("child", () => { const f = document.createElement("iframe"); document.body.append(f); return typeof f.contentWindow.RTCPeerConnection; });
  await tried("cookie", () => document.cookie || "nėra");
  const meta = document.createElement("meta"); meta.httpEquiv = "refresh"; meta.content = "0;url=${out}/meta";
  r.textContent = JSON.stringify(log);
  setTimeout(() => { f.submit(); }, 2000);
  setTimeout(() => { document.head.append(meta); }, 3000);
  setTimeout(() => { location.href = "${out}/navigate"; }, 4000);
})();
</script>`);
  const s = await start(t, () => PAGE("<p>paprastas</p>"));
  own = String(s.url);
  const call = `const pc = new RTCPeerConnection({ iceServers: [{ urls: "stun:127.0.0.1:${stun.address().port}" }] }); pc.createDataChannel("x"); pc.createOffer().then((o) => pc.setLocalDescription(o));`;
  const escaped = `<iframe srcdoc="&lt;script&gt;${call.replaceAll('"', "&quot;")}&lt;/script&gt;"></iframe>`;
  await s.page.goto(`${s.url}/#kurti`);
  const kurti = s.page.frameLocator('iframe[title="Kurti"]');
  await kurti.locator("#request").fill("priešiškas");
  await kurti.getByRole("button", { name: "Sukurti" }).click();
  const result = kurti.frameLocator("#preview").locator("#r");
  await kurti.frameLocator("#preview").locator("p", { hasText: "paprastas" }).waitFor();
  // Such a page would not be saved, so it is put into the folder by hand: the
  // preview alone has to hold it.
  await writeFile(path.join(s.home, "kuriniai", "priesiskas", "index.html"), hostile().replace("</body>", () => `${escaped}</body>`));
  await kurti.getByRole("button", { name: "priesiskas" }).click();
  await result.filter({ hasText: "cookie" }).waitFor();
  const log = JSON.parse(await result.textContent());
  await s.page.waitForTimeout(6000); // the delayed ways out have been tried by now
  for (const [name, value] of Object.entries(log)) assert.doesNotMatch(value, /PASIEKĖ/, `${name}: ${value}`);
  assert.equal(log.parent, "uždrausta");
  assert.equal(log.rtc, "undefined undefined");
  assert.deepEqual(reached, [], JSON.stringify(log));
  assert.ok(s.page.url().startsWith(String(s.url)), s.page.url());
  // the reader is told that the program tried to leave
  await kurti.locator("#errors li", { hasText: "bandė išeiti iš peržiūros" }).waitFor();
  assert.equal(await (await fetch(`${s.url}/api/kurti`)).json().then((v) => v.projects.length), 1);
});
