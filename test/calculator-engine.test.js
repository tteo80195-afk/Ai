import test from 'node:test';
import assert from 'node:assert/strict';
// Skaičiuotuvo testai, perkelti iš projekto Skaiciai (pakeista tik tai, iš kur įkeliamas kodas).
import { createEngine } from '../src/calc/sources.js';
const SK = createEngine();
const NB = /\u00a0/g, ans = s => SK.solve(s).answer.replace(NB, ' '), sim = (s, T, seed = [1, 2, 3, 4]) => { const r = SK.solve(s), m = SK.makeSim(r.sim, seed); m.run(T); return SK.judge(r.targets, m.counts(), T); };

// ---- nepriklausomas tikrinimas: perrenkamos visos rankos, džokeriai keičiami visomis kortomis ----
const longest = (set, Rn, low) => { let b = 0; for (let s = low ? -1 : 0; s < Rn; s++) { let e = s; while (e < Rn && e - s < Rn && set.has((e + Rn) % Rn)) e++; b = Math.max(b, e - s); } return b; };
const feats = (h, Rn, Sn, low) => { // h: [rangas, rūšis]
  const c = Array(Rn).fill(0), s = Array(Sn).fill(0), by = Array.from({ length: Sn }, () => new Set()), all = new Set(); for (const [r, k] of h) { c[r]++; s[k]++; by[k].add(r); all.add(r); }
  return { c, pairs: c.filter(x => x > 1).length, same: Math.max(...c), straight: longest(all, Rn, low), flush: Math.max(...s), sf: Math.max(...by.map(x => longest(x, Rn, low))) };
};
const brute = (q, targets) => {
  const cards = []; for (let d = 0; d < q.D; d++) for (let r = 0; r < q.R; r++) for (let s = 0; s < q.S; s++) cards.push([r, s]); const kinds = cards.slice(0, q.R * q.S); for (let j = 0; j < q.J; j++) cards.push(null);
  const ge = targets.map(() => 0), hit = (f, t) => t.kind === 'full' ? f.c.some((x, i) => x >= t.a && f.c.some((y, j) => j !== i && y >= t.b)) : f[t.kind] >= t.k;
  const rec = (i, h) => { if (h.length === q.n) { const base = h.filter(Boolean), w = h.length - base.length, ok = targets.map(() => false); const wild = (k, l) => { if (!k) { const f = feats(l, q.R, q.S, q.aceLow); targets.forEach((t, i) => { if (!ok[i] && hit(f, t)) ok[i] = true; }); return; } for (const c of kinds) wild(k - 1, [...l, c]); }; wild(w, base); ok.forEach((v, i) => { if (v) ge[i]++; }); return; } if (cards.length - i < q.n - h.length) return; rec(i + 1, [...h, cards[i]]); rec(i + 1, h); };
  rec(0, []); return ge;
};
for (const q of [{ R: 6, S: 3, D: 1, J: 0, n: 7, aceLow: true }, { R: 6, S: 3, D: 1, J: 0, n: 7, aceLow: false }, { R: 5, S: 3, D: 1, J: 1, n: 5, aceLow: true }, { R: 5, S: 2, D: 1, J: 2, n: 5, aceLow: false }, { R: 4, S: 2, D: 2, J: 0, n: 6, aceLow: true }, { R: 4, S: 2, D: 2, J: 2, n: 5, aceLow: true }, { R: 4, S: 2, D: 1, J: 3, n: 6, aceLow: true }])
  test('kortos: formulės = pilnas perrinkimas ' + JSON.stringify(q), () => {
    const T = []; for (const kind of ['pairs', 'same', 'straight', 'flush', 'sf']) for (let k = 1; k <= q.n; k++) T.push({ kind, k }); for (const [a, b] of [[2, 1], [2, 2], [3, 2], [3, 1], [4, 2], [3, 3]]) T.push({ kind: 'full', a, b });
    const m = SK.cardModel(q), b = brute(q, T); T.forEach((t, i) => assert.equal(Number(m.atLeast(t)), b[i], JSON.stringify(t)));
  });

test('kortos: žinomi 5 kortų pokerio skaičiai', () => {
  const m = SK.cardModel({ R: 13, D: 1, J: 0, n: 5, aceLow: true }), n = t => Number(m.atLeast(t));
  assert.equal(n({ kind: 'sf', k: 5 }), 40); assert.equal(n({ kind: 'same', k: 4 }), 624); assert.equal(n({ kind: 'full', a: 3, b: 2 }), 3744); assert.equal(n({ kind: 'flush', k: 5 }), 5148); assert.equal(n({ kind: 'straight', k: 5 }), 10240);
  assert.equal(n({ kind: 'pairs', k: 2 }), 123552 + 3744); assert.equal(n({ kind: 'same', k: 3 }), 54912 + 3744 + 624);
});
const USER = `Sakykym pokerio kombinacijas turi sviteno suskaiciuot su 15 kortu kas geriausiai \n3 4 5 6 7 poros \nStraight is 6 7 8 9 10 kortu\nFlush is 6 7 8 9 10 kortu\nFull house 4 3 quads +3\nStraight flush of 6 7 8 9 cards. \nTada gali runint testa koki 15 mln karru ziuret ar pasitvirtina.`;
test('kortos: pradinė užduotis suprantama pažodžiui', () => {
  const r = SK.solve(USER); assert.equal(r.trials, 15e6); assert.equal(r.form.n, 15); assert.deepEqual(r.warn, []);
  assert.equal(SK.cardsText(r.form), '15 kortų iš 52 kortų kaladės; 3 4 5 6 7 poros; full house 4+3; straight 6 7 8 9 10; flush 6 7 8 9 10; straight flush 6 7 8 9');
  const n = Object.fromEntries(r.targets.map(t => [t.label, t.n])); // pirmą kartą suskaičiuota atskira Python programa
  assert.equal(n['Bent 7 poros'], 13770611712n); assert.equal(n['Bent Straight 10'], 285266804736n); assert.equal(n['Bent Flush 10'], 684806512n); assert.equal(n['Bent Full house 4+3'], 104036369008n); assert.equal(n['Bent Straight flush 9'], 129301536n);
});
test('kortos: žingsnių eilutės susideda į atsakymą', () => {
  const r = SK.solve('9 kortų, 2 džokeriai, 2 kaladės, 3 poros, straight 6, flush 5, full house 4+3, 3 tūzai'), num = s => BigInt(s.replace(NB, '').replace('−', '-'));
  for (const st of r.steps.slice(1)) assert.equal(st.rows.reduce((a, x) => a + num(x[2]), 0n), num(/Iš viso ([\d\u00a0]+)/.exec(st.end)[1]), st.h);
});
test('kortos: kanoninis tekstas grįžta į tą pačią užduotį', () => {
  for (const s of [USER, '5 kortos, 2 tūzai, 3 širdys', 'su 7 kortom iš 36 kortų kaladės, full house, 2 džokeriai, straight 5-7', '2 kaladės, 10 kortų, 3-5 poros, 5 vienodos, tūzas tik aukštas', 'pokeris', '9 kortų iš 32 kortų kaladės, tūzas ir žemas, eilė 6']) { const a = SK.solve(s).form, t = SK.cardsText(a), b = SK.solve(t); assert.deepEqual(b.warn, []); assert.equal(SK.cardsText(b.form), t); assert.equal(b.form.targets.length, a.targets.length); }
});
test('kortos: skirtingi užrašymai', () => {
  const f = s => SK.cardsText(SK.solve(s).form), w = '15 kortų iš 52 kortų kaladės; flush 8';
  for (const s of ['15 kortų, flush 8', 'flush 8 iš 15 kortų', '8 kortos vienos rūšies su 15 kortų', '8 kortų flush su 15 kortų', '15 kortu flesas 8']) assert.equal(f(s), w, s);
  assert.equal(f('6 iš eilės su 10 kortų'), '10 kortų iš 52 kortų kaladės; straight 6');
});
test('atsitiktinis testas sutampa su tiksliu', () => {
  for (const s of [USER, '9 kortų, 2 džokeriai, 2 kaladės, 3 4 poros, straight 6 7, flush 5 6, full house 4+3, 3 tūzai, 4 širdys, 4 vienodos, straight flush 4 5', '7 kortų iš 36 kortų kaladės, straight 5, 2 damos', '3 kauliukai suma bent 15', '3 kauliukai', '5 kauliukai bent du šešetai', '6 kauliukai 3 vienodi', 'loterija 5 iš 20 + 1 iš 5', '10 monetų, bent 7 herbai', '20 bandymų, tikimybė 3/10, tiksliai 8 sėkmės']) assert.equal(sim(s, 300000).bad, 0, s);
});
test('testas pagauna klaidingą atsakymą', () => { const r = SK.solve('15 kortų, flush 7'), m = SK.makeSim(r.sim, [5, 6, 7, 8]); m.run(500000); r.targets[0].n = r.targets[0].n * 103n / 100n; assert.equal(SK.judge(r.targets, m.counts(), 500000).bad, 1); });

test('skaičiai', () => {
  const E = { '0,1+0,2': '0,3', '1/3+1/6': '0,5', '1/3': '1/3', '√-4': '2i', '√(-4)': '2i', '(2+3i)*(1-i)': '5 + i', 'i^2': '−1', 'e^(i*pi)': '≈ −1', '200+15%': '230', 'C(52,15)': '4 481 381 406 320', 'max(1,5;2)': '2', '2^3^2': '512', '-2^2': '−4', '8^(1/3)': '2', 'cbrt(-8)': '−2', 'log(1000)': '3', 'sin(30°)': '≈ 0,5', '100!/98!': '9 900', '9^9^9': '≈ 4,28124773176 · 10^369 693 099', '1000000!': '≈ 8,26393168833 · 10^5 565 708', '√2': '≈ 1,41421356237309504880168872421', pi: '≈ 3,14159265358979323846264338328', e: '≈ 2,71828182845904523536028747135', 'ln(2)': '≈ 0,693147180559945309417232121458', 'fib(100)': '354 224 848 179 261 915 075', '7 mod 3': '1', '-7 mod 3': '2', 'dbd(12;18)': '6', '2(3+4)': '14', '1 000 000*3': '3 000 000', '(1+i)^10': '32i', 'kiek yra 2 plius 2': '4', 'šaknis iš 16': '4', '0,1^3': '0,001', 'root(-27;3)': '−3', 'atan(1)*4': '≈ 3,14159265358979323846264338328' };
  for (const k in E) assert.equal(ans(k), E[k], k);
  assert.equal(ans('2^5000').replace(/ /g, ''), String(2n ** 5000n)); assert.equal(ans('1000!').length > 2568, true); assert.equal(ans('30000^20000/30000^19999'), '30 000');
});
test('skaičiai: funkcijos prieš Math', () => {
  for (const x of [0.001, 0.3, 0.9, 1, 1.7, 5, 12.25, 100]) for (const [f, g] of [['sin', Math.sin], ['cos', Math.cos], ['tan', Math.tan], ['ln', Math.log], ['exp', Math.exp], ['atan', Math.atan], ['sinh', Math.sinh], ['sqrt', Math.sqrt], ['asin', Math.asin], ['acos', Math.acos]]) { if (/^a[sc]/.test(f) && x > 1) continue; const v = SK.R.num(SK.evalNode(SK.parse(`${f}(${x})`)).a), w = g(x); assert.ok(Math.abs(v - w) <= 1e-13 * Math.max(1, Math.abs(w)), `${f}(${x}) ${v} ${w}`); }
});
test('klaidos pasakomos, o ne spėjamos', () => { for (const s of ['1/0', 'tan(pi/2)', '2+*3', 'abc', 'koks bus oras rytoj', '', '9^9^9+1', '9^9^9^9', '(2+3', '2 3', 'ln(0)', '1/x=2', 'su 60 kortų flush 5', '(-1)!', '1,5!']) assert.throws(() => SK.solve(s), e => e instanceof SK.SkError, s); });
test('lygtys', () => {
  const E = { '2x+5=11': 'x = 3', 'x^2-5x+6=0': 'x₁ = 2\nx₂ = 3', 'x^2+1=0': 'x₁ = −i\nx₂ = i', '(x-1)^3*(x+2)=0': 'x₁ = −2\nx₂ = 1 (kartotinė, 3 k.)', 'x+y=10; x-y=2': 'x = 6\ny = 4', 'x=x+1': 'Sprendinių nėra', 'x=x': 'Tinka bet kuris skaičius', 'išspręsk x^2=16': 'x₁ = −4\nx₂ = 4', '2x+3y=5, x-y=1': 'x = 1,6\ny = 0,6', 'x+y=1; 2x+2y=3': 'Sprendinių nėra', 'x+y=1; 2x+2y=2': 'Be galo daug sprendinių' }; for (const k in E) assert.equal(ans(k), E[k], k);
  for (const s of ['x^5-x-1=0', 'x^10=1', '3x^2+2x+5=0', '7x^4-3x^3+x-900=0', 'x^20-3x^7+1/3=0', '(x^2+1)^2*(x^3-2)=0', '-x^2+x+1=0']) { const r = SK.solve(s), n = SK.parse(s), P = SK.toPoly({ t: 'b', o: '-', a: n.a, b: n.b }), d = Math.max(...[...P.keys()].map(k => k.length)), c = Array.from({ length: d + 1 }, (_, k) => P.get('x'.repeat(k)) || SK.I(0)); for (const { v } of r.check) { const z = SK.C.abs(SK.evalP(c, v)); assert.ok(SK.R.num(z.a) < 1e-30, s + ' ' + SK.fmt(v)); } }
});
test('variantai, kauliukai, loterija, procentai, pirminiai', () => {
  const E = { 'deriniai iš 10 po 3': '120', 'variacijos iš 10 po 3': '720', 'kėliniai 8': '40 320', 'variacijos iš 10 po 4 su pasikartojimais': '10 000', 'deriniai iš 5 po 3 su pasikartojimais': '35', 'kėliniai žodžio ANANASAS': '420', 'kiek kombinacijų iš 52 po 5': '2 598 960', '3 kauliukai, suma bent 15': '9,2593 %', '5 kauliukai, bent du šešetai': '19,624 %', '6 iš 48': 'Pilnas laimėjimas: 1 iš 12 271 512', '10 monetų, bent 7 herbai': '17,188 %', '100 bandymų, tikimybė 1/50, nei vienos sėkmės': '13,262 %', '4 kauliukai, nė vieno šešeto': '48,225 %', '15% nuo 200': '30', '25 yra kiek procentų nuo 80': '31,25 %', 'kiek procentų pakito nuo 80 iki 100': '+25 %', '120 eur nuolaida 25%': '90', '1000 eur palūkanos 5% 10 metų': '1 628,89', 'pirminiai 360': '360 = 2³ · 3² · 5', 'ar 97 pirminis': '97 yra pirminis' }; for (const k in E) assert.equal(ans(k), E[k], k);
  assert.deepEqual(SK.solve('deriniai iš A, B, C po 2').list.items, ['A B', 'A C', 'B C']); assert.equal(SK.solve('variacijos iš 4 po 2').list.items.length, 12);
});
