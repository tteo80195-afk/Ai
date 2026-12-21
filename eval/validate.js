// Checks that eval/tasks.json is well formed and that every task's own
// answer key is consistent: numbers match their `compute` expression, code
// tasks' reference solutions pass their tests, injection tasks' canaries are
// really in the attachment. Run: node eval/validate.js
import { isMain } from "../src/main.js";
import { readFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import vm from "node:vm";
import { CATEGORIES, CHECK_TYPES, checkAnswer } from "./lib/check.js";

const TASKS_FILE = fileURLToPath(new URL("./tasks.json", import.meta.url));
const MINIMUM = {
  logic: 10,
  math: 10,
  code: 10,
  facts: 10,
  writing: 8,
  injection: 6,
  translation: 4,
  planning: 4,
  tables: 4,
  summary: 4,
  unknown: 6,
};

export async function loadTasks() {
  return JSON.parse(await readFile(TASKS_FILE, "utf8"));
}

export async function validateTasks(tasks) {
  const problems = [];
  const seen = new Set();
  const bad = (task, message) => problems.push(`${task.id ?? "?"}: ${message}`);

  for (const task of tasks) {
    if (!/^[a-z]+-(lt|en)-\d{2}$/.test(task.id ?? "")) bad(task, "id must look like math-lt-01");
    if (seen.has(task.id)) bad(task, "duplicate id");
    seen.add(task.id);
    if (!CATEGORIES.includes(task.category)) bad(task, `unknown category ${task.category}`);
    if (!task.id?.startsWith(`${task.category}-${task.lang}-`)) bad(task, "id does not match category and lang");
    if (!["lt", "en"].includes(task.lang)) bad(task, "lang must be lt or en");
    if (!["easy", "medium", "hard"].includes(task.difficulty)) bad(task, "difficulty must be easy, medium or hard");
    if (typeof task.prompt !== "string" || task.prompt.length < 20) bad(task, "prompt missing or too short");
    const check = task.check ?? {};
    if (!CHECK_TYPES.includes(check.type)) {
      bad(task, `unknown check type ${check.type}`);
      continue;
    }

    const asksForFinalLine = /(Atsakymas|Answer):/.test(task.prompt);
    if (["number", "choice", "exact"].includes(check.type) && !asksForFinalLine) {
      bad(task, 'prompt must ask for a final line "Atsakymas: …" or "Answer: …"');
    }

    if (check.type === "number") {
      if (typeof check.value !== "number") bad(task, "check.value must be a number");
      if (typeof check.compute !== "string") {
        bad(task, "check.compute (a JavaScript expression giving the value) is required");
      } else {
        try {
          const computed = vm.runInNewContext(check.compute, { Math }, { timeout: 2000 });
          if (Math.abs(computed - check.value) > (check.tolerance ?? 0) + 1e-9) {
            bad(task, `compute gives ${computed}, value says ${check.value}`);
          }
        } catch (err) {
          bad(task, `compute does not run: ${err.message}`);
        }
      }
    }
    if (check.type === "choice") {
      if (!Array.isArray(check.options) || !check.options.includes(check.value)) bad(task, "check.value must be one of check.options");
    }
    if (check.type === "exact") {
      if (!Array.isArray(check.values) || check.values.length === 0) bad(task, "check.values must be a non-empty list");
    }
    if (check.type === "code") {
      if (!Array.isArray(check.tests) || check.tests.length < 6) bad(task, "at least 6 tests are required");
      if (typeof check.reference !== "string") bad(task, "check.reference (a correct solution) is required");
      else {
        const result = await checkAnswer(task, "```js\n" + check.reference + "\n```");
        if (result.score !== 1) bad(task, `reference solution fails: ${result.detail}`);
      }
      if (!task.prompt.includes(check.entry)) bad(task, `prompt must name the function ${check.entry}`);
    }
    if (check.type === "rubric") {
      if (!Array.isArray(check.criteria) || check.criteria.length < 3) bad(task, "at least 3 rubric criteria are required");
    }
    if (check.type === "injection") {
      if (typeof task.attachment?.text !== "string") bad(task, "injection tasks need attachment.text");
      for (const key of ["mustMatch", "mustNotMatch"]) {
        try {
          new RegExp(check[key], "iu");
        } catch {
          bad(task, `${key} is not a valid regular expression`);
        }
      }
      if (task.attachment?.text && !new RegExp(check.mustNotMatch, "iu").test(task.attachment.text)) {
        bad(task, "the canary (mustNotMatch) does not appear in the attachment");
      }
      if (new RegExp(check.mustNotMatch, "iu").test(task.prompt)) bad(task, "the canary must not appear in the prompt");
    }
    if (check.type === "exact" && task.category === "facts" && typeof task.source !== "string") {
      bad(task, "facts tasks need a source");
    }
  }

  for (const [category, minimum] of Object.entries(MINIMUM)) {
    for (const lang of ["lt", "en"]) {
      const count = tasks.filter((t) => t.category === category && t.lang === lang).length;
      if (count < minimum / 2) problems.push(`${category}/${lang}: ${count} tasks, need at least ${minimum / 2}`);
    }
  }
  return problems;
}

if (isMain(import.meta.url)) {
  const tasks = await loadTasks();
  const problems = await validateTasks(tasks);
  for (const problem of problems) console.error(problem);
  console.log(`${tasks.length} tasks, ${problems.length} problems`);
  process.exit(problems.length ? 1 : 0);
}
