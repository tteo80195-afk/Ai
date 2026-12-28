// Natural Lithuanian phrasings. The expected numbers do not come from the engine:
// they are counted here by going through every possible hand (grouped by what
// matters for the question) or every possible dice roll.
import test from "node:test";
import assert from "node:assert/strict";
import { createEngine } from "../src/calc/sources.js";
import { answerQuestion } from "../src/calc/answer.js";
import { isCalculation, isSurelyCalculation } from "../src/calc/index.js";

const SK = createEngine();

const choose = (n, k) => {
  if (k < 0 || k > n) return 0n;
  let result = 1n;
  for (let i = 1; i <= k; i++) result = (result * BigInt(n - k + i)) / BigInt(i);
  return result;
};
const factorial = (n) => (n <= 1 ? 1n : BigInt(n) * factorial(n - 1));
const bits = (mask) => mask.toString(2).replace(/0/g, "").length;
// The ace counts both low and high.
const hasRun = (mask, length) => {
  const line = (mask << 1) | (mask >> 12);
  for (let from = 0; from + length <= 14; from++) {
    const run = ((1 << length) - 1) << from;
    if ((line & run) === run) return true;
  }
  return false;
};

// 52 cards (plus jokers), 15 in hand: every split between the four suits.
function flush(length, jokers = 0, hand = 15) {
  let count = 0n;
  for (let a = 0; a <= 13; a++) for (let b = 0; b <= 13; b++) for (let c = 0; c <= 13; c++) for (let d = 0; d <= 13; d++) {
    const j = hand - a - b - c - d;
    if (j < 0 || j > jokers || Math.max(a, b, c, d) + j < length) continue;
    count += choose(13, a) * choose(13, b) * choose(13, c) * choose(13, d) * choose(jokers, j);
  }
  return count;
}

// Every split of the ranks into "how many ranks have 0, 1, 2, 3 or 4 cards".
function ranks(wanted, jokers = 0, hand = 15) {
  let count = 0n;
  for (let j = 0; j <= jokers; j++)
    for (let m1 = 0; m1 <= 13; m1++) for (let m2 = 0; m1 + m2 <= 13; m2++) for (let m3 = 0; m1 + m2 + m3 <= 13; m3++) for (let m4 = 0; m1 + m2 + m3 + m4 <= 13; m4++) {
      if (m1 + 2 * m2 + 3 * m3 + 4 * m4 + j !== hand) continue;
      const many = [13 - m1 - m2 - m3 - m4, m1, m2, m3, m4];
      if (!wanted(many, j)) continue;
      let ways = factorial(13) * choose(jokers, j);
      many.forEach((m, size) => { ways = (ways / factorial(m)) * choose(4, size) ** BigInt(m); });
      count += ways;
    }
  return count;
}
const atLeast = (many, size) => many.reduce((sum, m, i) => (i >= size ? sum + m : sum), 0);
const fullHouse = (a, b) => ranks((many) => atLeast(many, a) >= 1 && atLeast(many, b) >= 2);
const sameKind = (size, jokers = 0) => ranks((many, j) => many.some((m, i) => m > 0 && i + j >= size), jokers);

// Every set of ranks that can be present in the hand.
function straight(length, hand = 15) {
  let count = 0n;
  for (let mask = 0; mask < 1 << 13; mask++) {
    if (!hasRun(mask, length)) continue;
    const r = bits(mask);
    for (let i = 0; i <= r; i++) count += (i % 2 ? -1n : 1n) * choose(r, i) * choose(4 * (r - i), hand);
  }
  return count;
}

// Hands where no suit has the run, built suit by suit.
function straightFlush(length, hand = 15) {
  const one = Array(14).fill(0n);
  for (let mask = 0; mask < 1 << 13; mask++) if (!hasRun(mask, length)) one[bits(mask)] += 1n;
  let without = [1n];
  for (let suit = 0; suit < 4; suit++) {
    const next = Array(without.length + 13).fill(0n);
    without.forEach((ways, size) => one.forEach((more, add) => { next[size + add] += ways * more; }));
    without = next;
  }
  return choose(52, hand) - without[hand];
}

function dice(count, wanted) {
  let good = 0n, all = 0n;
  const roll = (left, sum) => {
    if (!left) { all += 1n; if (wanted(sum)) good += 1n; return; }
    for (let face = 1; face <= 6; face++) roll(left - 1, sum + face);
  };
  roll(count, 0);
  return { good, all };
}

const hands = choose(52, 15);
const of = (count, all = hands) => ({ count, all });
const F8 = () => ["Flush 8", of(flush(8))];
const FH43 = () => ["Full house 4+3", of(fullHouse(4, 3))];
const S10 = () => ["Straight 10", of(straight(10))];
const sum = (count, label, wanted) => () => {
  const { good, all } = dice(count, wanted);
  return [label, of(good, all)];
};
const sum15 = sum(3, "Suma bent 15", (s) => s >= 15);

// question, how the answer must start, what was counted
const UNDERSTOOD = [
  // the six from the task
  ["kas rečiau: flush 8 ar straight 10, kai 15 kortų", /^\*\*Rečiau – Flush 8: 1,9904/, [F8, S10]],
  ["Sakykym pokerio kombinacijas su 15 kortų kas rečiau fullhouse + (quads + trips) ar flushas is 8 kortu", /^\*\*Rečiau – Flush 8: 1,9904.*Full house 4\+3: 2,3215/, [F8, FH43]],
  ["turiu 15 kortu, kas sunkiau surinkti 8 vienos spalvos ar keturias ir tris vienodas", /^\*\*Rečiau – Flush 8: 1,9904.*Full house 4\+3: 2,3215/, [F8, FH43]],
  ["kiek tikimybe gauti 8 vienos rusies kortas is 15", /^\*\*Bent Flush 8: 1,9904/, [F8]],
  ["svitene 15 kortu kas reciau flush 8 ar 5 vienodos", /^\*\*Rečiau – 5 vienodos: 0\s%.*Flush 8: 1,9904/, [F8, () => ["5 vienodos", of(sameKind(5))]]],
  ["kokia tikimybė su 3 kauliukais išmesti bent 15", /^\*\*9,2593/, [sum15]],
  // other ways of saying the same
  ["kai turiu 15 kortų, kas lengviau: full house 4+3 ar flush 8", /^\*\*Dažniau – Full house 4\+3: 2,3215/, [F8, FH43]],
  ["turint 15 kortų kas dažniau aštuonios vienos rūšies ar kare ir trijulė", /^\*\*Dažniau – Full house 4\+3/, [F8, FH43]],
  ["kas rečiau: aštuonių kortų flush ar keturios ir trys vienodos, kai penkiolika kortų", /^\*\*Rečiau – Flush 8/, [F8, FH43]],
  ["jei turiu 15 kortų, kas sunkiau surinkti: full house 4 ir 3 ar flush 8", /^\*\*Rečiau – Flush 8/, [F8, FH43]],
  ["su 15 kortų kas sunkiau 4 ir 3 vienodos ar 8 vienos spalvos", /^\*\*Rečiau – Flush 8/, [F8, FH43]],
  ["kas rečiau flush 8 ar full house 4+3 iš 15", /^\*\*Rečiau – Flush 8/, [F8, FH43]],
  ["su 15 kortu kas reciau flushas is 8 kortu ar straitas is 10 kortu", /^\*\*Rečiau – Flush 8.*Straight 10: 6,3656/, [F8, S10]],
  ["kokia tikimybė surinkti 8 vienos spalvos kortas turint 15 kortų", /^\*\*Bent Flush 8: 1,9904/, [F8]],
  ["su 15 kortų spalva iš 8 kortų", /^\*\*Bent Flush 8/, [F8]],
  ["su 15 kortų 10 kortų iš eilės", /^\*\*Bent Straight 10: 6,3656/, [S10]],
  ["su 15 kortų 8 vienos rūšies iš eilės", /^\*\*Bent Straight flush 8/, [() => ["Straight flush 8", of(straightFlush(8))]]],
  ["su 15 kortų kas rečiau 8 vienos spalvos ar 8 iš eilės", /^\*\*Rečiau – Flush 8/, [F8, () => ["Straight 8", of(straight(8))]]],
  ["su 15 kortų keturios ir trys vienodos", /^\*\*Bent Full house 4\+3/, [FH43]],
  ["su 15 kortų, 2 džokeriai, kas rečiau flush 8 ar 5 vienodos", /^\*\*Rečiau – Flush 8/, [() => ["Flush 8", of(flush(8, 2), choose(54, 15))], () => ["5 vienodos", of(sameKind(5, 2), choose(54, 15))]]],
  ["metant tris kauliukus gauti bent 15 akių", /^\*\*9,2593/, [sum15]],
  ["kokia tikimybė, kad trijų kauliukų suma bus bent 15", /^\*\*9,2593/, [sum15]],
  ["su trimis kauliukais išmesti 15 ar daugiau", /^\*\*9,2593/, [sum15]],
  ["3 kauliukais išmesti daugiau nei 15", /^\*\*4,6296/, [sum(3, "Suma bent 16", (s) => s > 15)]],
  ["3 kauliukais išmesti mažiau nei 8", /^\*\*16,204/, [sum(3, "Suma ne daugiau kaip 7", (s) => s < 8)]],
  ["su 2 kauliukais išmesti 7", /^\*\*16,667/, [sum(2, "Suma tiksliai 7", (s) => s === 7)]],
];

for (const [question, headline, counted] of UNDERSTOOD) {
  test(`understood: ${question}`, () => {
    assert.ok(isCalculation(question), "must go to the calculator");
    const reply = answerQuestion(SK, question);
    assert.ok(reply.understood, reply.reason);
    assert.match(reply.text.split("\n")[0], headline);
    assert.match(reply.text, /Supratau taip:/);
    const { targets } = SK.solve(SK.normalise(question).text);
    for (const one of counted) {
      const [label, { count, all }] = one();
      const target = targets.find((t) => t.label.replace(/^Bent /, "") === label || t.label === label);
      assert.ok(target, `no „${label}“ among ${targets.map((t) => t.label).join(", ")}`);
      assert.equal(target.n * all, count * target.d, label);
    }
  });
}

// Negations, two possible meanings, missing facts: no number may come out.
const REFUSED = [
  "su 15 kortų kas ne rečiau flush 8 ar straight 10",
  "su 15 kortų kas nebus flush 8 ar straight 10",
  "su 15 kortų kokia tikimybė negauti nei vieno tūzo",
  "su 15 kortų be džokerių flush 8",
  "3 kauliukais negauti bent 15",
  "kokia tikimybė su 3 kauliukais neišmesti bent 15",
  "su 15 kortų flush 8 ar full house 4+3",
  "su 15 kortų gauti flush 8 ir straight 10",
  "su 15 kortų gauti flush 8 kartu",
  "su 15 kortų kas rečiau flush 8 + straight 10 ar full house 4+3",
  "su 15 kortų kas rečiau full house + trips ar flush 8",
  "su 15 kortų kas rečiau 3 ir 4 vienodos",
  "su 15 kortų 8 ir 7 vienos spalvos",
  "su 15 kortų flush 8 iš eilės",
  "flush iš 7 kortų kokia tikimybė",
  "kas rečiau flush 8 ar straight 10",
  "su 15 ar 16 kortų flush 8",
  "kiek kortų reikia flush 8",
  "kiek kauliukų reikia išmesti 15",
  "su 2 kauliukais išmesti 6",
  "kokia tikimybė su 3 kauliukais išmesti bent 5",
  "3 kauliukais išmesti bent 15 du kartus iš eilės",
  "su 15 kortų daugiau nei 8 vienos spalvos",
  "su 15 kortų tik 8 vienos spalvos",
  "su 15 kortų 8 raudonos kortos",
  "turiu 4 širdis, su 7 kortom kokia tikimybė gauti flush",
  "kai turiu 2 kortas, kokia tikimybė gauti flush",
  "jei jau turiu 4 širdis, su 7 kortom kokia flush 5",
];

for (const question of REFUSED) {
  test(`refused: ${question}`, () => {
    assert.ok(isCalculation(question), "must stay with the calculator, not reach the model");
    assert.ok(isSurelyCalculation(question), "not understood, and still must not reach the model");
    const reply = answerQuestion(SK, question);
    assert.equal(reply.understood, false, reply.text);
    assert.ok(reply.reason);
  });
}

test("a simulation of dealt hands agrees with the answers", () => {
  let seed = 20261228;
  const random = () => {
    seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  const deck = Array.from({ length: 52 }, (_, i) => i);
  const trials = 200_000;
  let flushes = 0, houses = 0, straights = 0;
  for (let trial = 0; trial < trials; trial++) {
    const suit = [0, 0, 0, 0], rank = Array(13).fill(0);
    let present = 0;
    for (let i = 0; i < 15; i++) {
      const j = i + Math.floor(random() * (52 - i));
      [deck[i], deck[j]] = [deck[j], deck[i]];
      suit[deck[i] % 4]++;
      rank[deck[i] >> 2]++;
      present |= 1 << (deck[i] >> 2);
    }
    if (Math.max(...suit) >= 8) flushes++;
    if (rank.some((n) => n >= 4) && rank.filter((n) => n >= 3).length >= 2) houses++;
    if (hasRun(present, 10)) straights++;
  }
  for (const [name, seen, percent] of [["flush 8", flushes, 1.9904], ["full house 4+3", houses, 2.3215], ["straight 10", straights, 6.3656]]) {
    const p = percent / 100;
    const spread = Math.sqrt((p * (1 - p)) / trials);
    assert.ok(Math.abs(seen / trials - p) < 4 * spread, `${name}: ${(100 * seen) / trials} %`);
  }
});

test("the calculator page's own examples are read as before", () => {
  const big = (key, value) => (typeof value === "bigint" ? String(value) : value);
  for (const question of [
    "su 15 kortų, 3 4 5 6 7 poros, straight 6 7 8 9 10, flush 6 7 8 9 10, full house 4+3, straight flush 6 7 8 9",
    "7 kortos iš 36 kortų kaladės, 2 džokeriai, straight 5, flush 5",
    "5 kortos, bent 2 tūzai",
    "7 kortų iš 52 kortų kaladės, tūzas tik aukštas, 2 kaladės, 2 džokeriai, straight 5, 2 poros, full house 3+2, bent 2 tūzai, spalvotos 3",
    "5 kauliukai, bent 2 šešetai",
    "loterija 6 iš 48",
    "10 monetų, bent 7 herbai",
  ]) {
    const read = SK.normalise(question);
    assert.equal(read.problem, null, question);
    const before = SK.solve(question), after = SK.solve(read.text);
    assert.equal(JSON.stringify([after.targets, after.table], big), JSON.stringify([before.targets, before.table], big), question);
  }
});
