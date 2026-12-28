// „Kaip skaičiavau“. The numbers are read back from the text the user sees,
// recomputed with this file's own arithmetic, added up, and compared with
// counts found here by another route than the calculator's.
import { test } from "node:test";
import assert from "node:assert/strict";
import { createEngine } from "../src/calc/sources.js";
import { answerQuestion } from "../src/calc/answer.js";
import { writesSteps } from "../src/calc/index.js";

const SK = createEngine();

// ---------- this file's own counting ----------

function C(n, k) {
  n = BigInt(n);
  k = BigInt(k);
  if (k < 0n || k > n) return 0n;
  let out = 1n;
  for (let i = 1n; i <= k; i++) out = (out * (n - k + i)) / i;
  return out;
}

// The coefficient of x^r in (a0 + a1·x + …)^m.
function coefficient(poly, m, r) {
  let row = [1n];
  for (let i = 0; i < m; i++) {
    const next = new Array(Math.min(row.length + poly.length - 1, r + 1)).fill(0n);
    row.forEach((ways, used) => {
      poly.forEach((a, c) => {
        if (used + c < next.length) next[used + c] += ways * a;
      });
    });
    row = next;
  }
  return row[r] ?? 0n;
}

// Every way to choose how many of 13 ranks have 0, 1, 2, 3 and 4 cards.
function byRankCounts(hand, fits) {
  const factorial = (n) => (n <= 1 ? 1n : BigInt(n) * factorial(n - 1));
  let total = 0n;
  for (let n4 = 0; n4 <= 13; n4++)
    for (let n3 = 0; n3 + n4 <= 13; n3++)
      for (let n2 = 0; n2 + n3 + n4 <= 13; n2++) {
        const n1 = hand - 4 * n4 - 3 * n3 - 2 * n2;
        const n0 = 13 - n4 - n3 - n2 - n1;
        if (n1 < 0 || n0 < 0) continue;
        const counts = [...Array(n4).fill(4), ...Array(n3).fill(3), ...Array(n2).fill(2), ...Array(n1).fill(1)];
        if (!fits(counts)) continue;
        const orders = factorial(13) / (factorial(n0) * factorial(n1) * factorial(n2) * factorial(n3) * factorial(n4));
        total += orders * 4n ** BigInt(n1) * 6n ** BigInt(n2) * 4n ** BigInt(n3);
      }
  return total;
}
const missing = (counts, sizes) => sizes.reduce((sum, size, i) => sum + Math.max(0, size - (counts[i] ?? 0)), 0);
const groups = (hand, sizes, jokers = 0) => {
  let total = 0n;
  for (let w = 0; w <= jokers; w++) total += C(jokers, w) * byRankCounts(hand - w, (counts) => missing(counts, sizes) <= w);
  return total;
};

function flush(length, hand, jokers = 0) {
  let total = 0n;
  for (let w = 0; w <= jokers; w++) {
    const n = hand - w;
    for (let a = 0; a <= 13; a++)
      for (let b = 0; b <= 13; b++)
        for (let c = 0; c <= 13; c++) {
          const d = n - a - b - c;
          if (d >= 0 && d <= 13 && Math.max(a, b, c, d) + w >= length) total += C(jokers, w) * C(13, a) * C(13, b) * C(13, c) * C(13, d);
        }
  }
  return total;
}

// Sets of 13 ranks as bits, the lowest being 2 and the highest the ace.
function run(mask, length) {
  const ace = (mask >> 12) & 1;
  const line = (mask << 1) | ace;
  for (let s = 0; s + length <= 14; s++) if (((line >> s) & ((1 << length) - 1)) === (1 << length) - 1) return true;
  return false;
}
const bits = (mask) => mask.toString(2).replaceAll("0", "").length;
function straight(length, hand) {
  let total = 0n;
  for (let mask = 0; mask < 8192; mask++) if (run(mask, length)) total += coefficient([0n, 4n, 6n, 4n, 1n], bits(mask), hand);
  return total;
}
function straightFlush(length, hand) {
  // Two suits cannot both hold one in the hands used here.
  assert.ok(2 * length > hand);
  let total = 0n;
  for (let mask = 0; mask < 8192; mask++) if (run(mask, length)) total += C(39, hand - bits(mask));
  return 4n * total;
}

// Hands with `length` of one suit that also satisfy the rank counts.
function withFlush(length, hand, sizes) {
  assert.ok(2 * length > hand);
  let total = 0n;
  for (let m = length; m <= Math.min(13, hand); m++) total += C(13, m) * others(m, hand, sizes);
  return 4n * total;
}
function others(m, hand, sizes) {
  let total = 0n;
  const counts = [];
  const walk = (rank, left, ways) => {
    if (rank === 13) {
      if (left === 0 && missing([...counts].sort((a, b) => b - a), sizes) === 0) total += ways;
      return;
    }
    for (let c = 0; c <= Math.min(3, left); c++) {
      counts.push(c + (rank < m ? 1 : 0));
      walk(rank + 1, left - c, ways * C(3, c));
      counts.pop();
    }
  };
  walk(0, hand - m, 1n);
  return total;
}

// ---------- reading the text ----------

const HEADING = "**Kaip skaičiavau**";

// Thousands are set apart by a space that does not break.
const ungroup = (text) => text.replace(/(?<=\d)\s(?=\d{3}(?!\d))/g, "");
const number = (text) => BigInt(ungroup(text));

// Numbers, +, −, ·, ^, brackets, C(n; k) and R(m; r); W(m) is given by the test.
function evaluate(source, { poly, w }) {
  const text = ungroup(source);
  const tokens = text.match(/\d+|[CRW]\(|[()·^+−;]/g) ?? [];
  assert.equal(tokens.join(""), text.replace(/\s/g, ""), `unreadable expression: ${source}`);
  let at = 0;
  const eat = (token) => assert.equal(tokens[at++], token, source);
  const atom = () => {
    const token = tokens[at++];
    if (/^\d+$/.test(token)) return BigInt(token);
    if (token === "(") {
      const value = sum();
      eat(")");
      return value;
    }
    const first = sum();
    let second;
    if (token !== "W(") {
      eat(";");
      second = sum();
    }
    eat(")");
    if (token === "C(") return C(first, second);
    if (token === "W(") return w(Number(first));
    assert.ok(poly, "R(m; r) used before it was defined");
    return coefficient(poly, Number(first), Number(second));
  };
  const power = () => {
    const base = atom();
    if (tokens[at] !== "^") return base;
    at++;
    return base ** atom();
  };
  const product = () => {
    let value = power();
    while (tokens[at] === "·") {
      at++;
      value *= power();
    }
    return value;
  };
  function sum() {
    let value = product();
    while (tokens[at] === "+" || tokens[at] === "−") value = tokens[at++] === "+" ? value + product() : value - product();
    return value;
  }
  const value = sum();
  assert.equal(at, tokens.length, source);
  return value;
}

const percentOf = (text) => Number(ungroup(text).replace("%", "").replace(",", ".").trim());
function checkPercent(shown, n, d) {
  const exact = Number((n * 10n ** 12n) / d) / 1e10;
  assert.ok(Math.abs(percentOf(shown) - exact) <= exact * 1e-4 + 1e-9, `${shown} is not ${n} / ${d}`);
}

// Checks every line of the section and returns its blocks, each with the last
// count it reached and the percentage written for it.
function read(answer, { total, w } = {}) {
  assert.ok(answer.includes(HEADING), answer);
  const lines = answer.slice(answer.indexOf(HEADING) + HEADING.length).split("\n");
  const blocks = [];
  let block = { title: "", formulas: 0 };
  let poly = null;
  let terms = []; // values waiting to be added up
  let perJokers = [];
  let last = null;
  const close = () => blocks.push({ ...block, value: last });

  for (const line of lines) {
    const title = /^\*(?!\*)(.+?)\*/.exec(line);
    if (title) {
      close();
      block = { title: title[1], formulas: 0 };
      terms = [];
      perJokers = [];
      continue;
    }
    const defined = /daugianario \(([^)]*)\)\^/.exec(line);
    if (defined) {
      poly = defined[1].split(" + ").map((part) => {
        const [, coefficientText, x, degree] = /^([\d\s]+)(x?)(?:\^(\d+))?$/.exec(part);
        return { a: number(coefficientText), degree: x ? Number(degree ?? 1) : 0 };
      });
      poly.forEach((part, i) => assert.equal(part.degree, i, line));
      poly = poly.map((part) => part.a);
    }
    const stated = /(?:Tinkančių rankų|^Rankų): ([\d\s]+)\./.exec(line);
    if (stated) last = number(stated[1]);
    const whole = /^Iš viso rankų: (C\([^)]*\)) = ([\d\s]+)\./.exec(line) ?? /^Iš viso variantų: (\d+\^\d+) = ([\d\s]+)\./.exec(line);
    if (whole) {
      assert.equal(evaluate(whole[1], {}), number(whole[2]), line);
      if (total !== undefined) assert.equal(number(whole[2]), total, line);
    }

    const row = /^- ([^:]+): (.+)$/.exec(line);
    if (!row) continue;
    const [, label, rest] = row;
    const parts = rest.split(" = ");
    block.formulas += 1;

    if (label === "Tikimybė") {
      const [n, d] = parts[0].split(" / ").map(number);
      assert.equal(n, last, `the chance is not of the number reached: ${line}`);
      if (total !== undefined) assert.equal(d, total, line);
      checkPercent(parts[1], n, d);
      block.percent = parts[1].replace(/\s/g, " ");
      block.value = n;
      continue;
    }

    const values = parts.map((part) => evaluate(part, { poly, w }));
    values.forEach((value) => assert.equal(value, values.at(-1), `the two sides differ: ${line}`));
    const value = values.at(-1);
    const numbers = (ungroup(parts[0]).match(/\d+/g) ?? []).map(BigInt);

    if (label.startsWith("Suma")) {
      assert.deepEqual(parts[0].split(" + ").map(number), terms, `the sum is not of the rows above: ${line}`);
      terms = [];
    } else if (label.startsWith("Tinka") && !label.startsWith("Tokių")) {
      assert.ok(numbers.includes(last), line);
      terms = [];
    } else if (label.startsWith("Visos 4 rūšys")) {
      assert.ok(numbers.includes(last), line);
    } else if (label.startsWith("Džokerių parinkimas")) {
      assert.ok(numbers.includes(last), line);
      perJokers.push(value);
      terms = [];
    } else if (label === "Iš viso") {
      assert.deepEqual(parts[0].split(" + ").map(number), perJokers, line);
    } else if (label === "Visos rankos be tinkančių" || label === "Nė vienos") {
      assert.ok(numbers.includes(last), line);
    } else if (label === "A + B − abi") {
      const [a, b, both] = blocks.slice(-3).map((x) => x.value);
      assert.deepEqual(parts[0].split(/ [+−] /).map(number), [a, b, both], line);
    } else if (label === "Skirtumas") {
      assert.deepEqual(parts[0].split(" − ").map(number), blocks.slice(-2).map((x) => x.value), line);
    } else {
      terms.push(value);
    }
    // „Nė vienos“ is a remark: the block's result stays what it was.
    if (label !== "Nė vienos") last = value;
  }
  close();
  // Dice and coins have no titles: the whole section is one block.
  return blocks.length > 1 ? blocks.slice(1) : blocks;
}

const ask = (question) => {
  const answer = answerQuestion(SK, question);
  assert.equal(answer.understood, true, `${question}: ${answer.reason}`);
  return answer;
};
const headline = (answer) => answer.text.split("\n")[0].replace(/\s/g, " ");
const P52 = (n) => C(52, n);

// ---------- cards ----------

test("flush 8 of 15 cards: the rows from 8 to 13 add up to 89 196 971 968", () => {
  const { text } = ask("su 15 kortų kokia tikimybė gauti flush 8");
  assert.match(text, /4 · suma per k nuo 8 iki 13 iš C\(13; k\) · C\(39; 15 − k\)/);
  const [block] = read(text, { total: P52(15) });
  let formula = 0n;
  for (let k = 8; k <= 13; k++) formula += C(13, k) * C(39, 15 - k);
  assert.equal(4n * formula, 89196971968n);
  assert.equal(block.value, 89196971968n);
  assert.equal(block.value, flush(8, 15));
  assert.equal(block.percent, "1,9904 %");
  assert.equal(P52(15), 4481381406320n);
});

test("every kind of card combination: shown numbers add up to this file's own count", () => {
  const cases = [
    ["su 15 kortų full house 4+3", 15, groups(15, [4, 3])],
    ["su 7 kortom full house 3+2", 7, groups(7, [3, 2])],
    ["su 5 kortom kokia tikimybė gauti porą", 5, groups(5, [2])],
    ["su 9 kortom 3 poros", 9, groups(9, [2, 2, 2])],
    ["su 10 kortų 4 vienodos", 10, groups(10, [4])],
    ["su 26 kortom flush 8", 26, flush(8, 26)],
    ["su 5 kortom flush 5", 5, flush(5, 5)],
    ["su 7 kortom straight 5", 7, straight(5, 7)],
    ["su 15 kortų straight 10", 15, straight(10, 15)],
    ["su 5 kortom straight flush 5", 5, straightFlush(5, 5)],
    ["su 15 kortų straight flush 8", 15, straightFlush(8, 15)],
    ["kiek tikimybe gauti 2 tūzus su 5 kortom", 5, C(4, 2) * C(48, 3) + C(4, 3) * C(48, 2) + C(48, 1)],
  ];
  for (const [question, hand, expected] of cases) {
    const answer = ask(question);
    const [block, ...more] = read(answer.text, { total: P52(hand) });
    assert.equal(more.length, 0, question);
    assert.ok(block.formulas > 1, `${question}: no steps`);
    assert.equal(block.value, expected, question);
    assert.ok(headline(answer).includes(block.percent), `${question}: ${headline(answer)} / ${block.percent}`);
  }
});

test("jokers: each number of jokers is shown and the parts add up", () => {
  for (const [question, expected] of [
    ["su 15 kortų 2 džokeriai flush 8", flush(8, 15, 2)],
    ["su 7 kortom 2 džokeriai full house 3+2", groups(7, [3, 2], 2)],
  ]) {
    const answer = ask(question);
    const [block] = read(answer.text, { total: C(54, question.includes("15") ? 15 : 7) });
    assert.match(answer.text, /Iš viso: /);
    assert.equal(block.value, expected, question);
    assert.ok(headline(answer).includes(block.percent), question);
  }
});

test("a comparison shows the steps of both combinations", () => {
  const answer = ask("su 15 kortų kas rečiau full house 4+3 ar flush 8");
  const blocks = read(answer.text, { total: P52(15) });
  assert.deepEqual(blocks.map((b) => [b.title, b.value, b.percent]), [
    ["Full house 4+3", groups(15, [4, 3]), "2,3215 %"],
    ["Flush 8", flush(8, 15), "1,9904 %"],
  ]);
  assert.ok(headline(answer).includes("1,9904 %") && headline(answer).includes("2,3215 %"));
});

test("„tiksliai“: the two „bent“ counts are shown and subtracted", () => {
  const answer = ask("su 15 kortų tiksliai flush 8");
  const blocks = read(answer.text, { total: P52(15) });
  assert.deepEqual(blocks.map((b) => b.value), [flush(8, 15), flush(9, 15), flush(8, 15) - flush(9, 15)]);
  assert.ok(headline(answer).includes(blocks.at(-1).percent), headline(answer));
});

test("negauti: all hands without the ones that fit", () => {
  const answer = ask("su 15 kortų kokia tikimybė negauti flush 8");
  const blocks = read(answer.text, { total: P52(15) });
  assert.equal(blocks.at(-1).value, P52(15) - flush(8, 15));
  assert.equal(blocks.at(-1).percent, "98,0096 %");
  assert.ok(headline(answer).includes("98,0096 %"));
});

test("abi kartu and bent viena: the overlap is shown rank by rank and checked", () => {
  const both = withFlush(8, 15, [4, 3]);
  const w = (m) => others(m, 15, [4, 3]);
  const all = ask("15 kortų, kokia tikimybė gauti flush 8 ir full house 4+3 kartu");
  const allBlocks = read(all.text, { total: P52(15), w });
  assert.equal(allBlocks.at(-1).title, "Abi kartu");
  assert.equal(allBlocks.at(-1).value, both);
  assert.ok(headline(all).includes(allBlocks.at(-1).percent), headline(all));
  assert.match(all.text, /W\(m\) neturi/);

  const any = ask("15 kortų, kokia tikimybė gauti bent vieną: flush 8 arba full house 4+3");
  const anyBlocks = read(any.text, { total: P52(15), w });
  const expected = flush(8, 15) + groups(15, [4, 3]) - both;
  assert.equal(anyBlocks.at(-1).title, "Bent viena");
  assert.equal(anyBlocks.at(-1).value, expected);
  assert.equal(anyBlocks.at(-1).percent, "4,3012 %");
  assert.ok(headline(any).includes("4,3012 %"));
});

// ---------- what is not shown ----------

// The text of one block, from its title to the chance written for it.
const blockText = (text, title) => text.slice(text.indexOf(`*${title}*`)).split("- Tikimybė")[0];

test("an overlap with no short formula is said to be so, with no made-up rows", () => {
  const answer = ask("su 7 kortom flush 5 ir straight 5 kartu");
  const text = blockText(answer.text, "Abi kartu");
  assert.match(text, /žingsniais parodyti negaliu/);
  assert.match(text, /Tarpinių skaičių neišgalvoju/);
  assert.doesNotMatch(text, /^- /m);
  const blocks = read(answer.text, { total: P52(7) });
  assert.equal(blocks.at(-1).value, SK.jointCounts(SK.solve("7 kortų; straight 5; flush 5").form, [{ kind: "flush", k: 5 }, { kind: "straight", k: 5 }]).both);
});

test("too many terms: the count is given, the steps are refused", () => {
  const answer = ask("su 17 kortų 5 poros");
  assert.match(answer.text, /trumpai parodyti negaliu \(per daug dėmenų\), todėl žingsnių nerašau/);
  const [block] = read(answer.text, { total: P52(17) });
  assert.equal(block.formulas, 1); // only the chance itself
  assert.equal(block.value, groups(17, [2, 2, 2, 2, 2]));
});

test("more than three combinations: no steps, and it says why", () => {
  const { text } = ask("15 kortų flush 2 flush 3 flush 4 flush 5");
  const section = text.slice(text.indexOf(HEADING));
  assert.match(section, /ne daugiau kaip 3/);
  assert.doesNotMatch(section, /^- /m);
});

// ---------- dice, coins, lottery, plain arithmetic ----------

function dice(n, sides, fits) {
  let total = 0n;
  const walk = (faces) => {
    if (faces.length === n) return void (fits(faces) && total++);
    for (let face = 1; face <= sides; face++) walk([...faces, face]);
  };
  walk([]);
  return total;
}

test("dice: shown rows add up to a count found by trying every throw", () => {
  const sum = (faces) => faces.reduce((a, b) => a + b, 0);
  for (const [question, n, expected] of [
    ["su 3 kauliukais išmesti bent 15", 3, dice(3, 6, (f) => sum(f) >= 15)],
    ["su 3 kauliukais suma bent 5", 3, dice(3, 6, (f) => sum(f) >= 5)],
    ["du kauliukai suma 7", 2, dice(2, 6, (f) => sum(f) === 7)],
    ["su 4 kauliukais bent du šešetai", 4, dice(4, 6, (f) => f.filter((x) => x === 6).length >= 2)],
  ]) {
    const answer = ask(question);
    const [block] = read(answer.text, { total: 6n ** BigInt(n) });
    assert.ok(block.formulas > 1, question);
    assert.equal(block.value, expected, question);
    assert.ok(headline(answer).includes(block.percent), `${question}: ${headline(answer)} / ${block.percent}`);
  }
});

test("coins: the binomial rows add up", () => {
  const answer = ask("metant 10 kartų monetą kokia tikimybė kad herbas iškris bent 8 kartus");
  const [block] = read(answer.text);
  assert.equal(block.value, C(10, 8) + C(10, 9) + C(10, 10));
  assert.ok(headline(answer).includes(block.percent));
});

test("long calculations of other kinds are refused, not filled in", () => {
  for (const question of ["su 100 kauliukų suma bent 300", "metant 500 kartų monetą herbas bent 250", "kokia tikimybė su 5 kauliukais gauti bent 4 vienodus"]) {
    const { text } = ask(question);
    const section = text.slice(text.indexOf(HEADING));
    assert.match(section, /parodyti negaliu/, question);
    assert.doesNotMatch(section, /^- /m, question);
  }
});

test("arithmetic and percentages show the calculator's own steps", () => {
  assert.match(ask("2+2*3").text, /Kaip skaičiavau\*\*\n\n- 2 · 3 = 6\n- 2 \+ 6 = 8$/);
  assert.match(ask("80 plius 15 %").text, /- 15 % nuo 80 = 12\n- 80 \+ 12 = 92$/);
});

// ---------- the model ----------

test("the model is given the answer without the steps", () => {
  const answer = ask("su 15 kortų kas rečiau full house 4+3 ar flush 8");
  assert.ok(!answer.summary.includes(HEADING));
  assert.ok(answer.text.startsWith(`${answer.summary}\n\n${HEADING}`));
});

test("a model's own steps are not shown", () => {
  for (const steps of [
    "Pirma: C(13; 8) kortų.",
    "Skaičiuojama taip: 4 · 13 ir tiek.",
    "Iš viso 15 − 8 lieka.",
    "8 + 7 kortos.",
    "Tikimybė = 1,9904 %.",
    "Kaip skaičiavau: imu 15 kortų.",
  ]) assert.ok(writesSteps(steps), steps);
  assert.ok(!writesSteps("Full house 4+3 pasitaiko dažniau: 2,3215 % prieš 1,9904 % su 15 kortų."));
});
