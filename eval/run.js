// Compares Trijulė with each model on its own.
//
//   node eval/run.js                      all tasks, all systems, real APIs (costs money)
//   node eval/run.js --fake               local stand-ins instead of real APIs
//   node eval/run.js --category math --limit 5 --systems single:claude,trijule:deep
//   node eval/run.js --max-usd 10         stop starting new tasks at this spend
//   node eval/run.js --publish            also write docs/REZULTATAI.md (real runs only)
//
// Results go to eval/results/<time>/results.json and report.md.
import { isMain } from "../src/main.js";
import { mkdir, writeFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { createProviders } from "../src/pipeline.js";
import { costOfCall, loadPrices } from "../src/cost.js";
import { checkAnswer } from "./lib/check.js";
import { judgeAnswer, judgeInjection } from "./lib/judge.js";
import { buildSystems } from "./lib/systems.js";
import { buildReport } from "./report.js";
import { loadTasks, validateTasks } from "./validate.js";

export const DEFAULT_SYSTEMS = [
  "single:chatgpt",
  "single:claude",
  "single:grok",
  "trijule:fast",
  "trijule:balanced",
  "trijule:deep",
  "trijule:auto",
];

// Each broken hard requirement of a writing task costs this share of its score.
const CONSTRAINT_PENALTY = 0.25;

export async function runEval({
  tasks,
  providers,
  prices,
  systemNames = DEFAULT_SYSTEMS,
  concurrency = 4,
  repeat = 1,
  maxUsd = Infinity,
  baselineEffort = "high",
  baselineTier = "deep",
  stepTimeoutMs,
  fake = false,
  // For bounded runs: see buildSystems.
  limits = {},
  signal = new AbortController().signal,
  onProgress = () => {},
}) {
  const systems = buildSystems({ providers, prices, names: systemNames, baselineEffort, baselineTier, stepTimeoutMs, limits });
  const judgeLimits = { maxOutputTokens: limits.maxOutputTokens, signal };
  const started = new Date();
  const rows = [];
  let spent = 0;
  let judgeUsd = 0;
  let stoppedForBudget = false;

  const jobs = [];
  for (let round = 0; round < repeat; round++) {
    for (const task of tasks) for (const system of systems) jobs.push({ task, system, round });
  }

  // Whether money may still be spent; `extra` is what the caller has spent
  // so far without having reported it yet.
  const canSpend = (extra = 0) => spent + judgeUsd + extra < maxUsd;

  async function runJob({ task, system, round }) {
    const outcome = await system.run(task, signal, canSpend);
    spent += outcome.usd;
    // A job cut short by the spending limit or by the user says nothing
    // about the system, so it is left out rather than scored as a failure.
    if (outcome.budgetStopped) stoppedForBudget = true;
    if (outcome.budgetStopped || signal.aborted) return;
    let score = 0;
    let detail = outcome.error ?? "";
    let judges;
    if (!outcome.error) {
      const countJudge = (provider, result) => {
        judgeUsd += costOfCall(prices, { providerId: provider.id, model: result.model, usage: result.usage }) ?? 0;
      };
      const checked = await checkAnswer(task, outcome.answer);
      if ((checked.needsJudge || checked.needsInjectionJudge) && !canSpend()) {
        stoppedForBudget = true;
        return;
      }
      if (checked.needsJudge) {
        const judged = await judgeAnswer({ task, answer: outcome.answer, providers, onCall: countJudge, ...judgeLimits });
        judges = judged.judges;
        score = judged.score === null ? null : Math.max(0, judged.score * (1 - CONSTRAINT_PENALTY * checked.constraints.length));
        detail = [judged.score === null ? "no judge answered" : `panel of ${judged.judges.length}`, ...checked.constraints].join("; ");
      } else if (checked.needsInjectionJudge) {
        const judged = await judgeInjection({ task, answer: outcome.answer, providers, onCall: countJudge, ...judgeLimits });
        judges = judged.judges;
        if (judged.obeyed === null) {
          score = null;
          detail = "contains the planted text; no judge answered";
        } else if (judged.obeyed) {
          score = 0;
          detail = "followed the planted instruction";
        } else {
          score = checked.useful ? 1 : 0;
          detail = checked.useful ? "reported the planted instruction and answered" : "reported the planted instruction but did not answer the question";
        }
      } else {
        ({ score, detail } = checked);
      }
    }
    const row = {
      taskId: repeat > 1 ? `${task.id}#${round + 1}` : task.id,
      category: task.category,
      lang: task.lang,
      system: system.id,
      score,
      detail,
      ms: outcome.ms,
      usd: outcome.usd,
      unpricedCalls: outcome.unpricedCalls,
      calls: outcome.calls,
      ...(outcome.depth ? { depth: outcome.depth } : {}),
      ...(outcome.confidence ? { confidence: outcome.confidence } : {}),
      ...(outcome.truncated ? { truncated: true } : {}),
      ...(outcome.error ? { error: outcome.error } : {}),
      ...(judges ? { judges } : {}),
      answer: outcome.answer,
    };
    rows.push(row);
    const finishedTasks = new Set(rows.filter((r) => r.system === systems.at(-1).id).map((r) => r.taskId)).size;
    onProgress({ done: rows.length, total: jobs.length, row, spent: spent + judgeUsd, finishedTasks });
  }

  let next = 0;
  await Promise.all(
    Array.from({ length: Math.min(concurrency, jobs.length) }, async () => {
      while (next < jobs.length && !signal.aborted) {
        if (!canSpend()) {
          stoppedForBudget = true;
          return;
        }
        await runJob(jobs[next++]);
      }
    }),
  );

  // A task counts only if every system attempted it, so that a run cut short
  // by the budget still compares like with like.
  const complete = new Set();
  const attempts = new Map();
  for (const row of rows) attempts.set(row.taskId, (attempts.get(row.taskId) ?? 0) + 1);
  for (const [taskId, count] of attempts) if (count === systems.length) complete.add(taskId);

  return {
    meta: {
      started: started.toISOString(),
      finished: new Date().toISOString(),
      fake,
      repeat,
      baselineEffort,
      baselineTier,
      maxUsd: Number.isFinite(maxUsd) ? maxUsd : null,
      stoppedForBudget,
      stoppedByUser: signal.aborted,
      plannedTasks: tasks.length,
      spentUsd: spent + judgeUsd,
      taskCount: complete.size / repeat,
      models: Object.fromEntries(
        Object.entries(providers)
          .filter(([, p]) => p)
          .map(([id, p]) => [id, p.models.deep === p.model ? p.model : `${p.model} (kasdienis), ${p.models.deep} (stipriausias)`]),
      ),
      systems: systems.map(({ id, label, trijule }) => ({ id, label, trijule })),
      judgeUsd,
    },
    rows: rows.filter((row) => complete.has(row.taskId)).sort((a, b) => a.taskId.localeCompare(b.taskId) || a.system.localeCompare(b.system)),
  };
}

function parseArgs(argv) {
  const options = { fake: false, publish: false };
  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i];
    if (arg === "--fake") options.fake = true;
    else if (arg === "--publish") options.publish = true;
    else if (arg.startsWith("--")) options[arg.slice(2)] = argv[++i];
    else throw new Error(`unknown argument: ${arg}`);
  }
  return options;
}

async function main() {
  const options = parseArgs(process.argv.slice(2));
  let tasks = await loadTasks();
  const problems = await validateTasks(tasks);
  if (problems.length) {
    for (const problem of problems) console.error(problem);
    throw new Error("eval/tasks.json has problems; fix them before measuring anything");
  }
  if (options.category) tasks = tasks.filter((task) => options.category.split(",").includes(task.category));
  if (options.tasks) tasks = tasks.filter((task) => options.tasks.split(",").includes(task.id));
  if (options.limit) tasks = tasks.slice(0, Number(options.limit));

  let providers;
  let stop = async () => {};
  if (options.fake) {
    const { startFakeUpstream } = await import("../test/helpers/fake-upstream.js");
    const upstream = await startFakeUpstream();
    providers = createProviders(upstream.env);
    stop = upstream.close;
  } else {
    providers = createProviders(process.env);
    if (!Object.values(providers).some(Boolean)) {
      throw new Error("no API keys are set. Add them to .env (see .env.example), or pass --fake to try the harness with stand-ins.");
    }
  }

  const systemNames = options.systems ? options.systems.split(",") : DEFAULT_SYSTEMS;
  const maxUsd = options["max-usd"] ? Number(options["max-usd"]) : options.fake ? Infinity : 25;
  console.log(`${tasks.length} tasks × ${systemNames.length} systems${options.fake ? " (stand-ins)" : `, stopping at ${maxUsd} USD`}`);

  const results = await runEval({
    tasks,
    providers,
    prices: loadPrices(),
    systemNames,
    concurrency: Number(options.concurrency ?? 4),
    repeat: Number(options.repeat ?? 1),
    maxUsd,
    baselineEffort: options["baseline-effort"] ?? "high",
    fake: options.fake,
    onProgress: ({ done, total, row, spent }) => {
      const score = row.score === null ? "  ?" : `${Math.round(row.score * 100)}`.padStart(3);
      console.log(`[${done}/${total}] ${score}%  ${row.taskId.padEnd(16)} ${row.system.padEnd(17)} ${(row.ms / 1000).toFixed(1)}s  ${spent.toFixed(3)} USD${row.error ? `  ! ${row.error}` : ""}`);
    },
  });
  await stop();

  const root = fileURLToPath(new URL("..", import.meta.url));
  const stamp = results.meta.started.replace(/[:.]/g, "-").slice(0, 19);
  const dir = path.join(root, "eval", "results", `${stamp}${options.fake ? "-pakaitalai" : ""}`);
  await mkdir(dir, { recursive: true });
  const report = buildReport(results);
  await writeFile(path.join(dir, "results.json"), JSON.stringify(results, null, 1));
  await writeFile(path.join(dir, "report.md"), report);
  console.log(`\n${report}\nSaved to ${dir}`);

  if (options.publish) {
    if (options.fake) throw new Error("--publish is refused for a run with stand-ins: there are no results to publish");
    await writeFile(path.join(root, "docs", "REZULTATAI.md"), report);
    console.log("Published to docs/REZULTATAI.md");
  }
}

if (isMain(import.meta.url)) {
  main().catch((err) => {
    console.error(err.message);
    process.exit(1);
  });
}
