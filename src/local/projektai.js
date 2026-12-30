// „Mano projektai“: fetches the owner's projects from GitHub, runs their own
// tests and says whether they work. It only reads: nothing is ever committed
// or sent back, and everything stays inside one folder of ours.
//
// The verdict comes from the tests alone. „VEIKIA“ means every test that was
// run said so itself; a test that failed means „SUGEDO ČIA“; anything that kept
// us from finding out means „NEPAVYKO PATIKRINTI“ and is never called working.
import { createHash } from "node:crypto";
import { existsSync } from "node:fs";
import { mkdir, readFile, readdir, rm, stat, writeFile } from "node:fs/promises";
import path from "node:path";
import { run as runProgram } from "./run.js";

export const DEFAULT_LIST = `# Jūsų projektai, kuriuos tikrina mygtukas „Patikrinti dabar“.
# Viena eilutė – vienas projektas: savininkas/pavadinimas
# Po tarpo galima nurodyti šaką, pvz.: savininkas/pavadinimas darbas/e1230-pagrindinis
# Pridėkite tik savo projektus: tikrinant jų testai paleidžiami šiame kompiuteryje.
tteo80195-afk/Nakties-siutas
`;

const REPO = /^[A-Za-z0-9](?:[A-Za-z0-9-]{0,38})\/(?!\.{1,2}$)[A-Za-z0-9._-]{1,100}$/;
const BRANCH = /^(?!-)(?!.*(?:\.\.|\/\/|@\{))[A-Za-z0-9._/-]{1,200}(?<![./])$/;

export function parseList(text) {
  const projects = [];
  const bad = [];
  for (const line of text.replace(/^﻿/, "").split(/\r?\n/)) {
    const words = line.replace(/#.*/, "").trim().split(/\s+/).filter(Boolean);
    if (!words.length) continue;
    // A pasted address is as good as „owner/name“.
    const repo = words[0].replace(/^(?:https?:\/\/)?(?:www\.)?github\.com\//i, "").replace(/(?:\.git)?\/?$/, "");
    const branch = words[1] ?? null;
    if (words.length > 2 || !REPO.test(repo) || (branch && !BRANCH.test(branch))) bad.push(line.trim());
    else if (!projects.some((p) => p.repo.toLowerCase() === repo.toLowerCase() && p.branch === branch)) projects.push({ repo, branch });
  }
  return { projects, bad };
}

export async function readList(file) {
  try {
    return parseList(await readFile(file, "utf8"));
  } catch (err) {
    if (err.code !== "ENOENT") throw err;
    await mkdir(path.dirname(file), { recursive: true });
    await writeFile(file, DEFAULT_LIST.replace(/\n/g, "\r\n"), { flag: "wx" });
    return parseList(DEFAULT_LIST);
  }
}

// ---------- the environment the tests get ----------

// Only what a program needs to start on this computer. Keys and passwords in
// the environment of this program never reach a project's code.
const PASSED = ["PATH", "PATHEXT", "SYSTEMROOT", "SYSTEMDRIVE", "WINDIR", "COMSPEC", "TEMP", "TMP", "TMPDIR", "PROGRAMFILES", "PROGRAMFILES(X86)", "PROGRAMDATA", "PROCESSOR_ARCHITECTURE", "NUMBER_OF_PROCESSORS", "OS", "LANG", "LC_ALL", "NODE_EXTRA_CA_CERTS", "SSL_CERT_FILE", "GIT_SSL_CAINFO"];
const PROXIES = ["HTTP_PROXY", "HTTPS_PROXY", "NO_PROXY"];

export function testEnvironment(env, home, extra = {}) {
  const made = {};
  for (const [name, value] of Object.entries(env)) {
    const upper = name.toUpperCase();
    if (PASSED.includes(upper) || (PROXIES.includes(upper) && !String(value).includes("@"))) made[name] = value;
  }
  return {
    ...made,
    HOME: home,
    USERPROFILE: home,
    APPDATA: path.join(home, "AppData", "Roaming"),
    LOCALAPPDATA: path.join(home, "AppData", "Local"),
    GIT_TERMINAL_PROMPT: "0",
    GCM_INTERACTIVE: "never",
    CI: "1",
    ...extra,
  };
}

// ---------- verdicts ----------

// Trouble with this computer or its connection, not with the project.
const NO_NETWORK = /could not resolve host|couldn't connect|could not connect|failed to connect|connection (?:timed out|refused|reset)|network is unreachable|ENOTFOUND|EAI_AGAIN|ECONNRESET|ECONNREFUSED|ETIMEDOUT|ENETUNREACH|early EOF|RPC failed|unexpected disconnect|SSL[ _](?:connect )?error|proxy/i;
const NOT_OURS = /Executable doesn't exist|Looks like Playwright|Host system is missing dependencies|ENOSPC|no space left|JavaScript heap out of memory|not recognized as an internal or external command|was unexpected at this time|EPERM: operation not permitted|EBUSY/i;

// What a page says when something from another site did not load (a font, say).
// A file of the project itself is never reported this way: it is a „404“.
const UNREACHED = /Failed to load resource: net::ERR_(?:INTERNET_DISCONNECTED|NAME_NOT_RESOLVED|NAME_RESOLUTION_FAILED|NETWORK_CHANGED|NETWORK_ACCESS_DENIED|PROXY_CONNECTION_FAILED|TUNNEL_CONNECTION_FAILED|ADDRESS_UNREACHABLE|CONNECTION_TIMED_OUT|TIMED_OUT|CONNECTION_RESET|CERT_[A-Z_]+)/;

// True when the only complaints after `from` are such unreached files.
export function onlyUnreached(output, from) {
  const at = output.search(from);
  if (at < 0) return false;
  const rest = output.slice(at).split("\n").slice(1).map((line) => line.trim().replace(/^\[\s*|\s*\]$|,$/g, "")).filter(Boolean);
  return rest.length > 0 && rest.every((line) => new RegExp(`^['"]?(?:error: )?${UNREACHED.source}['"]?,?$`).test(line));
}

export function judge(result, { okPattern, failPattern, network } = {}, { offline = false } = {}) {
  if (result.spawnError) return { status: "unknown", why: "trūksta įrankio" };
  if (result.timedOut) return { status: "unknown", why: "per ilgai truko ir buvo sustabdyta" };
  if (result.code === null) return { status: "unknown", why: "programa buvo nutraukta" };
  if (result.code !== 0 && NOT_OURS.test(result.output)) return { status: "unknown", why: "šiame kompiuteryje kažko trūksta" };
  if (failPattern?.test(result.output)) return { status: "broken" };
  if (result.code !== 0) return { status: "broken" };
  if (okPattern && !okPattern.test(result.output)) {
    if (network && onlyUnreached(result.output, network)) {
      return offline ? { status: "ok", note: "Be interneto nepasiekti išoriniai failai (pvz., šriftai) – tai ne programos gedimas." } : { status: "unknown", why: "programa nepasiekė failų internete (pvz., šriftų) – pabandykite dar kartą" };
    }
    return { status: "unknown", why: UNREACHED.test(result.output) ? "programa nepasiekė failų internete, ir testas neparašė, kad praėjo" : "testas baigėsi, bet neparašė, kad praėjo" };
  }
  return { status: "ok" };
}

export function verdict(steps) {
  if (steps.some((s) => s.status === "broken")) return "broken";
  if (steps.some((s) => s.status === "unknown")) return "unknown";
  return steps.some((s) => s.test && s.status === "ok") ? "ok" : "unknown";
}

export const VERDICT_WORDS = { ok: "VEIKIA", broken: "SUGEDO ČIA", unknown: "NEPAVYKO PATIKRINTI" };

// Home folders and our own paths do not belong in a report.
export function tail(output, folders = [], lines = 25) {
  let text = output.replace(/\x1b\[[0-9;]*[A-Za-z]/g, "").replace(/\r\n?/g, "\n");
  for (const folder of folders.filter(Boolean)) {
    for (const written of [folder, folder.replace(/\\/g, "/"), folder.replace(/\\/g, "\\\\")]) text = text.split(written).join("<aplankas>");
  }
  text = text.replace(/([A-Z]:\\Users\\|\/(?:home|Users)\/)[^\\/\s:'"]+/g, "$1<vartotojas>");
  return text.trimEnd().split("\n").slice(-lines).map((line) => line.slice(0, 300)).join("\n");
}

// ---------- what to run ----------

async function filesIn(dir, extension, deep = true) {
  const found = [];
  for (const entry of await readdir(dir, { withFileTypes: true }).catch(() => [])) {
    if (entry.name === "node_modules" || entry.name.startsWith(".")) continue;
    const full = path.join(dir, entry.name);
    if (entry.isDirectory() && deep) found.push(...(await filesIn(full, extension, deep)));
    else if (entry.isFile() && entry.name.endsWith(extension)) found.push(full);
  }
  return found;
}

// npm, started through Node itself (on Windows npm.cmd needs a shell).
export function npmCli(execPath = process.execPath, env = process.env) {
  const bin = path.dirname(execPath);
  return [path.join(bin, "node_modules", "npm", "bin", "npm-cli.js"), path.join(bin, "..", "lib", "node_modules", "npm", "bin", "npm-cli.js"), env.npm_execpath].find((file) => file && existsSync(file)) ?? null;
}

const MINUTE = 60000;

// The steps for the project in `dir`: { steps, notChecked }.
export async function plan(dir, { platform = process.platform } = {}) {
  const has = (file) => existsSync(path.join(dir, file));
  let pkg = null;
  if (has("package.json")) {
    try {
      pkg = JSON.parse(await readFile(path.join(dir, "package.json"), "utf8"));
    } catch {
      return { steps: [{ name: "package.json perskaitymas", test: true, fixed: { status: "broken", why: "package.json sugadintas" } }], notChecked: [] };
    }
  }
  const steps = [];
  const notChecked = [];
  const quick = has("tests/_load.js") && has("app/js");

  if (quick) {
    steps.push({
      name: "sintaksė (app/js)",
      test: true,
      commands: [...(await filesIn(path.join(dir, "app", "js"), ".js")), ...(await filesIn(path.join(dir, "core"), ".js"))].map((file) => ["node", ["--check", file]]),
    });
  }

  const dependencies = { ...pkg?.dependencies, ...pkg?.devDependencies };
  if (pkg && Object.keys(dependencies).length) {
    steps.push({ name: "priedų įdiegimas (npm)", install: true, timeoutMs: 20 * MINUTE });
    if (dependencies.playwright || dependencies["@playwright/test"]) steps.push({ name: "bandymų naršyklės įdiegimas", browser: true, timeoutMs: 30 * MINUTE });
  }

  if (quick) {
    steps.push({ name: "programa įsijungia be klaidų (tests/_load.js)", test: true, commands: [["node", ["tests/_load.js"]]], okPattern: /plan: true[\s\S]*\n\[\]\s*$/, network: /plan: true/, failPattern: /plan: false|PAGEERR/, timeoutMs: 4 * MINUTE });
    if (has("tests/core.node.js")) steps.push({ name: "skaičiavimo branduolys (tests/core.node.js)", test: true, commands: [["node", ["tests/core.node.js"]], ...(has("tests/materials.node.js") ? [["node", ["tests/materials.node.js"]]] : [])], failPattern: /KLAIDA \d|^FAIL /m, timeoutMs: 5 * MINUTE });
    if (has("tests/golden.js")) steps.push({ name: "skaičiavimai tokie patys kaip įrašyti (tests/golden.js)", test: true, commands: [["node", ["tests/golden.js", "--check"]]], okPattern: /AUKSINIAI VAIZDAI: (\d+)\/\1 be skirtumų(?! ·)/, timeoutMs: 8 * MINUTE });
    if (has("tests/_regress.js")) steps.push({ name: "visi šablonai (tests/_regress.js)", test: true, commands: [["node", ["tests/_regress.js"]]], okPattern: /WITH ERRORS 0\b[\s\S]*NO CONSOLE ERRORS/, network: /WITH ERRORS 0\b/, failPattern: /WITH ERRORS [1-9]|PAGEERR/, timeoutMs: 6 * MINUTE });
    const run = new Set(["_load.js", "core.node.js", "materials.node.js", "golden.js", "_regress.js"]);
    const others = (await filesIn(path.join(dir, "tests"), ".js", false)).filter((file) => !run.has(path.basename(file)));
    notChecked.push(`Paleistas tik greitas rinkinys. Netikrinta: kiti testų failai aplanke tests/ (${others.length}) ir pilna „npm test“ patikra.`);
    notChecked.push("Netikrinta, ar gražiai atrodo ir ar patogu naudoti: tam reikia jūsų akių.");
  } else if (pkg?.scripts?.test && !/no test specified/.test(pkg.scripts.test)) {
    if (platform === "win32" && /(?:^|[\s;&|])(?:bash|sh)\s|\.sh\b|\$\(|\[ |export /.test(pkg.scripts.test)) {
      steps.push({ name: "npm test", test: true, fixed: { status: "unknown", why: "šio projekto testai parašyti Linux kompiuteriui" } });
    } else steps.push({ name: "npm test", test: true, commands: [["npm", ["test"]]], timeoutMs: 15 * MINUTE });
    notChecked.push("Netikrinta nieko, ko netikrina paties projekto „npm test“.");
  } else {
    notChecked.push("Šiame projekte neradau testų, todėl negaliu pasakyti, ar jis veikia.");
  }
  return { steps, notChecked };
}

// ---------- the report ----------

const escape = (text) => String(text ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);
const day = (at) => (at ? new Date(at).toLocaleString("lt-LT", { dateStyle: "long", timeStyle: "short" }) : "?");

export function reportHtml(report) {
  const project = (p) => {
    const failed = p.steps.filter((s) => s.status === "broken");
    const unsure = p.steps.filter((s) => s.status === "unknown");
    const shown = [...failed, ...unsure];
    return `<section class="${p.verdict}">
<h2>${escape(p.repo)}</h2>
<p class="verdict">${VERDICT_WORDS[p.verdict]}${p.offline ? ` <small>(be interneto: tikrinta sena kopija, parsiųsta ${escape(day(p.fetchedAt))})</small>` : ""}</p>
${p.reason ? `<p>${escape(p.reason)}</p>` : ""}
${p.branch ? `<p class="soft">Šaka ${escape(p.branch)}, paskutinis pakeitimas ${escape(day(p.committedAt))}.</p>` : ""}
${shown.map((s) => `<h3>${s.status === "broken" ? "Nepraėjo" : "Nepavyko"}: ${escape(s.name)}${s.why ? ` – ${escape(s.why)}` : ""}</h3>${s.tail ? `<pre>${escape(s.tail)}</pre>` : ""}`).join("")}
${p.guess ? `<div class="guess"><strong>Modelio spėjimas</strong> (gali būti neteisingas; verdikto nekeičia):<p>${escape(p.guess)}</p></div>` : ""}
${p.steps.length ? `<table>${p.steps.map((s) => `<tr><td>${{ ok: "praėjo", broken: "NEPRAĖJO", unknown: "neaišku", skipped: "neleista" }[s.status]}</td><td>${escape(s.name)}</td><td>${s.seconds ? `${Math.round(s.seconds)} s` : ""}</td></tr>`).join("")}</table>` : ""}
${p.screenshot ? `<img src="${escape(p.screenshot)}" alt="Ekrano nuotrauka">` : p.screenshotNote ? `<p class="soft">${escape(p.screenshotNote)}</p>` : ""}
${p.notChecked.length ? `<ul class="soft">${p.notChecked.map((line) => `<li>${escape(line)}</li>`).join("")}</ul>` : ""}
</section>`;
  };
  return `<!doctype html>
<html lang="lt"><head><meta charset="utf-8">
<meta http-equiv="Content-Security-Policy" content="default-src 'none'; img-src data:; style-src 'unsafe-inline'">
<meta name="viewport" content="width=device-width, initial-scale=1"><title>Mano projektai – patikra</title>
<style>body{font:15px/1.45 system-ui,"Segoe UI",sans-serif;margin:0 auto;max-width:860px;padding:16px;background:#f7f7f5;color:#1d1d1f}
section{background:#fff;border:1px solid #dcdcd7;border-left:8px solid #999;border-radius:8px;padding:4px 16px 12px;margin:14px 0}
section.ok{border-left-color:#1d8a3a}section.broken{border-left-color:#c0241c}section.unknown{border-left-color:#c98a00}
.verdict{font-size:24px;font-weight:700;margin:4px 0}.ok .verdict{color:#1d6b2a}.broken .verdict{color:#9c1c17}.unknown .verdict{color:#8a5d00}
.verdict small{font-size:14px;font-weight:400}.soft{color:#62626a}pre{background:#f0f0ec;padding:8px;overflow-x:auto;font-size:12px}
table{border-collapse:collapse;margin:10px 0}td{border:1px solid #dcdcd7;padding:3px 8px}img{max-width:100%;border:1px solid #dcdcd7}.guess{background:#fff4d6;padding:8px 12px;border-radius:8px}</style></head>
<body><h1>Mano projektai</h1><p class="soft">Tikrinta ${escape(day(report.at))}. Verdiktą lemia tik testai.</p>
${report.badLines?.length ? `<p>Šių sąrašo eilučių nesupratau: ${report.badLines.map(escape).join(", ")}</p>` : ""}
${report.projects.map(project).join("\n") || "<p>Sąraše nėra nė vieno projekto.</p>"}
</body></html>
`;
}

// ---------- the checker ----------

export function createChecker({ dir, listFile, env = process.env, gitBase = "https://github.com/", run = runProgram, screenshot = null, explain = null, platform = process.platform }) {
  const home = path.join(dir, "_aplinka");
  const lockFile = path.join(dir, "_uzraktas");

  const envFor = (extra) => testEnvironment(env, home, { PLAYWRIGHT_BROWSERS_PATH: path.join(dir, "_narsykles"), npm_config_cache: path.join(dir, "_npm"), ...extra });

  function git(cwd, args, { timeoutMs = 10 * MINUTE, signal } = {}) {
    // No saved passwords, no hooks, and files as they are in the repository.
    const settings = ["credential.helper=", "core.hooksPath=/dev/null", "core.autocrlf=false", "core.longpaths=true", "core.symlinks=false", "protocol.version=2"];
    return run("git", [...settings.flatMap((s) => ["-c", s]), ...args], { cwd, env: envFor(), timeoutMs, signal });
  }

  function gitProblem(result) {
    if (result.spawnError) return { offline: false, reason: "Neįdiegta „Git“ programa: https://git-scm.com/download/win" };
    if (result.timedOut || NO_NETWORK.test(result.output)) return { offline: true, reason: "Nėra interneto ryšio su GitHub." };
    if (/not found|authentication|could not read username|403|access denied/i.test(result.output)) return { offline: false, reason: "Tokios repozitorijos nėra arba ji privati (privačių netikrinu)." };
    return { offline: false, reason: `Nepavyko parsiųsti: ${tail(result.output, [dir], 3)}` };
  }

  // Which branch to test: the named one, else the newest darbas/*-pagrindinis,
  // else the default one.
  async function chooseBranch(copy, wanted, signal) {
    const listed = await git(copy, ["ls-remote", "--symref", "origin"], { timeoutMs: 2 * MINUTE, signal });
    if (listed.code !== 0) return { problem: gitProblem(listed) };
    const heads = [...listed.output.matchAll(/^[0-9a-f]{40,64}\trefs\/heads\/(\S+)$/gm)].map((m) => m[1]).filter((b) => BRANCH.test(b));
    if (wanted) return heads.includes(wanted) ? { branch: wanted } : { problem: { offline: false, reason: `Šakos „${wanted}“ repozitorijoje nėra.` } };
    const main = heads.filter((b) => /^darbas\/.*-pagrindinis$/.test(b));
    if (main.length) {
      // Only their commits are fetched, to see which is the newest.
      const got = await git(copy, ["fetch", "--depth", "1", "--filter=blob:none", "--no-tags", "--prune", "origin", "+refs/heads/darbas/*-pagrindinis:refs/remotes/origin/darbas/*-pagrindinis"], { signal });
      if (got.code !== 0) return { problem: gitProblem(got) };
      const newest = await git(copy, ["for-each-ref", "--sort=-committerdate", "--count=1", "--format=%(refname)", "refs/remotes/origin/darbas/"], { signal });
      const ref = newest.output.trim().replace("refs/remotes/origin/", "");
      if (main.includes(ref)) return { branch: ref };
    }
    const fallback = /^ref: refs\/heads\/(\S+)\tHEAD$/m.exec(listed.output)?.[1];
    return fallback && heads.includes(fallback) ? { branch: fallback } : { problem: { offline: false, reason: "Repozitorija tuščia." } };
  }

  // Brings the copy up to date. Returns what is in it, or why it cannot be used.
  async function update({ repo, branch: wanted }, signal) {
    const copy = path.join(dir, repo.replace("/", "__") + (wanted ? `@${createHash("sha1").update(wanted).digest("hex").slice(0, 8)}` : ""));
    const infoFile = `${copy}.json`;
    const info = await readFile(infoFile, "utf8").then(JSON.parse).catch(() => null);
    const fresh = () => git(copy, ["clean", "-ffdxq", "-e", "node_modules"]);
    await mkdir(copy, { recursive: true });
    if (!existsSync(path.join(copy, ".git"))) {
      const url = `${gitBase}${repo}`;
      for (const args of [["init", "-q"], ["remote", "add", "origin", url], ["config", "remote.origin.pushurl", "draudziama"], ["config", "remote.origin.promisor", "true"], ["config", "remote.origin.partialclonefilter", "blob:none"], ["sparse-checkout", "set", "--no-cone", "/*", "!/docs/reports/"]]) {
        const made = await git(copy, args);
        if (made.code !== 0) return { copy, problem: gitProblem(made) };
      }
    }
    const chosen = await chooseBranch(copy, wanted, signal);
    let problem = chosen.problem;
    if (!problem) {
      const fetched = await git(copy, ["fetch", "--depth", "1", "--filter=blob:none", "--no-tags", "origin", `refs/heads/${chosen.branch}`], { signal });
      if (fetched.code !== 0) problem = gitProblem(fetched);
    }
    if (!problem) {
      // A copy half updated is no copy: forget it until the checkout is whole.
      await rm(infoFile, { force: true });
      const out = await git(copy, ["checkout", "-q", "-f", "--detach", "FETCH_HEAD"], { signal });
      if (out.code !== 0 || (await fresh()).code !== 0) return { copy, problem: gitProblem(out) };
      const head = await git(copy, ["log", "-1", "--format=%H %cI"]);
      const [commit, committedAt] = head.output.trim().split(" ");
      if (head.code !== 0 || !commit) return { copy, problem: gitProblem(head) };
      const next = { repo, branch: chosen.branch, commit, committedAt, fetchedAt: new Date().toISOString() };
      await writeFile(infoFile, JSON.stringify(next));
      return { copy, info: next, offline: false };
    }
    if (!problem.offline || !info) return { copy, problem: problem.offline ? { ...problem, reason: `${problem.reason} O ankstesnės šio projekto kopijos dar nėra.` } : problem };
    const restored = await git(copy, ["checkout", "-q", "-f", "--detach", info.commit]);
    if (restored.code !== 0 || (await fresh()).code !== 0) return { copy, problem: { reason: "Nėra interneto, o išsaugota kopija sugadinta." } };
    return { copy, info, offline: true };
  }

  async function runStep(step, copy, signal, offline) {
    const timeoutMs = step.timeoutMs ?? 5 * MINUTE;
    const options = { cwd: copy, env: envFor(), timeoutMs, signal };
    if (step.fixed) return { ...step.fixed, output: "", seconds: 0 };
    const npm = npmCli(process.execPath, env);

    if (step.install) {
      const lock = path.join(copy, "package-lock.json");
      const marker = path.join(copy, "node_modules", ".trijule-lock");
      const key = createHash("sha256").update(await readFile(path.join(copy, "package.json"))).update(await readFile(lock).catch(() => "")).update(process.version).digest("hex");
      if ((await readFile(marker, "utf8").catch(() => "")) === key) return { status: "ok", output: "", seconds: 0 };
      if (!npm) return { status: "unknown", why: "nerasta „npm“", output: "", seconds: 0 };
      const args = existsSync(lock) ? ["ci", "--no-audit", "--no-fund"] : ["install", "--no-audit", "--no-fund", "--no-package-lock"];
      // The browser is a step of its own, so that its failure is told apart.
      const result = await run(process.execPath, [npm, ...args], { ...options, env: envFor({ PLAYWRIGHT_SKIP_BROWSER_DOWNLOAD: "1" }) });
      if (result.code === 0) {
        await mkdir(path.dirname(marker), { recursive: true });
        await writeFile(marker, key);
        return { ...result, status: "ok" };
      }
      if (/can only install (?:packages )?when .*package(?:-lock)?\.json|Missing: .* from lock file|lock file.*not in sync/is.test(result.output)) return { ...result, status: "broken", why: "package.json ir package-lock.json nesutampa" };
      return { ...result, status: "unknown", why: NO_NETWORK.test(result.output) ? "nėra interneto priedams parsisiųsti" : "priedų įdiegti nepavyko" };
    }

    if (step.browser) {
      const cli = path.join(copy, "node_modules", "playwright", "cli.js");
      if (!existsSync(cli)) return { status: "unknown", why: "nėra „playwright“ priedo", output: "", seconds: 0 };
      const result = await run(process.execPath, [cli, "install", "chromium"], options);
      // A browser fetched before still serves without the internet.
      if (result.code === 0) return { ...result, status: "ok" };
      const have = await readdir(path.join(dir, "_narsykles")).catch(() => []);
      return have.some((name) => name.startsWith("chromium")) ? { ...result, status: "ok" } : { ...result, status: "unknown", why: "nepavyko parsisiųsti bandymų naršyklės (reikia interneto)" };
    }

    let output = "";
    let seconds = 0;
    let checked = 0;
    let note;
    for (const [command, args] of step.commands) {
      const [program, list] = command === "npm" ? [process.execPath, npm ? [npm, ...args] : null] : [process.execPath, args];
      if (!list) return { status: "unknown", why: "nerasta „npm“", output, seconds };
      const result = await run(program, list, options);
      seconds += result.seconds ?? 0;
      output += result.output;
      const said = judge(result, step, { offline });
      if (said.status !== "ok") return { ...said, output: result.output, seconds };
      note ??= said.note;
      checked += 1;
    }
    return checked ? { status: "ok", note, output, seconds } : { status: "unknown", why: "nebuvo ko tikrinti", output, seconds };
  }

  async function checkProject(project, { signal, onProgress }) {
    const report = { repo: project.repo, steps: [], notChecked: [], verdict: "unknown" };
    onProgress?.(`${project.repo}: parsiunčiama…`);
    const got = await update(project, signal);
    if (got.problem) return { ...report, reason: got.problem.reason };
    Object.assign(report, { branch: got.info.branch, committedAt: got.info.committedAt, fetchedAt: got.info.fetchedAt, offline: got.offline });
    const { steps, notChecked } = await plan(got.copy, { platform });
    report.notChecked = notChecked;
    let blocked = false;
    for (const step of steps) {
      if (blocked || signal?.aborted) {
        report.steps.push({ name: step.name, test: step.test, status: "skipped" });
        continue;
      }
      onProgress?.(`${project.repo}: ${step.name}…`);
      const result = await runStep(step, got.copy, signal, got.offline);
      if (result.note && !report.notChecked.includes(result.note)) report.notChecked.unshift(result.note);
      const entry = { name: step.name, test: step.test, status: result.status, why: result.why, seconds: result.seconds };
      if (result.status !== "ok") entry.tail = tail(result.output ?? "", [got.copy, dir, env.USERPROFILE, env.HOME]);
      report.steps.push(entry);
      // Without its parts the tests would only repeat that they are missing.
      if (result.status !== "ok" && (step.install || step.browser)) blocked = true;
    }
    report.verdict = signal?.aborted ? "unknown" : verdict(report.steps);
    if (signal?.aborted) report.reason = "Patikra sustabdyta.";
    else if (!steps.length) report.reason = "Projekte nėra testų.";
    if (screenshot) {
      onProgress?.(`${project.repo}: ekrano nuotrauka…`);
      try {
        report.screenshot = await screenshot(got.copy);
      } catch (err) {
        report.screenshotNote = `Ekrano nuotraukos padaryti nepavyko (${err.message.split("\n")[0].slice(0, 120)}).`;
      }
    }
    return report;
  }

  async function lock() {
    await mkdir(dir, { recursive: true });
    for (let attempt = 0; attempt < 2; attempt += 1) {
      try {
        await writeFile(lockFile, String(process.pid), { flag: "wx" });
        return true;
      } catch (err) {
        if (err.code !== "EEXIST") throw err;
        const pid = Number(await readFile(lockFile, "utf8").catch(() => ""));
        const age = Date.now() - (await stat(lockFile).then((s) => s.mtimeMs).catch(() => 0));
        let alive = false;
        try {
          if (pid) alive = process.kill(pid, 0);
        } catch (killed) {
          alive = killed.code === "EPERM";
        }
        if (alive && age < 3 * 60 * MINUTE) return false;
        await rm(lockFile, { force: true });
      }
    }
    return false;
  }

  // Checks every project on the list and writes the report.
  async function check({ signal, onProgress } = {}) {
    if (!(await lock())) return null;
    try {
      await mkdir(path.join(home, "AppData", "Roaming"), { recursive: true });
      await mkdir(path.join(home, "AppData", "Local"), { recursive: true });
      const { projects, bad } = await readList(listFile);
      const report = { at: new Date().toISOString(), badLines: bad, projects: [] };
      for (const project of projects) {
        if (signal?.aborted) break;
        const checked = await checkProject(project, { signal, onProgress }).catch((err) => ({ repo: project.repo, steps: [], notChecked: [], verdict: "unknown", reason: `Tikrintojo klaida: ${tail(err.message, [dir], 3)}` }));
        report.projects.push(checked);
      }
      // What the model thinks went wrong comes after every verdict is in.
      for (const project of report.projects) {
        const failed = project.steps.find((s) => s.status === "broken");
        if (!failed || !explain || signal?.aborted) continue;
        onProgress?.(`${project.repo}: modelis spėja, kas sugedo…`);
        project.guess = await explain(failed, { signal }).catch(() => undefined);
      }
      await writeFile(path.join(dir, "ataskaita.html"), reportHtml(report));
      await writeFile(path.join(dir, "ataskaita.json"), JSON.stringify({ ...report, projects: report.projects.map(({ screenshot: _, ...p }) => p) }, null, 1));
      return report;
    } finally {
      await rm(lockFile, { force: true });
    }
  }

  const last = () => readFile(path.join(dir, "ataskaita.json"), "utf8").then(JSON.parse).catch(() => null);
  const html = () => readFile(path.join(dir, "ataskaita.html"), "utf8").catch(() => null);

  return { check, update, last, html };
}
