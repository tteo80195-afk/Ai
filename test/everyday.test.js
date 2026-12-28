// Everyday wordings that did not work: each is answered, with the sum it was
// read as, or asked back about. A wording that is merely close must not be
// taken for one of them.
import test from "node:test";
import assert from "node:assert/strict";
import { answerQuestion } from "../src/calc/answer.js";
import { isCalculation, isSurelyCalculation } from "../src/calc/index.js";
import { createEngine } from "../src/calc/sources.js";
import { post, readEvents, startApp } from "./helpers/app.js";

const SK = createEngine();
const plainSpaces = (text) => text.replace(/[\u00a0\u2009\u202f]/g, " ");

function reply(question) {
  const got = answerQuestion(SK, question);
  if (!got.understood) return { refused: got.reason, first: "", reading: "" };
  const text = plainSpaces(got.text);
  return { text, first: text.split("\n")[0].replace(/\*\*/g, ""), reading: /Supratau taip: `([^`]*)`/.exec(text)?.[1] };
}

// question → the first line and the sum it was read as
function answers(rows) {
  for (const [question, first, reading] of rows) {
    const got = reply(question);
    assert.equal(got.first, first, `${question}: ${got.refused ?? got.text}`);
    if (reading) assert.equal(got.reading, `Skaičiavimas: ${reading}`, question);
    assert.ok(isCalculation(question), `${question} must reach the calculator`);
  }
}

function asks(questions, reason) {
  for (const question of questions) {
    const got = reply(question);
    assert.match(got.refused ?? `answered: ${got.first}`, reason, question);
    assert.ok(isSurelyCalculation(question), `${question} must not be passed to a model`);
  }
}

// Not one of the wordings: the calculator must not make up a sum for it.
function leaves(questions) {
  for (const question of questions) assert.equal(reply(question).first, "", question);
}

test("1: „5!!“ is the double factorial, and says so", () => {
  answers([["5!!", "15", "5!!"], ["kiek bus 6!!", "48", "6!!"], ["0!!", "1", "0!!"]]);
  assert.match(reply("5!!").text, /„!!“ – dvigubas faktorialas.*„\(5!\)!“/);
  assert.match(reply("(5!)!").reading, /^Skaičiavimas: \(5!\)!$/);
  assert.match(reply("(5!)!").first, /^6 689 502 913 449/);
  asks(["3!!!"], /trys ir daugiau šauktukų/);
  asks(["(-3)!!"], /neneigiamiems/);
});

test("2: 1, 0 and a negative number are plainly not prime", () => {
  for (const [question, number] of [["ar 1 pirminis", "1"], ["ar 1 yra pirminis skaičius?", "1"], ["ar 0 pirminis", "0"], ["ar -7 pirminis", "−7"]]) {
    assert.equal(reply(question).first, `Ne – ${number} nėra pirminis skaičius`, question);
  }
  assert.equal(reply("ar 2 pirminis").first, "2 yra pirminis");
  asks(["išskaidyk 1"], /nuo 2/);
});

test("3: „x“ between numbers is multiplication, and equations with x are as before", () => {
  answers([
    ["12 x 12", "144", "12 · 12"], ["kiek bus 12 x 12", "144", "12 · 12"], ["12x12", "144"], ["12 X 12 = ?", "144"], ["12 х 12", "144"],
    ["3 x 4 x 5", "60"], ["5 + 2 x 3", "11"], ["2 x (3+1)", "8"],
  ]);
  assert.match(reply("2x + 3 = 7").first, /^x = 2/);
  assert.match(reply("x^2 - 5x + 6 = 0").text, /x₁ = 2/);
  asks(["3 x 4 = 12"], /daugybos ženklas/);
  leaves(["2x + 3", "2 x - 3", "0x10", "2x(3+1)", "12 x"]);
});

test("4: a square or cube root said in words", () => {
  answers([
    ["kvadratinė šaknis iš 2", "≈ 1,41421356237309504880168872421", "√2"],
    ["ištrauk kvadratinę šaknį iš 144", "12", "√144"],
    ["kubinė šaknis iš 27", "3"], ["kubinė šaknis iš -8", "−2"],
    ["šaknis iš (16 + 9)", "5", "√(16 + 9)"],
  ]);
  asks(["kvadratinė šaknis iš 16 + 9", "šaknis iš 16 + 9", "kiek bus šaknis iš 16 padalinti iš 4"], /iš viso reiškinio/);
});

test("5: a half, a third and other parts of a number", () => {
  answers([
    ["pusė nuo 300", "150", "300 / 2"], ["kiek bus pusė nuo 300?", "150"], ["trečdalis nuo 90", "30", "90 / 3"], ["du trečdaliai nuo 90", "60", "90 · 2 / 3"],
    ["trys ketvirtadaliai iš 200", "150"], ["ketvirtis nuo 80", "20"], ["dešimtadalį nuo 50 eurų", "5"], ["pusė nuo 1,5 mln", "750 000"],
  ]);
  leaves(["trečdaliai nuo 90", "pusė antros", "pusė nuo 300 plius 50", "pusiau nuo 10"]);
});

test("6: more than, less than, after taking away", () => {
  answers([
    ["kiek yra 20% daugiau nei 50", "60", "50 + 20%"], ["20 % mažiau nei 50", "40", "50 − 20%"], ["20 procentų daugiau už 50", "60"],
    ["200 atėmus 15%", "170", "200 − 15%"], ["200 eurų atėmus 15%", "170"], ["200 atėmus 15", "185", "200 − 15"], ["200 pridėjus 15%", "230"],
    ["iš 200 atėmus 15", "185"], ["atėmus 15% iš 200", "170"],
  ]);
  asks(["121 atėmus 21% PVM"], /du dalykus/);
  leaves(["20% daugiau nei pusė", "50 yra kiek procentų daugiau nei 40", "50 yra 20% daugiau nei kas"]);
});

test("7: „mln“, „mlrd“ and „tūkst.“ in a sum", () => {
  answers([
    ["1,5 mln + 2", "1 500 002", "1 500 000 + 2"], ["kiek bus 1,5 milijono plius 2", "1 500 002"], ["1,5 mln eurų + 2", "1 500 002"],
    ["5 tūkst. + 1", "5 001"], ["2 milijonai + 5", "2 000 005"], ["1 mlrd - 1", "999 999 999"],
  ]);
  asks(["1,23456789 tūkst + 1"], /parašykite jį pilnai/);
});

test("a dot before exactly three digits may be thousands, so it is asked about", () => {
  asks(["1.500 + 2.500", "kiek bus 1.500 eurų plius 21%", "20% nuo 1.000"], /tūkstančius, ar dešimtąsias/);
  answers([["0.125 + 1", "1,125"], ["1,500 + 2", "3,5"], ["2.5 + 1", "3,5"]]);
});

test("8: a chance of nothing is called impossible", () => {
  const got = reply("su 15 kortų flush 14");
  assert.equal(got.first, "Bent Flush 14: 0 % (neįmanoma).");
  assert.doesNotMatch(got.text, /niekada/);
});

test("9: „flush ar 2 tūzai kas rečiau“ is about two aces", () => {
  // at least two aces among 15 of 52 cards, counted here on its own
  const choose = (n, k) => Array.from({ length: k }, (_, i) => i).reduce((r, i) => (r * BigInt(n - i)) / BigInt(i + 1), 1n);
  const all = choose(52, 15);
  const two = all - choose(48, 15) - 4n * choose(48, 14);
  const percent = Number((two * 10n ** 7n) / all) / 1e5;
  assert.equal(percent.toFixed(3), "32.553");
  assert.equal(reply("su 15 kortų flush ar 2 tūzai kas rečiau").first, "Rečiau – 2 tūzai: 32,553 % (Flush 5: 90,669 %).");
});

test("the offline chat takes these to the calculator, with no model", async (t) => {
  const url = await startApp(t, { OLLAMA_URL: "http://127.0.0.1:9" }, { offline: true });
  for (const [question, expected] of [["12 x 12", "144"], ["pusė nuo 300", "150"], ["200 atėmus 15%", "170"], ["1,5 mln + 2", "1 500 002"], ["kvadratinė šaknis iš 144", "12"]]) {
    const events = await readEvents(await post(url, { mode: "chat", messages: [{ role: "user", content: question }] }));
    const said = plainSpaces(events.filter((event) => event.name === "final_delta").map((event) => event.data.text).join(""));
    assert.equal(said.split("\n")[0], `**${expected}**`, question);
  }
});

// ---------- what a second reader found in the wordings above ----------

test("words that only look like a multiplier or a part are not one", () => {
  leaves(["5 tūkstantosios + 1", "3 milijonosios + 1", "kas yra 3 tūkstantmetis", "5 milijonieriai", "2 ketvirtokai iš 30", "3 ketvirtadieniai iš 4", "3 ketvirtis iš 2024", "1 ketvirtis iš 2025"]);
  for (const question of ["kas yra 3 tūkstantmetis", "5 milijonieriai", "1 mln!", "24x7", "4x4", "kas yra 4x4"]) assert.equal(isCalculation(question), false, question);
  answers([["trys ketvirčiai iš 200", "150"], ["du ketvirčius nuo 80", "40"], ["kiek bus 4x4", "16"], ["4 x 4", "16"], ["1 mln 500 tūkst * 2", "3 000 000", "(1 000 000 + 500 000) · 2"]]);
});

test("different units are not taken from one another, and „mln“ beside a power is asked about", () => {
  asks(["2 val atėmus 30", "5 km atėmus 200", "2 km pridėjus 500"], /kokiais vienetais/);
  asks(["2^3 mln", "2 mln^2"], /kėlimą laipsniu/);
  answers([["500 km atėmus 200 km", "300"], ["200 eurų atėmus 15 eurų", "185"], ["atėmus 15 eurų iš 200", "185"], ["20 proc. daugiau nei 50", "60"]]);
});

test("an equation with a root is solved as before", () => {
  for (const [question, x] of [["šaknis iš 16 + x = 10", "6"], ["šaknis iš 9 * x = 6", "2"], ["šaknis iš 25 - x = 1", "4"]]) {
    assert.equal(reply(question).first, `x = ${x}`, question);
  }
});
