{
const $ = id => document.getElementById(id), el = (t, p = {}, ...k) => { const e = Object.assign(document.createElement(t), p); e.append(...k.filter(x => x !== null && x !== undefined && x !== false)); return e; };
const EX = [
  ['Kortos', ['su 15 kortų, 3 4 5 6 7 poros, straight 6 7 8 9 10, flush 6 7 8 9 10, full house 4+3, straight flush 6 7 8 9', '7 kortos iš 36 kortų kaladės, 2 džokeriai, straight 5, flush 5', '5 kortos, bent 2 tūzai']],
  ['Skaičiai', ['1000!', '√-4 + (2+3i)^2', '1/7 + 0,1']],
  ['Variantai', ['variacijos iš 5 po 3', 'deriniai iš A, B, C, D po 2']],
  ['Kauliukai, loterija, monetos', ['5 kauliukai, bent 2 šešetai', 'loterija 6 iš 48', '10 monetų, bent 7 herbai']],
  ['Lygtys ir procentai', ['x^2 - 4x + 13 = 0', 'x + y = 10; x - y = 2', '200 + 15%']],
];
const SRC = $('engine').textContent, GLUE = `;onmessage=e=>{const m=e.data;try{if(m.solve!==undefined){const r=SK.solve(m.solve);postMessage({r:m.op?SK.opResult(r,m.op):r})}else{const s=SK.makeSim(m.sim,m.seed);let d=0;while(d<m.n){const k=Math.min(100000,m.n-d);s.run(k);d+=k;postMessage({d:k})}postMessage({c:s.counts()})}}catch(x){postMessage({err:x instanceof SK.SkError?x.message:x instanceof RangeError?'Skaičiai per dideli šiam įrenginiui.':'Vidinė klaida: '+x.message})}}`;
let url = null; const worker = () => { try { url = url || URL.createObjectURL(new Blob([SRC + GLUE], { type: 'text/javascript' })); return new Worker(url); } catch { return null; } };
const errText = x => x instanceof SK.SkError ? x.message : x instanceof RangeError ? 'Skaičiai per dideli šiam įrenginiui.' : 'Vidinė klaida: ' + x.message;
const ask = msg => { // vienas fono skaičiavimas; jei fono gijų nėra – čia pat
  let w = worker(), stop; const p = new Promise((ok, no) => {
    const local = () => { try { const r = SK.solve(msg.solve); ok(msg.op ? SK.opResult(r, msg.op) : r); } catch (x) { no(new Error(errText(x))); } };
    if (!w) return setTimeout(local, 20);
    w.onmessage = e => { w.terminate(); e.data.err ? no(new Error(e.data.err)) : ok(e.data.r); }; w.onerror = e => { e.preventDefault(); w.terminate(); local(); }; w.postMessage(msg); stop = () => { w.terminate(); no(new Error('Sustabdyta.')); };
  }); return { p, stop: () => stop && stop() };
};
let job = null, tests = null, last = null;
const busy = t => { $('busy').textContent = t || ''; $('stop').hidden = !t; $('run').disabled = !!t; };
const store = { get: (k, d) => { try { return JSON.parse(localStorage.getItem(k)) || d; } catch { return d; } }, set: (k, v) => { try { localStorage.setItem(k, JSON.stringify(v)); } catch { } } };

// fromLink – užduotis atėjo adresu, o ne iš žmogaus rankos: testas savaime nepaleidžiamas
const compute = async (text, keep, fromLink) => {
  if (job) job.stop(); if (tests) tests(); $('task').value = text;
  const read = SK.normalise(text); // natūralios formuluotės; dviprasmė – priežastis neatsakyti
  if (read.problem) { job = null; busy(''); $('out').replaceChildren(el('p', { className: 'err', textContent: read.problem })); return; }
  const my = job = ask({ solve: read.text, op: read.op }), t = setTimeout(() => job === my && busy('Skaičiuoju…'), 150);
  try {
    const r = await my.p; if (job !== my) return;
    r.input = text.trim();
    if (read.note) r.warn.push(read.note);
    const never = r.form ? r.targets.filter(x => !x.eq && x.n === 0n).map(x => `„${x.label.replace(/^Bent /, '')}“`) : [];
    if (never.length) r.warn.push(`${never.join(', ')} su tiek kortų ir tokia kalade neįmanoma (0 %), todėl į „rečiausią“ viršuje neįskaičiuota.`);
    const v = SK.review(read.text, r); // ko skaitytuvas nesuprato
    if (v.denied) throw new Error(`Neiginio („${v.denied}“) skaičiuoti nemoku, todėl atsakymo nerodau.`);
    if (r.op && (v.unknown.length || v.numbers)) throw new Error(v.numbers || `Nesupratau: ${v.unknown.join(', ')}. Atsakymo nerodau.`);
    if (v.unknown.length) r.warn.push(`Šių žodžių nesupratau: ${v.unknown.join(', ')}. Patikrink, ar atsakyta į tavo klausimą.`);
    if (v.numbers) r.warn.push(v.numbers);
    last = r; show(r, fromLink); if (!keep) remember(r);
  }
  catch (e) { if (job === my) $('out').replaceChildren(el('p', { className: 'err', textContent: e.message })); }
  finally { clearTimeout(t); if (job === my) { job = null; busy(''); } }
};
const cut = s => s.length > 1200 ? s.slice(0, 300) + ' … ' + s.slice(-60) : s;
const copyBtn = (label, f) => el('button', { type: 'button', textContent: label, onclick: async e => { const b = e.currentTarget, t = f(); let ok = true; try { await navigator.clipboard.writeText(t); } catch { const a = el('textarea', { value: t }); document.body.append(a); a.select(); ok = document.execCommand('copy'); a.remove(); } b.textContent = ok ? 'Nukopijuota' : 'Nepavyko'; setTimeout(() => b.textContent = label, 1500); } });
const shortText = r => [r.input, r.answer, r.sub, ...r.extra, ...(r.table ? r.table.rows.map(x => x.map((c, i) => i ? `${r.table.head[i]}: ${c}` : c).join(' | ')) : [])].filter(Boolean).join('\n');
const fullText = r => shortText(r) + '\n\n' + r.steps.map(s => [s.h, ...s.l, ...(s.rows || []).map(x => x.filter(Boolean).join('  |  ')), s.end].filter(Boolean).join('\n')).join('\n\n') + (r.notes.length ? '\n\n' + r.notes.join('\n') : '') + (r.tested ? '\n\n' + r.tested : '');
const table = (head, rows, bars, cls) => el('div', { className: 'scroll' + (rows.length > 25 ? ' tall' : '') }, el('table', {}, head && el('thead', {}, el('tr', {}, ...head.map(h => el('th', { textContent: h })))), el('tbody', {}, ...rows.map((r, i) => el('tr', {}, ...r.map((c, j) => { const td = el('td', { textContent: c }); if (bars && !j && bars[i] >= .5) { const b = el('span', { className: 'bar' }); b.style.width = Math.min(100, bars[i]) + '%'; td.append(b); } if (cls && cls[i] && j === r.length - 1) td.className = cls[i]; return td; }))))));

const show = (r, fromLink) => {
  const box = el('div', { className: 'res' }), long = r.answer.length > 1200, a = el('p', { className: 'a' + (r.answer.length > 160 ? ' long' : r.answer.length > 45 ? ' mid' : ''), textContent: cut(r.answer) });
  const ans = el('div', { className: 'ans' }, el('p', { className: 'q', textContent: [r.type, r.title].filter(Boolean).join(': ') }), a, long && el('button', { type: 'button', className: 'link', textContent: 'Rodyti visus skaitmenis', onclick: e => { const all = a.textContent !== r.answer; a.textContent = all ? r.answer : cut(r.answer); e.currentTarget.textContent = all ? 'Sutrumpinti' : 'Rodyti visus skaitmenis'; } }), r.sub && el('p', { className: 's', textContent: r.sub }), ...r.extra.map(x => el('p', { className: 'e', textContent: cut(x) })), ...r.warn.map(x => el('p', { className: 'warn', textContent: x })), (r.form || r.understood) && el('p', { className: 'e', textContent: `Supratau taip: ${r.understood || SK.cardsText(r.form)}.` }));
  box.append(ans);
  if (r.table) { let max = Math.max(...r.table.bars, 1e-9); box.append(el('div', {}, table(r.table.head, r.table.rows, r.table.bars.map(b => r.type === 'Kortos' ? b : b / max * 100)), r.notes.length ? el('ul', { className: 'notes' }, ...r.notes.map(n => el('li', { textContent: n }))) : null)); }
  if (r.form) box.append(cardForm(r.form));
  if (r.sim) box.append(testBox(r));
  if (r.list) box.append(el('details', {}, el('summary', { textContent: `Visi variantai (${r.list.total})` }), el('div', {}, r.list.cut && el('p', { className: 'muted', textContent: `Rodomas pirmas ${r.list.items.length}.` }), copyBtn('Kopijuoti sąrašą', () => r.list.items.join('\n')), el('div', { className: 'list' }, ...r.list.items.map(x => el('span', { textContent: x }))))));
  const st = el('details', {}, el('summary', { textContent: 'Visi skaičiavimai' })); // piešiama tik atidarius
  st.addEventListener('toggle', () => { if (!st.open || st.children.length > 1) return; st.append(el('div', {}, ...r.steps.map(s => el('div', { className: 'step' }, el('h3', { textContent: s.h }), ...s.l.map(x => el('p', { textContent: cut(x) })), s.rows && s.rows.length ? table(null, s.rows.slice(0, 400)) : null, s.rows && s.rows.length > 400 ? el('p', { className: 'muted', textContent: `Rodoma 400 eilučių iš ${s.rows.length}. Visos yra kopijuojant.` }) : null, s.end && el('p', { className: 'end', textContent: s.end }))))); });
  box.append(st, el('div', { className: 'row' }, copyBtn('Kopijuoti trumpai', () => shortText(r)), copyBtn('Kopijuoti su skaičiavimais', () => fullText(r))));
  $('out').replaceChildren(box);
  if (r.trials && !fromLink) box.querySelector('.starttest').click();
};
const cardForm = q => {
  const by = k => q.targets.filter(t => t.kind === k), inp = (id, label, v, p = {}) => [el('div', {}, el('label', { htmlFor: id, textContent: label }), el('input', { id, value: v, ...p }))];
  const num = { type: 'number', inputMode: 'numeric' }, deck = el('select', { id: 'fdeck' }, ...[...new Set([52, 36, 32, 24, q.R * 4])].map(d => el('option', { value: d, textContent: `${d} kortos`, selected: d === q.R * 4 })));
  const f = el('form', { className: 'form' }, ...inp('fn', 'Kortų rankoje', q.n, { ...num, min: 1, max: 60 }), el('div', {}, el('label', { htmlFor: 'fdeck', textContent: 'Kaladė' }), deck), ...inp('fd', 'Kaladžių', q.D, { ...num, min: 1, max: 8 }), ...inp('fj', 'Džokerių', q.J, { ...num, min: 0, max: 8 }),
    ...inp('fp', 'Poros', by('pairs').map(t => t.k).join(' ')), ...inp('fs', 'Vienodos (3, 4…)', by('same').map(t => t.k).join(' ')), ...inp('ff', 'Full house', by('full').map(t => `${t.a}+${t.b}`).join(' ')), ...inp('fst', 'Straight', by('straight').map(t => t.k).join(' ')), ...inp('ffl', 'Flush', by('flush').map(t => t.k).join(' ')), ...inp('fsf', 'Straight flush', by('sf').map(t => t.k).join(' ')),
    el('label', { className: 'chk' }, el('input', { type: 'checkbox', id: 'fa', checked: q.aceLow }), 'Tūzas ir žemas'), el('button', { className: 'main', textContent: 'Perskaičiuoti' }));
  f.onsubmit = e => { e.preventDefault(); const v = id => f.querySelector('#' + id).value.trim(), p = [`${v('fn')} kortų iš ${v('fdeck')} kortų kaladės`]; if (+v('fd') !== 1) p.push(v('fd') + ' kaladės'); if (+v('fj')) p.push(v('fj') + ' džokeriai'); p.push(f.querySelector('#fa').checked ? 'tūzas ir žemas' : 'tūzas tik aukštas');
    for (const [id, a, b] of [['fp', '', ' poros'], ['fs', '', ' vienodos'], ['ff', 'full house ', ''], ['fst', 'straight ', ''], ['ffl', 'flush ', ''], ['fsf', 'straight flush ', '']]) if (v(id)) p.push(a + v(id) + b); for (const t of by('spec')) p.push(SK.targetLabel(t)); compute(p.join('; ')); };
  return el('details', {}, el('summary', { textContent: 'Keisti sąlygas' }), el('div', {}, f));
};
const tst = t => { t.classList.add('tst'); return t; };
const testBox = r => {
  const pick = [1e6, 5e6, 15e6, 50e6], want = Math.min(r.trials || 15e6, 100e6), sel = el('select', { id: 'trials' }, ...[...new Set([...pick, want])].sort((a, b) => a - b).map(n => el('option', { value: n, selected: n === want, textContent: n >= 1e6 && n % 1e5 === 0 ? `${String(n / 1e6).replace('.', ',')} mln. kartų` : `${SK.fmtInt(BigInt(n))} kartų` })));
  const out = el('div'), go = el('button', { type: 'button', className: 'main starttest', textContent: 'Paleisti testą' }), halt = el('button', { type: 'button', textContent: 'Stabdyti', hidden: true });
  halt.onclick = () => tests && tests();
  go.onclick = async () => {
    const T = Number(sel.value), bar = el('progress', { max: T, value: 0 }); go.disabled = sel.disabled = true; halt.hidden = false; out.replaceChildren(bar); const t0 = performance.now(); let ok = null;
    try { const c = await simulate(r, T, d => bar.value += d); ok = SK.judge(r.targets, c, T); } catch (e) { out.replaceChildren(el('p', { className: 'muted', textContent: e.message })); }
    go.disabled = sel.disabled = false; halt.hidden = true; if (!ok) return;
    const sec = ((performance.now() - t0) / 1000).toFixed(1).replace('.', ','), n = ok.rows.length, V = { ok: 'Sutampa', bad: 'Nesutampa', rare: 'Per reta' }, chk = n - ok.rare, pp = (x, m) => (x < 0 ? '−' : '+') + Math.abs(x).toFixed(m > 0 ? Math.min(12, Math.max(2, 1 - Math.floor(Math.log10(m)))) : 0).replace('.', ',');
    const text = ok.bad ? `Nesutampa ${ok.bad} iš ${n}` : chk ? 'Pasitvirtino' : 'Patikrinti nepavyko'; const sub = `${SK.fmtInt(BigInt(T))} bandymų per ${sec} s. ` + (ok.bad ? 'Skirtumas didesnis, nei gali paaiškinti atsitiktinumas.' : chk ? `Sutampa ${chk} iš ${n}: skirtumai ne didesni, nei būna dėl atsitiktinumo.` : '') + (ok.rare ? ` Per reta šiam bandymų kiekiui: ${ok.rare}. Joms tikėtini mažiau nei 5 atvejai, todėl reikia daugiau bandymų.` : '');
    r.tested = `Testas: ${text}. ${sub}\n` + ok.rows.map(x => `${x.label}: tiksliai ${x.exact}, testas ${x.test}, ${V[x.verdict].toLowerCase()}`).join('\n');
    out.replaceChildren(el('p', { className: 'verdict ' + (ok.bad ? 'badv' : chk ? 'good' : ''), textContent: text }), el('p', { className: 'muted', textContent: sub }), tst(table(['', 'Tiksliai', 'Testas', 'Skirtumas, proc. p.', 'Išvada'], ok.rows.map(x => [x.label, x.exact, x.test, `${pp(x.diff, x.margin)} (±${pp(x.margin, x.margin).slice(1)})`, V[x.verdict]]), null, ok.rows.map(x => x.verdict))), el('p', { className: 'muted', textContent: 'Skliausteliuose – paprasta atsitiktinė paklaida: maždaug 19 iš 20 kartų skirtumas telpa į ją.' }));
  };
  return el('div', {}, el('h3', { textContent: 'Patikrinti testu' }), el('p', { className: 'muted', textContent: 'Kompiuteris atsitiktinai kartoja bandymą ir palygina su tiksliu atsakymu.' }), el('div', { className: 'row' }, sel, go, halt), out);
};
const simulate = (r, T, tick) => new Promise((ok, no) => {
  const k = T < 200000 ? 1 : Math.max(1, Math.min(8, (navigator.hardwareConcurrency || 2) - 1)), seed = () => [...crypto.getRandomValues(new Uint32Array(4))], ws = []; let sum = null, left = k, dead = false;
  const end = () => { ws.forEach(w => w.terminate()); tests = null; }; tests = () => { dead = true; end(); no(new Error('Testas sustabdytas.')); };
  const local = () => { const s = SK.makeSim(r.sim, seed()); let d = 0; const go = () => { if (dead) return; const n = Math.min(40000, T - d); s.run(n); d += n; tick(n); d < T ? setTimeout(go) : (tests = null, ok(s.counts())); }; go(); };
  for (let i = 0; i < k; i++) { const w = worker(); if (!w) { end(); tests = () => { dead = true; no(new Error('Testas sustabdytas.')); }; return local(); } ws.push(w); }
  let fell = false;
  ws.forEach((w, i) => { w.onmessage = e => { const m = e.data; if (m.err) { end(); no(new Error(m.err)); } else if (m.d) tick(m.d); else { sum = sum ? sum.map((x, j) => x + m.c[j]) : m.c; if (!--left) { end(); ok(sum); } } }; w.onerror = e => { e.preventDefault(); if (fell) return; fell = true; end(); tests = () => { dead = true; no(new Error('Testas sustabdytas.')); }; local(); }; w.postMessage({ sim: r.sim, seed: seed(), n: Math.floor(T / k) + (i < T % k ? 1 : 0) }); });
});

// istorija – tik šiame įrenginyje
let hist = store.get('skaiciai.istorija', []); if (!Array.isArray(hist)) hist = [];
const remember = r => { hist = [{ q: r.input, a: (r.answer.length > 90 ? r.answer.slice(0, 60) + '…' : r.answer).replace(/\n/g, '; ') }, ...hist.filter(h => h.q !== r.input)].slice(0, 100); store.set('skaiciai.istorija', hist); drawHist(); };
const drawHist = () => { $('hclear').hidden = !hist.length; $('hist').replaceChildren(...(hist.length ? hist.map((h, i) => el('li', {}, el('button', { type: 'button', className: 'item', onclick: () => pickTask(h.q) }, h.q.length > 90 ? h.q.slice(0, 90) + '…' : h.q, el('small', { textContent: h.a })), el('button', { type: 'button', className: 'x', textContent: '×', ariaLabel: 'Ištrinti šį įrašą', onclick: () => { hist.splice(i, 1); store.set('skaiciai.istorija', hist); drawHist(); } }))) : [el('li', { className: 'none', textContent: 'Čia atsiras ankstesni skaičiavimai.' })])); };
const pickTask = t => { compute(t); $('ask').scrollIntoView({ block: 'start' }); };
$('hclear').onclick = () => { hist = []; store.set('skaiciai.istorija', hist); drawHist(); };
$('ex').append(...EX.map(([h, l]) => el('div', {}, el('p', { textContent: h }), ...l.map(t => el('button', { type: 'button', textContent: t.length > 60 ? t.slice(0, 58) + '…' : t, title: t, onclick: () => pickTask(t) })))));
$('keys').append(...[['√', '√('], ['π', 'π'], ['^', '^'], ['!', '!'], ['i', 'i'], ['×', '×'], ['÷', '÷'], ['(', '('], [')', ')'], ['%', '%'], ['=', '='], ['+', '+'], ['−', '-']].map(([a, b]) => el('button', { type: 'button', textContent: a, onclick: () => { const t = $('task'); t.setRangeText(b, t.selectionStart, t.selectionEnd, 'end'); t.focus(); } })));
$('ask').onsubmit = e => { e.preventDefault(); compute($('task').value); };
$('task').onkeydown = e => { if (e.key === 'Enter' && (e.ctrlKey || e.metaKey || (!e.shiftKey && !$('task').value.includes('\n') && matchMedia('(pointer:fine)').matches))) { e.preventDefault(); $('ask').requestSubmit(); } };
$('clear').onclick = () => { if (job) job.stop(); if (tests) tests(); $('task').value = ''; $('out').replaceChildren(); $('task').focus(); };
$('stop').onclick = () => job && job.stop();
// Pokalbis gali atidaryti puslapį su užduotimi adrese: #u=…
const given = () => { try { return location.hash.startsWith('#u=') ? decodeURIComponent(location.hash.slice(3)) : ''; } catch { return ''; } };
drawHist(); if (given()) compute(given(), false, true); else compute(EX[0][1][0], true);
}
