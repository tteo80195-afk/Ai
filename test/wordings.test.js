import test from "node:test";
import assert from "node:assert/strict";

import { answerQuestion } from "../src/calc/answer.js";
import { isCalculation, isSurelyCalculation } from "../src/calc/index.js";
import { createEngine } from "../src/calc/sources.js";

const SK = createEngine();
const plain = (text) => text.replace(/[\u00a0\u202f]/g, " ");
const reply = (question) => {
  const made = answerQuestion(SK, question);
  const text = plain(made.understood ? made.text : made.reason);
  return { understood: made.understood, text, first: text.split("\n")[0].replaceAll("**", "") };
};
const answers = (rows) => {
  for (const [question, value, reading] of rows) {
    const made = reply(question);
    assert.ok(made.understood, `${question}: ${made.text}`);
    assert.equal(made.first, value, question);
    if (reading) assert.ok(made.text.includes(`Supratau taip: \`${reading}`), `${question}: ${made.text}`);
    assert.equal(isCalculation(question), true, question);
    assert.equal(isSurelyCalculation(question), true, question);
  }
};
const asks = (questions, reason) => {
  for (const question of questions) {
    const made = reply(question);
    assert.equal(made.understood, false, `${question}: ${made.text}`);
    if (reason) assert.match(made.text, reason, question);
  }
};

// ---------- 1. price with a discount ----------

test("a price after a discount is worked out, however it is said", () => {
  answers([
    ["kainavo 80 eur, atpigo 25%, kiek dabar kainuoja", "60", "Skaičiavimas: 80 − 25%"],
    ["prekė 80 eur su 25% nuolaida, kiek mokėsiu", "60", "Skaičiavimas: 80 − 25%"],
    ["kiek kainuos 80 eurų prekė su 25% nuolaida", "60", "Skaičiavimas: 80 − 25%"],
    ["prekė 80 eur, nuolaida 25%, kiek mokėsiu", "60"],
    ["Labas, kainavo 80 eurų, atpigo 25 procentais, kiek dabar kainuoja?", "60"],
    ["kainavo 80 eur, pabrango 25%, kiek dabar kainuoja", "100"],
  ]);
});

test("asked how much cheaper, the answer is the difference and not the new price", () => {
  answers([
    ["kainavo 80 eur, atpigo 25%, kiek atpigo", "20"],
    ["prekė 80 eur su 25% nuolaida, kiek sutaupysiu", "20"],
    ["kainavo 80 eur, pabrango 25%, kiek pabrango", "20"],
  ]);
  asks(["kainavo 80 eur, atpigo 25%, kiek pabrango"]);
});

test("VAT and a price already discounted are not guessed at", () => {
  asks(["prekė 80 eur be PVM su 25% nuolaida, kiek mokėsiu", "kiek kainuos 80 eur prekė be PVM"], /PVM/);
  asks(["prekė kainuoja 80 eur su 25% nuolaida, kiek kainavo"]);
});

// ---------- 2, 3, 7. percentages and choosing ----------

test("what percentage one number is of another", () => {
  answers([["30 iš 120 kiek procentų", "25 %", "Procentai: kiek procentų 30 sudaro nuo 120"]]);
});

test("„keliais būdais išsirinkti“ is a count of combinations", () => {
  answers([
    ["keliais būdais galima išsirinkti 4 iš 6", "15", "Variantai: iš 6 po 4"],
    ["keliais būdais galima išsirinkti 2 žmones iš 5", "10"],
    ["kiek yra būdų išsirinkti 4 iš 6", "15"],
  ]);
  asks(["keliais būdais galima išsirinkti 4 iš 6 su pasikartojimais"], /tvarka/);
  asks(["keliais būdais galima išsirinkti 7 iš 6"], /negalima/);
});

test("percentages of percentages, and percentages one after another", () => {
  answers([["50% nuo 20% nuo 1000", "100"], ["100 plius 10% minus 10%", "99", "Skaičiavimas: 100 + 10% − 10%"]]);
});

// ---------- 4. dice ----------

test("conditions on dice, each checked against counting every throw", () => {
  const throws = (n) => n === 0 ? [[]] : throws(n - 1).flatMap((t) => [1, 2, 3, 4, 5, 6].map((f) => [...t, f]));
  const sum = (t) => t.reduce((a, b) => a + b, 0);
  const cases = [
    [3, "suma daugiausiai 7", (t) => sum(t) <= 7],
    [2, "negauti nė vieno šešeto", (t) => !t.includes(6)],
    [3, "tikimybė kad neiškrenta šešetas", (t) => !t.includes(6)],
    [3, "be šešetų", (t) => !t.includes(6)],
    [2, "suma lyginė", (t) => sum(t) % 2 === 0],
    [3, "suma nelyginė", (t) => sum(t) % 2 === 1],
    [2, "suma pirminė", (t) => [2, 3, 5, 7, 11].includes(sum(t))],
    [2, "suma ne 7", (t) => sum(t) !== 7],
    [3, "suma nuo 5 iki 7", (t) => sum(t) >= 5 && sum(t) <= 7],
    [2, "suma 7 arba 8", (t) => sum(t) === 7 || sum(t) === 8],
    [3, "visi skirtingi", (t) => new Set(t).size === t.length],
    [5, "suma ne 17", (t) => sum(t) !== 17],
  ];
  for (const [n, condition, fits] of cases) {
    const all = throws(n), question = `${n} kauliukai, ${condition}`, made = reply(question);
    assert.ok(made.understood, `${question}: ${made.text}`);
    assert.equal(made.first, plain(SK.pct(BigInt(all.filter(fits).length), BigInt(all.length))), question);
    assert.ok(made.text.includes("Supratau taip: `Kauliukai:"), question);
    assert.equal(isSurelyCalculation(question), true, question);
  }
});

test("unclear conditions on dice are asked about", () => {
  asks(["3 kauliukai ne vienas šešetas"], /daugiau nei vienas/);
  asks(["3 kauliukai ne visi skirtingi", "2 kauliukai suma ne 7 arba 8", "3 kauliukai be šešetų ir penketų", "2 kauliukai suma 7 ir 8", "3 kauliukai po 6 sienas, kiek iš viso"]);
  asks(["3 kauliukai suma nuo 7 iki 5"], /Intervalo/);
});

// ---------- 5. aces ----------

test("how many aces: at most, fewer, more, none, a range and either of two", () => {
  // tikimybė gauti lygiai j tūzų su 5 kortomis, suskaičiuota atskirai nuo variklio
  const choose = (n, k) => { let r = 1n; for (let i = 0; i < k; i++) r = r * BigInt(n - i) / BigInt(i + 1); return r; };
  const cases = [
    ["daugiausiai 2 tūzai", (j) => j <= 2], ["ne daugiau kaip 2 tūzai", (j) => j <= 2], ["mažiau nei 2 tūzai", (j) => j < 2], ["daugiau nei 1 tūzas", (j) => j > 1],
    ["negauti nė vieno tūzo", (j) => j === 0], ["nuo 1 iki 2 tūzų", (j) => j >= 1 && j <= 2], ["1 arba 2 tūzus", (j) => j === 1 || j === 2],
  ];
  for (const [condition, fits] of cases) {
    let good = 0n;
    for (let j = 0; j <= 4; j++) if (fits(j)) good += choose(4, j) * choose(48, 5 - j);
    const question = `su 5 kortom ${condition}`, made = reply(question);
    assert.ok(made.understood, `${question}: ${made.text}`);
    assert.equal(made.first, plain(SK.pct(good, choose(52, 5))), question);
    assert.ok(made.text.includes("Supratau taip: `Kortų tikimybė: 5 kortos iš 52; tūzų:"), `${question}: ${made.text}`);
  }
  asks(["su 5 kortom ne vienas tūzas"], /daugiau nei vienas/);
  asks(["su 5 kortom daugiausiai 2 tūzai ir 1 karalius", "su 5 kortom be pikų tūzo"]);
});

// ---------- 6. coins ----------

test("all heads and at least so many tails", () => {
  answers([["3 monetos, visi herbai", "12,5 %", "Monetos: 3 metimai; herbų: tiksliai 3"], ["3 monetos bent 2 skaičiai", "50 %", "Monetos: 3 metimai; skaičių: bent 2"]]);
  asks(["3 monetos ne vienas herbas"], /daugiau nei vienas/);
  asks(["3 monetos ne visi herbai"]);
});

// ---------- 8. short word problems ----------

test("short word problems", () => {
  answers([
    ["turėjau 100 eurų, išleidau 30, kiek liko", "70", "Skaičiavimas: 100 − 30"],
    ["5 dėžės po 4 obuolius, kiek iš viso", "20", "Skaičiavimas: 5 · 4"],
    ["2, 4 ir 9 vidurkis", "5", "Skaičiavimas: (2 + 4 + 9) / 3"],
    ["17 dalinant iš 5 liekana", "2", "Skaičiavimas: 17 mod 5"],
    ["kambarys 4 x 5 m, koks plotas", "20 m²", "Skaičiavimas: 4 · 5"],
  ]);
});

test("a word problem that could mean two things is asked about", () => {
  asks(["turėjau 100 eurų, išleidau 30 centų, kiek liko"], /vienetais/);
  asks(["kambarys 4 m x 500 cm, koks plotas"], /vienetais/);
  asks(["vidurkis 2,4,9"], /kur baigiasi/);
  asks(["10 žmonių po 2, kiek iš viso porų", "5 dėžės po 4 obuolius, kiek iš viso dėžių"]);
});

// ---------- what a second reader found in the wordings above ----------

test("„daugiausiai“ without a number is not read as „at most one“", () => {
  asks(["3 kauliukai, kiek daugiausiai šešetų", "10 monetų, daugiausiai herbų", "10 bandymų po 20%, daugiausiai sėkmių", "3 kauliukai, kokia tikimybė gauti daugiausiai akių", "3 kauliukai bent 1 šešetas daugiausiai"]);
});

test("no word that changes the sum is dropped", () => {
  asks([
    "3 dėžės po 5 tūkstančius, kiek iš viso", "3 dėžės po 5 tūkst, kiek iš viso", "turėjau 3 milijonus, gavau 100, kiek turiu", "turėjau 2 šimtus, gavau 50, kiek turiu",
    "1000 eurų po 5 metų, kiek tai iš viso", "10 eurų po 2 dienų, kiek iš viso",
    "turėjau 5 eur, išleidau 2, kiek liko procentų", "turėjau 50 eurų išleidau 20 kiek liko dienų", "Turėjau 5 obuolius, suvalgiau 2, kiek liko bananų",
  ]);
  answers([["Turėjau 5 obuolius, suvalgiau 2, kiek liko obuolių", "3"], ["turėjau 100, išleidau 30, kiek liko pinigų", "70"], ["turėjau 100, išleidau 30, kiek liko eurų", "70"]]);
});

test("choosing with repetition, of kinds, of pairs or in a circle is not a plain combination", () => {
  asks(["keliais būdais galima išsirinkti 3 iš 10 kartojant", "keliais būdais galima išsirinkti 3 nebūtinai skirtingus iš 10", "keliais būdais galima išsirinkti 3 vienodus iš 10"], /tvarka/);
  asks(["keliais būdais galima išsirinkti 3 gėles iš 4 rūšių", "keliais būdais galima išsirinkti 3 poras iš 10", "keliais būdais galima išsirinkti 3 iš 10 ratu"]);
  answers([["keliais būdais galima išsirinkti 2 mokinius iš 10 mokinių", "45"]]);
});

test("ordinary messages with numbers are left to the model", () => {
  for (const message of [
    "Kokiu būdu sutvarkyti 2 failus iš 3 aplankų?", "Mes abudu pakartojom 3 temas iš 10, ar užteks?",
    "Mano pažymiai 7,8,9 ir vidurkis prastas, ką daryti?", "Turėjau 2 kates, gavau 1 šunį, kiek dabar turiu rūpesčių",
  ]) {
    assert.equal(isSurelyCalculation(message), false, message);
    asks([message]);
  }
});

test("impossible discounts, item counts, two rooms and queens", () => {
  asks(["Prekė kainavo 80 eur, atpigo 120%, kiek kainuoja", "80 eur su 150% nuolaida, kiek mokėsiu"], /100 %/);
  asks(["kiek mokėsiu už 3 su 20% nuolaida", "3 su 20% nuolaida, kiek mokėsiu", "kambariai 4 ir 5 m plotas"]);
  assert.match(reply("su 5 kortom be karalienių").text, /damų: nė vieno/);
  answers([["Prekė kainavo 80 eurų, atpigo 15%. Kiek kainuoja dabar?", "68"]]);
});

// ---------- the same questions, said other ways ----------

test("prices, percentages and word problems in another order", () => {
  answers([
    ["prekė kainavo 80 eurų ir atpigo 25%. Kiek ji kainuoja dabar?", "60"],
    ["batai kainuoja 80 eurų, jiems taikoma 25% nuolaida, kiek kainuos", "60"],
    ["prekės kaina 80 €, nuolaida 25 %. Kiek reikės mokėti?", "60"],
    ["25% nuolaida nuo 80 eurų, kiek liks mokėti", "60"],
    ["kiek sutaupysiu, jei 80 eurų prekei taikoma 25% nuolaida", "20"],
    ["kaina buvo 80 eurų, pakilo 25%, kokia dabar kaina", "100"],
    ["kaina buvo 80 eurų, nukrito 25%, kokia dabar kaina", "60"],
    ["30 iš 120 - kiek tai procentų?", "25 %"],
    ["kokį procentą sudaro 30 iš 120", "25 %"],
    ["prie 50 pridėti 20%", "60"],
    ["20 proc. nuo 50", "10"],
    ["yra 5 dėžės po 4 obuolius, kiek obuolių iš viso", "20"],
    ["5 krepšiai po 4 kiaušinius, kiek kiaušinių", "20"],
    ["raskite skaičių 2, 4 ir 9 vidurkį", "5"],
    ["koks yra skaičių 10, 20, 30 ir 40 aritmetinis vidurkis?", "25"],
    ["apskaičiuok 2, 4 ir 9 vidurkį", "5"],
    ["4 x 5 m kambario plotas", "20 m²"],
    ["kambario ilgis 4 m, plotis 5 m, koks plotas", "20 m²"],
    ["stačiakampio kraštinės 4 ir 5 cm, koks plotas", "20 cm²"],
    ["kiek kvadratinių metrų yra 4 x 5 m kambarys", "20 m²"],
    ["keliais būdais iš 6 mokinių galima išrinkti 4", "15"],
    ["iš 6 žmonių reikia išrinkti 4, keliais būdais tai galima padaryti", "15"],
    ["keliais skirtingais būdais galima išsirinkti 4 iš 6", "15"],
  ]);
  asks(["5 krepšiai po 4 kiaušinius, kiek obuolių", "kaina buvo 80 eurų, pakilo 25%, kiek atpigo"]);
});

test("dice, cards and coins said other ways give the same numbers", () => {
  for (const [a, b] of [
    ["2 kauliukai suma ne didesnė kaip 7", "2 kauliukai suma daugiausiai 7"],
    ["2 kauliukai suma ne mažesnė kaip 7", "2 kauliukai suma bent 7"],
    ["2 kauliukai suma nebus 7", "2 kauliukai suma ne 7"],
    ["2 kauliukai suma tarp 5 ir 7 imtinai", "2 kauliukai suma nuo 5 iki 7"],
    ["2 kauliukai šešetas neiškris nė karto", "2 kauliukai be šešetų"],
    ["traukiu 5 kortas, kokia tikimybė, kad bus daugiausiai 2 tūzai", "su 5 kortom daugiausiai 2 tūzai"],
    ["su 5 kortom ne daugiau 2 tūzų", "su 5 kortom daugiausiai 2 tūzai"],
    ["traukiu 5 kortas, kokia tikimybė kad bus bent 2 tūzus", "su 5 kortom bent 2 tūzus"],
    ["3 monetos, kokia tikimybė gauti visus herbus", "3 monetos visi herbai"],
    ["3 kartus metu monetą, kokia tikimybė kad visada herbas", "3 monetos visi herbai"],
    ["3 monetos be herbų", "3 monetos visi skaičiai"],
  ]) {
    const [one, other] = [reply(a), reply(b)];
    assert.ok(one.understood && other.understood, `${a}: ${one.text}`);
    assert.equal(one.first.split(":").pop().trim(), other.first.split(":").pop().trim(), a);
  }
  asks(["2 kauliukai suma tarp 5 ir 7"], /su pačiais/);
});

test("typed without diacritics, „negauti ne vieno“ still means none", () => {
  assert.equal(reply("su 5 kortom negauti ne vieno tuzo").first, reply("su 5 kortom negauti nė vieno tūzo").first);
  assert.equal(reply("2 kauliukai neiskrenta ne vienas sesetas").first, reply("2 kauliukai be šešetų").first);
  asks(["su 5 kortom ne vieno tuzo", "3 kauliukai ne vienas sesetas"], /daugiau nei vienas/);
});

test("steps left out because the numbers are long are not blamed on many terms", () => {
  assert.match(reply("1000 monetų, tiksliai 500 herbų").text, /negaliu \(skaičiai per ilgi\)/);
  assert.match(reply("su 17 kortų 5 poros").text, /negaliu \(per daug dėmenų\)/);
});

// ---------- what a third reader found ----------

test("a count of items is not a price, and the price before a discount is not guessed", () => {
  asks(["3 prekės su 20% nuolaida, kiek mokėsiu", "prekės 3 su 20% nuolaida", "kiek mokėsiu už 3 prekes su 20% nuolaida", "kiek kainuos 2 batai su 20% nuolaida", "2 kelnės su 50% nuolaida, kiek mokėsiu", "3 prekės su 20% nuolaida, kiek sutaupysiu", "kiek kainuoja 2 batai su 20% nuolaida"], /kiekis/);
  asks(["kainavo 80 eur, atpigo 25%, kiek kainavo", "kainuoja 60 eur, atpigo 25%, kiek kainavo", "kaina 80 eur su 25% nuolaida, kiek kainavo"], /prieš pakeitimą/);
  asks(["kiek bus 80 eur su nuolaida 120%", "kaina 80 eur, nuolaida 120%"], /100 %/);
});

test("„karalienė“ is a queen for every reader of cards", () => {
  for (const [queen, dama] of [["su 5 kortom 1 karalienė ir 2 karaliai kartu", "su 5 kortom 1 dama ir 2 karaliai kartu"], ["su 5 kortom bent viena: 1 karalienė arba 2 karaliai", "su 5 kortom bent viena: 1 dama arba 2 karaliai"], ["su 5 kortom 2 karalienės", "su 5 kortom 2 damos"]]) {
    assert.ok(reply(dama).understood, dama);
    assert.equal(reply(queen).first, reply(dama).first, queen);
  }
});

test("sharing is not multiplying, and tens are not dropped", () => {
  asks(["12 obuolių po 3, kiek iš viso krepšių", "30 mokinių po 5, kiek iš viso eilių", "3 dėžės po 5 dešimtis, kiek iš viso", "turėjau 200, išleidau 5 dešimtis, kiek liko", "2 vaikai po 5 metelių, kiek iš viso", "3 mokiniai po 5 pamokų, kiek iš viso"]);
  answers([["3 dienos po 8 valandas, kiek iš viso valandų", "24"], ["5 lentos po 2 metrus, kiek iš viso metrų", "10"], ["4 savaitės po 5 dienas, kiek iš viso dienų", "20"]]);
});

test("„daugiausiai 2“ is answered, „daugiausiai“ alone is not", () => {
  answers([["4 kauliukai, daugiausiai 2 šešetai", "98,38 %"], ["20 bandymų, tikimybė 30%, daugiausiai 5 sėkmės", "41,637 %"], ["10 monetų daugiausiai 3 herbai", "17,188 %"]]);
  asks(["3 kauliukai, kiek daugiausiai šešetų", "3 kauliukai bent 1 šešetas daugiausiai"], /parašykite skaičių/);
  asks(["2 kauliukai bent suma daugiausiai 7", "2 kauliukai suma daugiausiai 7 daugiau", "2 kauliukai mažiau suma daugiausiai 7"], /dvi palyginimo/);
});

test("choosing anything one by one is answered, choosing kinds or pairs is asked about", () => {
  answers([["keliais būdais galima išsirinkti 3 pieštukus iš 10", "120"], ["keliais būdais galima išsirinkti 2 vadovus iš 6", "15"]]);
  asks(["keliais būdais galima išsirinkti 3 gėles iš 4 rūšių", "keliais būdais galima išsirinkti 3 poras iš 10"], /derinių iš/);
});
