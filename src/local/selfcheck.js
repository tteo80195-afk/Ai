// What PATIKRINTI-VISKA.bat runs. Five parts, each on its own: one that fails
// does not stop the others, and each is written to the file as soon as it
// ends. Nothing about the person or their folders goes into the file.
import { appendFileSync, mkdirSync, writeFileSync } from "node:fs";
import { mkdtemp, readdir, rm } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { isMain } from "../main.js";
import { createLocal, sameModel } from "../providers/local.js";
import { createServer } from "../../server.js";
import { measure, readQuestions, summary, wrongOnes } from "../../eval/vertejas.js";
import { findBrowser, launchBrowser } from "./browser.js";
import { checkerFor } from "./checker.js";
import { VERDICT_WORDS, tail, testEnvironment } from "./projektai.js";
import { run } from "./run.js";
import { localEnv } from "./settings.js";
import { prepare } from "./start.js";
import { TASKS, runTask } from "./tasks.js";

const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), "..", "..");
const PROJECT = "tteo80195-afk/Nakties-siutas";

// Takes folders, the user's name and the computer's name out of a text.
export function scrubber({ folders, names }) {
  return (text) => {
    let out = String(text);
    for (const folder of folders.filter((f) => f && f.length > 3)) {
      const forward = folder.replace(/\\/g, "/");
      // Also as it stands in a „file:“ address, which module errors use.
      for (const written of new Set([folder, forward, folder.replace(/\\/g, "\\\\"), folder.replace(/\\/g, "%5C"), encodeURI(forward), encodeURI(forward).replace(/%5B/g, "[").replace(/%5D/g, "]")])) out = out.split(written).join("<aplankas>");
    }
    out = out.replace(/([A-Z]:[\\/]+Users[\\/]+|\/(?:home|Users)\/)[^\\/\s:'"]+/gi, "$1<vartotojas>");
    for (const name of names.filter((n) => n && n.length >= 3)) out = out.replace(new RegExp(`(?<![\\p{L}\\d])${name.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}(?![\\p{L}\\d])`, "giu"), "<vardas>");
    return out;
  };
}

// The test run's own summary, and what failed.
export function testSummary(output) {
  const count = (word) => Number(new RegExp(`^# ${word} (\\d+)`, "m").exec(output)?.[1] ?? NaN);
  const [tests, pass, fail, skipped] = ["tests", "pass", "fail", "skipped"].map(count);
  const failures = output.split("\n").filter((line) => /^\s*not ok /.test(line)).slice(0, 15);
  return { tests, pass, fail, skipped, failures };
}

const gb = (bytes) => `${(bytes / 1e9).toFixed(1)} GB`;

export async function selfcheck({ env = process.env, root = ROOT, out = path.join(root, "PATIKROS-REZULTATAS.txt"), say = console.log, parts = {} } = {}) {
  const settings = localEnv(env);
  const username = (() => {
    try {
      return os.userInfo().username;
    } catch {
      return "";
    }
  })();
  const scrub = scrubber({ folders: [root, os.tmpdir(), os.homedir(), env.USERPROFILE, env.LOCALAPPDATA], names: [username, os.hostname()] });
  const write = (text) => {
    appendFileSync(out, `${scrub(text)}\n`.replace(/\r?\n/g, "\r\n"));
    say(scrub(text));
  };
  const nvidia = async () => {
    const result = await run("nvidia-smi", ["--query-gpu=name,memory.total,memory.used", "--format=csv,noheader"], { timeoutMs: 20000 });
    return result.code === 0 ? result.output.trim() : null;
  };
  const outcomes = [];
  let ollama = { ollama: false, model: false };

  mkdirSync(path.dirname(out), { recursive: true });
  writeFileSync(out, "﻿");
  write(`TRIJULĖS PATIKRA, ${new Date().toISOString().slice(0, 16).replace("T", " ")} UTC`);
  write(`Sistema: ${os.type()} ${os.release()}, Node ${process.version}`);
  write(`Procesorius: ${os.cpus()[0]?.model.trim()} (${os.cpus().length} gijos), atminties ${gb(os.totalmem())}`);
  write(`Vaizdo plokštė: ${(await nvidia()) ?? "nvidia-smi nerasta"}`);
  write(`Naršyklė bandymams: ${findBrowser(env) ? "yra" : "NERASTA"}`);

  const part = async (title, work) => {
    write(`\n=== ${title} ===`);
    const started = Date.now();
    let outcome;
    try {
      outcome = await work();
    } catch (err) {
      const where = String(err.stack ?? "").split("\n").filter((line) => /^\s+at /.test(line)).slice(0, 3).join("\n");
      outcome = `NEPAVYKO: ${String(err.message).split("\n")[0].slice(0, 300)}${where ? `\n${tail(where, [root], 3)}` : ""}`;
    }
    write(`--> ${outcome} (${Math.round((Date.now() - started) / 1000)} s)`);
    outcomes.push(`${title}: ${outcome.split("\n")[0]}`);
  };

  await part("1. Programos testai", parts.tests ?? (async () => {
    const files = (await readdir(path.join(root, "test"))).filter((name) => name.endsWith(".test.js")).map((name) => path.join("test", name));
    const home = await mkdtemp(path.join(os.tmpdir(), "trijule-testai-"));
    // The tests need the real home folder for git and the browser, but no keys.
    const clean = testEnvironment(env, home, { HOME: env.HOME ?? "", USERPROFILE: env.USERPROFILE ?? "", APPDATA: env.APPDATA ?? "", LOCALAPPDATA: env.LOCALAPPDATA ?? "", CI: "" });
    if (env.BROWSER_PATH) clean.BROWSER_PATH = env.BROWSER_PATH;
    const result = await run(process.execPath, ["--test", "--test-reporter=tap", "--test-timeout=120000", ...files], { cwd: root, env: clean, timeoutMs: 20 * 60000 });
    await rm(home, { recursive: true, force: true }).catch(() => {});
    const counted = testSummary(result.output);
    if (!Number.isFinite(counted.tests)) return `NEPAVYKO paleisti testų\n${tail(result.output, [root], 12)}`;
    write(`Testų: ${counted.tests}, praėjo ${counted.pass}, nepraėjo ${counted.fail}, praleista ${counted.skipped}.`);
    for (const line of counted.failures) write(line.trim());
    if (counted.fail) write(tail(result.output.split("\n").filter((line) => /error:|actual|expected|location/.test(line)).join("\n"), [root], 30));
    return counted.fail || result.code !== 0 ? "NEPRAĖJO" : "PRAĖJO";
  }));

  await part("2. Ollama ir ar modelis telpa vaizdo plokštėje", parts.ollama ?? (async () => {
    ollama = await prepare({ env, say: write, open: () => {} });
    if (!ollama.ollama) return "Ollama nepasiekiama";
    const address = settings.OLLAMA_URL;
    const get = async (url) => (await fetch(`${address}${url}`, { signal: AbortSignal.timeout(30000) })).json();
    write(`Ollama versija: ${(await get("/api/version")).version}`);
    write(`Įdiegti modeliai: ${((await get("/api/tags")).models ?? []).map((m) => m.name).join(", ") || "nėra"}`);
    if (!ollama.model) return `modelio ${settings.OLLAMA_MODEL} nėra`;
    const provider = createLocal(settings, { required: true });
    const started = Date.now();
    await provider.run({ system: "Atsakyk vienu žodžiu.", messages: [{ role: "user", content: "Labas" }], maxOutputTokens: 5, signal: AbortSignal.timeout(10 * 60000) });
    write(`Modelis įkeltas ir atsakė per ${Math.round((Date.now() - started) / 1000)} s (kontekstas ${settings.OLLAMA_NUM_CTX}).`);
    const loaded = ((await get("/api/ps")).models ?? []).find((m) => sameModel(m.name, settings.OLLAMA_MODEL));
    if (!loaded) return "modelis atsakė, bet Ollama nerodo jo atmintyje";
    const share = loaded.size ? Math.round((100 * (loaded.size_vram ?? 0)) / loaded.size) : 0;
    write(`Ollama praneša: modelis užima ${gb(loaded.size)}, iš jų vaizdo plokštėje ${gb(loaded.size_vram ?? 0)} (${share} %).`);
    write(`Vaizdo plokštė po įkėlimo: ${(await nvidia()) ?? "nvidia-smi nerasta"}`);
    return share >= 99 ? "TELPA vaizdo plokštėje (pagal Ollama)" : `NE VISAS vaizdo plokštėje (${share} %): atsakymai bus lėtesni`;
  }));

  await part("3. Vertėjas: 50 klausimų", parts.translator ?? (async () => {
    if (!ollama.model) return "PRALEISTA: nėra modelio";
    const provider = createLocal(settings, { required: true });
    const rows = await measure(provider, readQuestions(), { onRow: (done) => done.length % 10 === 0 && say(`  ${done.length} iš 50…`) });
    write(summary(rows));
    write(wrongOnes(rows));
    const wrong = rows.filter((row) => row.outcome === "wrong").length;
    return `IŠMATUOTA: neteisingą skaičių parodė ${wrong} iš ${rows.length}`;
  }));

  await part("4. „Kurti“: 8 užduotys, rezultatas išbandomas naršyklėje", parts.create ?? (async () => {
    if (!ollama.model) return "PRALEISTA: nėra modelio";
    if (!findBrowser(env)) return "PRALEISTA: nerasta naršyklė";
    const home = await mkdtemp(path.join(os.tmpdir(), "trijule-kurti-"));
    const server = createServer({ env: { ...settings, DATA_DIR: path.join(home, "data"), KURINIAI_DIR: path.join(home, "kuriniai"), PROJEKTAI_LIST: path.join(home, "sarasas.txt") }, galutine: true, envFile: null });
    await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
    const browser = await launchBrowser(env);
    let passed = 0;
    try {
      for (const [at, task] of TASKS.entries()) {
        const result = await runTask(`http://127.0.0.1:${server.address().port}`, task, browser);
        if (result.ok) passed += 1;
        write(`${at + 1}. ${task.title}: ${result.ok ? "VEIKIA" : "NEVEIKIA"} (${result.seconds} s)${result.why ? ` – ${result.why}` : ""}`);
      }
    } finally {
      await browser.close();
      server.closeAllConnections();
      server.close();
      await rm(home, { recursive: true, force: true }).catch(() => {});
    }
    return `IŠBANDYTA: veikia ${passed} iš ${TASKS.length}`;
  }));

  await part(`5. Tikrintojas: ${PROJECT}`, parts.checker ?? (async () => {
    const data = path.join(root, "data");
    mkdirSync(data, { recursive: true });
    const list = path.join(data, "patikros-sarasas.txt");
    writeFileSync(list, `${PROJECT}\n`);
    const checker = checkerFor(root, { ...env, PROJEKTAI_LIST: list }, { explain: null });
    const report = await checker.check({ onProgress: (line) => say(`  ${line}`) });
    if (!report) return "PRALEISTA: patikra jau vyksta";
    const [project] = report.projects;
    if (project.branch) write(`Šaka ${project.branch}${project.offline ? " (be interneto, sena kopija)" : ""}`);
    if (project.reason) write(project.reason);
    for (const step of project.steps) {
      write(`  ${{ ok: "praėjo", broken: "NEPRAĖJO", unknown: "neaišku", skipped: "neleista" }[step.status]}: ${step.name}${step.seconds ? ` (${Math.round(step.seconds)} s)` : ""}${step.why ? ` – ${step.why}` : ""}`);
      if (step.tail && step.status !== "ok") write(step.tail.split("\n").slice(-12).join("\n"));
    }
    write(`Ekrano nuotrauka: ${project.screenshot ? "padaryta" : (project.screenshotNote ?? "nedaryta")}`);
    return VERDICT_WORDS[project.verdict];
  }));

  write(`\n=== SUVESTINĖ ===\n${outcomes.join("\n")}`);
  return outcomes;
}

if (isMain(import.meta.url)) {
  console.log("Tikrinama viskas. Gali trukti pusvalandį ar ilgiau; lango neuždarykite.\n");
  await selfcheck();
  console.log("\nBaigta. Viskas įrašyta į failą PATIKROS-REZULTATAS.txt šiame aplanke.");
  process.exit(0);
}
