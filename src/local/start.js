// What PALEISTI.bat runs: sees that the local model is there (starting
// „Ollama“ and fetching the model once, if need be), then starts the program
// and opens it in the browser. Everything it says is for someone who does not
// program.
import { spawn } from "node:child_process";
import { existsSync } from "node:fs";
import { statfs } from "node:fs/promises";
import http from "node:http";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { isMain } from "../main.js";
import { sameModel } from "../providers/local.js";
import { openInBrowser } from "../open-browser.js";
import { run } from "./run.js";
import { DEFAULT_MODEL, localEnv } from "./settings.js";

const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), "..", "..");
export const OLLAMA_PAGE = "https://ollama.com/download";
export const GIT_PAGE = "https://git-scm.com/download/win";

export function findOllama(env = process.env, platform = process.platform, exists = existsSync) {
  const name = platform === "win32" ? "ollama.exe" : "ollama";
  // Joined the way that system writes paths, whichever one this runs on.
  const { join } = platform === "win32" ? path.win32 : path.posix;
  const places = (env.PATH ?? env.Path ?? "").split(platform === "win32" ? ";" : ":").filter(Boolean).map((dir) => join(dir, name));
  if (platform === "win32" && env.LOCALAPPDATA) places.push(join(env.LOCALAPPDATA, "Programs", "Ollama", name));
  return places.find((place) => exists(place)) ?? null;
}

async function json(url, timeoutMs = 3000) {
  try {
    const response = await fetch(url, { signal: AbortSignal.timeout(timeoutMs) });
    return response.ok ? await response.json() : null;
  } catch {
    return null;
  }
}

// Starts „Ollama“ unless it already answers. Returns true when it does.
export async function ensureServer(address, { env = process.env, say, find = findOllama, start = spawn, tries = 60, pauseMs = 500 }) {
  if (await json(`${address}/api/version`)) return true;
  const program = find(env);
  if (!program) return false;
  say("Paleidžiama „Ollama“…");
  const child = start(program, ["serve"], { env: { ...env, OLLAMA_NO_CLOUD: "1", OLLAMA_HOST: new URL(address).host }, stdio: "ignore", detached: true, windowsHide: true });
  child.on("error", () => {});
  child.unref();
  for (let at = 0; at < tries; at += 1) {
    await new Promise((resolve) => setTimeout(resolve, pauseMs));
    if (await json(`${address}/api/version`)) return true;
  }
  return false;
}

export async function hasModel(address, model) {
  const tags = await json(`${address}/api/tags`, 15000);
  return (tags?.models ?? []).some((entry) => sameModel(entry.name, model));
}

// Fetches the model, telling how far it is. Throws if it does not arrive whole.
export async function pull(address, model, { say }) {
  const response = await fetch(`${address}/api/pull`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ model, name: model }) });
  if (!response.ok) throw new Error(`Ollama atsakė ${response.status}`);
  let pending = "";
  let told = -1;
  let success = false;
  const decoder = new TextDecoder();
  for await (const chunk of response.body) {
    pending += decoder.decode(chunk, { stream: true });
    const lines = pending.split("\n");
    pending = lines.pop();
    for (const line of lines.filter(Boolean)) {
      const piece = JSON.parse(line);
      if (piece.error) throw new Error(piece.error);
      if (piece.status === "success") success = true;
      // The big part is the model itself; the small ones come and go at once.
      if (piece.total > 1e8) {
        const percent = Math.floor(((piece.completed ?? 0) / piece.total) * 20) * 5;
        if (percent !== told) say(`  atsisiųsta ${(told = percent)} % (iš ${(piece.total / 1e9).toFixed(1)} GB)`);
      }
    }
  }
  if (!success) throw new Error("atsisiuntimas nutrūko");
}

const freeGb = async (dir) => {
  try {
    const space = await statfs(dir);
    return (space.bavail * space.bsize) / 1e9;
  } catch {
    return null;
  }
};

// True when this program already answers there.
const oursAt = async (port) => (await json(`http://127.0.0.1:${port}/api/config`, 1500))?.galutine === true;
const free = (port) =>
  new Promise((resolve) => {
    const probe = http.createServer();
    probe.once("error", () => resolve(false));
    probe.listen(port, "127.0.0.1", () => probe.close(() => resolve(true)));
  });

// Sees to the model and the tools; says what is missing and where to get it.
export async function prepare({ env = process.env, say = console.log, open = openInBrowser, find = findOllama, start = spawn, git = () => run("git", ["--version"], { timeoutMs: 15000 }), disk = freeGb } = {}) {
  const settings = localEnv(env);
  const address = settings.OLLAMA_URL;
  const model = settings.OLLAMA_MODEL;
  const report = { ollama: false, model: false, git: false };

  report.ollama = await ensureServer(address, { env, say, find, start });
  if (!report.ollama) {
    const installed = find(env);
    say("");
    say(installed ? "Programa „Ollama“ įdiegta, bet neatsiliepia. Paleiskite ją (meniu „Pradėti“ → Ollama) ir atidarykite PALEISTI dar kartą." : `Nerasta nemokama programa „Ollama“. Be jos neveiks „Pokalbis“ ir „Kurti“.\nAtsisiųskite ją iš ${OLLAMA_PAGE}, įdiekite ir paleiskite PALEISTI dar kartą.`);
    say("Skaičiuotuvas veikia ir be jos.");
    if (!installed) open(OLLAMA_PAGE);
  } else if (await hasModel(address, model)) report.model = true;
  else {
    const room = await disk(env.OLLAMA_MODELS || os.homedir());
    say("");
    say(`Pirmą kartą reikia atsisiųsti vietinį modelį „${model}“ (apie 5 GB). Reikia interneto.`);
    if (room !== null && room < 8) say(`Dėmesio: diske laisva tik ${room.toFixed(1)} GB. Jei nepavyks, atlaisvinkite vietos.`);
    try {
      await pull(address, model, { say });
      report.model = await hasModel(address, model);
      say(report.model ? "Modelis atsisiųstas." : "Modelis atsisiųstas neteisingai – paleiskite PALEISTI dar kartą.");
    } catch (err) {
      say(`Modelio atsisiųsti nepavyko (${err.message}). Patikrinkite internetą ir paleiskite PALEISTI dar kartą – bus tęsiama nuo ten, kur sustojo.`);
      say("Skaičiuotuvas veikia ir be modelio.");
    }
  }

  report.git = (await git()).code === 0;
  if (!report.git) say(`\nNerasta programa „Git“. Jos reikia tik daliai „Mano projektai“: ${GIT_PAGE}`);
  return report;
}

async function main() {
  const wanted = Number(process.env.PORT) || 3000;
  let port = wanted;
  // First look everywhere for a copy already running, then for a free place.
  for (let at = wanted; at < wanted + 10; at += 1) {
    if (await oursAt(at)) {
      console.log("Trijulė jau veikia kitame lange. Atidaroma naršyklėje.");
      openInBrowser(`http://127.0.0.1:${at}`);
      return;
    }
  }
  while (port < wanted + 9 && !(await free(port))) port += 1;
  if (localEnv(process.env).OLLAMA_MODEL !== DEFAULT_MODEL) console.log(`Modelis: ${localEnv(process.env).OLLAMA_MODEL}`);
  await prepare();
  console.log("\nPaleidžiama. Naršyklė atsidarys pati.");
  console.log(`Jei neatsidarytų, naršyklėje įveskite adresą http://127.0.0.1:${port}\n`);
  const server = spawn(process.execPath, [path.join(ROOT, "server.js"), "--galutine", "--open"], { cwd: ROOT, stdio: "inherit", env: { ...process.env, PORT: String(port) } });
  server.on("exit", (code) => (process.exitCode = code ?? 1));
  server.on("error", () => (process.exitCode = 1));
}

if (isMain(import.meta.url)) await main();
