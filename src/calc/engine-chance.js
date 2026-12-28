// Tikimybės: kortos, kauliukai, loterija, bandymų serijos. Tikslus skaičiavimas ir atsitiktinis testas.
{
const { fail, rat, R, binom, fact, fmtInt, fmtSig, NB } = SK;
const pct = (n, d) => {
  if (n === 0n) return '0' + NB + '%'; if (n === d) return '100' + NB + '%';
  const r = rat(n * 100n, d);
  if (2n * n > d) { // arti 100 % rodom tiek skaitmenų, kad nesuapvalėtų iki 100
    const q = rat((d - n) * 100n, d), k = Math.max(3, 2 - Math.floor(Math.log10(R.num(q)))); if (k > 30) return '≈' + NB + '100' + NB + '%';
    const s = 10n ** BigInt(k); let t = fmtSig(rat((r.n * s * 2n + r.d) / (2n * r.d), s), 60); return t + NB + '%';
  }
  return fmtSig(r, 5) + NB + '%';
};
const oneIn = (n, d) => n === 0n ? 'neįmanoma' : n === d ? 'visada' : fmtSig(rat(d, n), Math.max(4, SK.digitsOf(d / n) <= 15 ? SK.digitsOf(d / n) : 5));

// ---------- kortos ----------
const DECKS = { 52: 13, 36: 9, 32: 8, 24: 6 };
const plPairs = k => `${k} ${k % 10 === 1 && k % 100 !== 11 ? 'pora' : k % 10 > 1 && (k % 100 < 10 || k % 100 > 20) ? 'poros' : 'porų'}`;
const RANKS = { tuzas: ['tūzas', 'tūzai', 'tūzų'], karalius: ['karalius', 'karaliai', 'karalių'], dama: ['dama', 'damos', 'damų'], valetas: ['valetas', 'valetai', 'valetų'] };
const SUITS = { sirdis: ['širdis', 'širdys', 'širdžių'], bugnas: ['būgnas', 'būgnai', 'būgnų'], kryzius: ['kryžius', 'kryžiai', 'kryžių'], vynas: ['vynas', 'vynai', 'vynų'] };
const plural = (k, f) => `${k} ${k % 10 === 1 && k % 100 !== 11 ? f[0] : k % 10 > 1 && (k % 100 < 10 || k % 100 > 20) ? f[1] : f[2]}`;
const targetLabel = t => t.kind === 'pairs' ? plPairs(t.k) : t.kind === 'same' ? `${t.k} vienodos` : t.kind === 'full' ? `Full house ${t.a}+${t.b}` : t.kind === 'spec' ? plural(t.k, RANKS[t.what] || SUITS[t.what]) : { straight: 'Straight', flush: 'Flush', sf: 'Straight flush' }[t.kind] + ' ' + t.k;

const partitions = (m, parts, max) => { // m = c1>=c2>=..., ne daugiau „parts“ dėmenų, kiekvienas <= max
  const out = [], cur = [];
  const go = (left, slots, top) => { if (!left) { out.push(cur.slice()); return; } if (!slots || top * slots < left) return; for (let c = Math.min(top, left); c >= 1; c--) { cur.push(c); go(left - c, slots - 1, c); cur.pop(); } };
  go(m, parts, max); return out;
};
const patternWeight = (p, slots, cap) => { // kiek būdų: kurie rangai (rūšys) × kurios kortos
  const mult = {}; p.forEach(c => mult[c] = (mult[c] || 0) + 1);
  let free = slots, w = 1n; const f = [];
  for (const c of Object.keys(mult).map(Number).sort((a, b) => b - a)) {
    const k = mult[c]; w *= binom(free, k) * binom(cap, c) ** BigInt(k);
    f.push(`C(${free}; ${k})·C(${cap}; ${c})${k > 1 ? SK.sup(k) : ''}`); free -= k;
  }
  return { w, f: f.join(' · ') || '1' };
};
const maskCosts = (Rn, aceLow) => { // [L][mask] -> kiek kortų trūksta iki L ilgio eilės
  const memo = {};
  return L => memo[L] || (memo[L] = (() => {
    const win = []; for (let s = 0; s + L <= Rn; s++) win.push(((1 << L) - 1) << s);
    if (aceLow && L >= 2 && L <= Rn) win.push(((1 << (L - 1)) - 1) | (1 << (Rn - 1)));
    const a = new Uint8Array(1 << Rn).fill(99);
    for (let m = 0; m < a.length; m++) for (const w of win) { const c = bits(w & ~m); if (c < a[m]) a[m] = c; }
    return a;
  })());
};
const bits = x => { let n = 0; while (x) { x &= x - 1; n++; } return n; };
const MC = {};
// kiek yra būdų m kortų išdalyti į ne daugiau kaip „parts“ rangų po ne daugiau kaip „max“
const countPartitions = (m, parts, max, memo = new Map()) => {
  if (!m) return 1; if (!parts || max * parts < m) return 0;
  const key = m * 4096 + parts * 64 + max; let v = memo.get(key);
  if (v === undefined) { v = 0; for (let c = Math.min(max, m); c >= 1; c--) v += countPartitions(m - c, parts - 1, c, memo); memo.set(key, v); }
  return v;
};
const cardModel = q => {
  const Rn = q.R, Sn = q.S || 4, D = q.D, J = q.J, n = q.n, N = Rn * Sn * D + J;
  if (n < 1 || n > N) fail(`Iš ${N} kortų negalima ištraukti ${n}.`);
  const total = binom(N, n), cap = Sn * D, sc = Rn * D;
  const key = Rn + '|' + q.aceLow, costs = MC[key] || (MC[key] = maskCosts(Rn, q.aceLow));
  const ws = []; for (let w = 0; w <= Math.min(J, n); w++) if (n - w <= N - J) ws.push(w);
  const jt = w => J ? `${w} džok.: ` : '', jf = w => J ? `C(${J}; ${w}) · ` : '';
  const pcache = {}, rp = m => pcache[m] || (pcache[m] = partitions(m, Rn, cap).map(p => ({ p, ...patternWeight(p, Rn, cap) })));
  const onto = (x, c) => { let s = 0n; for (let i = 0; i <= x; i++) { const v = binom(x, i) * binom((x - i) * (cap), c); s += i % 2 ? -v : v; } return s; };
  const ontoD = (x, c) => { let s = 0n; for (let i = 0; i <= x; i++) { const v = binom(x, i) * binom((x - i) * D, c); s += i % 2 ? -v : v; } return s; };
  const groups = (sizes, rows) => { // kiek rankų turi grupes sizes (mažėjančiai) skirtingais rangais
    if (sizes.length > Rn) return 0n; let s = 0n;
    if (ws.reduce((sum, w) => sum + countPartitions(n - w, Rn, cap), 0) > 1e6) fail('Tiek kortų, kaladžių ir džokerių vienu metu nesuskaičiuoju: variantų per daug. Sumažinkite kortų ar džokerių skaičių.');
    for (const w of ws) for (const { p, w: wt, f } of rp(n - w)) {
      let cost = 0; for (let i = 0; i < sizes.length && cost <= w; i++) cost += Math.max(0, sizes[i] - (p[i] || 0));
      if (cost <= w) { const v = wt * binom(J, w); s += v; rows && rows.push([jt(w) + (p.join('-') || 'nėra kitų'), jf(w) + f, v]); }
    } return s;
  };
  const straight = (L, rows) => {
    if (L > Rn) return 0n; const c = costs(L); let s = 0n;
    for (const w of ws) { const T = new Array(Rn + 1).fill(0); for (let m = 0; m < c.length; m++) if (c[m] <= w) T[bits(m)]++;
      T.forEach((t, x) => { if (!t) return; const h = onto(x, n - w), v = BigInt(t) * h * binom(J, w); if (!v) return; s += v; rows && rows.push([`${jt(w)}${x} skirt. rangai`, `${jf(w)}${fmtInt(t)} rangų rinkin. × ${fmtInt(h)}`, v]); }); }
    return s;
  };
  const flush = (L, rows) => {
    let s = 0n; for (const w of ws) for (const p of partitions(n - w, Sn, sc)) if ((p[0] || 0) + w >= L) { const { w: wt, f } = patternWeight(p, Sn, sc), v = wt * binom(J, w); s += v; rows && rows.push([jt(w) + (p.join('-') || 'nėra kitų'), jf(w) + f, v]); }
    return s;
  };
  const sf = (L, rows) => {
    if (L > Rn) return 0n; const c = costs(L); let bad = 0n;
    for (const w of ws) {
      const T = new Array(Rn + 1).fill(0); for (let m = 0; m < c.length; m++) if (c[m] > w) T[bits(m)]++;
      const lim = Math.min(sc, n - w), g = []; for (let k = 0; k <= lim; k++) { let v = 0n; for (let x = 0; x <= Math.min(Rn, k); x++) if (T[x]) v += BigInt(T[x]) * (D === 1 ? (x === k ? 1n : 0n) : ontoD(x, k)); g.push(v); }
      let P = [1n]; for (let i = 0; i < Sn; i++) { const Q = new Array(Math.min(P.length + g.length - 1, n - w + 1)).fill(0n); P.forEach((a, i) => g.forEach((b, j) => { if (i + j < Q.length) Q[i + j] += a * b; })); P = Q; }
      const v = (P[n - w] || 0n) * binom(J, w); bad += v;
      rows && rows.push([`${jt(w)}be straight flush ${L}`, `${jf(w)}[x${SK.sup(n - w)}] (${g.map((a, k) => a ? fmtInt(a) + (k ? 'x' + (k > 1 ? SK.sup(k) : '') : '') : '').filter(Boolean).join(' + ')})${SK.sup(Sn)}`, v]);
    }
    rows && rows.push(['Visos rankos minus „be“', `${fmtInt(total)} − ${fmtInt(bad)}`, total - bad]); return total - bad;
  };
  const spec = (K, k, rows) => { let s = 0n; for (let j = k; j <= Math.min(K, n); j++) { const v = binom(K, j) * binom(N - K, n - j); if (!v) continue; s += v; rows && rows.push([`tiksliai ${j}`, `C(${K}; ${j}) · C(${N - K}; ${n - j})`, v]); } return s; };
  const atLeast = (t, rows, d = 0) => {
    const k = t.k + d;
    if (t.kind === 'pairs') return k > Rn ? 0n : groups(new Array(k).fill(2), rows); if (t.kind === 'same') return groups([k], rows);
    if (t.kind === 'full') return groups([t.a, t.b], rows); if (t.kind === 'straight') return straight(k, rows);
    if (t.kind === 'flush') return flush(k, rows); if (t.kind === 'sf') return sf(k, rows);
    return spec(RANKS[t.what] ? cap : sc, k, rows);
  };
  return { N, total, atLeast };
};
const METHOD = {
  pairs: 'Išvardijami visi būdai, kaip kortos pasiskirsto pagal rangus (2-2-1 reiškia: dviejų rangų po 2 kortas, vieno – 1), ir sudedami tie, kur užtenka porų.',
  same: 'Išvardijami visi kortų pasiskirstymai pagal rangus ir sudedami tie, kur kurio nors rango užtenka.',
  full: 'Išvardijami visi kortų pasiskirstymai pagal rangus ir sudedami tie, kur yra abi reikiamos grupės.',
  straight: 'Suskaičiuojama, kiek skirtingų rangų rinkinių turi pakankamai ilgą eilę, ir kiek būdų surinkti kortas kiekvienam rinkiniui.',
  flush: 'Išvardijami visi kortų pasiskirstymai pagal 4 rūšis ir sudedami tie, kur vienos rūšies užtenka.',
  sf: 'Skaičiuojama atvirkščiai: kiek rankų neturi tokios vienos rūšies eilės. Vienos rūšies variantai surašomi į daugianarį ir pakeliami rūšių skaičiumi; likusios rankos eilę turi.',
  spec: 'Sudedama, kiek rankų turi tiksliai tiek, vienu daugiau ir t. t. reikiamų kortų.',
};
const cardsResult = q => {
  const m = cardModel(q), T = m.total, rows = [], steps = [{ h: 'Kiek iš viso rankų', l: [`C(${m.N}; ${q.n}) = ${fmtInt(T)}`] }], targets = [];
  for (const t of q.targets) {
    const det = [], ge = m.atLeast(t, det), eq = t.kind === 'full' ? null : ge - m.atLeast(t, null, 1), label = targetLabel(t);
    rows.push({ label, ge, eq, order: ge });
    targets.push({ label: 'Bent ' + label, n: ge, d: T, t, eq: false }); if (eq !== null) targets.push({ label: 'Tiksliai ' + label, n: eq, d: T, t, eq: true });
    steps.push({ h: label, l: [METHOD[t.kind]], rows: det.map(([a, b, v]) => [a, b, fmtInt(v)]), end: `Iš viso ${fmtInt(ge)} iš ${fmtInt(T)} = ${pct(ge, T)}${ge && ge !== T ? `, t. y. 1 iš ${oneIn(ge, T)}` : ''}` });
  }
  rows.sort((a, b) => a.order < b.order ? -1 : a.order > b.order ? 1 : 0);
  const poss = rows.filter(r => r.ge > 0n), notes = [];
  const has = k => q.targets.some(t => t.kind === k);
  notes.push('„Bent“ reiškia tiek arba daugiau, pvz. flush 8 įeina ir į flush 6. „Tiksliai“ – geriausia tos rūšies kombinacija yra būtent tokia.');
  if (has('pairs')) notes.push('Trys ar keturios vienodos kortos laikomos viena pora, o full house – dviem poromis, todėl „tiksliai“ čia skiriasi nuo pokerio lentelių.');
  if (has('full')) { const f = q.targets.find(t => t.kind === 'full'); notes.push(`Full house ${f.a}+${f.b}: vieno rango bent ${f.a} kortos ir kito rango bent ${f.b}.`); }
  if (has('straight') || has('sf')) notes.push(q.aceLow ? 'Tūzas eilėje gali būti ir žemiausias, ir aukščiausias.' : 'Tūzas eilėje tik aukščiausias.');
  if (q.J) notes.push('Džokeris pakeičia bet kurią kortą' + (has('spec') ? ', bet konkrečių kortų (pvz. tūzų) skaičiuje nedalyvauja.' : '.'));
  if (q.D > 1 && has('flush')) notes.push('Kelios kaladės: dvi vienodos kortos (pvz. du pikų tūzai) į flush skaičiuojamos abi.');
  const best = poss[0];
  return {
    type: 'Kortos', title: `${q.n} kort. iš ${m.N}`,
    answer: !best ? 'Tokių kombinacijų surinkti neįmanoma.' : rows.length === 1 ? pct(best.ge, T) : `Stipriausia (rečiausia): ${best.label}`,
    sub: best ? (best.ge === T ? 'Pavyksta visada.' : `${rows.length === 1 ? best.label + ': v' : pct(best.ge, T) + ', v'}idutiniškai 1 kartą iš ${oneIn(best.ge, T)}`) : '',
    table: { head: ['Kombinacija', 'Bent', '1 iš', 'Tiksliai tiek'], rows: rows.map(r => [r.label, pct(r.ge, T), oneIn(r.ge, T), r.eq === null ? '–' : pct(r.eq, T)]), bars: rows.map(r => R.num(rat(r.ge * 100n, T))) },
    steps, notes, targets, sim: { kind: 'cards', q }, form: q,
  };
};
const cardsText = q => { // kanoninė užduoties forma, kurią tas pats skaitytuvas supranta
  const p = [`${q.n} kortų iš ${q.R * 4} kortų kaladės`]; if (q.D > 1) p.push(`${q.D} kaladės`); if (q.J) p.push(`${q.J} džokeriai`);
  if (q.aceLow !== (q.R === 13)) p.push(q.aceLow ? 'tūzas ir žemas' : 'tūzas tik aukštas');
  const by = k => q.targets.filter(t => t.kind === k), ks = k => by(k).map(t => t.k).join(' ');
  if (ks('pairs')) p.push(`${ks('pairs')} poros`); if (ks('same')) p.push(`${ks('same')} vienodos`);
  if (by('full').length) p.push('full house ' + by('full').map(t => `${t.a}+${t.b}`).join(' '));
  if (ks('straight')) p.push('straight ' + ks('straight')); if (ks('flush')) p.push('flush ' + ks('flush')); if (ks('sf')) p.push('straight flush ' + ks('sf'));
  for (const w in { ...RANKS, ...SUITS }) { const l = by('spec').filter(t => t.what === w); if (l.length) p.push(l.map(t => t.k).join(' ') + ' ' + (RANKS[w] || SUITS[w])[1]); }
  return p.join('; ');
};

// ---------- kitos tikimybės ----------
const chance = (o, list, T) => { // list: {label, n}
  const single = list.length === 1;
  return { ...o, answer: single ? pct(list[0].n, T) : o.answer, sub: single ? (list[0].n === 0n ? 'Tai neįmanoma.' : list[0].n === T ? 'Tai pavyksta visada.' : `${list[0].label}: vidutiniškai 1 kartą iš ${oneIn(list[0].n, T)}`) : o.sub,
    table: { head: [o.col || 'Įvykis', 'Tikimybė', '1 iš', 'Palankių variantų'], rows: list.map(x => [x.label, pct(x.n, T), oneIn(x.n, T), fmtInt(x.n).length > 40 ? SK.short(fmtInt(x.n)) : fmtInt(x.n)]), bars: list.map(x => R.num(rat(x.n * 100n, T))) },
    targets: list.map(x => ({ label: x.label, n: x.n, d: T })) };
};
// „5 herbai“ be „bent“ ar „tiksliai“: atsakyta „bent“, tad parodoma ir kita reikšmė
const alsoExactly = (r, q, n, T) => q.assumed ? { ...r, extra: [...(r.extra || []), `Skaičiavau „bent ${q.k}“. Jei klausėte „tiksliai ${q.k}“: ${pct(n, T)}.`] } : r;
const CMP = { ge: ['bent', (a, b) => a >= b], le: ['ne daugiau kaip', (a, b) => a <= b], eq: ['tiksliai', (a, b) => a === b] };
const diceResult = q => { // {n, s, mode: sum|face|same|dist, cmp, k, face}
  const { n, s } = q; if (n < 1 || n > 100 || s < 2 || s > 100) fail('Kauliukų gali būti 1–100, sienelių 2–100.');
  const T = BigInt(s) ** BigInt(n), steps = [{ h: 'Iš viso variantų', l: [`${s}${SK.sup(n)} = ${fmtInt(T)}`] }], o = { type: 'Kauliukai', title: `${n} kaul. po ${s} sieneles`, steps, notes: [] };
  if (q.mode === 'sum' || q.mode === 'dist') {
    let P = [1n]; for (let i = 0; i < n; i++) { const Q = new Array(P.length + s).fill(0n); let w = 0n; for (let j = 0; j < Q.length; j++) { if (j - 1 >= 0 && j - 1 < P.length) w += P[j - 1]; if (j - 1 - s >= 0) w -= P[j - 1 - s] || 0n; Q[j] = w; } P = Q; }
    const at = x => P[x] || 0n;
    if (q.mode === 'dist') {
      const l = []; for (let x = n; x <= n * s; x++) l.push({ label: `Suma ${x}`, n: at(x) });
      steps.push({ h: 'Sumos', l: ['Kauliukai pridedami po vieną: kiekvienai sumai sudedami visi būdai ją gauti.'] });
      const mean = rat(BigInt(n * (s + 1)), 2n); return { ...chance({ ...o, col: 'Suma', answer: `Vidutinė suma ${SK.fmtR(mean)}`, sub: 'Visų sumų tikimybės – lentelėje' }, l, T), sim: { kind: 'dice', q } };
    }
    const f = CMP[q.cmp][1], rows = []; let c = 0n; for (let x = n; x <= n * s; x++) if (f(x, q.k)) { c += at(x); rows.push([`suma ${x}`, '', fmtInt(at(x))]); }
    steps.push({ h: 'Palankūs variantai', l: ['Kiekvienai tinkamai sumai suskaičiuota, keliais būdais ji iškrenta.'], rows, end: `Iš viso ${fmtInt(c)} iš ${fmtInt(T)} = ${pct(c, T)}` });
    return { ...chance(o, [{ label: `Suma ${CMP[q.cmp][0]} ${q.k}`, n: c }], T), sim: { kind: 'dice', q } };
  }
  if (q.mode === 'face') {
    if (q.face > s || q.face < 1) fail(`Kauliukas su ${s} sienelėm neturi akučių skaičiaus ${q.face}.`);
    const rows = []; let c = 0n; for (let j = 0; j <= n; j++) if (CMP[q.cmp][1](j, q.k)) { const v = binom(n, j) * BigInt(s - 1) ** BigInt(n - j); c += v; rows.push([`tiksliai ${j}`, `C(${n}; ${j}) · ${s - 1}${SK.sup(n - j)}`, fmtInt(v)]); }
    steps.push({ h: 'Palankūs variantai', l: [], rows, end: `Iš viso ${fmtInt(c)} iš ${fmtInt(T)} = ${pct(c, T)}` });
    return { ...alsoExactly(chance(o, [{ label: `Skaičius ${q.face} iškrenta ${CMP[q.cmp][0]} ${q.k} k.`, n: c }], T), q, q.k <= n ? binom(n, q.k) * BigInt(s - 1) ** BigInt(n - q.k) : 0n, T), sim: { kind: 'dice', q } };
  }
  const below = k => { let P = [1n]; for (let i = 0; i < s; i++) { const Q = new Array(n + 1).fill(0n); P.forEach((a, x) => { for (let j = 0; j < k && x + j <= n; j++) Q[x + j] += a * binom(n - x, j); }); P = Q; } return P[n] || 0n; };
  const bad = below(q.k), c = q.cmp === 'eq' ? below(q.k + 1) - bad : T - bad;
  steps.push({ h: 'Palankūs variantai', l: [`Variantų, kur nė vienas skaičius nepasikartoja ${q.k} kartų: ${fmtInt(bad)}`, `Palankių: ${fmtInt(c)}`] });
  return { ...alsoExactly(chance(o, [{ label: `${CMP[q.cmp === 'eq' ? 'eq' : 'ge'][0]} ${q.k} vienodi`, n: c }], T), q, below(q.k + 1) - bad, T), sim: { kind: 'dice', q: { ...q, cmp: q.cmp === 'eq' ? 'eq' : 'ge' } } };
};
const lottoResult = q => { // {n, k, n2, k2}
  const { n, k, n2 = 0, k2 = 0 } = q; if (k > n || k < 1 || k2 > n2 || n > 1000 || n2 > 1000 || k > 40 || k2 > 40) fail('Tokios loterijos nesuprantu: turi būti „kiek iš kiek“, pvz. 6 iš 48.');
  const T = binom(n, k) * (n2 ? binom(n2, k2) : 1n), l = [], rows = [];
  for (let a = k; a >= 0; a--) for (let b = k2; b >= 0; b--) {
    const v = binom(k, a) * binom(n - k, k - a) * (n2 ? binom(k2, b) * binom(n2 - k2, k2 - b) : 1n); if (!v) continue;
    const label = `Atspėta ${a}${n2 ? ` + ${b}` : ''}`; l.push({ label, n: v, key: a * 64 + b }); rows.push([label, `C(${k}; ${a})·C(${n - k}; ${k - a})${n2 ? `·C(${k2}; ${b})·C(${n2 - k2}; ${k2 - b})` : ''}`, fmtInt(v)]);
  }
  return { ...chance({ type: 'Loterija', title: `${k} iš ${n}${n2 ? ` + ${k2} iš ${n2}` : ''}`, col: 'Rezultatas', answer: `Pilnas laimėjimas: 1 iš ${fmtInt(T)}`, sub: `Tikimybė vienu bilietu ${pct(1n, T)}`, notes: ['Laikoma, kad žaidėjas pažymi tiek pat skaičių, kiek ištraukiama.'], steps: [{ h: 'Iš viso variantų', l: [`C(${n}; ${k})${n2 ? ` · C(${n2}; ${k2})` : ''} = ${fmtInt(T)}`] }, { h: 'Kiekvienas rezultatas', l: [], rows }] }, l, T), sim: { kind: 'lotto', q, keys: l.map(x => x.key) } };
};
const trialsResult = q => { // {n, p: trupmena, cmp, k, what}
  const { n, p, k } = q; if (n < 1 || n > 5000) fail('Bandymų gali būti nuo 1 iki 5000.'); if (p.n < 0n || p.n > p.d) fail('Tikimybė turi būti nuo 0 iki 1 (arba nuo 0 % iki 100 %).');
  const T = p.d ** BigInt(n), a = p.n, b = p.d - p.n, rows = []; let c = 0n;
  for (let j = 0; j <= n; j++) if (CMP[q.cmp][1](j, k)) { const v = binom(n, j) * a ** BigInt(j) * b ** BigInt(n - j); c += v; if (rows.length < 200) rows.push([`tiksliai ${j}`, `C(${n}; ${j}) · ${SK.fmtR(p)}^${j} · ${SK.fmtR(rat(b, p.d))}^${n - j}`, pct(v, T)]); }
  const r = chance({ type: q.what === 'herbai' ? 'Monetos' : 'Bandymai', title: `${n} band., sėkmės tikimybė ${pct(p.n, p.d)}`, notes: ['Bandymai nepriklauso vienas nuo kito.'], steps: [{ h: 'Bernulio formulė', l: ['P(tiksliai j) = C(n; j) · p^j · (1 − p)^(n − j)'], rows, end: `Suma: ${pct(c, T)}` }] }, [{ label: `${CMP[q.cmp][0]} ${k} ${q.what || 'sėkm.'}`, n: c }], T);
  if (SK.digitsOf(T) > 40) { r.table.head = r.table.head.slice(0, 3); r.table.rows = r.table.rows.map(x => x.slice(0, 3)); }
  const same = k <= n ? binom(n, k) * a ** BigInt(k) * b ** BigInt(n - k) : 0n;
  return { ...alsoExactly(r, q, same, T), frac: p, sim: { kind: 'trials', q: { n, k, cmp: q.cmp, p: R.num(p) } } };
};

// ---------- atsitiktinis testas ----------
const makeRng = seed => { // xoshiro128**
  let [a, b, c, d] = seed; if (!(a | b | c | d)) a = 1;
  const f = () => { const t = b << 9; let r = Math.imul(b, 5); r = Math.imul((r << 7) | (r >>> 25), 9) >>> 0; c ^= a; d ^= b; b ^= c; a ^= d; c ^= t; d = (d << 11) | (d >>> 21); return r; };
  for (let i = 0; i < 50; i++) f(); return f;
};
const makeSim = (sim, seed) => { // grąžina { run(k), counts() } – skaičiuoja kiekvieną ranką tiesiogiai, be tikslių formulių
  const rnd = makeRng(seed), F = 1 / 4294967296, q = sim.q;
  if (sim.kind === 'cards') {
    const Rn = q.R, Sn = q.S || 4, M = Rn * Sn * q.D, N = M + q.J, n = q.n, deck = new Uint16Array(N).map((_, i) => i), cr = new Uint8Array(N), cs = new Uint8Array(N);
    for (let i = 0; i < M; i++) { cr[i] = i % Rn; cs[i] = Math.floor(i / Rn) % Sn; }
    const W = Math.min(q.J, n), run = new Uint8Array((W + 1) << Rn); // ilgiausia eilė su w džokerių
    for (let w = 0; w <= W; w++) for (let m = 0; m < 1 << Rn; m++) {
      let best = 0; const seq = []; if (q.aceLow) seq.push(m >> (Rn - 1) & 1); for (let r = 0; r < Rn; r++) seq.push(m >> r & 1);
      for (let s = 0; s < seq.length; s++) { let miss = 0; for (let e = s; e < seq.length && e - s < Rn; e++) { if (!seq[e] && ++miss > w) break; if (e - s + 1 > best) best = e - s + 1; } }
      run[(w << Rn) + m] = best;
    }
    const need = k => q.targets.some(t => t.kind === k), dG = need('pairs') || need('same') || need('full'), dM = need('straight') || need('sf'), dS = need('flush');
    const H = { pairs: new Float64Array(64), same: new Float64Array(256), straight: new Float64Array(64), flush: new Float64Array(256), sf: new Float64Array(64) };
    const fulls = q.targets.filter(t => t.kind === 'full'), fc = new Float64Array(fulls.length), specs = q.targets.filter(t => t.kind === 'spec');
    const RI = { tuzas: 1, karalius: 2, dama: 3, valetas: 4 }, SI = { sirdis: 0, bugnas: 1, kryzius: 2, vynas: 3 };
    const sp = specs.map(t => ({ rank: RI[t.what] ? Rn - RI[t.what] : -1, suit: SI[t.what], h: new Float64Array(n + 1) }));
    const cnt = new Uint8Array(Rn), sc = new Uint8Array(Sn), sm = new Uint16Array(Sn); let trials = 0;
    return {
      run(k) {
        for (let z = 0; z < k; z++) {
          cnt.fill(0); sc.fill(0); sm.fill(0); let w = 0;
          for (let i = 0; i < n; i++) { const j = i + Math.floor(rnd() * F * (N - i)), c = deck[j]; deck[j] = deck[i]; deck[i] = c; if (c >= M) w++; else { const r = cr[c], s = cs[c]; cnt[r]++; sc[s]++; sm[s] |= 1 << r; } }
          if (dG) {
            let p = 0, o = 0, c1 = 0, c2 = 0; for (let r = 0; r < Rn; r++) { const c = cnt[r]; if (c > 1) p++; else if (c === 1) o++; if (c > c1) { c2 = c1; c1 = c; } else if (c > c2) c2 = c; }
            H.same[c1 + w]++; if (w) { const u = w < o ? w : o; p += u + ((w - u) >> 1); if (p > Rn) p = Rn; } H.pairs[p]++;
            for (let f = 0; f < fulls.length; f++) { const a = fulls[f].a - c1, b = fulls[f].b - c2; if ((a > 0 ? a : 0) + (b > 0 ? b : 0) <= w) fc[f]++; }
          }
          if (dM) { let u = 0, b = 0; const o = w << Rn; for (let s = 0; s < Sn; s++) { u |= sm[s]; const v = run[o + sm[s]]; if (v > b) b = v; } H.sf[b]++; H.straight[run[o + u]]++; }
          if (dS) { let b = 0; for (let s = 0; s < Sn; s++) if (sc[s] > b) b = sc[s]; H.flush[b + w]++; }
          for (const s of sp) s.h[s.rank >= 0 ? cnt[s.rank] : sc[s.suit]]++;
        } trials += k;
      },
      counts() { const out = [], sum = (h, k) => { let s = 0; for (let i = k; i < h.length; i++) s += h[i]; return s; }; for (const t of q.targets) { if (t.kind === 'full') out.push(fc[fulls.indexOf(t)]); else { const h = t.kind === 'spec' ? sp[specs.indexOf(t)].h : H[t.kind]; out.push(sum(h, t.k), h[t.k] || 0); } } return out; },
    };
  }
  if (sim.kind === 'dice') {
    const { n, s, mode } = q, h = new Float64Array(n * s + 2), c = new Uint8Array(s + 1), ok = q.cmp && CMP[q.cmp][1];
    return { run(k) { for (let z = 0; z < k; z++) { let v = 0; if (mode === 'same') { c.fill(0); for (let i = 0; i < n; i++) { const x = ++c[Math.floor(rnd() * F * s)]; if (x > v) v = x; } } else if (mode === 'face') { for (let i = 0; i < n; i++) if (Math.floor(rnd() * F * s) + 1 === q.face) v++; } else for (let i = 0; i < n; i++) v += Math.floor(rnd() * F * s) + 1; h[v]++; } },
      counts() { if (mode === 'dist') return [...h.slice(n, n * s + 1)]; let t = 0; h.forEach((x, v) => { if (ok(v, q.k)) t += x; }); return [t]; } };
  }
  if (sim.kind === 'lotto') {
    const { n, k, n2 = 0, k2 = 0 } = q, A = new Uint16Array(n).map((_, i) => i), B = new Uint16Array(n2).map((_, i) => i), h = new Float64Array(64 * 64);
    const draw = (D, m) => { let c = 0; for (let i = 0; i < m; i++) { const j = i + Math.floor(rnd() * F * (D.length - i)), x = D[j]; D[j] = D[i]; D[i] = x; if (x < m) c++; } return c; };
    return { run(t) { for (let z = 0; z < t; z++) h[draw(A, k) * 64 + draw(B, k2)]++; }, counts: () => sim.keys.map(i => h[i]) };
  }
  const { n, k, p } = q, ok = CMP[q.cmp][1]; let c = 0;
  return { run(t) { for (let z = 0; z < t; z++) { let v = 0; for (let i = 0; i < n; i++) if (rnd() * F < p) v++; if (ok(v, k)) c++; } }, counts: () => [c] };
};
const erfc = x => { const t = 1 / (1 + .5 * x); return t * Math.exp(-x * x - 1.26551223 + t * (1.00002368 + t * (.37409196 + t * (.09678418 + t * (-.18628806 + t * (.27886807 + t * (-1.13520398 + t * (1.48851587 + t * (-.82215223 + t * .17087277))))))))); };
const poisTail = (c, m) => { let t = Math.exp(-m), lo = 0; for (let i = 0; i < c; i++) { lo += t; t *= m / (i + 1); } return Math.min(1, 2 * Math.min(lo + t, 1 - lo)); }; // t = P(X=c)
const judge = (targets, counts, T) => { // palygina testą su tiksliu atsakymu
  const rows = targets.map((t, i) => {
    const p = R.num(rat(t.n, t.d)), c = counts[i], m = p * T, sd = Math.sqrt(m * (1 - p)), r = T - m; let pv;
    if (t.n === 0n || t.n === t.d) pv = c === (t.n === 0n ? 0 : T) ? 1 : 0; else if (m < 50) pv = poisTail(c, m); else if (r < 50) pv = poisTail(T - c, r); else pv = erfc(Math.abs(c - m) / sd / Math.SQRT2);
    const rare = t.n > 0n && t.n < t.d && Math.min(m, r) < 5;
    return { label: t.label, exact: pct(t.n, t.d), test: pct(BigInt(c), BigInt(T)), count: c, expected: m, margin: 196 * sd / T, diff: (c / T - p) * 100, verdict: pv < 1e-4 ? 'bad' : rare ? 'rare' : 'ok' };
  });
  return { rows, trials: T, bad: rows.filter(r => r.verdict === 'bad').length, rare: rows.filter(r => r.verdict === 'rare').length };
};
Object.assign(SK, { pct, oneIn, cardModel, cardsResult, cardsText, targetLabel, diceResult, lottoResult, trialsResult, makeSim, judge, RANKS, SUITS, DECKS });
}
