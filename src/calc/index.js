// The calculator inside Trijulė: its page, the test for "is this a
// calculation?", the calculation itself, and the check on what a local model
// says about a result.
import { createHash } from "node:crypto";
import { Worker } from "node:worker_threads";
import { engineSource, read } from "./sources.js";

const TIMEOUT_MS = 30000;
const MAX_QUESTION_CHARS = 2000;

// ---------- the page ----------

export function calculatorPage() {
  return read("page.html")
    .replace("/*STYLE*/", () => read("style.css"))
    .replace("/*ENGINE*/", () => engineSource())
    .replace("/*UI*/", () => read("ui.js"));
}

// The page carries its scripts inside itself, which the app's own policy
// forbids. Its policy therefore allows exactly those scripts, named by hash,
// and no connections of any kind.
export function calculatorPolicy(html) {
  const hashes = (tag) =>
    [...html.matchAll(new RegExp(`<${tag}(?: [^>]*)?>([\\s\\S]*?)</${tag}>`, "g"))]
      .map(([, body]) => `'sha256-${createHash("sha256").update(body, "utf8").digest("base64")}'`)
      .join(" ");
  return `default-src 'none'; script-src ${hashes("script")}; style-src ${hashes("style")}; img-src data:; worker-src blob:; base-uri 'none'; form-action 'none'; frame-ancestors 'none'`;
}

// ---------- is it a calculation? ----------

const plain = (text) => text.toLowerCase().normalize("NFD").replace(/\p{Mn}/gu, "");

// Requests to write or change something are for the model, whatever numbers they hold.
const WRITING = /^\s*(?:(?:labas|sveiki|prasau)[,!.]?\s*)?(?:parasyk|sukurk|sugalvok|isversk|perrasyk|pataisyk|istaisyk|sutrumpink|paruosk|surasyk|apibendrink)/;
const PROGRAMMING = /```|https?:\/\/|\b(?:funkcij|program|skript|python|javascript|sql\b|html\b|css\b|kod(?:a|as|e|ui|o)\b)/;

// Deliberately leans towards yes: a question taken for a calculation and not
// understood is answered "not understood", never guessed at.
export function isCalculation(text) {
  if (text.length > MAX_QUESTION_CHARS) return false;
  const s = plain(text).replace(/(\d)[ \u00a0](?=\d{3}(?!\d))/g, "$1");
  if (WRITING.test(s) || PROGRAMMING.test(s)) return false;
  const numbers = (s.match(/\d+(?:[.,]\d+)?|\b(?:du|dvi|dviem|trys|tris|triju|trim|keturi|penki|sesi|septyni|astuoni|devyni|desimt)[a-z]*/g) ?? []).length;
  const probability = /tikimyb|\bsans(?:as|ai|u)\b|reciau|dazniau/.test(s);
  const game = /flush|straight|streit|full\s*-?\s*(?:house|haus)|kalad|poker|dzoker|quads|trips|vienos (?:rusies|spalvos)|\bkort(?:a|os|u|as|om|omis)\b|kauliuk/.test(s);

  if (probability && (numbers || game)) return true;
  if (game && /sunkiau|lengviau|ismesti|ismetus|iskris/.test(s)) return true;
  if (game && (numbers || (/\bkiek\b/.test(s) && /flush|straight|full/.test(s)))) return true;
  // Arrangements of listed letters or of a word's letters need no number.
  if (/kelini|perstat|permutac|derini|variacij|gretin/.test(s) && /zodz|raidz|\p{L}\s*,\s*\p{L}/u.test(s)) return true;
  if (!numbers) return false;

  // A bare expression or equation.
  if (/^[\s\d+\-−*/^().,!%=√π×÷·:;?]+$/.test(s) && /[+\-−*/^!%=√×÷·]/.test(s.replace(/\?/g, ""))) return true;
  // Operators between numbers. A minus or a slash counts only with spaces
  // around it, so that dates and "24/7" are left alone.
  if (/\d\s*[+*×÷^]\s*[\d(√]|\d\s+[-−/:]\s+\d|\d\s*=|=\s*\d|√\s*[(\d-]|\d!(?![a-z])|\b(?:sqrt|cbrt|sin|cos|tan|ln|log|fib|dbd|mbk|c)\s*\(\s*-?\d/.test(s)) return true;
  if (/apskaic|suskaic|paskaic|skaiciuok\b|isspresk|spresk/.test(s)) return true;
  if (/plius|minus|padaugin|padalin|padalyt|dalinti is|kvadratu|kubu\b|faktorial|saknis/.test(s) && (numbers > 1 || /\bkiek\b|faktorial|saknis/.test(s))) return true;
  if (/derini|variacij|gretin|kelini|perstat|permutac|pirmin|skaidyk|dalikli|kombinacij|lygt|loterij|herb/.test(s)) return true;
  // Functions written as words: „dbd 48 ir 180“, „max 4 6“, „apvalink 3,7“.
  if (/\b(?:dbd|mbk|gcd|lcm)\b|bendr[a-z]* (?:dalikl|kartotin)/.test(s)) return true;
  if (/^\s*(?:(?:kiek (?:yra|bus|gausis))\s+)?(?:max|min|log|lg|round|apvalink|fib|sqrt)\s*[(\d-]/.test(s)) return true;
  if (/%|procent/.test(s) && /\bkiek\b|nuo\s*\d|pakit|nuolaid|palukan|padidin|sumazin|pvm|pride[dk]|atim/.test(s)) return true;
  // A word problem: how much, two numbers, and a word that joins them.
  return numbers > 1 && /\bkiek\b/.test(s) && /liko|lieka|liks|is viso|kartu|\bpo\b|\bper\b|kiek (?:bus|gausis|gaus|uztruk|reik)|uztruks/.test(s);
}

// ---------- the calculation ----------

export function calculate(text, { signal, timeoutMs = TIMEOUT_MS } = {}) {
  return new Promise((resolve) => {
    const failed = (reason) => resolve({ understood: false, reason });
    const worker = new Worker(new URL("worker.js", import.meta.url), { workerData: text, resourceLimits: { maxOldGenerationSizeMb: 512 } });
    const stop = () => {
      worker.terminate();
      failed("Sustabdyta.");
    };
    const timer = setTimeout(() => {
      worker.terminate();
      failed("Skaičiavimas truktų per ilgai.");
    }, timeoutMs);
    signal?.addEventListener("abort", stop, { once: true });
    const done = () => {
      clearTimeout(timer);
      signal?.removeEventListener("abort", stop);
    };
    worker.once("message", (result) => {
      done();
      resolve(result);
    });
    worker.once("error", (err) => {
      done();
      console.error(err);
      failed("Skaičiuotuve įvyko klaida.");
    });
    // A worker that dies without a word (out of memory, say) still gets an answer;
    // after a message has arrived this changes nothing.
    worker.once("exit", () => {
      done();
      failed("Skaičiuotuve įvyko klaida.");
    });
  });
}

// ---------- the model's explanation ----------

export const EXPLAIN_SYSTEM =
  "Tu trumpai paaiškini skaičiuotuvo rezultatą ta kalba, kuria parašytas klausimas. Skaičiuotuvas jau viską suskaičiavo tiksliai. Neskaičiuok pats, neapvalink ir nekeisk skaičių, nerašyk jokio skaičiaus, kurio nėra rezultate. Formulių ir skaičiavimo žingsnių nerašyk – juos jau parodė skaičiuotuvas. Rašyk 2–4 sakinius.";

const numbersIn = (text) => {
  const tidy = text.replace(/^\s*\d+[.)]\s+/gm, "").replace(/(\d)[ \u00a0\u202f](?=\d{3}(?!\d))/g, "$1");
  return [...tidy.matchAll(/(\d+(?:[.,]\d+)*)(\s*(?:%|proc))?/g)].map(([, value, percent]) => ({ value: value.replace(/,/g, "."), percent: Boolean(percent) }));
};

// Formulas and worked arithmetic are the calculator's to show, not a model's.
// „4+3“ is the name of a full house, so a plus counts only between spaces.
export function writesSteps(explanation) {
  return /=|[·×÷∑Σ]|\bC\s*\(|\d\s+[+*\/−-]\s+\d|kaip\s+skai[cč]iav/i.test(explanation);
}

// True when the explanation states no number that the calculator did not. A
// percentage must have been a percentage there too.
export function keepsNumbers(explanation, source) {
  const known = numbersIn(source);
  const values = new Set([...known.map((n) => n.value), "1", "100"]);
  const percents = new Set(known.filter((n) => n.percent).map((n) => n.value));
  return numbersIn(explanation).every((n) => (n.percent ? percents.has(n.value) : values.has(n.value)));
}
