// Reading numbers: a space may set apart thousands or two numbers. Where both
// readings are possible the calculator asks; it never glues two numbers into one.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { createEngine } from "../src/calc/sources.js";
import { answerQuestion } from "../src/calc/answer.js";
import { isCalculation } from "../src/calc/index.js";

const SK = createEngine();
const plain = (text) => text.replace(/[\u00a0\u202f]/g, " ");
const run = (question) => {
  const answer = answerQuestion(SK, question);
  if (!answer.understood) return { asked: plain(answer.reason) };
  return { value: plain(answer.text.split("\n")[0].replaceAll("**", "")), text: plain(answer.text) };
};
const value = (question) => {
  const got = run(question);
  assert.equal(got.asked, undefined, `${question}: ${got.asked}`);
  return got.value;
};
const asked = (question, pattern = /./) => {
  const got = run(question);
  assert.equal(got.value, undefined, `${question} was answered „${got.value}“`);
  assert.match(got.asked, pattern, question);
};

// ---------- this file's own arithmetic ----------

// The largest number that divides them all, and the smallest they all divide,
// found by trying.
const gcd = (...all) => {
  for (let d = Math.min(...all); d > 0; d--) if (all.every((n) => n % d === 0)) return d;
};
const lcm = (a, b) => {
  let m = Math.max(a, b);
  while (m % Math.min(a, b) !== 0) m += Math.max(a, b);
  return m;
};
const written = (n) => String(n).replace(/\B(?=(?:\d{3})+$)/g, " ");

// ---------- dbd and mbk ----------

test("the examples: dbd 48 ir 180 and mbk 4 6 are 12", () => {
  assert.equal(value("dbd 48 ir 180"), "12");
  assert.equal(value("mbk 4 6"), "12");
  for (const form of ["dbd 48, 180", "dbd 48; 180", "dbd(48; 180)", "dbd(48, 180)", "dbd(48 ir 180)", "48 ir 180 dbd", "kiek yra dbd 48 ir 180?", "DBD 48 IR 180", "gcd 48 ir 180", "didžiausias bendras daliklis 48 ir 180"]) {
    assert.equal(value(form), "12", form);
  }
  assert.equal(value("mažiausias bendras kartotinis 4 ir 6"), "12");
  assert.equal(value("dbd 12 18 24"), "6");
});

test("where a space may be thousands, it asks and offers the other way to write it", () => {
  asked("dbd 48 180", /„48 180“.*„dbd 48 ir 180“/);
  asked("dbd 100 200", /„100 200“.*„dbd 100 ir 200“/);
  asked("dbd(48 180)", /„dbd\(48; 180\)“|„48; 180“/);
  asked("mbk 100 150", /„mbk 100 ir 150“/);
  asked("dbd 48 180 12");
  asked("dbd 12 345 678");
});

test("thousands that cannot be read otherwise are thousands", () => {
  assert.equal(value("dbd 1 000 ir 2 000"), "1 000");
  assert.equal(value("dbd 1 000 2 000"), "1 000");
  assert.equal(value("mbk 4 000 ir 6 000"), "12 000");
});

test("too few or unreadable numbers are asked about", () => {
  asked("dbd 48", /bent dviejų/);
  asked("dbd 48 000", /bent dviejų/);
  asked("dbd(48)", /bent dviejų/);
  asked("dbd 4,6", /„dbd 4 ir 6“/);
  asked("dbd 48 + 1", /skliaustuose/);
  asked("dbd 48 - 18");
  asked("bendri dalikliai 48 180", /didžiausią bendrą daliklį/);
});

test("random pairs, however written: the right number or a question, never another number", () => {
  let seed = 20261228;
  const random = (below) => {
    seed = (seed * 48271) % 2147483647;
    return seed % below;
  };
  let answered = 0;
  let questions = 0;
  for (let i = 0; i < 300; i++) {
    const common = 1 + random(12);
    const size = [9, 90, 400, 3000][i % 4];
    const a = common * (1 + random(size));
    const b = common * (1 + random(size));
    for (const [name, expected] of [["dbd", gcd(a, b)], ["mbk", lcm(a, b)]]) {
      // Written so that only one reading exists: these must be answered.
      for (const form of [`${name} ${a} ir ${b}`, `${name} ${a}, ${b}`, `${name}(${a}; ${b})`]) {
        assert.equal(value(form), written(expected), form);
        answered++;
      }
      // A bare space, and numbers written with their thousands set apart.
      for (const form of [`${name} ${a} ${b}`, `${name} ${written(a)} ${written(b)}`, `${name} ${written(a)} ir ${written(b)}`, `${name}(${a} ${b})`]) {
        const got = run(form);
        if (got.asked) {
          assert.match(got.asked, /Neaišku/, form);
          questions++;
        } else {
          assert.equal(got.value, written(expected), form);
          answered++;
        }
      }
    }
  }
  assert.ok(answered > 2500, `answered ${answered}`);
  assert.ok(questions > 300, `asked ${questions}`);
});

// ---------- the same mistake elsewhere ----------

test("max, min, log and round do not glue two numbers into one", () => {
  for (const form of ["max 4 100", "min 3 200", "log 2 100", "log(2 100)", "round 3 100", "max(2; 1 500)", "min -48 180"]) asked(form, /Neaišku/);
  assert.equal(value("max 4 6"), "6");
  assert.equal(value("min -4, 6"), "−4");
  assert.equal(value("max(1 000, 2 000)"), "2 000");
  assert.equal(value("max 1,5 ir 2,5"), "2,5");
  assert.equal(value("max(1,5, 2,5)"), "2,5"); // was 5
  asked("log 2 8", /pagrind/);
});

test("a comma that could be a decimal point or a second number is asked about", () => {
  asked("apvalink(3,7)", /dviprasmiška/); // was 3
  asked("log(2,5)", /dviprasmiška/);
  assert.equal(value("apvalink 3,7"), "4");
  assert.equal(value("apvalink(3,14159; 2)"), "3,14");
});

test("„min“ after a number may be minutes", () => {
  for (const form of ["30 min 100", "5 min 100"]) asked(form, /minutės/);
  asked("48 ir 180 min");
});

test("cards and dice: a number is not glued to the combination or the sum", () => {
  asked("su 15 kortų flush 8 100", /„8 100“/);
  asked("su 15 kortų flush 8 100 kartų", /„8 100“/); // was answered as flush 5
  asked("2 kauliukai suma 3 100", /„3 100“/);
  asked("su 3 100 kauliukais suma 10", /Neaišku/);
  assert.match(value("su 15 kortų flush 8, patikrink 5 000 000 kartų"), /1,9904 %/);
});

test("permutations do not drop a second number", () => {
  asked("kėliniai 3 4", /vieno skaičiaus/); // was 24
  asked("perstatymai iš 5 po 3", /variacijos/); // was 120
  asked("kėliniai 4 100", /Neaišku/);
  assert.equal(value("kėliniai 5"), "120");
  assert.equal(value("variacijos iš 5 po 3"), "60");
});

test("factorisation takes one number", () => {
  asked("išskaidyk 4 6", /po vieną/); // the page factorised 46
  asked("ar 4 6 pirminis", /po vieną/);
});

test("where only one number fits, the space is thousands and the answer says so", () => {
  assert.equal(value("kiek bus 1 000 + 2 000"), "3 000");
  assert.doesNotMatch(run("kiek bus 1 000 + 2 000").text, /Tarpą skaičiuje/);
  for (const [question, expected, read] of [
    ["48 180 + 1", "48 181", "48180"],
    ["15 % nuo 1 250", "187,5", "1250"],
    ["100 200 mod 7", "2", "100200"],
  ]) {
    const got = run(question);
    assert.equal(got.value, expected, question);
    assert.match(got.text, new RegExp(`Tarpą skaičiuje supratau kaip tūkstančių skirtuką: „[\\d ]+“ = ${read}\\.`), question);
  }
});

// Every function of the engine and every kind of task: with „48 180“ in it, the
// answer is a question (or a refusal), or it says that the space was thousands.
test("no function or kind of task glues two numbers without saying so", () => {
  const source = readFileSync(new URL("../src/calc/engine-math.js", import.meta.url), "utf8");
  const names = [...source.matchAll(/def\('([^']+)'/g)].flatMap((found) => found[1].split(" "));
  assert.ok(names.length > 30 && names.includes("dbd") && names.includes("max"), "the function list was not read");
  const templates = [
    ...names.flatMap((name) => [`${name} X`, `${name}(X)`, `kiek yra ${name} X`, `${name} X + 1`, `2*${name}(X)`]),
    "X", "X + 1", "X!", "X %", "X^2", "√X", "X mod 7", "x = X", "x + X = 0", "10 % nuo X", "padidink X 10 %", "X eurų palūkanos 5 % 2 metų",
    "išskaidyk X", "ar X pirminis", "dalikliai X", "deriniai X", "deriniai iš X po 2", "deriniai iš 10 po X", "variacijos X", "kėliniai X",
    "loterija X iš 49", "loterija 6 iš X", "2 kauliukai suma X", "X kauliukai suma 10", "10 monetų bent X herbai", "metant monetą X kartų herbas bent 5",
    "su X kortų flush 5", "su 15 kortų flush X", "su 15 kortų X poros", "su 15 kortų full house X", "X tūzai su 5 kortom", "su 15 kortų flush 8 X kartų",
  ];
  let silent = [];
  for (const template of templates) {
    for (const pair of ["48 180", "4 100"]) {
      const question = template.replace("X", pair);
      const got = run(question);
      if (got.value !== undefined && !got.text.includes("Tarpą skaičiuje supratau kaip tūkstančių skirtuką")) silent.push(question);
    }
  }
  assert.deepEqual(silent, []);
});

test("questions written with words reach the calculator", () => {
  for (const question of ["dbd 48 ir 180", "mbk 4 6", "dbd 48 180", "max 4 6", "apvalink 3,7", "didžiausias bendras daliklis 48 ir 180", "perstatymai iš 5 po 3"]) assert.ok(isCalculation(question), question);
});
