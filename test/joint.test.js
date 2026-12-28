// „Negauti“, „bent viena“, „abi kartu“. The expected numbers come from dealing out
// every possible hand of a small deck (a joker is tried as every card there is),
// and for 15 cards of 52 from a simulation and a second exact formula.
import test from "node:test";
import assert from "node:assert/strict";
import { createEngine } from "../src/calc/sources.js";
import { answerQuestion } from "../src/calc/answer.js";
import { isCalculation, isSurelyCalculation } from "../src/calc/index.js";

const SK = createEngine();

// ---------- every hand of the 24-card deck (6 ranks, 4 suits) ----------
const RANKS = 6, CELLS = 24;
const COMBOS = [
  { kind: "pairs", k: 2 }, { kind: "pairs", k: 3 }, { kind: "same", k: 3 }, { kind: "same", k: 5 },
  { kind: "full", a: 3, b: 2 }, { kind: "full", a: 4, b: 2 }, { kind: "straight", k: 4 }, { kind: "straight", k: 5 },
  { kind: "flush", k: 3 }, { kind: "flush", k: 4 },
  { kind: "spec", what: "tuzas", k: 2 }, { kind: "spec", what: "valetas", k: 1 }, { kind: "spec", what: "sirdis", k: 3 }, { kind: "spec", what: "vynas", k: 2 },
];
const SUIT = { sirdis: 0, bugnas: 1, kryzius: 2, vynas: 3 };
const BACK = { tuzas: 1, karalius: 2, dama: 3, valetas: 4 };

// Which of the combinations a hand of natural cards holds, as bits.
function held(cells, aceLow) {
  const rank = [0, 0, 0, 0, 0, 0], suit = [0, 0, 0, 0];
  for (let i = 0; i < CELLS; i++) {
    rank[Math.floor(i / 4)] += cells[i];
    suit[i % 4] += cells[i];
  }
  const line = [...(aceLow ? [rank[RANKS - 1]] : []), ...rank];
  let longest = 0, run = 0;
  for (const count of line) {
    run = count ? run + 1 : 0;
    longest = Math.max(longest, run);
  }
  let mask = 0;
  COMBOS.forEach((t, bit) => {
    let yes;
    if (t.kind === "pairs") yes = rank.filter((n) => n >= 2).length >= t.k;
    else if (t.kind === "same") yes = rank.some((n) => n >= t.k);
    else if (t.kind === "full") yes = rank.some((n, i) => n >= t.a && rank.some((m, j) => j !== i && m >= t.b));
    else if (t.kind === "straight") yes = longest >= t.k;
    else if (t.kind === "flush") yes = suit.some((n) => n >= t.k);
    else yes = (t.what in SUIT ? suit[SUIT[t.what]] : rank[RANKS - BACK[t.what]]) >= t.k;
    if (yes) mask |= 1 << bit;
  });
  return mask;
}

// Jokers stand for any cards; named cards (tūzai, širdys) count natural ones only.
const NATURAL_ONLY = COMBOS.reduce((mask, t, bit) => (t.kind === "spec" ? mask | (1 << bit) : mask), 0);

function everyHand({ n, D = 1, J = 0, aceLow = false }) {
  const ways = new Map();
  const cells = new Uint8Array(CELLS);
  const binomial = (from, k) => {
    let r = 1;
    for (let i = 1; i <= k; i++) r = (r * (from - k + i)) / i;
    return r;
  };
  const withJokers = (left, from) => {
    if (!left) return held(cells, aceLow);
    let mask = 0;
    for (let i = from; i < CELLS; i++) {
      cells[i]++;
      mask |= withJokers(left - 1, i);
      cells[i]--;
    }
    return mask;
  };
  const deal = (from, left, weight, jokers) => {
    if (!left) {
      const natural = held(cells, aceLow);
      const mask = jokers ? (withJokers(jokers, 0) & ~NATURAL_ONLY) | (natural & NATURAL_ONLY) : natural;
      ways.set(mask, (ways.get(mask) ?? 0) + weight);
      return;
    }
    for (let i = from; i < CELLS; i++) {
      for (let c = 1; c <= Math.min(D, left); c++) {
        cells[i] = c;
        deal(i + 1, left - c, weight * binomial(D, c), jokers);
      }
      cells[i] = 0;
    }
  };
  for (let w = 0; w <= Math.min(J, n); w++) deal(0, n - w, binomial(J, w), w);
  return ways;
}

const SETTINGS = [
  ["7 cards", { n: 7 }],
  ["7 cards, ace also low", { n: 7, aceLow: true }],
  ["6 cards, 1 joker", { n: 6, J: 1 }],
  ["5 cards, 2 jokers, ace also low", { n: 5, J: 2, aceLow: true }],
  ["6 cards, 2 decks", { n: 6, D: 2 }],
  ["5 cards, 2 decks and 1 joker", { n: 5, D: 2, J: 1 }],
];

for (const [name, setting] of SETTINGS) {
  test(`every hand counted: ${name}`, () => {
    const q = { R: 6, S: 4, D: 1, J: 0, aceLow: false, ...setting };
    const hands = everyHand(q);
    const count = (wanted) => BigInt([...hands].reduce((sum, [mask, ways]) => (wanted(mask) ? sum + ways : sum), 0));
    const model = SK.cardModel(q);
    assert.equal(count(() => true), model.total);
    COMBOS.forEach((A, i) => {
      // „negauti“
      assert.equal(model.total - model.atLeast(A), count((m) => !(m & (1 << i))), `negauti ${SK.targetLabel(A)}`);
      COMBOS.forEach((B, j) => {
        if (j <= i) return;
        const { a, b, both } = SK.jointCounts(q, [A, B]);
        const label = `${SK.targetLabel(A)} / ${SK.targetLabel(B)}`;
        assert.equal(a, count((m) => m & (1 << i)), `${label}: A`);
        assert.equal(b, count((m) => m & (1 << j)), `${label}: B`);
        assert.equal(both, count((m) => m & (1 << i) && m & (1 << j)), `${label}: abi`);
        assert.equal(a + b - both, count((m) => m & ((1 << i) | (1 << j))), `${label}: bent viena`);
      });
    });
  });
}

// ---------- 15 cards of 52 ----------
const hands15 = SK.cardModel({ R: 13, S: 4, D: 1, J: 0, n: 15, aceLow: true }).total;
const answer = (question) => {
  const read = SK.normalise(question);
  assert.equal(read.problem, null, read.problem ?? "");
  return SK.opResult(SK.solve(read.text), read.op).targets[0];
};

const NOT_F8 = "su 15 kortų kokia tikimybė negauti flush 8";
const ANY_F8_FH = "15 kortų, kokia tikimybė gauti bent vieną: flush 8 arba full house 4+3";
const ALL_F8_FH = "15 kortų, kokia tikimybė gauti flush 8 ir full house 4+3 kartu";

test("15 cards: a second exact formula for „flush 8 ir full house 4+3“", () => {
  const C = (n, k) => {
    let r = 1n;
    for (let i = 1; i <= k; i++) r = (r * BigInt(n - k + i)) / BigInt(i);
    return r;
  };
  // Only one suit can hold 8 of 15 cards. Pick its ranks, then spread the other
  // cards over the other three suits, rank by rank.
  let both = 0n;
  for (let m = 8; m <= 13; m++) {
    // state: cards used, ranks with at least 4, ranks with at least 3
    let states = new Map([["0,0,0", 1n]]);
    for (let rank = 0; rank < 13; rank++) {
      const own = rank < m ? 1 : 0;
      const next = new Map();
      for (const [key, ways] of states) {
        const [used, four, three] = key.split(",").map(Number);
        for (let other = 0; other <= 3 && used + other <= 15 - m; other++) {
          const to = [used + other, Math.min(2, four + (own + other >= 4)), Math.min(2, three + (own + other >= 3))].join();
          next.set(to, (next.get(to) ?? 0n) + ways * C(3, other));
        }
      }
      states = next;
    }
    for (const [key, ways] of states) {
      const [used, four, three] = key.split(",").map(Number);
      if (used === 15 - m && four >= 1 && three >= 2) both += 4n * C(13, m) * ways;
    }
  }
  assert.equal(answer(ALL_F8_FH).n, both);
});

test("15 cards: „bent viena“ = A + B − „abi kartu“, and „negauti“ = 100 % − gauti", () => {
  const q = { R: 13, S: 4, D: 1, J: 0, n: 15, aceLow: true };
  const model = SK.cardModel(q);
  const A = model.atLeast({ kind: "flush", k: 8 }), B = model.atLeast({ kind: "full", a: 4, b: 3 });
  assert.equal(answer(ANY_F8_FH).n, A + B - answer(ALL_F8_FH).n);
  assert.equal(answer(NOT_F8).n, hands15 - A);
});

test("15 cards: a simulation of dealt hands agrees", () => {
  let seed = 3;
  const random = () => {
    seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  const deck = Array.from({ length: 52 }, (_, i) => i);
  const trials = 1_000_000;
  const seen = { not: 0, any: 0, all: 0 };
  const suit = [0, 0, 0, 0], rank = new Array(13);
  for (let trial = 0; trial < trials; trial++) {
    suit.fill(0);
    rank.fill(0);
    for (let i = 0; i < 15; i++) {
      const j = i + Math.floor(random() * (52 - i));
      const card = deck[j];
      deck[j] = deck[i];
      deck[i] = card;
      suit[card & 3]++;
      rank[card >> 2]++;
    }
    let fours = 0, threes = 0;
    for (const n of rank) {
      if (n >= 4) fours++;
      if (n >= 3) threes++;
    }
    const flush = Math.max(...suit) >= 8, house = fours >= 1 && threes >= 2;
    if (!flush) seen.not++;
    if (flush || house) seen.any++;
    if (flush && house) seen.all++;
  }
  for (const [name, question] of [["not", NOT_F8], ["any", ANY_F8_FH], ["all", ALL_F8_FH]]) {
    const { n, d } = answer(question);
    const p = Number((n * 10n ** 12n) / d) / 1e12;
    const spread = Math.sqrt((p * (1 - p)) / trials);
    assert.ok(Math.abs(seen[name] / trials - p) < 4 * spread, `${name}: ${seen[name] / trials} vs ${p}`);
  }
});

// ---------- the questions themselves ----------
// question, how the answer must start
const UNDERSTOOD = [
  [NOT_F8, /^\*\*Negauti flush 8: 98,0096\s%/],
  ["kokia tikimybė nesurinkti 8 vienos spalvos kortų turint 15 kortų", /^\*\*Negauti flush 8: 98,0096/],
  ["su 15 kortų kokia tikimybė, kad nebus flush 8", /^\*\*Negauti flush 8: 98,0096/],
  ["su 15 kortų kokia tikimybė flush 8 negauti", /^\*\*Negauti flush 8: 98,0096/],
  ["su 15 kortų negausiu flush 8", /^\*\*Negauti flush 8: 98,0096/],
  ["su 15 kortų negauti full house 4+3", /^\*\*Negauti full house 4\+3: 97,6785/],
  ["su 15 kortų negauti 4 ir 3 vienodų", /^\*\*Negauti full house 4\+3/],
  ["su 15 kortų negauti bent 2 tūzų", /^\*\*Negauti 2 tūzai/],
  [ANY_F8_FH, /^\*\*Bent viena iš dviejų \(flush 8 arba full house 4\+3\): 4,3012\s%/],
  ["su 15 kortų gauti bent vieną iš jų: 8 vienos spalvos ar keturias ir tris vienodas", /^\*\*Bent viena.*4,3012/],
  ["su 15 kortų flush 8 arba full house 4+3 arba abu", /^\*\*Bent viena.*4,3012/],
  ["su 15 kortų, bent viena iš šių dviejų kombinacijų: flush 8, full house 4+3", /^\*\*Bent viena.*4,3012/],
  ["su 15 kortų nors vieną: flush 8 ar straight 10", /^\*\*Bent viena iš dviejų \(flush 8 arba straight 10\)/],
  [ALL_F8_FH, /^\*\*Abi kartu \(flush 8 ir full house 4\+3\): 0,01074\s%/],
  ["su 15 kortų abi kombinacijas: flush 8 ir full house 4+3", /^\*\*Abi kartu.*0,01074/],
  ["su 15 kortų gauti flush 8 kartu su full house 4+3", /^\*\*Abi kartu.*0,01074/],
  ["turiu 15 kortų, kokia tikimybė vienoje rankoje surinkti flush 8 ir 4 ir 3 vienodas", /^\*\*Abi kartu.*0,01074/],
  ["su 15 kortų flush 8 ir straight 10 tuo pat metu", /^\*\*Abi kartu \(flush 8 ir straight 10\)/],
  ["su 15 kortų gauti flush 8 ir straight 10 kartu", /^\*\*Abi kartu \(flush 8 ir straight 10\)/],
  ["su 15 kortų, 2 kaladės, flush 8 ir full house 4+3 kartu", /^\*\*Abi kartu/],
  ["su 15 kortų, 2 džokeriai, bent vieną: flush 8 arba full house 4+3", /^\*\*Bent viena/],
  ["su 15 kortų, 2 džokeriai, negauti flush 8", /^\*\*Negauti flush 8: 94,5914/],
  ["su 15 kortų negauti flush 8, patikrink 1 mln kartų", /^\*\*Negauti flush 8: 98,0096/],
  ["su 15 kortų flush 8 ir full house 4+3 kartu, patikrink 1 mln kartų", /^\*\*Abi kartu.*0,01074/],
  ["su 15 kortų flush 8 kartu su 2 džokeriais", /^\*\*Bent Flush 8: 5,4086/],
  ["su 15 kortų 2 tūzai ir flush 8 kartu", /^\*\*Abi kartu \(2 tūzai ir flush 8\)/],
];

for (const [question, headline] of UNDERSTOOD) {
  test(`understood: ${question}`, () => {
    assert.ok(isCalculation(question), "must go to the calculator");
    const reply = answerQuestion(SK, question);
    assert.ok(reply.understood, reply.reason);
    assert.match(reply.text.split("\n")[0], headline);
    assert.match(reply.text, /Supratau taip:/);
  });
}

const REFUSED = [
  "su 15 kortų gauti flush 8 ir straight 10",
  "su 15 kortų flush 8 ar full house 4+3",
  "su 15 kortų gauti arba flush 8, arba full house 4+3",
  "su 15 kortų negauti flush 8 ar straight 10",
  "su 15 kortų negauti flush 8 ir full house 4+3 kartu",
  "su 15 kortų negauti flush 8, straight 10",
  "su 15 kortų bent vieną: flush 8 arba negauti straight 10",
  "su 15 kortų ne negauti flush 8",
  "su 15 kortų negauti nei vieno tūzo",
  "su 15 kortų negauti tiksliai flush 8",
  "su 15 kortų kas rečiau negauti flush 8",
  "su 15 kortų kas rečiau: flush 8 ir straight 10 kartu",
  "su 15 kortų flush 8 ar full house 4+3 kartu",
  "su 15 kortų abi: flush 8 arba full house 4+3",
  "su 15 kortų gauti flush 8 kartu",
  "su 15 kortų bent vieną: flush 8",
  "su 15 kortų bent vieną: flush 8, straight 10 arba full house 4+3",
  "su 15 kortų, 2 džokeriai, flush 8 ir full house 4+3 kartu",
  "su 15 kortų straight flush 5 ir flush 8 kartu",
  "kokia tikimybė gauti bent vieną: flush 8 arba full house 4+3",
  "su 15 kortų be flush 8",
  "su 15 kortų abu tūzus ir flush 8",
  "su 15 kortų gauti flush 8 ir/arba full house 4+3",
  "su 15 kortų flush 8 o full house 4+3",
  "su 15 kortų negauti nei flush 8 nei full house 4+3",
  "su 15 kortų nė vienos: flush 8, full house 4+3",
  "su 15 kortų gauti tik vieną: flush 8 arba full house 4+3",
  "su 15 kortų niekada negauti flush 8",
  "3 kauliukais negauti bent 15",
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

test("the ways of asking again that a refusal suggests are understood", () => {
  for (const question of [
    "su 15 kortų flush 8 ar full house 4+3",
    "su 15 kortų gauti flush 8 ir straight 10",
    "su 15 kortų, 2 džokeriai, flush 8 ar straight 10",
    "7 kortos iš 36 kortų kaladės, flush 5 ir 2 tūzai",
    "su 20 kortų, 2 kaladės, 3 vienodos ir 2 poros",
    "su 15 kortų negauti flush 8 ar straight 10",
    "su 15 kortų negauti nei flush 8 nei full house 4+3",
  ]) {
    const reply = answerQuestion(SK, question);
    assert.equal(reply.understood, false, question);
    const ways = [...reply.reason.matchAll(/„(su [^“]+)“/g)].map((m) => m[1]);
    assert.ok(ways.length >= 1, `${question}: ${reply.reason}`);
    for (const again of ways) {
      const second = answerQuestion(SK, again);
      assert.ok(second.understood, `${again}: ${second.reason}`);
    }
  }
});
