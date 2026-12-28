// How well does the model installed on this computer do as the calculator's
// translator? Each question goes the way it goes in the chat without internet,
// and what would be shown is compared with the known answer.
//
//   npm run matavimas          (Windows: matuoti-verteja.bat)
//
// Nothing leaves the computer and nothing costs money: the only model asked is
// the one in Ollama. The report is written to a text file that can be sent on.
import { readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { isMain } from "../src/main.js";
import { readEnvFileSync } from "../src/envfile.js";
import { createLocal } from "../src/providers/local.js";
import { cleanQuestion } from "../src/calc/answer.js";
import { calculate, isCalculation } from "../src/calc/index.js";
import { TRANSLATE_TIMEOUT_MS, mayAskModel, readTranslation, translateQuestion, worthTranslating } from "../src/calc/translate.js";

const ROOT_DIR = fileURLToPath(new URL("..", import.meta.url));
// The first request loads the model from disk, which takes far longer than the
// ones after it.
const LOAD_TIMEOUT_MS = 300000;

export const readQuestions = () => JSON.parse(readFileSync(new URL("vertejas-klausimai.json", import.meta.url), "utf8"));

// The number at the head of a calculator answer: „**4 000**“, „**16,667 %**“,
// „**170/3**“, „**Bent 2 tūzai: 4,1684 %** (…)“. null if there is none.
export function numberShown(answer) {
  const head = answer.split("\n")[0].replace(/\*\*/g, "").split(":").at(-1).replace(/[\s\u00a0\u2009\u202f]/g, "");
  const found = /^([−-]?\d+(?:,\d+)?)(?:\/(\d+))?/.exec(head);
  if (!found) return null;
  const value = Number(found[1].replace("−", "-").replace(",", "."));
  return found[2] ? value / Number(found[2]) : value;
}

const same = (got, wanted) => got !== null && Math.abs(got - wanted) <= Math.max(1e-9, Math.abs(wanted) * 1e-4);

// One question. `outcome` is one of: right, wrong, refused, rejected, silent,
// and, if the model is never asked, calculator or unasked.
async function measureOne(provider, { klausimas: question, atsakymas: wanted }, timeoutMs) {
  const row = { question, wanted, outcome: "unasked", line: null, reply: null, shown: null, why: "", ms: null };
  const calculation = isCalculation(question);
  if (!calculation && !worthTranslating(question, { calculation: false })) return row;
  const own = await calculate(cleanQuestion(question));
  const judge = (answer) => {
    row.shown = answer.split("\n")[0].replace(/\*\*/g, "");
    return wanted !== null && same(numberShown(answer), wanted) ? "right" : "wrong";
  };
  if (own.understood) {
    const verdict = judge(own.summary) === "right" ? "teisingai" : "neteisingai";
    return { ...row, outcome: "calculator", why: verdict };
  }
  if (!mayAskModel(question, own, calculation)) return { ...row, why: own.reason };

  const started = Date.now();
  const made = await translateQuestion(provider, question, { timeoutMs });
  row.ms = Date.now() - started;
  row.reply = made.reply?.text ?? null;
  row.line = made.line ?? null;
  if (made.status === "computed") row.outcome = judge(made.result.summary);
  else if (made.status === "unknown") row.outcome = "refused";
  else if (made.status === "failed") [row.outcome, row.why] = ["silent", made.why];
  else [row.outcome, row.why] = ["rejected", made.why ?? "skaičiuotuvas eilutės nesuprato"];
  return row;
}

export async function measure(provider, questions, { timeoutMs = TRANSLATE_TIMEOUT_MS, onRow } = {}) {
  const rows = [];
  for (const question of questions) {
    rows.push(await measureOne(provider, question, timeoutMs));
    onRow?.(rows);
  }
  return rows;
}

// Which of the lines written by hand the checks would throw out: however good
// the model, those questions are lost if it writes just that.
export const refusedEvenIfRight = (questions) => questions.map((q, at) => (q.eilute && !readTranslation(q.klausimas, q.eilute).line ? at + 1 : 0)).filter(Boolean);

const seconds = (ms) => `${(ms / 1000).toFixed(1).replace(".", ",")} s`;
const NAMES = { right: "teisingai", wrong: "NETEISINGAI", refused: "atsisakė", rejected: "atmetė patikros", silent: "neatsakė", calculator: "atsakė skaičiuotuvas", unasked: "modelio neklausta" };

export function summary(rows) {
  const count = (list, outcome) => list.filter((row) => row.outcome === outcome).length;
  const clear = rows.filter((row) => row.wanted !== null);
  const open = rows.filter((row) => row.wanted === null);
  const line = (name, list, right) => [name.padEnd(24), right, count(list, "wrong"), count(list, "refused"), count(list, "rejected"), count(list, "silent"), list.length].map((cell, at) => (at ? String(cell).padStart([0, 10, 12, 9, 16, 9, 8][at]) : cell)).join("");
  const times = rows.filter((row) => row.ms !== null && row.outcome !== "silent").map((row) => row.ms);
  const good = count(clear, "right") + count(open, "refused") + count(open, "rejected");
  const other = count(rows, "calculator") + count(rows, "unasked");
  return [
    "                         teisingai neteisingai atsisakė atmetė patikros neatsakė iš viso",
    line("su aiškiu atsakymu", clear, count(clear, "right")),
    line("be atsakymo (spąstai)", open, "–"),
    "",
    `Pasielgė teisingai (teisingas skaičius arba, spąstuose, jokio skaičiaus): ${good} iš ${rows.length}.`,
    `Parodė neteisingą skaičių: ${count(rows, "wrong")} iš ${rows.length}.`,
    times.length ? `Vidutinis modelio atsakymo laikas: ${seconds(times.reduce((a, b) => a + b, 0) / times.length)} (ilgiausias ${seconds(Math.max(...times))}).` : "Modelis nė karto neatsakė.",
    ...(other ? [`Modelio neklausta: ${other}.`] : []),
  ].join("\n");
}

export function wrongOnes(rows) {
  const wrong = rows.map((row, at) => ({ ...row, number: at + 1 })).filter((row) => row.outcome === "wrong");
  if (!wrong.length) return "Neteisingų nėra.";
  return ["NETEISINGI", ...wrong.map((row) => `${row.number}. ${row.question}\n   modelio eilutė: ${row.line}\n   parodyta: ${row.shown}   teisinga: ${row.wanted === null ? "jokio skaičiaus" : String(row.wanted).replace(".", ",")}`)].join("\n");
}

export function report(rows, { model, date, total, loadMs, lost }) {
  const all = rows.map((row, at) => {
    const said = row.reply === null ? "" : `\n    modelis parašė: ${JSON.stringify(row.reply.slice(0, 300))}`;
    const why = row.why ? ` (${row.why})` : "";
    return `${at + 1}. ${NAMES[row.outcome]}${why}${row.ms === null ? "" : `, ${seconds(row.ms)}`}\n    ${row.question}${said}`;
  });
  return [
    "Trijulė: vietinio modelio kaip vertėjo matavimas",
    `Data: ${date}`,
    `Modelis: ${model}`,
    `Kompiuteris: ${process.platform} ${process.arch}, Node ${process.version}`,
    `Modelio įkėlimas prieš matavimą: ${seconds(loadMs)}`,
    ...(rows.length < total ? [`NEBAIGTA: atsakyta į ${rows.length} klausimų iš ${total}.`] : []),
    "",
    summary(rows),
    "",
    `Pastaba: net teisingai perrašius, patikros atmestų klausimų ${lost.length} eilutes${lost.length ? ` (nr. ${lost.join(", ")})` : ""}.`,
    "",
    wrongOnes(rows),
    "",
    "VISI KLAUSIMAI",
    ...all,
    "",
  ].join("\n");
}

async function main() {
  const env = { ...readEnvFileSync(path.join(ROOT_DIR, ".env")), ...process.env };
  const provider = createLocal(env);
  const stop = (message) => {
    console.log(message);
    process.exitCode = 1;
  };
  const address = env.OLLAMA_URL || "http://127.0.0.1:11434";
  const { reachable, model } = await provider.status();
  if (!reachable) return stop(`Ollama nepasiekiama adresu ${address}.\nPaleiskite programą „Ollama“ (įdiegti: https://ollama.com) ir paleiskite matavimą dar kartą.`);
  if (!model) return stop("„Ollama“ veikia, bet joje nėra nė vieno atsisiųsto modelio.\nAtsisiųskite modelį (sąrašas: https://ollama.com/library) ir paleiskite matavimą dar kartą.");

  console.log(`Modelis: ${model}. Įkeliamas, palaukite…`);
  const loading = Date.now();
  try {
    await provider.run({ system: "Atsakyk vienu žodžiu.", messages: [{ role: "user", content: "Labas" }], maxOutputTokens: 5, signal: AbortSignal.timeout(LOAD_TIMEOUT_MS) });
  } catch (err) {
    return stop(`Modelis neatsakė: ${err.name === "TimeoutError" ? "per 5 minutes neįsikėlė" : err.message}.`);
  }
  const loadMs = Date.now() - loading;

  const questions = readQuestions();
  const now = new Date();
  const two = (n) => String(n).padStart(2, "0");
  const date = `${now.getFullYear()}-${two(now.getMonth() + 1)}-${two(now.getDate())} ${two(now.getHours())}:${two(now.getMinutes())}`;
  const file = path.join(env.MATAVIMO_KATALOGAS || ROOT_DIR, `vertejo-matavimas-${date.replace(" ", "_").replace(":", "")}.txt`);
  const about = { model, date, total: questions.length, loadMs, lost: refusedEvenIfRight(questions) };
  console.log(`Klausimų: ${questions.length}. Gali trukti nuo kelių minučių iki pusvalandžio; lango neuždarykite.\n`);
  const rows = await measure(provider, questions, {
    onRow(done) {
      const row = done.at(-1);
      console.log(`${String(done.length).padStart(2)}/${questions.length}  ${NAMES[row.outcome]}${row.ms === null ? "" : `, ${seconds(row.ms)}`}`);
      // Written after every question, so that a closed window loses nothing.
      writeFileSync(file, report(done, about));
    },
  });
  console.log(`\n${summary(rows)}\n\n${wrongOnes(rows)}\n\nViskas įrašyta į failą:\n${file}`);
}

if (isMain(import.meta.url)) await main();
