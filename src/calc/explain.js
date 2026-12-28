// „Kaip skaičiavau“: the calculation behind an answer, in plain Lithuanian with
// the real formulas and intermediate numbers. Every part is added up and compared
// with the engine's own count before it is shown; what does not fit in a few
// lines, or has no short formula, is said to be so and never made up.
//
// The lines that carry numbers all read „- label: expression = value“, with
// C(n; k), ·, ^, +, − and R(m; r), so that they can be recomputed from the text.

const MAX_TERMS = 12; // rows shown for one combination
const MAX_CHARS = 2400; // of one combination
// Why steps are left out: the reason given has to be the true one.
const MANY = "per daug dėmenų";
const LONG = "skaičiai per ilgi";
const MAX_PATTERNS = 400;
const MAX_TARGETS = 3;
const BACK = { tuzas: 1, karalius: 2, dama: 3, valetas: 4 };

const HEADING = "**Kaip skaičiavau**";
const CALCULATOR_PAGE = "Visus dėmenis rodo skaičiuotuvo puslapis, dalyje „Visi skaičiavimai“.";

function tools(SK) {
  const num = (value) => SK.fmtInt(value);
  const C = (n, k) => SK.binom(n, k);
  const sum = (values) => values.reduce((total, value) => total + value, 0n);
  // r cards from `groups` groups of `size` cards, at most `most` from each.
  const spread = (size, most, groups, r) => {
    let row = [1n];
    for (let group = 0; group < groups; group++) {
      const next = new Array(Math.min(row.length + most, r + 1)).fill(0n);
      row.forEach((ways, used) => {
        for (let c = 0; c <= most && used + c < next.length; c++) next[used + c] += ways * C(size, c);
      });
      row = next;
    }
    return row[r] ?? 0n;
  };
  const polynomial = (size, most) => Array.from({ length: most + 1 }, (_, c) => (c === 0 ? "1" : `${num(C(size, c))}x${c > 1 ? `^${c}` : ""}`)).join(" + ");
  const line = (label, ...parts) => `- ${label}: ${parts.join(" = ")}`;
  return { num, C, sum, spread, polynomial, line };
}

// ---------- cards ----------

// Each of these returns { legend, rows: [{ label, parts, value }], factor, complement }
// for one number of jokers in the hand, or null when it cannot be shown.

function flushTerms(t, q, length, w) {
  const { num, C, spread, polynomial } = t;
  const hand = q.n - w;
  const suit = q.R * q.D;
  const deck = 4 * suit;
  const need = length - w;
  if (hand > deck) return { rows: [] };
  if (need <= 0) return { legend: "Džokerių užtenka visai eilutei, todėl tinka bet kurios kitos kortos.", rows: [{ label: "visos", parts: [`C(${deck}; ${hand})`], value: C(deck, hand) }] };
  if (2 * need > hand) {
    const rows = [];
    for (let k = need; k <= Math.min(suit, hand); k++) {
      const value = C(suit, k) * C(deck - suit, hand - k);
      rows.push({ label: `k = ${k}`, parts: [`C(${suit}; ${k}) · C(${deck - suit}; ${hand - k})`, `${num(C(suit, k))} · ${num(C(deck - suit, hand - k))}`, num(value)], value });
    }
    const top = Math.min(suit, hand);
    const formula = `4 · suma per k nuo ${need} iki ${top} iš C(${suit}; k) · C(${deck - suit}; ${hand} − k)`;
    return { legend: `Dvi rūšys po bent ${need} į ${hand} kortų netelpa, todėl skaičiuoju vieną rūšį ir dauginu iš 4: ${formula}. k – tos rūšies kortų skaičius.`, rows, factor: 4n };
  }
  const bad = spread(suit, need - 1, 4, hand);
  return {
    legend: `Skaičiuoju atvirkščiai: atimu rankas, kuriose kiekvienos rūšies mažiau nei ${need}. R(4; ${hand}) – jų skaičius: daugianario (${polynomial(suit, need - 1)})^4 koeficientas prie x^${hand}.`,
    rows: [{ label: "Netinka", parts: [`R(4; ${hand})`, num(bad)], value: bad }],
    complement: C(deck, hand),
    complementText: `C(${deck}; ${hand})`,
  };
}

// Pairs, same rank and full house: hands are told apart by how many cards each
// of the "big" ranks has; the other ranks have fewer than that.
function groupTerms(t, q, sizes, w) {
  const { num, C, spread, polynomial } = t;
  const Rn = q.R;
  const hand = q.n - w;
  const cap = 4 * q.D;
  if (sizes.length > Rn || hand > Rn * cap) return { rows: [] };
  const least = Math.max(1, sizes.at(-1) - w);
  const patterns = [];
  const walk = (parts, left, top) => {
    if (patterns.length > MAX_PATTERNS) return;
    patterns.push(parts);
    if (parts.length >= Rn) return;
    for (let c = Math.min(top, left); c >= least; c--) walk([...parts, c], left - c, c);
  };
  walk([], hand, cap);
  if (patterns.length > MAX_PATTERNS) return null;

  const direct = [];
  const other = [];
  for (const parts of patterns) {
    const rest = hand - parts.reduce((a, b) => a + b, 0);
    const restWays = spread(cap, least - 1, Rn - parts.length, rest);
    if (!restWays) continue;
    const counts = new Map();
    for (const c of parts) counts.set(c, (counts.get(c) ?? 0) + 1);
    let free = Rn;
    let coefficient = 1n;
    const factors = [];
    for (const [c, k] of counts) {
      coefficient *= C(free, k) * C(cap, c) ** BigInt(k);
      factors.push(`C(${free}; ${k}) · C(${cap}; ${c})${k > 1 ? `^${k}` : ""}`);
      free -= k;
    }
    const value = coefficient * restWays;
    const withRest = least > 1 && rest > 0;
    if (withRest) factors.push(`R(${Rn - parts.length}; ${rest})`);
    const row = {
      label: parts.length ? parts.join("-") : "nė vieno",
      parts: [factors.join(" · ") || "1", ...(withRest ? [`${num(coefficient)} · ${num(restWays)}`] : []), num(value)],
      value,
    };
    const missing = sizes.reduce((total, size, i) => total + Math.max(0, size - (parts[i] ?? 0)), 0);
    (missing <= w ? direct : other).push(row);
  }

  const backwards = direct.length > MAX_TERMS;
  if (backwards && other.length > MAX_TERMS) return null;
  const others = least > 1 ? ` Kiti rangai turi po ne daugiau kaip ${least - 1}; R(m; r) – būdų paimti r kortų iš m tokių rangų: daugianario (${polynomial(cap, least - 1)})^m koeficientas prie x^r.` : " Kitų rangų kortų rankoje nėra.";
  const legend = `${backwards ? "Trumpiau skaičiuoti atvirkščiai – atimti netinkančias rankas. " : ""}Eilutė, pvz., „4-3“ reiškia: vienas rangas turi 4 kortas, kitas – 3.${others}`;
  if (!backwards) return { legend, rows: direct };
  return { legend, rows: other, complement: C(Rn * cap, hand), complementText: `C(${Rn * cap}; ${hand})` };
}

const hasRun = (mask, length, Rn, aceLow) => {
  const windows = [];
  for (let s = 0; s + length <= Rn; s++) windows.push(((1 << length) - 1) << s);
  if (aceLow && length >= 2) windows.push(((1 << (length - 1)) - 1) | (1 << (Rn - 1)));
  return (missing) => windows.some((window) => {
    let gaps = window & ~mask;
    let count = 0;
    for (; gaps; gaps &= gaps - 1) count++;
    return count <= missing;
  });
};

// How many sets of k ranks hold a run of the length, with `missing` cards filled in.
function rankSets(q, length, missing) {
  const counts = new Array(q.R + 1).fill(0);
  for (let mask = 0; mask < 1 << q.R; mask++) {
    if (!hasRun(mask, length, q.R, q.aceLow)(missing)) continue;
    let size = 0;
    for (let rest = mask; rest; rest &= rest - 1) size++;
    counts[size] += 1;
  }
  return counts;
}

function straightTerms(t, q, length, w) {
  const { num, C } = t;
  const hand = q.n - w;
  const each = 4 * q.D;
  if (length > q.R) return { rows: [] };
  const sets = rankSets(q, length, w);
  const rows = [];
  for (let x = 0; x <= q.R; x++) {
    if (!sets[x]) continue;
    const terms = [];
    let ways = 0n;
    for (let i = 0; i <= x && each * (x - i) >= hand; i++) {
      const term = C(x, i) * C(each * (x - i), hand);
      ways += i % 2 ? -term : term;
      terms.push(`${i ? (i % 2 ? " − " : " + ") : ""}C(${x}; ${i}) · C(${each * (x - i)}; ${hand})`);
    }
    if (!ways) continue;
    const value = BigInt(sets[x]) * ways;
    rows.push({ label: `x = ${x}`, parts: [`${num(BigInt(sets[x]))} · (${terms.join("")})`, `${num(BigInt(sets[x]))} · ${num(ways)}`, num(value)], value });
  }
  const legend = `x – kiek skirtingų rangų rankoje. Eilutėje: kiek x rangų rinkinių turi ${length} iš eilės (perrinkti visi ${num(1n << BigInt(q.R))} rinkiniai)${w ? `, kai ${w} rangus pakeičia džokeriai` : ""}, padauginta iš būdų paimti ${hand} kortų taip, kad kiekvienas iš x rangų būtų.`;
  return { legend, rows };
}

function straightFlushTerms(t, q, length, w) {
  const { num, C } = t;
  const hand = q.n;
  if (w || q.J || q.D > 1 || 2 * length <= hand) return null;
  if (length > q.R) return { rows: [] };
  const sets = rankSets(q, length, 0);
  const rows = [];
  for (let k = length; k <= Math.min(q.R, hand); k++) {
    if (!sets[k]) continue;
    const value = BigInt(sets[k]) * C(3 * q.R, hand - k);
    if (value) rows.push({ label: `k = ${k}`, parts: [`${num(BigInt(sets[k]))} · C(${3 * q.R}; ${hand - k})`, num(value)], value });
  }
  return { legend: `Dvi rūšys po ${length} netelpa, todėl skaičiuoju vieną rūšį ir dauginu iš 4. k – tos rūšies kortų skaičius; pirmas daugiklis – kiek k kortų rinkinių turi ${length} iš eilės (perrinkti visi ${num(1n << BigInt(q.R))}).`, rows, factor: 4n };
}

// Named cards (aces, hearts): jokers are simply other cards.
function namedTerms(t, q, target, k, N) {
  const { num, C } = t;
  const K = target.what in BACK ? 4 * q.D : q.R * q.D;
  const row = (j) => {
    const value = C(K, j) * C(N - K, q.n - j);
    return { label: `j = ${j}`, parts: [`C(${K}; ${j}) · C(${N - K}; ${q.n - j})`, `${num(C(K, j))} · ${num(C(N - K, q.n - j))}`, num(value)], value };
  };
  const all = Array.from({ length: Math.min(K, q.n) + 1 }, (_, j) => row(j));
  const direct = all.slice(k).filter((r) => r.value);
  const other = all.slice(0, k).filter((r) => r.value);
  const legend = `j – kiek rankoje šių kortų (kaladėje jų ${K}).`;
  if (direct.length <= MAX_TERMS) return { legend, rows: direct };
  if (other.length > MAX_TERMS) return null;
  return { legend: `${legend} Trumpiau atimti netinkančias rankas.`, rows: other, complement: C(N, q.n), complementText: `C(${N}; ${q.n})` };
}

// The block for one combination: { lines, value } with lines null when the
// steps are not shown.
function combination(SK, t, q, model, target) {
  const { num, C, sum, line } = t;
  const value = model.atLeast(target);
  const hidden = { value, lines: null };
  const deck = q.R * 4 * q.D;
  const N = deck + q.J;
  const jokers = target.kind === "spec" ? [null] : Array.from({ length: Math.min(q.J, q.n) + 1 }, (_, w) => w);

  const lines = [];
  const totals = [];
  let terms = 0;
  let previous = "";
  for (const w of jokers) {
    let found;
    if (w === null) found = namedTerms(t, q, target, target.k, N);
    else if (target.kind === "flush") found = flushTerms(t, q, target.k, w);
    else if (target.kind === "straight") found = straightTerms(t, q, target.k, w);
    else if (target.kind === "sf") found = straightFlushTerms(t, q, target.k, w);
    else found = groupTerms(t, q, target.kind === "pairs" ? new Array(Math.min(target.k, q.R + 1)).fill(2) : target.kind === "same" ? [target.k] : [target.a, target.b], w);
    if (!found) return hidden;
    terms += found.rows.length;

    const withJokers = w !== null && q.J > 0;
    const name = withJokers ? ` su ${w} džok.` : "";
    if (!found.rows.length && found.complement === undefined) {
      lines.push(line(`Tokių rankų nėra${name}`, "0", "0"));
      totals.push(0n);
      continue;
    }
    if (found.legend && found.legend !== previous) lines.push("", found.legend, "");
    previous = found.legend;
    for (const r of found.rows) lines.push(line(`${r.label}${name}`, ...r.parts));

    let inner = sum(found.rows.map((r) => r.value));
    let expression = num(inner);
    if (found.rows.length > 1) lines.push(line(`Suma${name}`, found.rows.map((r) => num(r.value)).join(" + "), expression));
    if (found.complement !== undefined) {
      const bad = inner;
      inner = found.complement - bad;
      lines.push(line(`Tinka${name}`, `${found.complementText} − ${num(bad)}`, num(inner)));
      expression = num(inner);
    }
    if (found.factor) {
      lines.push(line(`Visos 4 rūšys${name}`, `4 · ${expression}`, num(inner * found.factor)));
      inner *= found.factor;
    }
    if (withJokers) {
      lines.push(line(`Džokerių parinkimas${name}`, `C(${q.J}; ${w}) · ${num(inner)}`, num(C(q.J, w) * inner)));
      inner *= C(q.J, w);
    }
    totals.push(inner);
  }
  if (totals.length > 1) lines.push(line("Iš viso", totals.map(num).join(" + "), num(sum(totals))));

  if (sum(totals) !== value) return hidden; // never show steps that do not add up
  if (terms > MAX_TERMS * (q.J ? 2 : 1)) return hidden;
  if (lines.join("\n").length > MAX_CHARS) return { ...hidden, why: LONG };
  return { value, lines };
}

// Both combinations, when one is a flush that only one suit can hold and the
// other counts ranks: for every length of that suit the rest is counted rank by
// rank, and that count is the intermediate number shown.
function together(SK, t, q, targets, both) {
  const { num, C, sum, line } = t;
  const flush = targets.find((x) => x.kind === "flush");
  const ranks = targets.find((x) => x.kind === "pairs" || x.kind === "same" || x.kind === "full");
  if (!flush || !ranks || q.J || q.D > 1 || 2 * flush.k <= q.n) return null;
  const sizes = ranks.kind === "pairs" ? new Array(Math.min(ranks.k, q.R + 1)).fill(2) : ranks.kind === "same" ? [ranks.k] : [ranks.a, ranks.b];
  const rest = (m) => {
    let states = new Map([["0|", { used: 0, top: [], ways: 1n }]]);
    for (let rank = 0; rank < q.R; rank++) {
      const own = rank < m ? 1 : 0;
      const next = new Map();
      for (const { used, top, ways } of states.values()) {
        for (let c = 0; c <= 3 && used + c <= q.n - m; c++) {
          const best = [...top, Math.min(own + c, sizes[0])].sort((a, b) => b - a).slice(0, sizes.length);
          const key = `${used + c}|${best}`;
          const old = next.get(key);
          if (old) old.ways += ways * C(3, c);
          else next.set(key, { used: used + c, top: best, ways: ways * C(3, c) });
        }
      }
      states = next;
    }
    return sum([...states.values()].filter((s) => s.used === q.n - m && sizes.every((size, i) => (s.top[i] ?? 0) >= size)).map((s) => s.ways));
  };
  const rows = [];
  for (let m = flush.k; m <= Math.min(q.R, q.n); m++) {
    const ways = rest(m);
    const value = C(q.R, m) * ways;
    if (value) rows.push({ m, value, parts: [`C(${q.R}; ${m}) · W(${m})`, `${num(C(q.R, m))} · ${num(ways)}`, num(value)] });
  }
  const total = sum(rows.map((r) => r.value));
  if (4n * total !== both || rows.length > MAX_TERMS) return null;
  const name = SK.targetLabel(ranks).toLowerCase();
  return [
    "",
    `Vienos rūšies ${flush.k} gali būti tik vienoje rūšyje. m – tos rūšies kortų skaičius; W(m) – būdų likusias ${q.n} − m kortų paimti iš kitų 3 rūšių taip, kad kartu susidarytų ${name}. Atskiros formulės W(m) neturi: suskaičiuota rangas po rango.`,
    "",
    ...rows.map((r) => line(`m = ${r.m}`, ...r.parts)),
    ...(rows.length > 1 ? [line("Suma", rows.map((r) => num(r.value)).join(" + "), num(total))] : []),
    ...(rows.length ? [line("Visos 4 rūšys", `4 · ${num(total)}`, num(both))] : [line("Tokių rankų nėra", "0", "0")]),
  ];
}

function cardSteps(SK, result, { op, exact }) {
  const t = tools(SK);
  const { num, C, line } = t;
  const q = result.form;
  const model = SK.cardModel(q);
  const total = model.total;
  const N = q.R * 4 * q.D + q.J;
  // Written as the answer above writes it.
  const percent = (value) => (op ? SK.percent : SK.pct)(value, total);
  if (q.targets.length > MAX_TARGETS) return `Kombinacijų ${q.targets.length} – žingsnius rodau, kai jų ne daugiau kaip ${MAX_TARGETS}. ${CALCULATOR_PAGE}`;

  const out = [`Iš viso rankų: C(${N}; ${q.n}) = ${num(total)}. Tikimybė – tinkančių rankų skaičius, padalytas iš šio.`];
  const chance = (value) => line("Tikimybė", `${num(value)} / ${num(total)}`, percent(value));
  const block = (target, title, withChance = true) => {
    const found = combination(SK, t, q, model, target);
    out.push("", `*${title}*`);
    if (found.lines) out.push(...found.lines);
    else out.push("", `Tinkančių rankų: ${num(found.value)}. Šio skaičiavimo trumpai parodyti negaliu (${found.why ?? MANY}), todėl žingsnių nerašau.${op ? "" : ` ${CALCULATOR_PAGE}`}`, "");
    if (withChance) out.push(chance(found.value));
    return found.value;
  };
  const values = q.targets.map((target) => {
    const name = SK.targetLabel(target);
    // „Negauti“, „bent viena“ and „abi kartu“ are always counted as „bent“.
    if (!exact || op || target.kind === "full") return block(target, name);
    const more = { ...target, k: target.k + 1 };
    const at = block(target, `Bent ${name}`, false);
    const above = block(more, `Bent ${SK.targetLabel(more)}`, false);
    out.push("", `*Tiksliai ${name}*`, line("Skirtumas", `${num(at)} − ${num(above)}`, num(at - above)), chance(at - above));
    return at - above;
  });

  if (op === "not") {
    const not = total - values[0];
    out.push("", `*Negauti ${SK.targetLabel(q.targets[0])}*`, line("Visos rankos be tinkančių", `${num(total)} − ${num(values[0])}`, num(not)), chance(not));
  }
  if (op === "any" || op === "all") {
    const { a, b, both } = SK.jointCounts(q, q.targets);
    // With jokers „abi“ is not answered, but „bent viena“ still needs the overlap.
    out.push("", q.J ? "*Ir viena, ir kita* (kiekviena savaip panaudojant džokerius)" : "*Abi kartu*");
    const steps = together(SK, t, q, q.targets, both);
    if (steps) out.push(...steps);
    else out.push("", `Rankų: ${num(both)}. Šio skaičiavimo žingsniais parodyti negaliu: abu reikalavimai tikrinami kartu, rangas po rango, ir trumpos formulės nėra. Tarpinių skaičių neišgalvoju.`, "");
    out.push(chance(both));
    if (op === "any") {
      const any = a + b - both;
      out.push("", "*Bent viena*", line("A + B − abi", `${num(a)} + ${num(b)} − ${num(both)}`, num(any)), chance(any), line("Nė vienos", `${num(total)} − ${num(any)}`, num(total - any)));
    }
  }
  return out.join("\n");
}

// ---------- dice ----------

function diceSteps(SK, result) {
  const t = tools(SK);
  const { num, C, sum, line } = t;
  const q = result.sim?.q;
  if (!q || !["sum", "face"].includes(q.mode)) {
    const only = result.targets?.length === 1 ? `Iš viso variantų ${num(result.targets[0].d)}, tinkančių ${num(result.targets[0].n)}. ` : "";
    const why = q?.mode === "same" ? "variantai suskaičiuoti skaičius po skaičiaus, trumpos formulės nėra" : "per daug dėmenų";
    return `${only}Šio skaičiavimo žingsnių trumpai parodyti negaliu (${why}), todėl jų nerašau.`;
  }
  const { n, s } = q;
  const total = BigInt(s) ** BigInt(n);
  const good = result.targets[0].n;
  const fits = (x) => (q.cmp === "ge" ? x >= q.k : q.cmp === "le" ? x <= q.k : x === q.k);
  const rows = [];
  for (let x = q.mode === "sum" ? n : 0; x <= (q.mode === "sum" ? n * s : n); x++) {
    if (q.mode === "face") {
      const value = C(n, x) * BigInt(s - 1) ** BigInt(n - x);
      rows.push({ x, value, label: `lygiai ${x} k.`, parts: [`C(${n}; ${x}) · ${s - 1}^${n - x}`, num(value)] });
    } else {
      const terms = [];
      let value = 0n;
      for (let i = 0; s * i <= x - n; i++) {
        const term = C(n, i) * C(x - s * i - 1, n - 1);
        value += i % 2 ? -term : term;
        terms.push(`${i ? (i % 2 ? " − " : " + ") : ""}C(${n}; ${i}) · C(${x - s * i - 1}; ${n - 1})`);
      }
      rows.push({ x, value, label: `suma ${x}`, parts: [terms.join(""), num(value)] });
    }
  }
  const direct = rows.filter((r) => fits(r.x));
  const backwards = direct.length > MAX_TERMS;
  const shown = backwards ? rows.filter((r) => !fits(r.x)) : direct;
  const out = [`Iš viso variantų: ${s}^${n} = ${num(total)}.`, ""];
  const lines = shown.map((r) => line(r.label, ...r.parts));
  if (shown.length > MAX_TERMS || lines.join("\n").length > MAX_CHARS) return [...out, `Tinkančių variantų: ${num(good)}. Šio skaičiavimo trumpai parodyti negaliu (${shown.length > MAX_TERMS ? MANY : LONG}), todėl žingsnių nerašau.`].join("\n");
  if (q.mode === "sum") out.push(`Būdų gauti sumą x: suma per i iš (−1)^i · C(${n}; i) · C(x − ${s}·i − 1; ${n - 1}).`, "");
  let value = sum(shown.map((r) => r.value));
  if (backwards) out.push("Trumpiau skaičiuoti atvirkščiai – atimti netinkančius.", "");
  out.push(...lines);
  if (shown.length > 1) out.push(line("Suma", shown.map((r) => num(r.value)).join(" + "), num(value)));
  if (backwards) {
    out.push(line("Tinka", `${s}^${n} − ${num(value)}`, num(total - value)));
    value = total - value;
  }
  if (value !== good) return "Šio skaičiavimo žingsnių parodyti nepavyko.";
  out.push(line("Tikimybė", `${num(good)} / ${num(total)}`, SK.pct(good, total)));
  return out.join("\n");
}

// ---------- everything else: the engine's own steps, when they are short ----------

function otherSteps(SK, result) {
  if (result.type === "Bandymai" || result.type === "Monetos") return trialSteps(SK, result);
  if (result.type === "Loterija") {
    const total = result.steps[0].l[0];
    return `- Iš viso variantų: ${total}\n- Pilnas laimėjimas: tinka 1 variantas iš jų.\n\nKitų lentelės eilučių formules rodo skaičiuotuvo puslapis, dalyje „Visi skaičiavimai“.`;
  }
  const steps = result.steps;
  const lines = steps.flatMap((step) => [...step.l, ...(step.end ? [step.end] : [])].map((text) => (steps.length > 1 ? `- ${step.h}: ${text}` : `- ${text}`)));
  const long = !lines.length || lines.length > MAX_TERMS || lines.join("\n").length > MAX_CHARS || steps.some((step) => step.rows?.length);
  return long ? "Šio skaičiavimo trumpai parodyti negaliu. " + CALCULATOR_PAGE : lines.join("\n");
}

function trialSteps(SK, result) {
  const t = tools(SK);
  const { num, C, sum, line } = t;
  const { n, k, cmp } = result.sim.q;
  const { n: a, d: b } = result.frac;
  const total = b ** BigInt(n);
  const fits = (j) => (cmp === "ge" ? j >= k : cmp === "le" ? j <= k : j === k);
  const all = n > 100 ? [] : Array.from({ length: n + 1 }, (_, j) => j);
  const direct = all.filter(fits);
  const backwards = direct.length > MAX_TERMS;
  const shown = backwards ? all.filter((j) => !fits(j)) : direct;
  const rows = shown.map((j) => ({ j, value: C(n, j) * a ** BigInt(j) * (b - a) ** BigInt(n - j) }));
  const lines = rows.map((r) => line(`lygiai ${r.j}`, `C(${n}; ${r.j}) · ${num(a)}^${r.j} · ${num(b - a)}^${n - r.j}`, num(r.value)));
  if (!all.length || shown.length > MAX_TERMS || lines.join("\n").length > MAX_CHARS) {
    // The calculator's page lists no more than the first 200 terms.
    const count = cmp === "ge" ? n - k + 1 : cmp === "le" ? k + 1 : 1;
    return `Šio skaičiavimo trumpai parodyti negaliu (${count > MAX_TERMS && shown.length > MAX_TERMS ? MANY : LONG}), todėl žingsnių nerašau.${count <= 200 ? ` ${CALCULATOR_PAGE}` : ""}`;
  }
  let value = sum(rows.map((r) => r.value));
  const out = [`Vieno bandymo sėkmės tikimybė ${num(a)} / ${num(b)}. Iš viso ${num(b)}^${n} = ${num(total)} lygiaverčių baigčių.`, "", ...lines];
  if (rows.length > 1) out.push(line("Suma", rows.map((r) => num(r.value)).join(" + "), num(value)));
  if (backwards) {
    out.push(line("Tinka", `${num(b)}^${n} − ${num(value)}`, num(total - value)));
    value = total - value;
  }
  if (value * result.targets[0].d !== result.targets[0].n * total) return "Šio skaičiavimo žingsnių parodyti nepavyko.";
  out.push(line("Tikimybė", `${num(value)} / ${num(total)}`, SK.pct(value, total)));
  return out.join("\n");
}

// The section under an answer. `result` is what SK.solve returned.
export function explain(SK, result, options = {}) {
  let body;
  if (result.checked) body = result.steps.flatMap((step) => step.l).map((line) => `- ${line}`).join("\n");
  else if (result.type === "Kortos") body = cardSteps(SK, result, options);
  else if (result.type === "Kauliukai") body = diceSteps(SK, result);
  else body = otherSteps(SK, result);
  return `${HEADING}\n\n${body}`.replace(/\n{3,}/g, "\n\n").trim();
}
