// A local model as a translator, never as a calculator. When the calculator
// does not understand a question, the model may rewrite it as one line the
// calculator does understand, or say it cannot. The line is used only if it
// passes the checks here, and the calculator alone does the arithmetic.
//
// The checks can see that no number was lost, changed or invented, and that a
// few words which turn a sum around are still there. They cannot see whether
// the model chose the right operation; that is why the reader is always shown
// the line and asked to check it.
import { createEngine } from "./sources.js";

export const MAX_QUESTION_CHARS = 300;
const MAX_LINE_CHARS = 200;
export const TRANSLATE_MAX_TOKENS = 80;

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
const NEGATION = /(?<![a-z])(?:be|ne(?!s(?![a-z])|gu(?![a-z])|lygin)[a-z]*)(?![a-z])/;
// The calculator asks what is meant by these; a model would simply choose.
const CHOICES = /pvm|palukan/;
// The calculator's reasons that mean „I do not understand“. Every other one is
// a question back to the reader, which a model must not answer for them.
const NOT_UNDERSTOOD = /^(?:Skaičiuotuvas neatpažino|Nesupratau: |Nesupratau, ką reiškia skaičiai|Nesuprantu žodžio|Užduotyje daugiau skaičių)/;

export function worthTranslating(question) {
  if (question.length > MAX_QUESTION_CHARS || question.includes("\n\n")) return false;
  const s = SK().strip(question);
  if (!ASKING.test(s) || CHOICES.test(s) || NEGATION.test(s.replace(THAN, " "))) return false;
  return numbersIn(s).some((n) => !n.optional);
}

export const notUnderstood = (reason) => NOT_UNDERSTOOD.test(reason);

// ---------- the numbers of a line ----------

const CONSTANTS = new Set(["7", "12", "24", "52", "60", "100", "1000"]);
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

// Numbers a word of the question stands for without naming them.
const implied = (s) => [
  [/(?<![a-z])(?:pus[eę]?(?![a-z])|puse[a-z]*|dvigub|dukart)/, "2"],
  [/trecdal|trigub/, "3"],
  [/ketvirtadal|(?<![a-z])ketvirt(?:i|is|iu)(?![a-z])/, "4"],
].filter(([pattern]) => pattern.test(s)).map(([, value]) => value);

// ---------- the checks on the model's line ----------

// Words that name what is counted. A line must not add one or drop one.
const NAMES = ["kauliuk", "monet", "kort", "tuz", "karal", "valet", "sird", "bugn", "kryz", "flush", "straight", "herb", "pirmin", "vienod", "skirting", "lygin", "seset", "penket", "ketvert", "trejet", "dvejet", "vienet", "arba", "kartu"];
const GAMES = /kauliuk|monet|kort/;
const COMPARISONS = {
  "more than": /(?<!ne )(?:daugiau\s+(?:nei|kaip|uz|negu)|didesn[a-z]*)|virsija|(?<![a-z])virs(?![a-z])|>(?!=)/,
  "less than": /(?<!ne )(?:maziau\s+(?:nei|kaip|uz|negu)|mazesn[a-z]*)|<(?!=)/,
  "at least": /(?<![a-z])bent(?![a-z])|ne maziau|ne mazesn|maziausiai|ar daugiau|>=|≥/,
  "at most": /daugiausia|ne daugiau|ne didesn|ar maziau|<=|≤/,
  exactly: /tiksliai|lygiai/,
};
const comparisons = (s) => Object.keys(COMPARISONS).filter((kind) => COMPARISONS[kind].test(s)).join();

const MINUS = /[-−]|minus|atem|nuolaid|atpig/;
// [when the question says this, the line must (or must not) say that]
const TURNS = [
  { when: (q) => /nuolaid|atpig|sumazej|nukrit/.test(q), never: /\+|plius|pabrang|padidej|pakil/ },
  { when: (q) => /pabrang|padidej|pakil|antkain/.test(q), never: /[-−]|minus|nuolaid|atpig/ },
  { when: (q) => /nuolaid|atpig/.test(q) && /mokes|sumoke|kainuo/.test(q) && !/sutaup/.test(q), needs: MINUS },
  { when: (q) => /atidav|isleid|suvalg|prarad|pames|pardav/.test(q), needs: /[-−]|minus|atem/ },
  { when: (q) => /kiek[^,.?]*(?<![a-z])vien(?:as|a)(?![a-z])/.test(q), needs: /\/|÷|:/ },
];

const OPERATION = /[+*/×÷^!%√]|\d\s*[-−:]\s*\d|procent|(?<![a-z])(?:mod|is|po|plius|minus|nuo)(?![a-z])|vidurk|kauliuk|monet|kort|derin|gretin|kelin|pirmin|dbd|mbk/;

// { line } when the reply may be computed; { unknown: true } when the model
// says it cannot; { rejected: why } when the reply must not be used.
export function readTranslation(question, reply) {
  // Quotes, code marks and a full stop around the line are not part of it.
  const line = reply.normalize("NFC").replace(/^[\s`*"„“”']+|[\s`*"“”'.]+$/g, "");
  const lower = SK().strip(line);
  if (!line || /^nezinau(?![a-z])/.test(lower)) return { unknown: true };
  if (line.includes("\n")) return { rejected: "atsakė ne viena eilute" };
  if (line.includes("=")) return { rejected: "bandė skaičiuoti pats" };
  if (line.length > MAX_LINE_CHARS || !/^[\p{L}\p{N} .,;:+\-−*/×÷^!%()√π€<>≥≤]+$/u.test(line)) return { rejected: "parašė ne skaičiuotuvo eilutę" };

  const asked = SK().strip(question);
  const given = numbersIn(asked);
  const written = numbersIn(lower);
  if (!written.length || !OPERATION.test(lower)) return { rejected: "eilutėje nėra veiksmo" };

  const left = [...written];
  const take = (wanted) => {
    const at = left.findIndex(wanted);
    return at < 0 ? null : left.splice(at, 1)[0];
  };
  // Percentages first, so that a plain number cannot stand in for one.
  for (const n of [...given].sort((a, b) => b.percent - a.percent)) {
    if (n.percent) {
      const kept = take((w) => w.value === n.value && (w.percent || /^\s*\/\s*100(?!\d)/.test(w.text.slice(w.end))));
      if (!kept) return { rejected: "pasikeitė procentai" };
      if (!kept.percent) take((w) => w.value === "100");
    } else if (!take((w) => w.value === n.value && !w.percent) && !n.optional) return { rejected: "dingo arba pasikeitė klausimo skaičius" };
  }
  const extra = [...implied(asked), ...given.filter((n) => n.optional).map((n) => n.value)];
  for (const w of left) {
    if (w.percent) return { rejected: "atsirado naujas procentas" };
    if (extra.includes(w.value)) continue;
    // A constant converts a unit: it multiplies or divides, or is the deck.
    const converts = /[*/×÷]\s*$/.test(w.text.slice(0, w.at)) || /^\s*(?:[*/×÷]|kort)/.test(w.text.slice(w.end));
    if (!CONSTANTS.has(w.value) || !converts) return { rejected: "atsirado naujas skaičius" };
  }

  if (GAMES.test(asked) || GAMES.test(lower)) {
    const names = /monet/.test(asked) ? [...NAMES, "skaic"] : NAMES;
    if (names.some((name) => asked.includes(name) !== lower.includes(name))) return { rejected: "pasikeitė, kas skaičiuojama" };
    if (comparisons(asked) !== comparisons(lower)) return { rejected: "pasikeitė palyginimas („bent“, „daugiau nei“ ar pan.)" };
  }
  for (const { when, needs, never } of TURNS) {
    if (when(asked) && ((needs && !needs.test(lower)) || never?.test(lower))) return { rejected: "veiksmas neatitinka klausimo žodžių" };
  }
  return { line };
}
