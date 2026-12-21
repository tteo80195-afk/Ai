// Runs inside a locked-down child process (see sandbox.js). Reads
// {code, entry, tests} as JSON on stdin, evaluates the code in an empty VM
// context, and prints one JSON line with the outcome of every test.
import vm from "node:vm";

let input = "";
process.stdin.setEncoding("utf8");
for await (const chunk of process.stdin) input += chunk;
const { code, entry, tests } = JSON.parse(input);

const context = vm.createContext(Object.create(null), {
  codeGeneration: { strings: false, wasm: false },
});

// Arguments and results cross the boundary as JSON text only, so the code
// under test never holds a reference to an object from this side.
const harness = `
${code}
;(function (argsJson) {
  if (typeof ${entry} !== "function") throw new Error("function ${entry} is not defined");
  const result = ${entry}(...JSON.parse(argsJson));
  return JSON.stringify(result === undefined ? null : result);
})`;

const results = [];
let call;
try {
  call = vm.runInContext(harness, context, { timeout: 2000 });
} catch (err) {
  process.stdout.write(JSON.stringify({ error: `does not load: ${String(err?.message ?? err)}` }));
  process.exit(0);
}

for (const test of tests) {
  try {
    const run = new vm.Script("call(argsJson)");
    context.call = call;
    context.argsJson = JSON.stringify(test.args);
    const got = JSON.parse(run.runInContext(context, { timeout: 2000 }));
    results.push({ pass: same(got, test.expect), got });
  } catch (err) {
    results.push({ pass: false, error: String(err?.message ?? err).slice(0, 200) });
  }
}
process.stdout.write(JSON.stringify({ results }));

function same(a, b) {
  if (typeof a === "number" && typeof b === "number") {
    return Math.abs(a - b) <= 1e-9 * Math.max(1, Math.abs(a), Math.abs(b));
  }
  if (a === null || b === null || typeof a !== "object" || typeof b !== "object") return a === b;
  if (Array.isArray(a) !== Array.isArray(b)) return false;
  const keysA = Object.keys(a);
  const keysB = Object.keys(b);
  return keysA.length === keysB.length && keysA.every((key) => key in b && same(a[key], b[key]));
}
