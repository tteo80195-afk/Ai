// „Kurti“: what the model writes becomes files in one folder, or nothing.
import test from "node:test";
import assert from "node:assert/strict";
import { existsSync } from "node:fs";
import { mkdtemp, mkdir, readFile, readdir, rm, symlink, writeFile } from "node:fs/promises";
import http from "node:http";
import os from "node:os";
import path from "node:path";
import { checkFiles, createStudio, isFileName, isName, parseReply, slug } from "../src/local/kurti.js";
import { previewHtml, previewPolicy } from "../src/local/preview.js";
import { startApp, readEvents } from "./helpers/app.js";

const PAGE = (body = "<p>Labas</p>") => `<!doctype html>\n<html><head><meta charset="utf-8"><title>x</title></head><body>${body}</body></html>\n`;
const reply = (files) => Object.entries(files).map(([name, content]) => `### ${name}\n\`\`\`${name.split(".").at(-1)}\n${content.replace(/\n?$/, "\n")}\`\`\``).join("\n\n");

// A studio whose model says, in turn, what `replies` hold.
async function studio(t, replies, extra = {}) {
  const home = await mkdtemp(path.join(os.tmpdir(), "kurti-"));
  const asked = [];
  const provider = {
    async run(request) {
      asked.push(request);
      const next = replies.shift();
      if (next instanceof Error) throw next;
      if (typeof next === "function") return next(request);
      return { text: next ?? "nežinau", truncated: false };
    },
  };
  const root = path.join(home, "kuriniai");
  const made = createStudio({ root, historyRoot: path.join(home, "istorija"), provider, numCtx: 12288, ...extra });
  const content = (name, file) => readFile(path.join(root, name, file), "utf8");
  return { ...made, home, root, asked, content };
}

test("names become safe folder names", () => {
  assert.equal(slug("Sukurk skaičiuoklę, kuri dalija sąskaitą!"), "skaiciuokle-dalija-saskaita");
  assert.equal(slug("CON"), "k-con");
  assert.equal(slug("../../.."), "kurinys");
  assert.match(slug("a".repeat(100)), /^a{40}$/);
  for (const bad of ["", "..", "a/b", "a\\b", "A", "con", "aux", "com1", "-a", "a ", "a.", "x".repeat(41), "%2e%2e"]) assert.equal(isName(bad), false, bad);
  for (const bad of ["..", "../a.js", "a/b.js", "a\\b.js", ".env", "con.js", "nul", "A.js", "a.js ", "a.js.", "a:b.js", "~x.js", "c:x.js"]) assert.equal(isFileName(bad), false, bad);
});

test("the model's reply is read into files", () => {
  const files = (text) => Object.fromEntries(parseReply(text).files);
  assert.deepEqual(files(reply({ "index.html": PAGE() })), { "index.html": PAGE() });
  assert.deepEqual(files(`Štai:\n\n\`\`\`html\n${PAGE()}\`\`\`\n\nPaleiskite:\n\`\`\`bash\nopen index.html\n\`\`\``), { "index.html": PAGE() });
  assert.deepEqual(files(PAGE()), { "index.html": PAGE() });
  assert.deepEqual(files(`**style.css**\n\`\`\`css\np { color: red; }\n\`\`\`\n\`\`\`html index.html\n${PAGE()}\`\`\``), { "style.css": "p { color: red; }\n", "index.html": PAGE() });
  for (const [text, problem] of [
    ["Atsiprašau, negaliu.", /nėra failų/],
    [`### index.html\n\`\`\`html\n${PAGE()}`, /nutrūko/],
    [reply({ "../evil.js": "1" }), /netinkamas failo vardas/],
    [reply({ "sub/a.js": "1" }), /netinkamas failo vardas/],
    [reply({ "c:\\windows\\x.js": "1" }), /netinkamas failo vardas|nėra failų|kartus/],
    [reply({ "con.js": "1" }), /netinkamas failo vardas/],
    [reply({ "run.bat": "del *" }), /nėra failų/],
    [`${reply({ "index.html": PAGE() })}\n${reply({ "index.html": PAGE() })}`, /du kartus/],
  ]) assert.match(parseReply(text).problem ?? "", problem, text.slice(0, 60));
});

test("broken or partial files are refused", () => {
  const check = (name, content, previous) => checkFiles(new Map([[name, content]]), previous);
  assert.equal(check("index.html", PAGE("<script>const a = 1; alert(`${a}`)</script>")), null);
  assert.equal(check("index.html", PAGE("<input placeholder=\"Įveskite...\">")), null);
  assert.match(check("index.html", "<!doctype html><html><body><p>a"), /nebaigtas/);
  assert.match(check("index.html", PAGE("<script>function a() {</script>")), /JavaScript klaida/);
  assert.match(check("index.html", PAGE("<script>let a = 1; let a = 2;</script>")), /JavaScript klaida/);
  assert.match(check("index.html", PAGE("<script type=\"module\">import x from './a.js'</script>")), /moduliai/);
  assert.match(check("index.html", PAGE("<script>let a = 1;")), /neuždarytas|JavaScript/);
  assert.match(check("script.js", "const a = [1, 2\n"), /JavaScript klaida faile „script\.js“/);
  assert.match(check("data.json", "{a:1}"), /JSON/);
  for (const part of ["// ...", "/* ... */", "<!-- ... -->", "// likęs kodas toks pat", "// rest of the code remains the same", "// (existing functions remain unchanged)", "/* kaip anksčiau */"]) {
    assert.match(check("index.html", PAGE(`<script>\n${part}\n</script>`)), /tik dalis/, part);
  }
  assert.match(check("index.html", PAGE(), new Map([["index.html", PAGE("x".repeat(3000))]])), /sutrumpėjo/);
  for (const outward of ["<iframe srcdoc='x'></iframe>", "<object data='x'></object>", "<script>new RTCPeerConnection()</script>", "<script>document.createElement('iframe')</script>"]) {
    assert.match(check("index.html", PAGE(outward)), /neleidžiama/, outward);
  }
  // parsing never runs the code
  globalThis.__ran = false;
  assert.equal(check("script.js", "globalThis.__ran = true;"), null);
  assert.equal(globalThis.__ran, false);
});

test("a creation is made, changed and taken back, and nothing is lost", async (t) => {
  const s = await studio(t, [reply({ "index.html": PAGE("<p>vienas</p>") }), reply({ "index.html": PAGE("<p>du</p>"), "script.js": "let a = 2;\n" }), reply({ "index.html": PAGE("<p>trys</p>") })]);
  const first = await s.generate({ request: "Mažas puslapis apie katę" });
  assert.equal(first.name, "mazas-puslapis-apie-kate".replace("mazas-", "mazas-"));
  assert.equal(await s.content(first.name, "index.html"), PAGE("<p>vienas</p>"));
  assert.equal((await s.read(first.name)).canUndo, false);

  await s.generate({ name: first.name, request: "pakeisk" });
  assert.match(s.asked[1].messages[0].content, /vienas/);
  assert.deepEqual((await s.read(first.name)).files, ["index.html", "script.js"]);

  // the reader edits by hand, then asks for a change: the edit is kept
  await writeFile(path.join(s.root, first.name, "index.html"), PAGE("<p>ranka</p>"));
  await writeFile(path.join(s.root, first.name, "nuotrauka.png"), "png");
  await s.generate({ name: first.name, request: "dar" });
  assert.match(await s.content(first.name, "index.html"), /trys/);
  await s.undo(first.name);
  assert.match(await s.content(first.name, "index.html"), /ranka/);
  await s.undo(first.name);
  assert.match(await s.content(first.name, "index.html"), /du/);
  await s.undo(first.name);
  assert.match(await s.content(first.name, "index.html"), /vienas/);
  // the file added by the second change is gone, the reader's own stays
  assert.deepEqual((await readdir(path.join(s.root, first.name))).sort(), ["index.html", "nuotrauka.png"]);
  assert.equal((await s.read(first.name)).canUndo, false);
});

test("a cut-off reply is asked for once more, and never saved", async (t) => {
  const cut = () => ({ text: reply({ "index.html": PAGE() }).slice(0, -20), truncated: true });
  const s = await studio(t, [cut, cut]);
  const made = await s.generate({ request: "puslapis" });
  assert.match(made.problem, /nutrūko/);
  assert.equal(s.asked.length, 2);
  assert.match(s.asked[1].messages[0].content, /could not be used/);
  assert.equal(existsSync(path.join(s.root, "puslapis")), false);
  assert.deepEqual(await s.list(), []);
});

test("a broken change leaves the creation as it was", async (t) => {
  const s = await studio(t, [reply({ "index.html": PAGE("<p>gerai</p>") }), reply({ "index.html": PAGE("<script>(</script>") }), reply({ "index.html": "<html><body>" })]);
  const { name } = await s.generate({ request: "puslapis" });
  const made = await s.generate({ name, request: "sugadink" });
  assert.ok(made.problem);
  assert.equal(await s.content(name, "index.html"), PAGE("<p>gerai</p>"));
  assert.equal((await s.read(name)).requests.length, 1);
});

test("a connection that breaks saves nothing", async (t) => {
  const broken = Object.assign(new Error("ryšys su vietiniu modeliu nutrūko"), { code: "network" });
  const s = await studio(t, [broken]);
  const made = await s.generate({ request: "puslapis" });
  assert.match(made.problem, /nutrūko/);
  assert.equal(s.asked.length, 1);
  assert.equal(existsSync(path.join(s.root, "puslapis")), false);
});

test("a reader who stops saves nothing, and only one thing is made at a time", async (t) => {
  let release;
  const slow = () => new Promise((resolve) => (release = () => resolve({ text: reply({ "index.html": PAGE() }), truncated: false })));
  const s = await studio(t, [slow]);
  const stop = new AbortController();
  const first = s.generate({ request: "puslapis", signal: stop.signal });
  while (!release) await new Promise((resolve) => setTimeout(resolve, 5));
  assert.match((await s.generate({ request: "kitas" })).problem, /jau kuria/);
  stop.abort();
  release();
  assert.match((await first).problem, /sustabdyta/);
  assert.equal(existsSync(path.join(s.root, "puslapis")), false);
});

test("a program too long to write out again is refused before the model is asked", async (t) => {
  const s = await studio(t, [reply({ "index.html": PAGE(`<p>${"labas ".repeat(200)}</p>`) })]);
  const { name } = await s.generate({ request: "puslapis" });
  await writeFile(path.join(s.root, name, "index.html"), PAGE(`<p>${"labas ".repeat(5000)}</p>`));
  assert.match((await s.generate({ name, request: "pakeisk" })).problem, /per didelis/);
  assert.equal(s.asked.length, 1);
});

test("a folder that leads elsewhere is not touched", async (t) => {
  const s = await studio(t, [reply({ "index.html": PAGE() })]);
  const outside = path.join(s.home, "svetima");
  await mkdir(outside);
  await writeFile(path.join(outside, "index.html"), "mano");
  await mkdir(s.root, { recursive: true });
  await symlink(outside, path.join(s.root, "nuoroda"), "junction");
  assert.match((await s.generate({ name: "nuoroda", request: "pakeisk" })).problem, /nuoroda į kitą vietą/);
  await assert.rejects(s.read("nuoroda"), /nuoroda/);
  await assert.rejects(s.file("nuoroda", "index.html"), /nuoroda/);
  assert.equal(await readFile(path.join(outside, "index.html"), "utf8"), "mano");
});

test("a file inside that is a link is not written through", { skip: process.platform === "win32" && "links to files need rights on Windows" }, async (t) => {
  const s = await studio(t, [reply({ "index.html": PAGE("<p>1</p>") }), reply({ "index.html": PAGE("<p>2</p>"), "script.js": "let b;\n" })]);
  const { name } = await s.generate({ request: "puslapis" });
  const victim = path.join(s.home, "auka.js");
  await writeFile(victim, "mano");
  await symlink(victim, path.join(s.root, name, "script.js"));
  assert.ok((await s.generate({ name, request: "pakeisk" })).problem);
  assert.equal(await readFile(victim, "utf8"), "mano");
  assert.equal(await s.file(name, "script.js"), null);
});

test("the preview loads only its own files and reaches nothing", () => {
  const policy = previewPolicy("http://127.0.0.1:3000/perziura/abc/x/");
  assert.match(policy, /^sandbox allow-scripts/);
  assert.doesNotMatch(policy, /allow-same-origin|allow-popups|allow-top-navigation/);
  assert.match(policy, /default-src 'none'/);
  assert.match(policy, /connect-src 'none'/);
  for (const part of policy.split("; ")) assert.doesNotMatch(part, /http:\/\/(?!127\.0\.0\.1:3000\/perziura\/abc\/x\/)|https:|\*/, part);
  assert.match(previewHtml("<!doctype html><html><head><script src=\"a.js\"></script></head></html>"), /^<!doctype html><script src="_trijule-tiltas\.js"><\/script><html><head><script crossorigin="anonymous" src="a\.js">/);
  // A comment cannot swallow the bridge, and a shadow tree in the markup is not opened.
  assert.match(previewHtml("<!-- <head> <!doctype x> -->\n<head></head>"), /^<script src="_trijule-tiltas\.js"><\/script><!--/);
  assert.match(previewHtml("<!-- a -->\n<!DOCTYPE html><p>"), /^<!-- a -->\n<!DOCTYPE html><script src="_trijule-tiltas\.js">/);
  assert.match(previewHtml("<div><template shadowrootmode=open></template></div>"), /data-shadowrootmode/);
  assert.match(previewHtml("<p>x</p>"), /^<script src="_trijule-tiltas\.js"><\/script><p>/);
});

// ---------- through the server ----------

async function fakeOllama(t, content) {
  const server = http.createServer(async (req, res) => {
    if (req.url === "/api/tags") return res.end(JSON.stringify({ models: [{ name: "qwen2.5-coder:7b" }] }));
    for await (const chunk of req) void chunk;
    res.write(`${JSON.stringify({ message: { content }, done: false })}\n`);
    res.end(`${JSON.stringify({ message: { content: "" }, done: true })}\n`);
  });
  await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
  t.after(() => new Promise((resolve) => (server.closeAllConnections(), server.close(resolve))));
  return `http://127.0.0.1:${server.address().port}`;
}

const json = { "Content-Type": "application/json" };

test("the server makes, shows and guards a creation", async (t) => {
  const home = await mkdtemp(path.join(os.tmpdir(), "kurti-srv-"));
  const ollama = await fakeOllama(t, reply({ "index.html": PAGE("<p>labas</p>") }));
  const opened = [];
  const url = await startApp(t, { OLLAMA_URL: ollama, KURINIAI_DIR: path.join(home, "kuriniai") }, { galutine: true, openFolder: (dir) => opened.push(dir) });
  const events = await readEvents(await fetch(`${url}/api/kurti`, { method: "POST", headers: json, body: JSON.stringify({ request: "puslapis apie upę" }) }));
  assert.deepEqual(events.at(-1), { name: "done", data: { name: "puslapis-apie-upe" } });
  const creation = await (await fetch(`${url}/api/kurti/puslapis-apie-upe`)).json();
  assert.match(creation.preview, /^\/perziura\/[a-f0-9]{24}\/puslapis-apie-upe\/index\.html$/);

  const shown = await fetch(url + creation.preview);
  assert.equal(shown.status, 200);
  assert.match(shown.headers.get("content-security-policy"), /sandbox allow-scripts.*connect-src 'none'/);
  assert.equal(shown.headers.get("x-dns-prefetch-control"), "off");
  assert.match(await shown.text(), /_trijule-tiltas\.js/);

  assert.equal((await fetch(`${url}/api/kurti/puslapis-apie-upe/aplankas`, { method: "POST", headers: json, body: "{}" })).status, 200);
  assert.deepEqual(opened.map((dir) => path.basename(dir)), ["puslapis-apie-upe"]);

  // nothing outside the folder is served, however the address is written
  await writeFile(path.join(home, "slaptas.txt"), "SLAPTA");
  const token = creation.preview.split("/")[2];
  for (const address of [`/perziura/${token}/puslapis-apie-upe/..%2f..%2fslaptas.txt`, `/perziura/${token}/puslapis-apie-upe/%2e%2e/%2e%2e/slaptas.txt`, `/perziura/${token}/..%5c..%5c/slaptas.txt`, `/perziura/${"0".repeat(24)}/puslapis-apie-upe/index.html`, "/kuriniai/puslapis-apie-upe/index.html"]) {
    const response = await fetch(url + address);
    assert.equal(response.status, 404, address);
    assert.doesNotMatch(await response.text(), /SLAPTA/);
  }
  // the preview's frame has no origin: the program refuses what comes from it
  for (const headers of [{ Origin: "null" }, { "Sec-Fetch-Site": "cross-site" }]) {
    assert.equal((await fetch(`${url}/api/kurti`, { headers })).status, 403, JSON.stringify(headers));
    assert.equal((await fetch(`${url}/api/kurti`, { method: "POST", headers: { ...json, ...headers }, body: JSON.stringify({ request: "x" }) })).status, 403);
  }
});

test("without the final version there is no „Kurti“", async (t) => {
  const url = await startApp(t, {}, {});
  assert.equal((await fetch(`${url}/api/kurti`)).status, 404);
});

// ---------- ways a part of a reply could once be taken for the whole ----------

test("a block is never saved under a name that does not fit its language", () => {
  const page = "<!doctype html><html><body>x</body></html>";
  const reply = parseReply(`Failą style.css palikau tokį patį, o štai naujas index.html:\n\`\`\`html\n${page}\n\`\`\`\n`);
  assert.deepEqual([...reply.files.keys()], ["index.html"]);
  assert.match(parseReply("### style.css\n```html\n<p>x</p>\n```\n").problem, /netinka/);
  assert.match(parseReply("```js\nlet a;\n```\n\n```js\nlet b;\n```\n").problem, /du blokai/);
});

test("half a file is not saved as a whole one", () => {
  const page = (body) => `<!doctype html><html><body>${body}</body></html>\n`;
  const check = (files, previous, present) => checkFiles(new Map(Object.entries(files)), previous, present);
  assert.match(check({ "index.html": page('<script src="script.js"></script>') }), /jo nėra/);
  assert.match(check({ "index.html": page('<link rel="stylesheet" href="./style.css">') }), /jo nėra/);
  assert.equal(check({ "index.html": page('<script src="script.js"></script>') }, new Map(), new Set(["script.js"])), null);
  assert.equal(check({ "index.html": page('<!-- <script src="senas.js"></script> --><a href="kitas.html">x</a>') }), null);
  assert.match(check({ "style.css": "p { color: red; \n" }), /skliaustas/);
  assert.equal(check({ "style.css": 'p::after { content: "{"; } /* } */\n' }), null);
  assert.match(check({ "index.html": page("<style>p { color: red</style>") }), /skliaustas/);
  assert.ok(check({ "script.js": "let a = 1;\n// likusi dalis nepakeista\n" }));
  assert.ok(check({ "index.html": page("\n...\n") }));
  assert.ok(check({ "index.html": page("<template shadowrootmode=open></template>") }));
});

test("a change that cannot be written leaves everything as it was", async () => {
  const home = await mkdtemp(path.join(os.tmpdir(), "kurti-pusiau-"));
  const page = (title) => `### index.html\n\`\`\`html\n<!doctype html><html><head><title>${title}</title></head><body></body></html>\n\`\`\`\n\n### style.css\n\`\`\`css\np { color: ${title === "vienas" ? "red" : "blue"}; }\n\`\`\`\n`;
  let reply = page("vienas");
  const studio = createStudio({ root: path.join(home, "kuriniai"), historyRoot: path.join(home, "istorija"), numCtx: 12288, provider: { run: async () => ({ text: reply }) } });
  const made = await studio.generate({ request: "lapas" });
  const dir = path.join(home, "kuriniai", made.name);
  await rm(path.join(dir, "style.css"));
  await mkdir(path.join(dir, "style.css"));
  reply = page("du");
  assert.match((await studio.generate({ name: made.name, request: "perdaryk" })).problem, /nėra paprastas failas/);
  assert.match(await readFile(path.join(dir, "index.html"), "utf8"), /vienas/);
  assert.ok(!(await studio.read(made.name)).requests.includes("perdaryk"));
  assert.deepEqual((await readdir(dir)).filter((file) => file.endsWith(".tmp")), []);
});

test("two presses of „Atšaukti“ and a damaged record do no harm", async () => {
  const home = await mkdtemp(path.join(os.tmpdir(), "kurti-du-"));
  let n = 0;
  const studio = createStudio({ root: path.join(home, "kuriniai"), historyRoot: path.join(home, "istorija"), numCtx: 12288, provider: { run: async () => ({ text: `\`\`\`html\n<!doctype html><html><body>${(n += 1)}</body></html>\n\`\`\`\n` }) } });
  const { name } = await studio.generate({ request: "lapas" });
  await studio.generate({ name, request: "antras" });
  await studio.generate({ name, request: "trečias" });
  const dir = path.join(home, "kuriniai", name);
  // saved by hand in the old Windows code page, then changed and taken back
  const byHand = Buffer.concat([Buffer.from("<!doctype html><html><body>"), Buffer.from([0xf0]), Buffer.from("</body></html>\n")]);
  await writeFile(path.join(dir, "index.html"), byHand);
  await studio.generate({ name, request: "ketvirtas" });
  assert.match(await readFile(path.join(dir, "index.html"), "utf8"), />4</);
  await studio.undo(name);
  assert.deepEqual(await readFile(path.join(dir, "index.html")), byHand);
  await Promise.all([studio.undo(name), studio.undo(name)]);
  assert.match(await readFile(path.join(dir, "index.html"), "utf8"), />2</);
  await writeFile(path.join(home, "istorija", name, "state.json"), "");
  assert.equal((await studio.list()).length, 1);
});
