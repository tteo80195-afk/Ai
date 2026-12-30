// A local model as a translator, never as a calculator. When the calculator
// does not understand a question, the model may rewrite it as one line the
// calculator does understand, or say it cannot. The line is used only if it
// passes the checks here, and the calculator alone does the arithmetic.
//
// The checks can see that no number was lost, changed or invented, and that a
// few words which turn a sum around are still there. They cannot see whether
// the model chose the right operation; that is why the reader is always shown
// the line and asked to check it.
import { calculate } from "./index.js";
import { createEngine } from "./sources.js";

export const MAX_QUESTION_CHARS = 300;
const MAX_LINE_CHARS = 200;
// Room for a model that thinks aloud before its one line.
export const TRANSLATE_MAX_TOKENS = 400;
export const TRANSLATE_TIMEOUT_MS = 45000;

export const TRANSLATE_SYSTEM = `Tu esi vertėjas, ne skaičiuotuvas. Perrašyk klausimą į VIENĄ eilutę, kurią supranta skaičiuotuvas. Nieko neskaičiuok ir nepaaiškink.

Galimos eilutės:
50 - 12
21 / 3
3 * 60
5 * 4 + 2
(2 + 4 + 9) / 3
80 - 25%
15% nuo 200
30 iš 120 kiek procentų
2 kauliukai suma daugiau nei 9
3 kauliukai bent 2 šešetai
su 5 kortom bent 2 tūzai
4 monetos tiksliai 2 herbai
derinių iš 6 po 4

Taisyklės:
- Naudok visus klausimo skaičius ir jų nekeisk. Naujų skaičių nerašyk, išskyrus vienetų keitimą (7, 12, 24, 52, 60, 100, 1000).
- Nerašyk „=“ ir atsakymo.
- Jei klausimas neaiškus, ne apie skaičiavimą arba netelpa į vieną eilutę, atsakyk vienu žodžiu: NEŽINAU

Pavyzdžiai:
Klausimas: Petras turėjo 30 eurų ir 8 išleido, kiek liko?
30 - 8
Klausimas: kiek valandų yra 3 paros?
3 * 24
Klausimas: kaip tau sekasi?
NEŽINAU`;

let engine;
const SK = () => (engine ??= createEngine());

// ---------- which messages are worth a translation ----------

// A question for an amount, not merely a message that mentions one: „Pasiūlyk 3
// knygas apie tikimybių teoriją“ asks for nothing to be worked out.
const ASKING = /(?<![a-z])(?:kiek|apskaiciuok|suskaiciuok|paskaiciuok)(?![a-z])|(?<![a-z])(?:koks|kokia)\s+(?:yra\s+|bus\s+)?(?:tikimyb|sans|vidurk|plot|sum|liekan|kain|atstum|dal)|(?:tikimybe|vidurkis|plotas|liekana)\s*\??$/;
// „daugiau nei“, „didesnė nei“ compare; any other „ne…“, „nei“ or „be“ negates.
const THAN = /(?<![a-z])(?:[a-z]*(?:iau|esn[a-z]*))\s+(?:nei|negu)(?![a-z])/g;
const NEGATION = /(?<![a-z])(?:be|ne(?!(?:s|gu|to)(?![a-z])|lygin|seniai|ring|mokam|toli)[a-z]*)(?![a-z])/;
// What a single line cannot carry: the calculator asks what is meant by VAT and
// interest, a model would simply choose, and an exception or „pusantro“ is lost.
const BEYOND = /pvm|palukan|pusantr|(?<![a-z])(?:tik|tiktai|isskyrus)(?![a-z])|kas antr|\d\s*ir\s+pus/;
// „O jei 30 %, kiek tada?“ means nothing without the message before it.
const FOLLOWING = /^\s*(?:o|tai|na)(?![a-z])|(?<![a-z])tada(?![a-z])/;
// The calculator's reasons that mean „I do not understand“. Every other one is
// a question back to the reader, which a model must not answer for them.
const NOT_UNDERSTOOD = /^(?:Skaičiuotuvas neatpažino|Nesupratau: |Nesupratau, ką reiškia skaičiai|Nesuprantu žodžio|Užduotyje daugiau skaičių)/;

// `calculation`: the message plainly asks for a sum. One that does not is sent
// only if it has two numbers to work with, or a unit to change into another:
// „Kiek kainuoja iPhone 15?“ is a question for the chat.
export function worthTranslating(question, { calculation = true } = {}) {
  if (question.length > MAX_QUESTION_CHARS || question.includes("\n\n")) return false;
  const s = SK().strip(question);
  if (!ASKING.test(s) || BEYOND.test(s) || FOLLOWING.test(s) || NEGATION.test(s.replace(THAN, " "))) return false;
  const numbers = numbersIn(s).filter((n) => !n.optional).length;
  return calculation ? numbers > 0 : numbers > 1 || (numbers === 1 && Boolean(conversion(s)));
}

export const notUnderstood = (reason) => NOT_UNDERSTOOD.test(reason);

// Whether the model is asked, given what the calculator said of the question.
export const mayAskModel = (question, result, calculation) => !result.understood && notUnderstood(result.reason) && worthTranslating(question, { calculation });

// ---------- units ----------

// [name, how it is written, what it measures]
const UNITS = [
  ["sek", /^(?:sekund[a-z]*|sek)$/, "time"],
  ["min", /^(?:minu[tc][a-z]*|min)$/, "time"],
  ["val", /^(?:valand[a-z]*|val)$/, "time"],
  ["diena", /^(?:dien(?:a|os|u|as|ose|a|ai|oms)|par(?:a|os|u|as|oje|ose))$/, "time"],
  ["sav", /^(?:savai[tc][a-z]*|sav)$/, "time"],
  ["men", /^(?:menes[a-z]*|men)$/, "time"],
  ["metai", /^met(?:ai|u|us|uose|ais|as)$/, "time"],
  ["eur", /^(?:eur[a-z]*)$/, "money"],
  ["ct", /^(?:cent(?!imetr)[a-z]*|ct)$/, "money"],
  ["km", /^(?:km|kilometr[a-z]*)$/, "length"],
  ["m", /^(?:m|metr[a-z]*)$/, "length"],
  ["cm", /^(?:cm|centimetr[a-z]*)$/, "length"],
  ["mm", /^(?:mm|milimetr[a-z]*)$/, "length"],
  ["t", /^ton[a-z]*$/, "mass"],
  ["kg", /^(?:kg|kilogram[a-z]*)$/, "mass"],
  ["g", /^(?:g|gram[a-z]*)$/, "mass"],
  ["l", /^(?:l|litr[a-z]*)$/, "volume"],
  ["ml", /^(?:ml|mililitr[a-z]*)$/, "volume"],
];
// [the larger, the smaller, how many of the smaller make one of the larger]
const PAIRS = [["min", "sek", "60"], ["val", "min", "60"], ["diena", "val", "24"], ["sav", "diena", "7"], ["metai", "men", "12"], ["metai", "sav", "52"], ["eur", "ct", "100"], ["m", "cm", "100"], ["km", "m", "1000"], ["t", "kg", "1000"], ["kg", "g", "1000"], ["l", "ml", "1000"]];

// The units a question names, and whether a number of them is given.
function unitsIn(s) {
  const words = SK().digits(s).match(/\d+(?:[.,]\d+)?|[a-z]+|€/g) ?? [];
  const found = new Map();
  words.forEach((word, at) => {
    const unit = word === "€" ? UNITS.find(([name]) => name === "eur") : UNITS.find(([, pattern]) => pattern.test(word));
    if (unit) found.set(unit[0], { kind: unit[2], given: found.get(unit[0])?.given || /^\d/.test(words[at - 1] ?? "") });
  });
  return found;
}

// The one change of unit the question calls for: { factor, multiply }.
function conversion(s) {
  const units = unitsIn(s);
  for (const [big, small, factor] of PAIRS) {
    const [a, b] = [units.get(big), units.get(small)];
    if (a && b && a.given !== b.given) return { factor, multiply: a.given };
  }
  return null;
}

// Two amounts in different units of one measure („5 m ir 30 cm“). „3 dienos po
// 8 valandas“ is not that: there one says how much of the other.
function mixedUnits(s) {
  if (/(?<![a-z])po\s+\d/.test(SK().digits(s))) return false;
  const kinds = [...unitsIn(s).values()].filter((unit) => unit.given).map((unit) => unit.kind);
  return new Set(kinds).size < kinds.length;
}

// ---------- the numbers of a line ----------

const SCALES = [
  [/^tukst/, 1000],
  [/^(?:mln|milijon)/, 1000000],
  [/^(?:mlrd|milijard)/, 1000000000],
];
const canonical = (value) => (value.includes(".") ? value.replace(/0+$/, "").replace(/\.$/, "") : value).replace(/^(-?)0+(?=\d)/, "$1");

// Every number of an already stripped text, written in digits or as a word.
// `optional`: the question may name it without the line having to („vienas“).
function numbersIn(text) {
  const s = text
    .replace(/(?<![\d.,])\d{1,3}(?:[ \u00a0\u202f]\d{3})+(?!\d)/g, (m) => m.replace(/\D/g, ""))
    .replace(/(\d+(?:[.,]\d+)?)\s*(tukst[a-z]*|mln|milijon[a-z]*|mlrd|milijard[a-z]*)\.?/g, (m, value, word) => {
      const scale = SCALES.find(([pattern]) => pattern.test(word))[1];
      return String(Math.round(Number(value.replace(",", ".")) * scale * 1e6) / 1e6);
    });
  const found = [];
  for (const m of s.matchAll(/(?<![\d)%]\s*)[-−](?=\d)|\d+(?:[.,]\d+)*/g)) {
    if (!/\d/.test(m[0])) continue;
    const negative = /(?<![\d)%]\s*)[-−]$/.test(s.slice(0, m.index));
    const percent = /^\s*(?:%|proc)/.test(s.slice(m.index + m[0].length));
    found.push({ value: canonical(`${negative ? "-" : ""}${m[0].replace(/,/g, ".")}`), percent, at: m.index, end: m.index + m[0].length, text: s });
  }
  for (const m of s.matchAll(/[a-z]+/g)) {
    const word = m[0];
    const digits = SK().digits(word);
    const value = digits !== word ? digits : /^simt/.test(word) ? "100" : /^tukstant/.test(word) ? "1000" : null;
    if (value) found.push({ value, percent: false, optional: value === "1", at: m.index, end: m.index + word.length, text: s });
  }
  return found;
}

// Numbers a word of the question stands for without naming them. A line must
// have them: „pusė nuo 300“ rewritten without the half is another question.
const implied = (s) => [
  [/(?<![a-z])(?:pus[eę]?(?![a-z])|puse[a-z]*|dvigub|dukart)/, "2"],
  [/trecdal|trigub/, "3"],
  [/ketvirtadal|(?<![a-z])ketvirt(?:i|is|iu)(?![a-z])/, "4"],
].filter(([pattern]) => pattern.test(s)).map(([, value]) => value);

// ---------- the checks on the model's line ----------

// Words that name what is counted. A line must not add one or drop one.
const NAMES = ["kauliuk", "monet", "kort", "tuz", "karal", "valet", "sird", "bugn", "kryz", "flush", "straight", "herb", "pirmin", "vienod", "skirting", "lygin", "seset", "penket", "ketvert", "trejet", "dvejet", "vienet", "sandaug", "skirtum", "dalmen", "arba", "kartu"];
const GAMES = /kauliuk|monet|kort/;
// Other words a question may use for the same things.
const sameThing = (s) => s.replace(/kubel/g, "kauliuk").replace(/pinigel/g, "monet").replace(/(?:arba|ar) daugiau(?! nei| kaip| uz| negu)/g, "bent").replace(/(?:arba|ar) maziau(?! nei| kaip| uz| negu)/g, "daugiausiai");
const COMPARISONS = {
  "more than": /(?<!ne )(?:daugiau\s+(?:nei|kaip|uz|negu)|didesn[a-z]*)|(?<![a-z])virs[a-z]*|>(?!=)/,
  "less than": /(?<!ne )(?:maziau\s+(?:nei|kaip|uz|negu)|mazesn[a-z]*)|<(?!=)/,
  "at least": /(?<![a-z])bent(?![a-z])|ne maziau|ne mazesn|maziausiai|>=|≥/,
  "at most": /daugiausia|ne daugiau|ne didesn|<=|≤/,
  exactly: /tiksliai|lygiai/,
};
const comparisons = (s) => Object.keys(COMPARISONS).filter((kind) => COMPARISONS[kind].test(s)).join();

const PLUS = /\+|plius|pabrang|padidej|pakil/;
const MINUS = /[-−]|minus|atem|nuolaid|atpig/;
const TIMES = /\*|×/;
const OVER = /\/|÷|:/;
const percented = (q) => /%|proc/.test(q);
const saving = (q) => /sutaup|kiek\s+(?:eur[a-z]*\s+)?atpig/.test(q);
const losing = /atidav|isleid|suvalg|prarad|pames|pardav|atem|liko|liks/;
// [when the question says this, the line must, or must not, say that]
const TURNS = [
  { when: (q) => percented(q) && /nuolaid|atpig|sumazej|nukrit/.test(q), never: PLUS },
  { when: (q) => percented(q) && /pabrang|padidej|pakil|antkain/.test(q), never: /[-−]|minus|nuolaid|atpig/ },
  { when: (q) => /nuolaid|atpig/.test(q) && /mokes|sumoke|kainuo/.test(q) && !saving(q), needs: MINUS },
  { when: (q) => percented(q) && saving(q), never: MINUS },
  { when: (q) => /kiek[^.?!]*(?<![a-z])(?:liko|liks|beliko)/.test(q), needs: /[-−]|minus|atem/ },
  { when: (q) => /gavo|gavau|rado|radau|uzdirb|pridejo|atnese|padovanojo|(?<![a-z])dar\s+\d/.test(q) && !losing.test(q), never: /[-−]|minus/ },
  { when: (q) => /kart(?:us|u)?\s+daugiau/.test(q), needs: TIMES, never: /[+\-−]/ },
  { when: (q) => /kart(?:us|u)?\s+maziau/.test(q), needs: OVER, never: /[+\-−]/ },
  { when: (q) => /kiek[^,.?]*(?<![a-z])(?:1|vienas|viena)(?![a-z\d])/.test(q), needs: OVER },
];

const OPERATION = /[+*/×÷^!%√]|\d\s*[-−:]\s*\(?\s*-?\d|procent|(?<![a-z])(?:mod|is|po|plius|minus|nuo)(?![a-z])|vidurk|kauliuk|monet|kort|derin|gretin|kelin|pirmin|dbd|mbk/;

// What the model wrote, without what surrounds a line: thinking aloud, quotes,
// code marks, a full stop. Signs of multiplication and minus are made plain.
const tidy = (reply) =>
  reply
    .normalize("NFC")
    .replace(/<think>[\s\S]*?<\/think>/g, "")
    .replace(/^[\s`*"„“”']+|[\s`*"“”'.]+$/g, "")
    .replace(/[–—]/g, "-")
    .replace(/(?<=\d)[ \t]*[·×x][ \t]*(?=\d)/g, " * ");

// { line } when the reply may be computed; { unknown: true } when the model
// says it cannot; { rejected: why } when the reply must not be used.
export function readTranslation(question, reply) {
  const line = tidy(reply);
  const lower = SK().strip(line);
  if (!line || /^nezinau(?![a-z])/.test(lower)) return { unknown: true };
  if (line.includes("\n")) return { rejected: "atsakė ne viena eilute" };
  if (line.includes("=")) return { rejected: "bandė skaičiuoti pats" };
  if (line.length > MAX_LINE_CHARS || !/^[\p{L}\p{N} .,;:+\-−*/×÷^!%()√π€<>≥≤]+$/u.test(line)) return { rejected: "parašė ne skaičiuotuvo eilutę" };

  const asked = sameThing(SK().strip(question));
  const given = numbersIn(asked);
  const written = numbersIn(lower);
  if (!written.length || !OPERATION.test(lower)) return { rejected: "eilutėje nėra veiksmo" };
  // A list mark reads as a minus sign: „- 80 - 25“ is not „80 - 25“.
  if (/(?:^|[(*/×÷+\-−])\s*[-−+]/.test(line) && !given.some((n) => n.value.startsWith("-"))) return { rejected: "atsirado ženklas, kurio klausime nėra" };
  if (mixedUnits(asked)) return { rejected: "klausime skirtingi to paties mato vienetai" };

  const left = [...written];
  const take = (wanted) => {
    const at = left.findIndex(wanted);
    return at < 0 ? null : left.splice(at, 1)[0];
  };
  const before = (w) => w.text.slice(0, w.at);
  const after = (w) => w.text.slice(w.end);
  // „25 %“ may be written „* 25 / 100“ or „25 / 100 *“, never a bare hundredth.
  const hundredth = (w) => /^\s*\/\s*100(?!\d)/.test(after(w)) && (/[*×]\s*$/.test(before(w)) || /^\s*\/\s*100\s*[*×]/.test(after(w)));
  // Percentages first, so that a plain number cannot stand in for one.
  for (const n of [...given].sort((a, b) => b.percent - a.percent)) {
    if (n.percent) {
      const kept = take((w) => w.value === n.value && (w.percent || hundredth(w)));
      if (!kept) return { rejected: "pasikeitė procentai" };
      if (!kept.percent) take((w) => w.value === "100");
    } else if (!take((w) => w.value === n.value && !w.percent) && !n.optional) return { rejected: "dingo arba pasikeitė klausimo skaičius" };
  }
  for (const value of implied(asked)) {
    if (!take((w) => w.value === value && !w.percent)) return { rejected: "dingo pusė, trečdalis ar kita dalis" };
  }
  // A new number may only change a unit the question names, the right way and
  // once; a hundred may also turn a share into percentages.
  const change = conversion(asked);
  if (change) {
    const used = take((w) => w.value === change.factor && !w.percent && (change.multiply ? /[*×]\s*$/.test(before(w)) || /^\s*[*×]/.test(after(w)) : /[/÷:]\s*$/.test(before(w))));
    if (!used) return { rejected: "vienetai nepakeisti arba pakeisti neteisingai" };
  }
  if (/kiek\s+(?:tai\s+|yra\s+)?proc|procentais|procentu sudaro/.test(asked)) take((w) => w.value === "100" && /[*×]\s*$/.test(before(w)));
  if (/kort/.test(asked)) take((w) => w.value === "52" && /^\s*kort/.test(after(w)));
  // „iš 100 eurų išleidus trečdalį“ is 100 - 100 / 3: the amount a part is taken
  // of may be written twice.
  const spare = [...given.filter((n) => n.optional), ...(implied(asked).length ? given : [])].map((n) => n.value);
  for (const w of left) {
    if (w.percent) return { rejected: "atsirado naujas procentas" };
    const at = spare.indexOf(w.value);
    if (at < 0) return { rejected: "atsirado naujas skaičius" };
    spare.splice(at, 1);
  }

  if (GAMES.test(asked) || GAMES.test(lower)) {
    const names = /monet/.test(asked) ? [...NAMES, "skaic"] : NAMES;
    if (names.some((name) => asked.includes(name) !== lower.includes(name))) return { rejected: "pasikeitė, kas skaičiuojama" };
    if (comparisons(asked) !== comparisons(lower)) return { rejected: "pasikeitė palyginimas („bent“, „daugiau nei“ ar pan.)" };
  }
  const wording = SK().digits(asked);
  const turned = TURNS.some(({ when, needs, never }) => when(wording) && ((needs && !needs.test(lower)) || never?.test(lower)));
  // What is left after giving away cannot be less than nothing.
  const [, from, taken] = /^(\d+(?:[.,]\d+)?)\s*-\s*(\d+(?:[.,]\d+)?)$/.exec(line) ?? [];
  const overdrawn = losing.test(wording) && Number(from?.replace(",", ".")) < Number(taken?.replace(",", "."));
  // „21 eurą už 3, kiek kainuoja vienas“: the money is what is shared out.
  const paid = /(\d+(?:[.,]\d+)?)\s*(?:eur|€)/.exec(wording)?.[1];
  const shared = paid && /kiek[^,.?]*(?<![a-z])(?:1|vienas|viena)(?![a-z\d])/.test(wording) && !change && !lower.startsWith(`${paid} /`);
  if (turned || overdrawn || shared) return { rejected: "veiksmas neatitinka klausimo žodžių" };
  return { line };
}

// ---------- asking the model ----------

// Asks the model for its line and computes it. The chat and the measurement
// (eval/vertejas.js) both go through here, so that what is measured is what is
// used. `status` is one of:
//   computed        `line`, and `result` with the calculator's answer
//   unknown         the model says it cannot
//   rejected        `why`: the reply failed a check
//   not-understood  the calculator could not work the line out either
//   failed          `why`: no reply
// `reply` is what the model sent, when it sent anything.
export async function translateQuestion(provider, question, { signal, timeoutMs = TRANSLATE_TIMEOUT_MS } = {}) {
  let reply;
  try {
    reply = await provider.run({
      system: TRANSLATE_SYSTEM,
      messages: [{ role: "user", content: `Klausimas: ${question}` }],
      maxOutputTokens: TRANSLATE_MAX_TOKENS,
      // One right line is wanted, not a choice among several.
      temperature: 0,
      signal: AbortSignal.any([signal, AbortSignal.timeout(timeoutMs)].filter(Boolean)),
    });
    // Half a line may still look like a whole one.
    if (reply.truncated) return { status: "rejected", why: "atsakymas nutrūko", reply };
    const read = readTranslation(question, reply.text);
    if (read.unknown) return { status: "unknown", reply };
    if (read.rejected) return { status: "rejected", why: read.rejected, reply };
    const result = await calculate(read.line, { signal });
    return { status: result.understood ? "computed" : "not-understood", line: read.line, result, reply };
  } catch (err) {
    return { status: "failed", why: err.name === "TimeoutError" || err.name === "AbortError" ? "neatsakė laiku" : err.message, reply };
  }
}
