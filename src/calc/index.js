// The calculator inside Trijulė: its page, the test for "is this a
// calculation?", the calculation itself, and the check on what a local model
// says about a result.
import { createHash } from "node:crypto";
import { Worker } from "node:worker_threads";
import { engineSource, read, createEngine } from "./sources.js";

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

// The engine's own list of everyday wordings („pusė nuo 300“, „12 x 12“), so that
// it is written once. A wording it asks back about is its business too.
let engine;
function isEveryday(plainText) {
  engine ??= createEngine();
  try {
    return engine.special(plainText) !== null || engine.everyday(plainText) !== null;
  } catch (err) {
    if (err instanceof engine.SkError) return true;
    throw err;
  }
}

// Deliberately leans towards yes: the calculator looks first. What it does not
// understand is then either refused or, see isSurelyCalculation, passed on.
export function isCalculation(text) {
  if (text.length > MAX_QUESTION_CHARS) return false;
  const s = plain(text).replace(/(\d)[ \u00a0](?=\d{3}(?!\d))/g, "$1");
  if (WRITING.test(s) || PROGRAMMING.test(s)) return false;
  if (isEveryday(s)) return true;
  const numbers = (s.match(/\d+(?:[.,]\d+)?|\b(?:du|dvi|dviem|trys|tris|triju|trim|keturi|penki|sesi|septyni|astuoni|devyni|desimt)[a-z]*/g) ?? []).length;
  const probability = /tikimyb|\bsans(?:as|ai|u)\b|reciau|dazniau/.test(s);
  const game = /flush|straight|streit|full\s*-?\s*(?:house|haus)|kalad|poker|dzoker|quads|trips|vienos (?:rusies|spalvos)|\bkort(?:a|os|u|as|om|omis)\b|kauliuk/.test(s);

  if (probability && (numbers || game)) return true;
  if (game && /sunkiau|lengviau|ismesti|ismetus|iskris/.test(s)) return true;
  if (game && (numbers || (/\bkiek\b/.test(s) && /flush|straight|full/.test(s)))) return true;
  // Arrangements of listed letters or of a word's letters need no number.
  if (/kelini|perstat|permutac|derini|variacij|gretin/.test(s) && /zodz|raidz|\p{L}\s*,\s*\p{L}/u.test(s)) return true;
  if (!numbers) return false;

  // Short forms: „15% iš 80“, „2 kart 2“, „12 mod 5“, „x² = -4“, „derinys 5 iš 36“, „2 pakelti 10“.
  if (/\d\s*(?:%|proc[a-z]*)\s+(?:is|nuo)\s+\d|\d\s+(?:kart|mod|pakelt[a-z]*)\s+\d|deriny|gretiny|kelinys|^\s*\d+(?:[.,]\d+)?\s*(?:kvadratu|kubu)\s*\??\s*$/.test(s)) return true;
  if (/^[\s\dx²³+\-−*/^().,]+=[\s\dx²³+\-−*/^().,]+\??$/.test(s.normalize("NFC"))) return true;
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
  if (/%|procent/.test(s) && /\bkiek\b|nuo\s*\d|pakit|nuolaid|palukan|padidin|sumazin|pabrang|atpig|pvm|pride[dk]|atim/.test(s)) return true;
  // A word problem: how much, two numbers, and a word that joins them.
  return numbers > 1 && /\bkiek\b/.test(s) && /liko|lieka|liks|is viso|kartu|\bpo\b|\bper\b|kiek (?:bus|gausis|gaus|uztruk|reik)|uztruks/.test(s);
}

// A message the calculator looked at and did not understand. If it is plainly
// a task for the calculator, it is refused: a model would only guess. If it may
// just as well be talk that happens to hold numbers, the local model gets it.
const ASKS = /^\s*(?:(?:labas|sveiki|prasau)[,!.]?\s*)?(?:(?:kiek (?:yra|bus|gausis)|apskaiciuok|suskaiciuok|paskaiciuok|isspresk|spresk|rask x)\s*:?\s*(?:[\d(√+-]|x\b|derini|variacij|gretin|kelini|perstat)|(?:derini|variacij|gretin|kelini|perstat|permutac|loterij)|(?:isskaidyk|skaidyk)\b|ar\s+-?\d+\s+(?:yra\s+)?pirmin|-?\d+(?:[.,]\d+)?\s*(?:%|proc[a-z]*)|-?\d[\d.,]*\s*(?:plius|minus)\b|atimk\b|pride[dk]\b|(?:dbd|mbk|gcd|lcm)\b)/;
// Words only a card or dice task uses. „Korta“ and „pokeris“ alone are not among them.
const GAME_TASK = /flush|fl[aeo]s\b|straight|stre?it|full\s*-?\s*(?:house|haus)|quads|trips|dzoker|kauliuk|vienos (?:rusies|spalvos)|\d\s*kort(?:om|omis|u)\b|\d\s*d\s*\d/;
const CHANCE_OF = /(?:tikimyb|\bsans|reciau|dazniau)[\s\S]*(?:kort|monet|loterij|bandym|herb|kalad|tuz|kauliuk|flush)|(?:monet|loterij|bandym|herb|kalad|tuz)[a-z]*[\s\S]*(?:tikimyb|\bsans|reciau|dazniau)/;
const COINS = /\bmonet[a-z]*[\s\S]*\bherb|\bherb[a-z]*[\s\S]*\bmonet/;
const NUMBERED = /\d|\b(?:du|dvi|trys|tris|keturi|penki|sesi|septyni|astuoni|devyni|desimt)/;

export function isSurelyCalculation(text) {
  const s = plain(text).replace(/(\d)[ \u00a0](?=\d{3}(?!\d))/g, "$1");
  if (/^[\s\d+\-−*/^().,!%=√π×÷·:;?x]+$/.test(s)) return true;
  if (ASKS.test(s) || CHANCE_OF.test(s) || isEveryday(s)) return true;
  return (GAME_TASK.test(s) || COINS.test(s)) && NUMBERED.test(s);
}

// ---------- the calculation ----------

export function calculate(text, { signal, timeoutMs = TIMEOUT_MS } = {}) {
  return new Promise((resolve) => {
    const failed = (reason) => resolve({ understood: false, reason });
    if (signal?.aborted) return failed("Sustabdyta.");
    const worker = new Worker(new URL("worker.js", import.meta.url), { workerData: text, resourceLimits: { maxOldGenerationSizeMb: 512 } });
    let why = "Skaičiuotuve įvyko klaida.";
    // A stopped calculation is answered only once its thread is gone, so that
    // whoever counts answers in progress counts this one while it still runs.
    const stop = (reason) => {
      why = reason;
      worker.terminate();
    };
    const abort = () => stop("Sustabdyta.");
    const timer = setTimeout(() => stop("Skaičiavimas truktų per ilgai."), timeoutMs);
    signal?.addEventListener("abort", abort, { once: true });
    worker.once("message", resolve);
    worker.once("error", (err) => console.error(err));
    // A worker that dies without a word (out of memory, say) still gets an answer;
    // after a message has arrived this changes nothing.
    worker.once("exit", () => {
      clearTimeout(timer);
      signal?.removeEventListener("abort", abort);
      failed(why);
    });
  });
}

// ---------- earlier calculator answers in a conversation ----------

export const isCalculatorAnswer = (content) => content.includes("\n\n**Kaip skaičiavau**");
// A model asked about an earlier answer gets the answer, not its arithmetic.
export const withoutSteps = (content) => content.replace(/\n\n\*\*Kaip skaičiavau\*\*[\s\S]*?(?=\n\n---\n\n|$)/, "");

// ---------- the model's explanation ----------

export const EXPLAIN_SYSTEM =
  "Tu trumpai paaiškini skaičiuotuvo rezultatą ta kalba, kuria parašytas klausimas. Skaičiuotuvas jau viską suskaičiavo tiksliai. Neskaičiuok pats, neapvalink ir nekeisk skaičių, nerašyk jokio skaičiaus, kurio nėra rezultate. Formulių ir skaičiavimo žingsnių nerašyk – juos jau parodė skaičiuotuvas. Rašyk 2–4 sakinius.";

// „1. …“, „2. …“ at the starts of lines, counted from one, number a list and
// state nothing. Any other number there is a number like any other.
const unlist = (text) => {
  let next = 1;
  return text.replace(/^[ \t]*(\d{1,2})[.)][ \t]+(?=\S)/gm, (marker, digits) => {
    const n = Number(digits);
    if (n !== next && n !== 1) return marker;
    next = n + 1;
    return "• ";
  });
};

const numbersIn = (text) => {
  const tidy = unlist(text).replace(/(\d)[ \u00a0\u202f](?=\d{3}(?!\d))/g, "$1");
  return [...tidy.matchAll(/(\d+(?:[.,]\d+)*)(\s*(?:%|proc))?/g)].map(([, value, percent]) => ({ value: value.replace(/,/g, "."), percent: Boolean(percent) }));
};

// Formulas and worked arithmetic are the calculator's to show, not a model's.
// „4+3“ is the name of a full house, so a plus counts only between spaces.
export function writesSteps(explanation) {
  return /=|[·×÷∑Σ]|\bC\s*\(|\d\s+[+*\/−x-]\s+\d|\d\s*[*^]\s*[\d(]|\d\s*\/\s*\(?\s*\d|(?:\d|\))\s*!\s*[\/*·×(]|kaip\s+skai[cč]iav/i.test(explanation);
}

// True when the explanation states no number that the calculator did not. A
// percentage must have been a percentage there too.
export function keepsNumbers(explanation, source) {
  const known = numbersIn(source);
  const values = new Set([...known.map((n) => n.value), "1", "100"]);
  const percents = new Set(known.filter((n) => n.percent).map((n) => n.value));
  return numbersIn(explanation).every((n) => (n.percent ? percents.has(n.value) : values.has(n.value)));
}

// The reply with the model's markup taken off. Markup can hide a number from
// the check, join two into one or dress the model's words up as the
// calculator's, so the plain text is both what is checked and what is shown.
function plainText(reply) {
  return reply
    .replace(/!?\[([^\]\n]*)\]\([^)\n]*\)/g, "$1")
    .replace(/https?:\/\/\S+/gi, "")
    .replace(/^[ \t]*(?:`{3,}|~{3,}).*$/gm, "")
    .replace(/^[ \t]*(?:[-*_=–—][ \t]*){3,}$/gm, "")
    .replace(/^[ \t]*(?:>[ \t]*)+/gm, "")
    .replace(/^[ \t]*#+[ \t]*/gm, "")
    .replace(/^[ \t]*[-*+][ \t]+/gm, "• ")
    .replace(/[`*_~]+/g, "")
    .replace(/\|/g, ";")
    .replace(/[ \t]+$/gm, "")
    .trim();
}

// What to show of a local model's explanation: { text }, or { hidden } with
// the reason ("numbers" or "steps") when it must not be shown.
export function readExplanation(reply, source) {
  const visible = reply
    .normalize("NFC")
    .replace(/\r\n?/g, "\n")
    // Characters that take no room would split a number without a trace.
    .replace(/[\p{Cf}\p{Default_Ignorable_Code_Point}]/gu, "")
    .replace(/(\d)\p{M}+/gu, "$1")
    .replace(/[\p{Zs}\t]/gu, " ");
  // Digits and percent signs the check below would not read as such.
  if (/[^\P{N}0-9]|[％﹪٪‰‱⁄∕]/u.test(visible)) return { hidden: "numbers" };
  const text = unlist(plainText(visible));
  // A line still opening with a number would be renumbered by the chat.
  if (!keepsNumbers(text, source) || /^[ \t]*\d+[.)][ \t]+\S/m.test(text)) return { hidden: "numbers" };
  if (writesSteps(visible) || writesSteps(text)) return { hidden: "steps" };
  return { text };
}
