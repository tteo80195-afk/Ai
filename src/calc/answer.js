// What the chat says for a calculation question: the calculator's own result,
// or a plain statement that the question was not understood. Nothing here
// guesses: a result that rests on an assumption is not shown.
import { explain } from "./explain.js";

const MAX_ANSWER_CHARS = 1500;
const MAX_ROWS = 25;

// Courtesies and requests to explain are not part of the problem. A word named
// as one whose letters are arranged („žodžio LABAS“) is.
export function cleanQuestion(text) {
  return text
    // long runs of blanks would make the patterns below take a time that grows with their square
    .replace(/[^\S\n]+/g, " ")
    .replace(/ ?\n[\n ]*/g, "\n")
    // the named word is matched with the greeting and kept: looking behind for it takes a time that grows with the square of the text
    .replace(/((?:žodž|raid)\p{L}{0,12} ["„“']?)?(?<![\p{L}])(?:labas|sveiki|prašau|prašom|ačiū)(?![\p{L}])[,!.]?/giu, (found, named) => (named ? found : " "))
    .replace(/[^\S\n]+/g, " ")
    .replace(/(?<![\p{L}])(?:ir\s+)?paaiškink(?:ite)?(?:\s+(?:kaip|kodėl))?(?:\s+(?:taip|gavai|gaunasi|skaičiuojama|skaičiuojasi))?\s*(?=[?.!]*\s*$)/iu, " ")
    .replace(/^\s*paaiškink(?:ite)?\s*[,:]\s*/iu, "")
    .replace(/[,;]?\s+(?:ir\s+)?kodėl(?:\s+taip)?\s*(?=[?.!]*\s*$)/iu, " ")
    .replace(/[\s,;:]+(?=[?.!]*\s*$)/u, "")
    .trim();
}

// The scanner's warnings, said as the reason for not answering.
function reasonFor(warning) {
  if (/^Šios užduoties nesupratau/.test(warning)) return "Skaičiuotuvas neatpažino, ką tiksliai reikia skaičiuoti.";
  if (/^Kombinacijų nenurodei/.test(warning)) return "Nenurodyta, kokios kombinacijos ieškoti (pvz., „flush 8“).";
  if (/^Kortų skaičiaus/.test(warning)) return "Nenurodyta, kiek kortų rankoje (pvz., „su 15 kortų“).";
  if (/^Šių skaičių/.test(warning)) return warning.replace("Šių skaičių nepanaudojau", "Nesupratau, ką reiškia skaičiai").replace(" Patikrink, ar gerai supratau.", "");
  if (/^Full house/.test(warning)) return "Full house reikia dviejų skaičių, pvz., 4+3.";
  return warning;
}

const table = (head, rows) =>
  [`| ${head.join(" | ")} |`, `|${head.map(() => "---").join("|")}|`, ...rows.map((row) => `| ${row.join(" | ")} |`)].join("\n");
const cut = (value) => (value.length > MAX_ANSWER_CHARS ? `${value.slice(0, 600)} … ${value.slice(-60)} (visus skaitmenis rodo skaičiuotuvo puslapis)` : value);
const bold = (value) => cut(value).split("\n").map((line) => `**${line}**`).join("\n");

// What the words in the result stand for, so that a wrong reading is noticed.
function meaning(target) {
  if (target.kind === "full") return `full house ${target.a}+${target.b} – ${target.a} vienodos ir ${target.b} vienodos (skirtingų rangų)`;
  if (target.kind === "flush") return `flush ${target.k} – ${target.k} vienos rūšies kortos`;
  if (target.kind === "straight") return `straight ${target.k} – ${target.k} iš eilės`;
  if (target.kind === "sf") return `straight flush ${target.k} – ${target.k} vienos rūšies iš eilės`;
  return null;
}

function cards(SK, question, result, { game }) {
  const q = SK.strip(question);
  const [, ...columns] = result.table.head;
  const rows = result.table.rows;
  // „0 tūzų“ can only mean exactly none: at least none is every hand.
  const exact = /tiksliai|lygiai/.test(q) || result.form.targets.every((target) => target.k === 0);
  if (exact && /\bbent\b/.test(q)) return { reason: "Klausime ir „bent“, ir „tiksliai“, o moku tik vieną iš karto. Klauskite po vieną." };
  const targets = result.targets.filter((target) => target.eq === exact);
  const chance = (target) => SK.pct(target.n, target.d);
  const often = /dazniau|lengviau|labiau tiketin/.test(q);
  const rare = /reciau|sunkiau|maziau tiketin|stipr|geriau/.test(q);
  const out = [];

  if (rare || often) {
    if (result.form.targets.length < 2) {
      return { reason: `Palyginimui reikia dviejų kombinacijų, o supratau tik vieną: ${SK.targetLabel(result.form.targets[0])}. Jei lyginate, pvz., 3 ir 4 vienodas, rašykite „3 ar 4 vienodos“.` };
    }
    if (targets.length !== result.form.targets.length) {
      return { reason: "Palyginimui reikia bent dviejų kombinacijų, kurias abi moku skaičiuoti vienodai (full house „tiksliai“ neskaičiuoju)." };
    }
    const sorted = [...targets].sort((a, b) => (a.n < b.n ? -1 : a.n > b.n ? 1 : 0));
    if (often) sorted.reverse();
    const [first, ...rest] = sorted;
    const name = (target) => target.label.replace(/^(Bent|Tiksliai) /, "");
    const tied = sorted.filter((other) => other.n === first.n), others = sorted.slice(tied.length);
    if (!others.length) out.push(`**Vienodai dažnai: ${chance(first)}** (${sorted.map(name).join(", ")}).`);
    else out.push(`**${often ? "Dažniau" : "Rečiau"} – ${tied.map(name).join(" ir ")}${tied.length > 1 ? " (vienodai)" : ""}: ${chance(first)}${first.n === 0n ? " (neįmanoma)" : ""}** (${others.map((other) => `${name(other)}: ${chance(other)}`).join(", ")}).`);
  } else if (rows.length === 1) {
    const [label, atLeast, oneIn, exactly] = rows[0];
    if (exact && exactly === "–") return { reason: `„Tiksliai“ ${label.toLowerCase()} neskaičiuoju. Klauskite „bent“.` };
    const often = oneIn === "visada" ? "pavyksta visada" : oneIn === "neįmanoma" ? "neįmanoma" : `vidutiniškai 1 kartą iš ${oneIn}`;
    out.push(exact && exactly !== "–" ? `**Tiksliai ${label}: ${exactly}**` : `**Bent ${label}: ${atLeast}** (${often}).`);
  } else {
    out.push("**Tikimybės** (kiekviena kombinacija skaičiuota atskirai – ne „bent viena iš jų“ ir ne „abi kartu“):");
  }
  out.push(table(["Kombinacija", ...columns], rows));
  out.push(`Supratau taip: ${SK.cardsText(result.form)}.`);
  const meanings = result.form.targets.map(meaning).filter(Boolean);
  if (meanings.length) out.push(`${meanings.join("; ")}.`);
  const never = result.targets.filter((target) => !target.eq && target.n === 0n).map((target) => `„${target.label.replace(/^Bent /, "")}“`);
  if (never.length) out.push(`${never.join(", ")} su tiek kortų ir tokia kalade neįmanoma. Jei žaidžiate su džokeriais ar keliomis kaladėmis, parašykite, pvz., „2 džokeriai“.`);
  if (game) out.push("Žaidimo pavadinimo taisyklių nežinau – skaičiuoju tik pagal tai, kas parašyta aukščiau.");
  out.push(...result.notes);
  return { text: out.join("\n\n") };
}

// „Negauti“, „bent viena“, „abi kartu“.
function combined(result, { game }) {
  const out = [`**${result.head}: ${result.answer}**`, result.sub.slice(result.head.length + 2), table(result.table.head, result.table.rows), ...result.extra, `Supratau taip: ${result.understood}.`];
  if (game) out.push("Žaidimo pavadinimo taisyklių nežinau – skaičiuoju tik pagal tai, kas parašyta aukščiau.");
  out.push(...result.notes);
  return { text: out.join("\n\n") };
}

function format(SK, question, result, read) {
  if (result.op) return combined(result, read);
  if (result.type === "Kortos") return cards(SK, question, result, read);
  const out = [bold(result.answer)];
  if (result.sub) out.push(result.sub);
  if (result.table && result.table.rows.length > 1) {
    out.push(table(result.table.head.slice(0, 3), result.table.rows.slice(0, MAX_ROWS).map((row) => row.slice(0, 3))));
    if (result.table.rows.length > MAX_ROWS) out.push(`Rodomos ${MAX_ROWS} eilutės iš ${result.table.rows.length}; visas rodo skaičiuotuvo puslapis.`);
  }
  for (const line of result.extra) out.push(cut(line));
  // For chances, the event asked about is part of how the question was read.
  const event = result.targets?.length <= 3 ? `; ${result.targets.map((target) => target.label.toLowerCase()).join(", ")}` : "";
  const understood = [result.type, result.title].filter(Boolean).join(": ") + event;
  out.push(`Supratau taip: ${understood.includes("`") ? understood : `\`${cut(understood)}\``}`);
  return { text: out.join("\n\n") };
}

// Resolves a question to { understood: true, text } or { understood: false, reason }.
export function answerQuestion(SK, text) {
  const no = (reason) => ({ understood: false, reason });
  const read = SK.normalise(cleanQuestion(text));
  if (read.problem) return no(read.problem);
  const question = read.text;
  let result;
  try {
    result = SK.solve(question);
  } catch (err) {
    if (err instanceof SK.SkError) return no(reasonFor(err.message));
    if (err instanceof RangeError) return no("Skaičiai per dideli šiam įrenginiui.");
    throw err;
  }
  const { denied, unknown, numbers } = SK.review(question, result);
  if (denied) return no(`Neiginio („${denied}“) skaičiuoti nemoku.`);
  if (unknown.length) return no(`Nesupratau: ${unknown.slice(0, 5).map((word) => `„${word}“`).join(", ")}.`);
  if (numbers) return no(numbers);
  if (result.warn.length) return no(result.warn.map(reasonFor).join(" "));
  const solved = result;
  if (read.op) {
    try {
      result = SK.opResult(result, read.op);
    } catch (err) {
      if (err instanceof SK.SkError) return no(err.message);
      throw err;
    }
  }
  const formatted = format(SK, question, result, read);
  if (formatted.reason) return no(formatted.reason);
  if (read.note) formatted.text += `\n\n${read.note}`;
  // `summary` is the answer alone: what a model may be shown and asked about.
  const steps = explain(SK, solved, { op: read.op, exact: /tiksliai|lygiai/.test(SK.strip(question)) });
  return { understood: true, text: `${formatted.text}\n\n${steps}`, summary: formatted.text };
}

export function refusalText(reason) {
  return `**Šios užduoties nesupratau, todėl neskaičiuoju ir nespėlioju.**\n\n${reason}\n\nPabandykite parašyti trumpiau, pvz.: „su 15 kortų kas rečiau full house 4+3 ar flush 8“, „3 kauliukai, suma bent 15“, „15% nuo 200“.`;
}
