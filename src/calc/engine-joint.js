// Dvi kombinacijos toje pačioje rankoje („abi kartu“, „bent viena“) ir „negauti“. Tikslu:
// einama rangas po rango, pasirenkama, kiek kurios rūšies kortų paimama, ir sekama tik tai,
// ko reikia klausimui (rūšių kiekiai, didžiausios rangų grupės, eilė). Džokeris pakeičia bet
// kurią kortą kiekvienai kombinacijai atskirai, todėl su džokeriais „abi kartu“ neskaičiuojama.
{
const { fail, rat, binom, fmtInt, fmtSig, NB } = SK;
const SUIT_SLOT = { sirdis: 0, bugnas: 1, kryzius: 2, vynas: 3 };
const RANK_BACK = { tuzas: 1, karalius: 2, dama: 3, valetas: 4 };
const LIMIT = 2e7; // daugiausia žingsnių vienam atsakymui

const intern = () => { const ids = new Map(), all = []; return { id: x => { const k = x.join(); let i = ids.get(k); if (i === undefined) { i = all.length; ids.set(k, i); all.push(x); } return i; }, at: i => all[i], size: () => all.length }; };

// Kiekviena kombinacija – maža būsena: start, step(būsena, rangas, kiek to rango kortų), ok.
const tracker = (t, w, q) => {
  const Rn = q.R, s = intern(), memo = new Map();
  const cached = (step) => (id, r, c) => { const k = (id * 16 + r) * 64 + c; let v = memo.get(k); if (v === undefined) { v = s.id(step(s.at(id), r, c)); memo.set(k, v); } return v; };
  if (t.kind === 'pairs' || t.kind === 'same' || t.kind === 'full') {
    const sizes = t.kind === 'pairs' ? new Array(Math.min(t.k, Rn + 1)).fill(2) : t.kind === 'same' ? [t.k] : [t.a, t.b]; // mažėjančiai
    if (sizes.length > Rn) return { start: 0, step: id => id, ok: () => false };
    // didžiausios rangų grupės; džokeriai papildo, ko joms trūksta
    return { start: s.id(sizes.map(() => 0)), step: cached((top, r, c) => [...top, Math.min(c, sizes[0])].sort((a, b) => b - a).slice(0, sizes.length)), ok: id => s.at(id).reduce((sum, have, i) => sum + Math.max(0, sizes[i] - have), 0) <= w };
  }
  if (t.kind === 'straight') {
    const L = t.k; if (L > Rn) return { start: 0, step: id => id, ok: () => false };
    // [atstumai iki w+1 naujausių spragų..., ar eilė jau yra, ar yra tūzas]
    const push = (state, present) => { const gaps = state.slice(0, w + 1).map(d => Math.min(d + 1, L)); if (!present) { gaps.pop(); gaps.unshift(0); } return [...gaps, state[w + 1] || gaps[w] >= L ? 1 : 0, state[w + 2]]; };
    const start = [...Array.from({ length: w + 1 }, (_, i) => Math.min(i, L)), 0, 0];
    return {
      start: s.id(start),
      step: cached((state, r, c) => { if (r !== Rn - 1) return push(state, c > 0); const next = q.aceLow ? push(state, c > 0) : state.slice(); next[w + 2] = c > 0 ? 1 : 0; return next; }), // tūzas apdorojamas pirmas
      ok: id => push(s.at(id), s.at(id)[w + 2] === 1)[w + 1] === 1,
    };
  }
  if (t.kind === 'flush') return { start: 0, step: id => id, ok: (id, suits) => suits.some(x => x + w >= t.k) };
  if (SK.RANKS[t.what]) { const rank = Rn - RANK_BACK[t.what]; return { start: s.id([0]), step: cached((have, r, c) => r === rank ? [Math.min(c, t.k)] : have), ok: id => s.at(id)[0] >= t.k }; }
  if (t.what in SUIT_SLOT) return { start: 0, step: id => id, ok: (id, suits, slot) => suits[slot(t.what)] >= t.k };
  return fail('Šios kombinacijos kartu su kita skaičiuoti nemoku.');
};

// Kiek rankų turi A, kiek B ir kiek abi.
const jointCounts = (q, targets) => {
  if (targets.some(t => t.kind === 'sf')) fail('„Straight flush“ kartu su kita kombinacija skaičiuoti nemoku.');
  const Rn = q.R, D = q.D, J = q.J, n = q.n, natural = Rn * 4 * D;
  const named = targets.filter(t => t.kind === 'spec' && t.what in SUIT_SLOT).map(t => t.what).filter((x, i, a) => a.indexOf(x) === i);
  const flushes = targets.filter(t => t.kind === 'flush'), suited = flushes.length > 0 || named.length > 0;
  const vectors = []; // [kiek kurios rūšies, kiek kortų, keliais būdais]
  if (suited) for (let i = 0; i < (D + 1) ** 4; i++) { const v = [0, 1, 2, 3].map(j => Math.floor(i / (D + 1) ** j) % (D + 1)); vectors.push([v, v[0] + v[1] + v[2] + v[3], v.reduce((a, x) => a * binom(D, x), 1n)]); }
  else for (let c = 0; c <= 4 * D; c++) vectors.push([null, c, binom(4 * D, c)]);
  const order = [Rn - 1, ...Array.from({ length: Rn - 1 }, (_, i) => i)]; // tūzas pirmas
  let a = 0n, b = 0n, both = 0n, work = 0;
  for (let w = 0; w <= Math.min(J, n); w++) {
    const m = n - w; if (m > natural) continue;
    const [A, B] = targets.map(t => tracker(t, w, q));
    // pirmos vietos – įvardytos rūšys, kitos tarpusavyje lygiavertės, todėl rikiuojamos
    const caps = [0, 1, 2, 3].map(i => Math.max(0, ...flushes.map(t => t.k - w), ...targets.filter(t => t.kind === 'spec' && t.what === named[i]).map(t => t.k)));
    const suits = intern(), moved = new Map(), slot = what => named.indexOf(what);
    const move = (id, vi) => {
      if (!suited) return id; const k = id * vectors.length + vi; let v = moved.get(k);
      if (v === undefined) { // vektoriaus dalys, atitinkančios neįvardytas rūšis, simetriškos
        const state = suits.at(id), add = vectors[vi][0], next = state.map((x, i) => Math.min(x + add[i], caps[i]));
        v = suits.id([...next.slice(0, named.length), ...next.slice(named.length).sort((x, y) => y - x)]); moved.set(k, v);
      }
      return v;
    };
    let states = new Map([['', [0, suits.id([0, 0, 0, 0]), A.start, B.start, 1n]]]);
    for (let step = 0; step < Rn; step++) {
      const r = order[step], room = (Rn - 1 - step) * 4 * D, next = new Map();
      for (const [t, su, sa, sb, count] of states.values()) {
        for (let vi = 0; vi < vectors.length; vi++) {
          const c = vectors[vi][1], total = t + c; if (total > m || m - total > room) continue;
          if (++work > LIMIT) fail('Šis derinys per didelis, kad suskaičiuočiau tiksliai.');
          const su2 = move(su, vi), sa2 = A.step(sa, r, c), sb2 = B.step(sb, r, c), ways = count * vectors[vi][2];
          const key = `${total},${su2},${sa2},${sb2}`, old = next.get(key);
          if (old) old[4] += ways; else next.set(key, [total, su2, sa2, sb2, ways]);
        }
      }
      states = next;
    }
    const jw = binom(J, w);
    for (const [, su, sa, sb, count] of states.values()) {
      const have = suits.at(su), hasA = A.ok(sa, have, slot), hasB = B.ok(sb, have, slot), v = count * jw;
      if (hasA) a += v; if (hasB) b += v; if (hasA && hasB) both += v;
    }
  }
  return { a, b, both };
};

// Daugiau nei pusę rodom šešiais reikšminiais skaitmenimis, kad „negauti“ ir „gauti“ sudarytų 100 %.
const percent = (n, d) => 2n * n > d && (d - n) * 1000n > d ? fmtSig(rat(n * 100n, d), 6) + NB + '%' : SK.pct(n, d);
const lower = s => s[0].toLowerCase() + s.slice(1);

// Iš paprasto kortų rezultato padaro atsakymą į „negauti“, „bent viena“ ar „abi kartu“.
const opResult = (r, op) => {
  if (r.type !== 'Kortos' || !r.form) fail('„Negauti“, „bent viena“ ir „abi kartu“ moku tik su kortų kombinacijomis.');
  if (r.warn.length) fail(r.warn.join(' '));
  if (r.form.targets.some(t => t.k === 0)) fail('„0“ (nė vieno) suprantu tik atskirame klausime, pvz., „su 5 kortom 0 tūzų“, be „negauti“ ar „kartu“.');
  const q = r.form, targets = q.targets, names = targets.map(t => lower(SK.targetLabel(t))), model = SK.cardModel(q), T = model.total;
  let rows, head, value, understood, extra = [];
  if (op === 'not') {
    if (targets.length !== 1) fail(`„Negauti“ moku tik vienai kombinacijai, o čia jų ${targets.length}.`);
    const got = model.atLeast(targets[0]); value = T - got;
    head = `Negauti ${names[0]}`; understood = `negauti: ${names[0]}`;
    rows = [[head, value], [`Gauti ${names[0]}`, got]];
    extra = [`Negauti = 100 % − gauti (${SK.pct(got, T)}).`];
  } else {
    if (targets.length !== 2) fail(`„Bent viena“ ir „abi kartu“ moku tik dviem kombinacijoms, o supratau ${targets.length}: ${names.join(', ')}.`);
    if (op === 'all' && q.J) fail('Su džokeriais „abi kartu“ turi dvi prasmes: ar džokeris abiem kombinacijoms turi būti ta pati korta, ar kiekvienai gali būti vis kita. Klauskite be džokerių arba „bent vieną: …“.');
    const { a, b, both } = jointCounts(q, targets), any = a + b - both;
    if (a !== model.atLeast(targets[0]) || b !== model.atLeast(targets[1])) fail('Du skaičiavimo būdai nesutapo, todėl atsakymo nerodau.');
    value = op === 'all' ? both : any;
    head = op === 'all' ? `Abi kartu (${names[0]} ir ${names[1]})` : `Bent viena iš dviejų (${names[0]} arba ${names[1]})`;
    understood = op === 'all' ? `abi toje pačioje rankoje: ${names[0]} ir ${names[1]}` : `bent viena iš: ${names[0]} arba ${names[1]}`;
    rows = [[SK.targetLabel(targets[0]), a], [SK.targetLabel(targets[1]), b], ...(q.J ? [] : [['Abi kartu', both]]), ['Bent viena', any], ['Nė vienos', T - any]];
    if (!q.J) extra.push(`Bent viena = A + B − abi kartu: ${SK.pct(a, T)} + ${SK.pct(b, T)} − ${SK.pct(both, T)} = ${percent(any, T)} (skaičiuota prieš apvalinant).`);
    if (op === 'all') extra.push('Ta pati korta gali priklausyti abiem kombinacijoms.');
  }
  const oneIn = value === 0n ? 'Tai neįmanoma.' : value === T ? 'Pavyksta visada.' : `Vidutiniškai 1 kartą iš ${SK.oneIn(value, T)}.`;
  const notes = ['„Gauti“ kombinaciją reiškia tiek arba daugiau kortų, pvz. flush 8 įeina ir į flush 6.'];
  if (q.J) notes.push('Džokeris pakeičia bet kurią kortą, kiekvienai kombinacijai atskirai; konkrečių kortų (pvz. tūzų) skaičiuje nedalyvauja.');
  return {
    type: 'Kortos', op, title: r.title, head, answer: percent(value, T), sub: `${head}. ${oneIn}`, understood: `${SK.cardsText({ ...q, targets: [] })}; ${understood}`,
    table: { head: ['Įvykis', 'Tikimybė', '1 iš'], rows: rows.map(([label, v]) => [label, percent(v, T), SK.oneIn(v, T)]), bars: rows.map(([, v]) => Number(v * 10000n / T) / 100) },
    targets: [{ label: head, n: value, d: T }], extra, notes, warn: [], trials: 0, input: r.input,
    steps: [{ h: 'Skaičiavimas', l: [`Iš viso rankų: ${fmtInt(T)}`, ...rows.map(([label, v]) => `${label}: ${fmtInt(v)} rankų`), ...extra] }],
  };
};
Object.assign(SK, { jointCounts, opResult, percent });
}
