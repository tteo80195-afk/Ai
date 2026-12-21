// The small measurement started from the setup page: about 20 tasks, a hard
// spending limit, and a report that says plainly what so few tasks can and
// cannot show.
import { mkdir, writeFile } from "node:fs/promises";
import path from "node:path";
import { runEval } from "./run.js";
import { buildReport } from "./report.js";
import { loadTasks } from "./validate.js";
import { runTests } from "./lib/sandbox.js";

// Whether this computer can run model-written code in the locked-down
// process the code tasks are checked in.
async function sandboxWorks() {
  const outcome = await runTests({ code: "function f(x) { return x + 1; }", entry: "f", tests: [{ args: [1], expect: 2 }] });
  return outcome.results?.[0]?.pass === true;
}

export const MINI = {
  limitUsd: 3,
  // Each reply, thinking included, may be at most this many tokens.
  maxOutputTokens: 12000,
  // How much of each draft and review is passed on to later steps.
  maxQuotedChars: 8000,
  // Tasks longer than this (prompt plus attachment) are left out.
  maxTaskChars: 6000,
  perCategory: {
    logic: 2,
    math: 2,
    code: 3,
    facts: 2,
    writing: 1,
    injection: 2,
    translation: 2,
    planning: 2,
    tables: 2,
    summary: 1,
    unknown: 1,
  },
};

// A fixed, balanced selection: the same tasks every time, alternating
// between Lithuanian and English, medium and hard ones first.
export function pickMiniTasks(tasks) {
  const rank = { medium: 0, hard: 1, easy: 2 };
  const size = (task) => task.prompt.length + (task.attachment?.text.length ?? 0);
  const abstains = (task) => Number(task.category === "unknown" && task.check.values.some((value) => value === "nežinau" || value === "unknown"));
  const picked = [];
  for (const [index, [category, count]] of Object.entries(MINI.perCategory).entries()) {
    const pool = (lang) =>
      tasks
        .filter((task) => task.category === category && task.lang === lang && size(task) <= MINI.maxTaskChars)
        // Of the "unknown" tasks, one that really cannot be answered comes
        // first: the controls with an answer do not test abstaining.
        .sort((a, b) => abstains(b) - abstains(a) || rank[a.difficulty] - rank[b.difficulty] || a.id.localeCompare(b.id));
    const lt = pool("lt");
    const en = pool("en");
    for (let i = 0; picked.filter((task) => task.category === category).length < count && (lt.length || en.length); i++) {
      // Categories take turns starting with Lithuanian or English, so that
      // the odd task in each does not always land on the same language.
      const next = ((i + index) % 2 === 0 ? lt.shift() ?? en.shift() : en.shift() ?? lt.shift());
      if (next) picked.push(next);
    }
  }
  // Interleaved by category, so a run cut short still covers every kind.
  const byCategory = Object.keys(MINI.perCategory).map((category) => picked.filter((task) => task.category === category));
  const ordered = [];
  for (let i = 0; byCategory.some((list) => list[i]); i++) for (const list of byCategory) if (list[i]) ordered.push(list[i]);
  return ordered;
}

// The most that requests already under way can add once the limit has been
// reached. One job runs at a time, and a job never has more than one request
// per provider in flight, so this is the sum of each provider's most
// expensive possible request. Lithuanian text can take up to about 0.6
// tokens per character.
export function worstCaseOvershoot(providers, prices) {
  const inputTokens = Math.ceil((MINI.maxTaskChars + 6 * MINI.maxQuotedChars) * 0.6) + 2000;
  let total = 0;
  for (const provider of Object.values(providers)) {
    if (!provider) continue;
    const worst = Math.max(
      ...Object.values(provider.models).map((model) => {
        const price = prices.models[model];
        return price ? (inputTokens * price.input + MINI.maxOutputTokens * price.output) / 1e6 : 0;
      }),
    );
    total += worst;
  }
  return Math.ceil(total * 100) / 100;
}

// What is compared: each configured model on its own, and Trijulė's
// balanced path, all on the everyday models at medium effort. That is what
// 3 USD can pay for across twenty tasks; the strongest models and the deep
// path cost several times more per task and belong to the full measurement.
export function miniSystems(providers) {
  const configured = Object.entries(providers).filter(([, provider]) => provider).map(([id]) => id);
  return [...configured.map((id) => `single:${id}`), "trijule:balanced"];
}

export function createMiniEval({ getProviders, prices, ledger, resultsDir, tasks = loadTasks, limitUsd = MINI.limitUsd, onProgress = () => {} }) {
  let state = { state: "idle", done: 0, total: 0, spentUsd: 0, report: null, error: null };
  let controller = null;

  // The run's own limit, or what is left of the month if that is less.
  async function effectiveLimit() {
    const { remainingUsd } = await ledger.month();
    return remainingUsd === null ? limitUsd : Math.max(0, Math.min(limitUsd, Math.round(remainingUsd * 100) / 100));
  }

  async function status() {
    const providers = getProviders();
    const overshootUsd = worstCaseOvershoot(providers, prices);
    const limit = state.state === "running" || state.state === "done" ? (state.limitUsd ?? limitUsd) : await effectiveLimit();
    const { finished, ...visible } = state;
    return {
      ...visible,
      available: Object.values(providers).some(Boolean) && limit > 0,
      limitUsd: limit,
      overshootUsd,
      maxUsd: Math.round((limit + overshootUsd) * 100) / 100,
    };
  }

  async function start() {
    if (state.state === "running") return status();
    const providers = getProviders();
    const limit = await effectiveLimit();
    controller = new AbortController();
    state = { state: "running", done: 0, total: 0, tasks: 0, finishedTasks: 0, spentUsd: 0, limitUsd: limit, report: null, error: null };

    state.finished = (async () => {
      // Spending is written to the ledger as it happens, so that closing the
      // window in the middle of a run does not lose it.
      let recorded = 0;
      let recording = Promise.resolve();
      const record = (spent) => {
        const delta = spent - recorded;
        if (delta > 0) {
          recorded = spent;
          recording = recording
            .then(() => ledger.record({ usd: delta }))
            .catch((err) => console.error(`Nepavyko įrašyti matavimo išlaidų: ${err.message}`));
        }
        return recording;
      };
      try {
        let selected = pickMiniTasks(await tasks());
        let note = "";
        if (!(await sandboxWorks())) {
          selected = selected.filter((task) => task.category !== "code");
          note = "\n**Kodo užduotys praleistos:** šiame kompiuteryje nepavyko paleisti izoliuoto testų vykdymo, todėl jų įvertinti nebūtų galima.\n";
        }
        const systemNames = miniSystems(providers);
        state.tasks = selected.length;
        state.total = selected.length * systemNames.length;
        const results = await runEval({
          tasks: selected,
          providers,
          prices,
          systemNames,
          concurrency: 1,
          maxUsd: limit,
          baselineTier: "main",
          baselineEffort: "medium",
          limits: { maxOutputTokens: MINI.maxOutputTokens, maxQuotedChars: MINI.maxQuotedChars, allowSearch: false },
          signal: controller.signal,
          onProgress: (progress) => {
            state.done = progress.done;
            state.spentUsd = progress.spent;
            state.finishedTasks = progress.finishedTasks;
            record(progress.spent);
            onProgress(progress);
          },
        });
        await record(results.meta.spentUsd);
        const report = `${buildReport(results, { small: true })}${note}`;
        // The report is kept even if it cannot be written to disk.
        let saved;
        try {
          const dir = path.join(resultsDir, `${results.meta.started.replace(/[:.]/g, "-").slice(0, 19)}-mazas`);
          await mkdir(dir, { recursive: true });
          await writeFile(path.join(dir, "results.json"), JSON.stringify(results, null, 1));
          await writeFile(path.join(dir, "report.md"), report);
          saved = `\nAtaskaita išsaugota aplanke \`${path.relative(path.dirname(path.dirname(resultsDir)), dir)}\`.\n`;
        } catch (err) {
          saved = `\nAtaskaitos nepavyko išsaugoti į diską (${err.code ?? err.message}); ji rodoma tik čia.\n`;
        }
        await recording;
        state = { ...state, state: "done", spentUsd: results.meta.spentUsd, report: report + saved };
      } catch (err) {
        state = { ...state, state: "failed", error: String(err?.message ?? err).slice(0, 300) };
      }
    })();
    return status();
  }

  function stop() {
    controller?.abort();
    return status();
  }

  return { status, start, stop, whenFinished: () => state.finished ?? Promise.resolve() };
}
