// „Mano projektai“: what it fetches, what it runs, and above all when it may
// say „VEIKIA“.
import test from "node:test";
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { existsSync } from "node:fs";
import { mkdtemp, mkdir, readFile, rm, writeFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { createChecker, judge, onlyUnreached, parseList, passedCount, plan, reportHtml, tail, testEnvironment, verdict } from "../src/local/projektai.js";
import { screenshot } from "../src/local/screenshot.js";
import { browser, skip } from "./helpers/browser.js";
import { noGit } from "./helpers/git.js";
import { run } from "../src/local/run.js";
import { createSchedule } from "../src/local/schedule.js";
import { startApp } from "./helpers/app.js";

test("the list is one project a line, and anything odd is refused", () => {
  const { projects, bad } = parseList("﻿# mano\n\na/b\n  c/d-e darbas/e1-pagrindinis # pastaba\nhttps://github.com/f/g.git\na/b\n../x\na/..\na/b -x\na/b x..y\nh/i j k\nfile:///etc\n");
  assert.deepEqual(projects, [{ repo: "a/b", branch: null }, { repo: "c/d-e", branch: "darbas/e1-pagrindinis" }, { repo: "f/g", branch: null }]);
  assert.equal(bad.length, 6);
});

test("only a test that says it passed is taken to have passed", () => {
  const step = { okPattern: /OK (\d+)\/\1$/m, failPattern: /KLAIDA/ };
  const said = (result, s = step) => judge({ code: 0, output: "OK 7/7", ...result }, s).status;
  assert.equal(said({}), "ok");
  assert.equal(said({ output: "" }), "unknown");
  assert.equal(said({ output: "OK 6/7" }), "unknown");
  assert.equal(said({ output: "OK 7/7\nKLAIDA 1" }), "broken");
  assert.equal(said({ code: 1 }), "broken");
  assert.equal(said({ code: null }), "unknown");
  assert.equal(said({ timedOut: true }), "unknown");
  assert.equal(said({ spawnError: "ENOENT" }), "unknown");
  assert.equal(said({ code: 1, output: "browserType.launch: Executable doesn't exist at …" }), "unknown");
  assert.equal(said({ code: 1, output: "Error: Cannot find module './trukstamas'" }), "broken");

  assert.equal(verdict([{ status: "ok", test: true }]), "ok");
  assert.equal(verdict([{ status: "ok" }]), "unknown"); // nothing was tested
  assert.equal(verdict([]), "unknown");
  assert.equal(verdict([{ status: "ok", test: true }, { status: "unknown", test: true }]), "unknown");
  assert.equal(verdict([{ status: "unknown" }, { status: "broken", test: true }]), "broken");
});

test("unreached files on other sites are forgiven only without the internet", () => {
  const step = { okPattern: /NO CONSOLE ERRORS/, network: /WITH ERRORS 0\b/ };
  const font = "TEMPLATES 29 WITH ERRORS 0\nerror: Failed to load resource: net::ERR_INTERNET_DISCONNECTED\n";
  assert.equal(judge({ code: 0, output: font }, step, { offline: true }).status, "ok");
  assert.match(judge({ code: 0, output: font }, step, { offline: true }).note, /Be interneto/);
  assert.equal(judge({ code: 0, output: font }, step).status, "unknown");
  for (const other of [`${font}error: TypeError: x is not a function\n`, `${font}404 http://localhost/a.js\n`, "TEMPLATES 29 WITH ERRORS 0\n"]) {
    assert.equal(judge({ code: 0, output: other }, step, { offline: true }).status, "unknown", other);
  }
  const load = "{ plan: true, tpl: 3, start: true }\n[\n  'Failed to load resource: net::ERR_NAME_NOT_RESOLVED',\n  'Failed to load resource: net::ERR_NAME_NOT_RESOLVED'\n]\n";
  assert.equal(onlyUnreached(load, /plan: true/), true);
  assert.equal(onlyUnreached(load.replace("Failed to load resource: net::ERR_NAME_NOT_RESOLVED'\n]", "PAGEERR: x'\n]"), /plan: true/), false);
});

test("a project's tests get no keys or passwords", () => {
  const made = testEnvironment({ Path: "x", ANTHROPIC_API_KEY: "a", GITHUB_TOKEN: "b", HTTPS_PROXY: "http://vardas:slaptazodis@p:1", HTTP_PROXY: "http://p:1", USERPROFILE: "C:\\Users\\jonas", NPM_TOKEN: "c" }, "/smelis");
  assert.equal(made.Path, "x");
  assert.equal(made.HTTP_PROXY, "http://p:1");
  assert.equal(made.USERPROFILE, "/smelis");
  assert.doesNotMatch(JSON.stringify(made), /jonas|slaptazodis|API_KEY|TOKEN/);
});

test("the report keeps no home folder and trusts no text", () => {
  assert.equal(tail("C:\\Users\\Jonas\\x\nklaida D:\\t\\data\\a.js", ["D:\\t\\data"]), "C:\\Users\\<vartotojas>\\x\nklaida <aplankas>\\a.js");
  const html = reportHtml({ at: new Date().toISOString(), badLines: ["<b>"], projects: [{ repo: "a/b", verdict: "broken", guess: "<script>x</script>", notChecked: [], steps: [{ name: "n", status: "broken", tail: "</pre><img src=x>" }] }] });
  assert.doesNotMatch(html, /<script|<img src=x|<b>/);
  assert.match(html, /SUGEDO ČIA/);
  assert.match(html, /Modelio spėjimas/);
});

// ---------- a whole check, against a repository on this computer ----------

const GOOD = {
  "package.json": "{}\n",
  "app/js/a.js": "const a = 1;\n",
  "app/index.html": "<p>labas</p>",
  "docs/reports/didelis.txt": "x",
  "tests/_load.js": "if (process.env.SLAPTAS_RAKTAS || process.env.GITHUB_TOKEN) console.log('PAGEERR: paslaptis'); console.log('{ plan: true }'); console.log('[]');\n",
  "tests/core.node.js": "console.log('CORE (node): OK 2/2');\n",
  "tests/golden.js": "console.log('AUKSINIAI VAIZDAI: 3/3 be skirtumų');\n",
  "tests/_regress.js": "console.log('TEMPLATES 3 WITH ERRORS 0'); console.log('NO CONSOLE ERRORS');\n",
  "tests/kitas.js": "process.exit(1);\n",
};

async function repository(t) {
  const home = await mkdtemp(path.join(os.tmpdir(), "projektai-"));
  t.after(() => rm(home, { recursive: true, force: true, maxRetries: 5 }));
  const work = path.join(home, "github", "o", "proj");
  await mkdir(work, { recursive: true });
  const git = (...args) => execFileSync("git", ["-c", "user.name=t", "-c", "user.email=t@example.invalid", "-c", "core.autocrlf=false", ...args], { cwd: work, stdio: "pipe", env: { ...process.env, ...git.env } }).toString();
  git.env = {};
  const commit = async (files, when) => {
    for (const [name, content] of Object.entries(files)) {
      await mkdir(path.dirname(path.join(work, name)), { recursive: true });
      await writeFile(path.join(work, name), content);
    }
    git.env = { GIT_COMMITTER_DATE: when, GIT_AUTHOR_DATE: when };
    git("add", "-A");
    git("commit", "-qm", "c", "--allow-empty");
  };
  git("init", "-q", "-b", "main", ".");
  await commit({ "README.md": "tuščia\n" }, "2026-01-01T10:00:00Z");
  git("checkout", "-q", "-b", "darbas/e2-pagrindinis");
  await commit(GOOD, "2026-02-01T10:00:00Z");

  const listFile = path.join(home, "sarasas.txt");
  await writeFile(listFile, "o/proj\n");
  const state = { offline: false, calls: [] };
  const checker = createChecker({
    dir: path.join(home, "data"),
    listFile,
    env: { ...process.env, SLAPTAS_RAKTAS: "1", GITHUB_TOKEN: "2" },
    gitBase: `${pathToFileURL(path.join(home, "github")).href}/`,
    run: (command, args, options) => {
      state.calls.push([command, ...args]);
      if (state.offline && args.includes("ls-remote")) return Promise.resolve({ code: 128, output: "fatal: unable to access 'https://github.com/o/proj/': Could not resolve host: github.com", seconds: 0 });
      return run(command, args, options);
    },
  });
  const check = async () => (await checker.check()).projects[0];
  return { home, work, git, commit, listFile, checker, check, state, copy: path.join(home, "data", "o__proj") };
}

test("a working project is VEIKIA, from the newest main branch, without docs/reports", { skip: noGit }, async (t) => {
  const r = await repository(t);
  // an older branch of the same kind must not be chosen
  r.git("checkout", "-q", "-b", "darbas/e9-pagrindinis", "main");
  await r.commit({ "senas.txt": "x" }, "2026-01-15T10:00:00Z");
  const project = await r.check();
  assert.equal(project.verdict, "ok", JSON.stringify(project, null, 1));
  assert.equal(project.branch, "darbas/e2-pagrindinis");
  assert.equal(project.offline, false);
  assert.equal(existsSync(path.join(r.copy, "docs", "reports", "didelis.txt")), false);
  assert.match(project.notChecked.join(" "), /kiti testų failai aplanke tests\/ \(1\)/);
  assert.match(await r.checker.html(), /VEIKIA/);
  // it reads and nothing else
  assert.equal(r.state.calls.some((call) => call.includes("push") || call.includes("commit")), false);
  assert.match(execFileSync("git", ["config", "remote.origin.pushurl"], { cwd: r.copy }).toString(), /draudziama/);
});

test("a named branch is the one tested, and a missing one is not guessed at", { skip: noGit }, async (t) => {
  const r = await repository(t);
  await writeFile(r.listFile, "o/proj main\no/proj nera-tokios\no/kitas\n");
  const [named, missing, gone] = (await r.checker.check()).projects;
  assert.equal(named.verdict, "unknown"); // main holds only a README
  assert.match(named.reason, /nėra testų/);
  assert.equal(missing.verdict, "unknown");
  assert.match(missing.reason, /nėra/);
  assert.equal(gone.verdict, "unknown");
});

test("broken code is SUGEDO ČIA with its last lines, and a silent test is not VEIKIA", { skip: noGit }, async (t) => {
  const r = await repository(t);
  await r.commit({ "tests/golden.js": "console.log('AUKSINIAI VAIZDAI: 2/3 be skirtumų'); process.exit(1);\n" }, "2026-03-01T10:00:00Z");
  let project = await r.check();
  assert.equal(project.verdict, "broken");
  assert.match(project.steps.find((s) => s.status === "broken").tail, /2\/3 be skirtumų/);

  await r.commit({ "tests/golden.js": GOOD["tests/golden.js"], "app/js/a.js": "const a = ;\n" }, "2026-03-02T10:00:00Z");
  assert.equal((await r.check()).verdict, "broken");

  // a test that exits well but checks nothing
  await r.commit({ "app/js/a.js": GOOD["app/js/a.js"], "tests/_regress.js": "\n" }, "2026-03-03T10:00:00Z");
  project = await r.check();
  assert.equal(project.verdict, "unknown", JSON.stringify(project.steps, null, 1));
});

test("without the internet the last copy is tested and said to be old", { skip: noGit }, async (t) => {
  const r = await repository(t);
  r.state.offline = true;
  let project = await r.check();
  assert.equal(project.verdict, "unknown");
  assert.match(project.reason, /Nėra interneto.*kopijos dar nėra/);

  r.state.offline = false;
  assert.equal((await r.check()).verdict, "ok");
  // whatever a test run left behind is put back before the old copy is tested
  await writeFile(path.join(r.copy, "tests", "golden.js"), "process.exit(1)");
  r.state.offline = true;
  project = await r.check();
  assert.equal(project.verdict, "ok", JSON.stringify(project, null, 1));
  assert.equal(project.offline, true);
  assert.match(await r.checker.html(), /be interneto: tikrinta sena kopija, parsiųsta/);
});

test("a download that breaks off leaves no copy to be trusted", { skip: noGit }, async (t) => {
  const r = await repository(t);
  assert.equal((await r.check()).verdict, "ok");
  await r.commit({ "app/js/b.js": "1;\n" }, "2026-03-01T10:00:00Z");
  const real = r.state.calls.length;
  const broken = createChecker({
    dir: path.join(r.home, "data"),
    listFile: r.listFile,
    gitBase: `${pathToFileURL(path.join(r.home, "github")).href}/`,
    run: (command, args, options) => (args.includes("checkout") ? Promise.resolve({ code: 128, output: "fatal: early EOF", seconds: 0 }) : run(command, args, options)),
  });
  const project = (await broken.check()).projects[0];
  assert.equal(project.verdict, "unknown");
  assert.ok(real > 0);
  r.state.offline = true;
  assert.match((await r.check()).reason, /kopijos dar nėra/);
});

test("two checks do not run at once, and a dead one's lock is not kept", { skip: noGit }, async (t) => {
  const r = await repository(t);
  await mkdir(path.join(r.home, "data"), { recursive: true });
  await writeFile(path.join(r.home, "data", "_uzraktas"), String(process.pid));
  assert.equal(await r.checker.check(), null);
  await writeFile(path.join(r.home, "data", "_uzraktas"), "999999999");
  assert.equal((await r.check()).verdict, "ok");
  assert.equal(existsSync(path.join(r.home, "data", "_uzraktas")), false);
});

test("a step that never ends is stopped, with all it started", async () => {
  const started = Date.now();
  const result = await run(process.execPath, ["-e", "require('child_process').spawn(process.execPath, ['-e', 'setTimeout(()=>{}, 60000)'], { stdio: 'inherit' }); setTimeout(()=>{}, 60000)"], { timeoutMs: 500 });
  assert.equal(result.timedOut, true);
  assert.ok(Date.now() - started < 15000);
  assert.equal(judge(result).status, "unknown");
});

test("a missing list is written with the first project in it", { skip: noGit }, async (t) => {
  const r = await repository(t);
  await rm(r.listFile);
  const { readList } = await import("../src/local/projektai.js");
  assert.deepEqual((await readList(r.listFile)).projects, [{ repo: "tteo80195-afk/Nakties-siutas", branch: null }]);
  assert.match(await readFile(r.listFile, "utf8"), /# .*\r\n/);
});

test("the evening task is made without administrator rights, and removed", async (t) => {
  const home = await mkdtemp(path.join(os.tmpdir(), "vakare-"));
  t.after(() => rm(home, { recursive: true, force: true }));
  const calls = [];
  let exists = false;
  const schedule = createSchedule({
    rootDir: "C:\\Trijulė 100%",
    dataDir: home,
    platform: "win32",
    execPath: "C:\\Program Files\\nodejs\\node.exe",
    env: { SystemRoot: "C:\\Windows" },
    run: async (command, args) => {
      calls.push([command, ...args]);
      if (args[0] === "/Create") exists = true;
      if (args[0] === "/Delete") exists = false;
      return { code: args[0] === "/Query" && !exists ? 1 : 0, output: "" };
    },
  });
  assert.equal(await schedule.isOn(), false);
  await schedule.turnOn();
  const made = calls.find((call) => call.includes("/Create"));
  assert.match(made[0], /System32.schtasks\.exe$/);
  assert.equal(made.includes("/RL") || made.includes("/RU"), false);
  assert.equal(made[made.indexOf("/TR") + 1], `"${path.join(home, "vakare.cmd")}"`);
  const script = await readFile(path.join(home, "vakare.cmd"), "utf8");
  assert.match(script, /cd \/d "C:\\Trijulė 100%%"\r\n/);
  assert.match(script, /tikrinti\.js"/);
  assert.equal(await schedule.isOn(), true);
  await schedule.turnOff();
  assert.equal(await schedule.isOn(), false);

  const elsewhere = createSchedule({ rootDir: "/x", dataDir: home, platform: "linux", run: async () => assert.fail("nothing is run") });
  assert.equal(await elsewhere.isOn(), false);
  await assert.rejects(elsewhere.turnOn(), /tik Windows/);
});

test("the page's button checks the projects and shows the report", { skip: noGit }, async (t) => {
  const r = await repository(t);
  const url = await startApp(
    t,
    { DATA_DIR: path.join(r.home, "data-srv"), PROJEKTAI_LIST: r.listFile },
    { galutine: true, checkerOptions: { gitBase: `${pathToFileURL(path.join(r.home, "github")).href}/`, screenshot: null, explain: null }, scheduleOptions: { platform: "linux" } },
  );
  const json = { "Content-Type": "application/json" };
  const post = (action, body = {}) => fetch(`${url}/api/projektai${action}`, { method: "POST", headers: json, body: JSON.stringify(body) });
  const state = async () => (await fetch(`${url}/api/projektai`)).json();
  assert.deepEqual((await state()).projects, [{ repo: "o/proj", branch: null }]);
  assert.match(await (await fetch(`${url}/ataskaita`)).text(), /Dar netikrinta/);

  assert.equal((await post("/tikrinti")).status, 200);
  let now = await state();
  for (let i = 0; i < 300 && now.running; i += 1) {
    await new Promise((resolve) => setTimeout(resolve, 100));
    now = await state();
  }
  assert.equal(now.last.projects[0].verdict, "ok", JSON.stringify(now));
  const report = await fetch(`${url}/ataskaita`);
  assert.match(report.headers.get("content-security-policy"), /default-src 'none'/);
  assert.match(await report.text(), /VEIKIA/);
  // Each verdict says which line of the list it was given for.
  assert.equal(now.last.projects[0].wanted, null);
  assert.equal((await post("/vakare", { on: true })).status, 409);
  assert.equal((await fetch(`${url}/api/projektai/tikrinti`, { method: "POST", headers: { ...json, Origin: "http://svetima.example" }, body: "{}" })).status, 403);
});

// ---------- ways it once could, or could have, said „VEIKIA“ wrongly ----------

test("a test that is gone, empty, stuck or checks nothing is not VEIKIA", { skip: noGit }, async (t) => {
  const r = await repository(t);
  let month = 3;
  const becomes = async (files) => {
    await r.commit(files, `2026-0${(month += 1)}-01T10:00:00Z`);
    return r.check();
  };
  for (const [files, name] of [
    [{ "tests/core.node.js": "" }, "empty"],
    [{ "tests/core.node.js": "new Promise(() => {}).then(() => {});\n" }, "stuck"],
    [{ "tests/core.node.js": "console.log('CORE (node): OK 0/0');\n" }, "nothing checked"],
    [{ "tests/core.node.js": GOOD["tests/core.node.js"], "tests/golden.js": "console.log('AUKSINIAI VAIZDAI: 0/0 be skirtumų');\n" }, "no pictures"],
    [{ "tests/golden.js": GOOD["tests/golden.js"], "tests/_regress.js": "console.log('TEMPLATES 0 WITH ERRORS 0'); console.log('NO CONSOLE ERRORS');\n" }, "no templates"],
  ]) assert.equal((await becomes(files)).verdict, "unknown", name);

  await rm(path.join(r.work, "tests", "golden.js"));
  const gone = await becomes({ "tests/_regress.js": GOOD["tests/_regress.js"] });
  assert.equal(gone.verdict, "unknown");
  assert.match(gone.steps.find((s) => s.why).why, /nebėra failo tests\/golden\.js/);
});

test("another project's test run must say that something passed", async () => {
  assert.equal(passedCount("# tests 3\n# pass 3\n"), 3);
  assert.equal(passedCount("ℹ tests 2\nℹ pass 0\nℹ skipped 2\n"), 0);
  assert.equal(passedCount("Tests:       1 failed, 4 passed, 5 total\n"), 4);
  assert.equal(passedCount("  12 passing (3s)\n"), 12);
  assert.equal(passedCount("done\n"), null);
  for (const output of ["", "# tests 0\n# pass 0\n", "viskas gerai\n"]) assert.equal(judge({ code: 0, output }, { counted: true }).status, "unknown", output);
  assert.equal(judge({ code: 0, output: "# pass 1\n" }, { counted: true }).status, "ok");
  const { steps } = await plan(await folderWith({ "package.json": '﻿{"scripts":{"test":"node a.js ; node b.js"}}' }), { platform: "win32" });
  assert.equal(steps[0].fixed.status, "unknown");
});

test("parts installed for an earlier version do not hide a missing one", { skip: noGit }, async (t) => {
  const r = await repository(t);
  await r.commit({ "tests/core.node.js": "require('dalis'); console.log('CORE (node): OK 1/1');\n" }, "2026-03-01T10:00:00Z");
  assert.equal((await r.check()).verdict, "broken");
  // as if an earlier version had installed it
  await mkdir(path.join(r.copy, "node_modules", "dalis"), { recursive: true });
  await writeFile(path.join(r.copy, "node_modules", "dalis", "index.js"), "");
  assert.equal((await r.check()).verdict, "broken");
  assert.equal(existsSync(path.join(r.copy, "node_modules")), false);
});

test("a copy left half made by a stopped check is mended", { skip: noGit }, async (t) => {
  const r = await repository(t);
  assert.equal((await r.check()).verdict, "ok");
  await writeFile(path.join(r.copy, ".git", "index.lock"), "");
  await writeFile(path.join(r.copy, ".git", "shallow.lock"), "");
  await r.commit({ "app/js/b.js": "1;\n" }, "2026-03-01T10:00:00Z");
  assert.equal((await r.check()).verdict, "ok");
  // set up only half way
  execFileSync("git", ["config", "--unset", "remote.origin.url"], { cwd: r.copy });
  assert.equal((await r.check()).verdict, "ok");
  // damaged beyond mending: fetched anew
  await writeFile(path.join(r.copy, ".git", "HEAD"), "sugadinta");
  assert.equal((await r.check()).verdict, "ok");
});

test("an odd address in a project does not take the program down", { skip }, async () => {
  const dir = await folderWith({ "index.html": '<p>x</p><img src="nuolaida-50%.png">' });
  assert.match(await screenshot(dir, { waitMs: 300 }), /^data:image\/jpeg;base64,/);
});

async function folderWith(files) {
  const dir = await mkdtemp(path.join(os.tmpdir(), "projektas-"));
  for (const [name, content] of Object.entries(files)) await writeFile(path.join(dir, name), content);
  return dir;
}

test("a verdict is shown only beside the line it was given for", { skip }, async (t) => {
  const url = await startApp(t, { PROJEKTAI_LIST: path.join(await mkdtemp(path.join(os.tmpdir(), "sarasas-")), "l.txt") }, { galutine: true, scheduleOptions: { platform: "linux" } });
  const page = await (await browser(t)).newPage();
  await page.route("**/api/projektai", (route) =>
    route.fulfill({
      json: {
        running: null,
        projects: [{ repo: "o/proj", branch: "gera" }, { repo: "o/proj", branch: "nauja" }],
        list: "l.txt",
        schedule: { available: false, on: false },
        last: { at: "2026-12-31T00:00:00Z", projects: [{ repo: "o/proj", wanted: "gera", verdict: "ok" }] },
      },
    }),
  );
  await page.goto(`${url}/projektai.html`);
  const rows = page.locator("li", { hasText: "o/proj" });
  await rows.first().waitFor();
  assert.match(await rows.nth(0).textContent(), /VEIKIA/);
  assert.doesNotMatch(await rows.nth(1).textContent(), /VEIKIA/);
});

test("a Linux test server finds its main page on Windows too", async () => {
  const shim = fileURLToPath(new URL("../src/local/shims/windows-paths.cjs", import.meta.url));
  const script = "const path = require('path'); console.log(path.join(process.cwd(), '/').endsWith('/'), path.join('a', 'b').length)";
  assert.equal(execFileSync(process.execPath, ["--require", shim, "-e", script], { encoding: "utf8" }).trim(), "true 3");
  const dir = await mkdtemp(path.join(os.tmpdir(), "planas-"));
  for (const file of ["tests/_load.js", "app/js/a.js"]) {
    await mkdir(path.dirname(path.join(dir, file)), { recursive: true });
    await writeFile(path.join(dir, file), "");
  }
  const load = async (platform) => (await plan(dir, { platform })).steps.find((step) => step.name.includes("_load.js")).commands[0][1];
  assert.deepEqual(await load("linux"), ["tests/_load.js"]);
  assert.deepEqual(await load("win32"), ["--require", shim, "tests/_load.js"]);
});
