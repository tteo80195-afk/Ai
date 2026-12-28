// Užduoties supratimas: tekstas -> užduotis -> rezultatas.
{
const { fail, rat, R, C, cx, I, fmt, fmtInt, fmtR, short, strip, binom, prodRange, fact, NB } = SK;
const WORDS = [['dvylik', 12], ['trylik', 13], ['keturiolik', 14], ['penkiolik', 15], ['sesiolik', 16], ['septyniolik', 17], ['astuoniolik', 18], ['devyniolik', 19], ['vienuolik', 11], ['dvidesimt', 20], ['trisdesimt', 30], ['desimt', 10]];
const SMALLW = { viena: 1, vienas: 1, vieno: 1, vienos: 1, du: 2, dvi: 2, dvieju: 2, trys: 3, tris: 3, triju: 3, keturi: 4, keturios: 4, keturis: 4, keturias: 4, keturiu: 4, penki: 5, penkios: 5, penkis: 5, penkias: 5, penkiu: 5, sesi: 6, sesios: 6, sesis: 6, sesias: 6, sesiu: 6, septyni: 7, septynios: 7, septynis: 7, septynias: 7, septyniu: 7, astuoni: 8, astuonios: 8, astuonis: 8, astuonias: 8, astuoniu: 8, devyni: 9, devynios: 9, devynis: 9, devynias: 9, devyniu: 9 };
const digits = s => s.replace(/[a-z]+/g, w => { if (SMALLW[w]) return SMALLW[w]; for (const [k, v] of WORDS) if (w.startsWith(k)) return v; return w; });
const NUM = '(-?\\d+(?:[.,]\\d+)?)';
const num = s => { s = s.replace(',', '.').replace(/ /g, ''); const [a, b = ''] = s.split('.'); return rat(BigInt(a + b), 10n ** BigInt(b.length)); };
const joinThousands = s => s.replace(/(?<![\d.,])\d{1,3}(?: \d{3})+(?!\d)/g, m => m.replace(/ /g, ''));

// kiek kartų testuoti: „15 mln kartų“, „patikrink 1000000 kartų“
const takeTrials = s => {
  let trials = 0;
  // be žodžio apie testą „1000 kartų“ ar „2 mln“ yra klausimo dalis, o ne testo dydis
  if (!/test|simuli|patikrin|pasitvirtin/.test(s)) return [s, 0];
  s = s.replace(/(\d{1,3}(?: \d{3})+|\d+(?:[.,]\d+)?)\s*(mln|milijon[a-z]*|tukst[a-z]*)\b\.?\s*(?:(?:kart|karr|kort|bandym|test|simuliacij|dalijim|ran[kd]|metim)[a-z]*)?/g, (m, a, u) => { trials = Math.round(parseFloat(a.replace(/ /g, '').replace(',', '.')) * (u[0] === 'm' ? 1e6 : 1e3)); return ' ; '; });
  if (!trials) s = s.replace(/(?:test|simuliuo|patikrin)[a-z]*\s*(\d{1,3}(?: \d{3})+|\d{3,})\s*(?:kart[a-z]*)?|(\d{1,3}(?: \d{3})+|\d{4,})\s*(?:kart|simuliacij|test|dalijim)[a-z]*/g, (m, a, b) => { trials = Number((a || b).replace(/ /g, '')); return ' ; '; });
  return [s, trials];
};

// daugikliai su galūnėmis; „tūkstantoji“, „milijonierius“ ar „tūkstantmetis“ jais nėra
const SCALE = '(?:mlrd|mln|milijard(?:as|o|ui|a|u|ai|us|ais)?|milijon(?:as|o|ui|a|u|ai|us|ais)?|tukst(?:antis|anti|ancio|anciui|anciai|anciu|ancius|anciais)?)(?![a-z])';
// „2 mln“, „2,5 tūkst.“ -> skaičius; numesti daugiklį reikštų atsakyti apie kitą skaičių
const expand = s => s.replace(new RegExp(`(\\d+)(?:[.,](\\d+))?\\s*(${SCALE})\\.?(?=\\s*[a-z]{2}|\\s*(?:$|[^a-z]))`, 'g'), (m, a, f = '', u) => { const z = /^(?:mlrd|milijard)/.test(u) ? 9 : u[0] === 'm' ? 6 : 3; return f.length > z ? m : String(BigInt(a + f.padEnd(z, '0'))) + ' '; });

const KW = [
  ['sf', /straight\s*-?\s*flush[a-z]*|str[ei]it[a-z]*\s*-?\s*fl[aeou]s[a-z]*|spalvot[a-z]* eil[a-z]*/], ['full', /full?\s*-?\s*haus[a-z]*|full?\s*-?\s*house[a-z]*/],
  ['flush', /fl[aeou]s[a-z]*/], ['straight', /straight[a-z]*|stre?it[a-z]*|eil(?:e|es|iu|ese)\b/],
  ['pairs', /por(?:a|os|as|u|omis)\b|pairs?\b/], ['same', /vienod[a-z]*|of a kind/], ['same3', /trijul[a-z]*|trips\b|\bset(?:as|ai)?\b/], ['same4', /quads?\b|kare\b|ketvert[a-z]*/],
  ['tuzas', /tuz[a-z]*/], ['karalius', /karal(?!ien)[a-z]*/], ['dama', /dam(?:a|os|as|u)\b|karalien[a-z]*/], ['valetas', /valet[a-z]*/],
  ['sirdis', /sird[a-z]*/], ['bugnas', /bugn[a-z]*/], ['kryzius', /kryz[a-z]*/], ['vynas', /pik(?:as|ai|u|us)\b|vyn(?:as|ai|u|us)\b/],
];
const BEFORE = new Set(['pairs', 'same', 'tuzas', 'karalius', 'dama', 'valetas', 'sirdis', 'bugnas', 'kryzius', 'vynas']);
const STRONG = /vienos rusies|kort[a-z]* is eiles|flush|flash|straight|streit|strit|full?\s*-?\s*(?:house|haus)|\bquads?\b|\btrips\b|\bkare\b/;
const CARDY = /kort|kalad|poker|\bcards?\b/;
const parseCards = s => {
  const warn = [], q = { R: 13, D: 1, J: 0, n: 0, aceLow: null, targets: [] };
  const repeated = digits(s), repeats = /(\d+)\s*kart(?:a|as|us|ai)(?![a-z])/.exec(repeated);
  if (repeats && +repeats[1] > 1 || /\bper\s+\d+\s*kart|\bkiek\s+kart|\d+\s*kart[a-z]*\s+is\s+\d/.test(repeated)) fail('Apie pakartotinius dalijimus („10 kartų“, „kiek kartų“) neskaičiuoju – tik apie vieną ranką.');
  if (/kalad[a-z]*\s+su\s+\d+\s*kort/.test(s) && !/\d\s*kort[a-z]*\s+kalad|standartin|piln/.test(s)) fail('Neaišku, ar tai kaladės dydis, ar kortų skaičius rankoje. Rašykite, pvz., „su 5 kortom iš 36 kortų kaladės“.');
  if (/\bpo\s+\d+\s+(?:dz|j)oker|\b(?:ir|gauti|gausiu|istraukti)\s+(?:\d+\s+)?(?:dz|j)oker(?:i|ius)(?![a-z])/.test(s)) fail('Nesupratau apie džokerius. Parašykite, kiek jų kaladėje iš viso, pvz., „2 džokeriai“. Ištraukti būtent džokerį skaičiuoti nemoku.');
  if (/(?:flush|flash|straight|str[ei]it[a-z]*|fl[aeo]s[a-z]*|house)\s+\d+\s*(?:dz|j)oker/.test(s)) fail('Neaišku, ar skaičius prieš „džokerius“ yra kombinacijos dydis, ar džokerių skaičius. Rašykite su kableliu, pvz., „flush 8, 2 džokeriai“.');
  const counted = /(?<![a-z\d+])(\d+)\s+(?:straight\s*-?\s*flush|straight|str[ei]it|flush|flash|fl[aeo]s)[a-z]*(?!\s*-?\s*\d)/.exec(repeated);
  // „du flush“ – du flush iš karto ar dviejų kortų? Didesni skaičiai („6 straight“) yra dydis
  if (counted && +counted[1] <= 3) fail(`Neaišku, ką reiškia skaičius ${counted[1]} prieš kombinaciją. Jos dydį rašykite po pavadinimo, pvz., „flush ${counted[1]}“.`);
  if (/karalisk|royal/.test(s)) fail('Karališko flush (royal flush) atskirai neskaičiuoju. Artimiausias, kurį moku, yra „straight flush 5“.');
  s = s.replace(/vienos rusies is eiles|is eiles vienos rusies/g, 'straight flush').replace(/vienos (?:rusies|spalvos)/g, 'flush').replace(/\bis eiles\b/g, 'straight');
  s = digits(s).replace(/cards?\b/g, 'kortu');
  s = s.replace(/tuz[a-z]* tik (?:aukst|virs)[a-z]*/g, () => { q.aceLow = false; return ' ; '; }).replace(/tuz[a-z]* (?:ir|gali buti) zem[a-z]*/g, () => { q.aceLow = true; return ' ; '; });
  if (/tuz[a-z]* (?:tik )?zem/.test(s)) fail('Tūzo, kuris tik žemas, neskaičiuoju: tūzas būna aukštas ir žemas („tūzas gali būti žemas“) arba tik aukštas.');
  let deck = 0; const setDeck = v => { deck = Number(v); return ' ; '; };
  s = s.replace(/(?:\bis\s+)?(?:standartin[a-z]*\s+)?\b(\d+)\s*kort[a-z]*\s*kalad[a-z]*/g, (m, a) => setDeck(a)).replace(/kalad[a-z]*\s*(?:is|po|dydis|:)?\s*(24|32|36|52|54)\b(?:\s*kort[a-z]*)?/g, (m, a) => setDeck(a));
  // kai ranka jau nurodyta, „iš 48 kortų“ yra kaladė
  if (/\bsu\s+\d+\s*kort/.test(s)) s = s.replace(/\bis\s+(\d+)\s*kort[a-z]*/g, (m, a) => setDeck(a));
  s = s.replace(/(?:\bis\s+)?(\d+)\s*kalad[a-z]*/g, (m, a) => { q.D = Number(a); return ' ; '; }).replace(/\b(?:is|po)\s+(24|32|36|52|54)\b(?:\s*kort[a-z]*)?/g, (m, a) => setDeck(a)).replace(/kalad[a-z]*/g, ' ');
  s = s.replace(/be (?:dz|j)oker[a-z]*/g, ' ; ');
  if (/(?<!\d\s?)\b(?:dz|j)oker(?:iais|iai|ius|(?<!\bsu (?:dz|j)oker)iu)(?![a-z])/.test(s)) fail('Kiek džokerių? Parašykite skaičių, pvz., „2 džokeriai“.');
  s = s.replace(/(?:(?:\b(?:ir|su)\s+|\+\s*))?(\d+)?\s*(?:dz|j)oker[a-z]*/g, (m, a) => { q.J = a ? Number(a) : 1; return ' ; '; });
  if (deck === 54) { deck = 52; q.J = q.J || 2 * q.D; }
  if (deck) { if (deck % 4 || deck < 16 || deck > 52) fail(`Kaladės iš ${deck} kortų nesuprantu. Tinka 52, 36, 32, 24 ar kitas iš 4 dalus skaičius nuo 16 iki 52.`); q.R = deck / 4; }
  if (q.D < 1 || q.D > 8) fail('Kaladžių gali būti nuo 1 iki 8.'); if (q.J > 8) fail('Džokerių gali būti nuo 0 iki 8.');
  if (q.aceLow === null) q.aceLow = q.R === 13;
  // full house viduje „quads +3“ reiškia 4+3
  s = s.replace(/(full?\s*-?\s*(?:house|haus)[a-z]*)([^\n;.]*)/g, (m, a, b) => { const c = b.search(/flush|straight|str[ei]it|por(?:os|as|u)\b/); const x = c < 0 ? b : b.slice(0, c), y = c < 0 ? '' : b.slice(c); return a + x.replace(/quads?|kare|ketvert[a-z]*/g, ' 4 ').replace(/trips|trijul[a-z]*|\bset[a-z]*/g, ' 3 ').replace(/pora\b/g, ' 2 ') + y; });
  s = s.replace(/(\d+)\s*(?:-|–|—|\biki\b)\s*(\d+)/g, (m, a, b) => { a = +a; b = +b; return b > a && b - a < 30 ? Array.from({ length: b - a + 1 }, (_, i) => a + i).join(' ') : `${a} + ${b}`; });
  s = s.replace(/(\d)\s*,\s*(?=\d)/g, '$1 ').replace(/(\d)\s+ir\s+(?=\d)/g, '$1 ');
  // žodžiai -> ženklai
  const t = []; let i = 0;
  scan: while (i < s.length) {
    const rest = s.slice(i), edge = i === 0 || !/[a-z]/.test(s[i - 1]);
    if (edge) for (const [k, re] of KW) { const m = re.exec(rest); if (m && m.index === 0) { if (k === 'same3' || k === 'same4') t.push({ kw: 'same', fixed: +k[4] }); else t.push({ kw: k }); i += m[0].length; continue scan; } }
    let m = /^\d+/.exec(rest); if (m) { t.push({ n: Number(m[0]) }); i += m[0].length; continue; }
    m = /^[a-z]+/.exec(rest); if (m) { t.push({ w: m[0] }); i += m[0].length; continue; }
    if (/[\n;.,:!?]/.test(s[i])) t.push({ d: 1 }); else if (s[i] === '+') t.push({ plus: 1 }); i++;
  }
  // „tūzų porą“, „širdžių flush“, „pikų tūzą“ – viena sąlyga, o ne dvi atskiros
  t.forEach((x, i) => {
    if (!x.kw || !(SK.RANKS[x.kw] || SK.SUITS[x.kw])) return;
    // „flush 8 pikų“ – irgi viena sąlyga; du skaičiai tarp jų reiškia dvi atskiras („straight 5, 2 damos“)
    for (const d of [-1, 1]) { let j = i + d, numbers = 0; while (t[j] && (t[j].n !== undefined || /^(?:is|spalvos|rusies)$/.test(t[j].w || ''))) { if (t[j].n !== undefined) numbers++; j += d; } if (t[j] && t[j].kw && (numbers === 0 || (numbers === 1 && !(SK.RANKS[t[j].kw] || SK.SUITS[t[j].kw])))) fail('Kortų rango ar rūšies kartu su kombinacija (pvz., „tūzų pora“, „širdžių flush“, „pikų tūzas“) skaičiuoti nemoku. Klauskite, pvz., „2 tūzai“, „flush 5“ arba „5 širdys“.'); }
  });
  // rankos dydis
  const kwIn = (a, b) => t.slice(Math.max(a, 0), b).some(x => x.kw), firstKw = t.findIndex(x => x.kw); let best = null;
  t.forEach((x, i) => {
    if (x.n === undefined || !t[i + 1] || !/^kort/.test(t[i + 1].w || '')) return; const p = t[i - 1] || {}; if (p.n !== undefined || p.plus) return;
    let a = i, b = i; while (a > 0 && !t[a - 1].d) a--; while (b < t.length && !t[b].d) b++;
    let sc = 0; if (/^(su|turi|gaun|dalin|dalij|isdal|istrau|trauk|rankoj)/.test(p.w || '')) sc = 4; else if (p.w === 'is' && !(t[i - 2] && t[i - 2].kw)) sc = 3; else if (!kwIn(a, b)) sc = 2; else if (i < firstKw && t.slice(firstKw).some(y => y.n !== undefined)) sc = 1; else if (i < firstKw && BEFORE.has(t[firstKw].kw) && t.slice(i + 1, firstKw).some(y => y.n !== undefined)) sc = 1;
    if (sc && (!best || sc > best.sc)) best = { sc, i };
  });
  if (best) { q.n = t[best.i].n; t.splice(best.i, 2, { d: 1 }); }
  // skaičiai prie kiekvienos kombinacijos
  const add = x => { if (!q.targets.some(y => SK.targetLabel(y) === SK.targetLabel(x) && y.kind === x.kind)) q.targets.push(x); };
  t.forEach((x, i) => {
    if (!x.kw) return; const spec = SK.RANKS[x.kw] || SK.SUITS[x.kw];
    if (x.fixed) { add({ kind: 'same', k: x.fixed }); return; }
    // „flush 8 porų“: ar 8 yra flush dydis, ar porų skaičius?
    if (!BEFORE.has(x.kw) && t[i + 1] && t[i + 1].n !== undefined && t[i + 2] && t[i + 2].kw && !t[i + 2].fixed && BEFORE.has(t[i + 2].kw)) fail(`Neaišku, kam priklauso skaičius ${t[i + 1].n}. Kombinacijas atskirkite „ar“, „ir“ arba kableliu, pvz., „flush 8 ar 2 poros“.`);
    const fwd = () => { const o = []; let j = i + 1; for (; j < t.length && !t[j].d && !t[j].kw; j++) if (t[j].n !== undefined && !t[j].used) o.push(t[j]); if (t[j] && t[j].kw && !t[j].fixed && BEFORE.has(t[j].kw) && o.length && o[o.length - 1] === t[j - 1] && j - 1 > i + 1) o.pop(); return o; };
    const back = () => { const o = []; for (let j = i - 1; j >= 0 && !t[j].d && !t[j].kw; j--) if (t[j].n !== undefined && !t[j].used) o.unshift(t[j]); return o; };
    let l = BEFORE.has(x.kw) ? back() : fwd(); if (!l.length) l = BEFORE.has(x.kw) ? fwd() : back(); l.forEach(y => y.used = 1);
    const ns = l.map(y => y.n);
    if (x.kw !== 'full' && !BEFORE.has(x.kw) && t[i + 2] && t[i + 2].plus) fail('„+“ po kombinacijos dydžio suprantu tik prie full house (pvz., „full house 4+3“).');
    if (x.kw === 'full') {
      const pr = []; for (let j = i + 1; j < t.length && !t[j].d && !t[j].kw; j++) if (t[j].plus && t[j - 1].n !== undefined && t[j + 1] && t[j + 1].n !== undefined) pr.push([t[j - 1].n, t[j + 1].n]);
      for (let j = i + 1; j + 2 < t.length && !t[j].d && !t[j].kw; j++) if (t[j].plus && t[j + 2].plus) fail('Full house moku tik iš dviejų grupių, pvz., „4+3“.');
      if (!pr.length) pr.push(ns.length > 1 ? ns.slice(0, 2) : [3, 2]);
      if (!pr.length || (ns.length === 1)) warn.push('Full house reikia dviejų skaičių, pvz. 4+3. Ėmiau 3+2.');
      pr.forEach(([a, b]) => { if (a < 1 || b < 1) fail('Full house grupės turi būti bent po 1 kortą.'); add({ kind: 'full', a: Math.max(a, b), b: Math.min(a, b) }); });
    } else if (spec) (ns.length ? ns : [1]).forEach(k => add({ kind: 'spec', what: x.kw, k }));
    else (ns.length ? ns : [{ pairs: 1, same: 2 }[x.kw] || 5]).forEach(k => k > 0 ? add({ kind: x.kw, k }) : fail('Kombinacijos dydis turi būti bent 1.'));
  });
  const left = t.filter(x => x.n !== undefined && !x.used).map(x => x.n); if (left.length) warn.push(`Šių skaičių nepanaudojau: ${left.join(', ')}. Patikrink, ar gerai supratau.`);
  if (!q.targets.length) { q.targets = [{ kind: 'pairs', k: 1 }, { kind: 'pairs', k: 2 }, { kind: 'same', k: 3 }, { kind: 'straight', k: 5 }, { kind: 'flush', k: 5 }, { kind: 'full', a: 3, b: 2 }, { kind: 'same', k: 4 }, { kind: 'sf', k: 5 }]; warn.push('Kombinacijų nenurodei, todėl suskaičiavau įprastas pokerio kombinacijas.'); }
  if (!q.n) { q.n = 5; warn.push('Kortų skaičiaus rankoje nenurodei – ėmiau 5. Gali parašyti, pvz., „su 15 kortų“.'); }
  if (q.targets.length > 1 && q.targets.some(y => y.k === 0)) fail('„0“ (nė vieno) suprantu tik atskirame klausime, pvz., „su 5 kortom 0 tūzų“. Lyginkite ar junkite be jo.');
  if (q.targets.length > 60) fail('Vienu metu skaičiuoju iki 60 kombinacijų.');
  if (q.n > 60) fail('Rankoje gali būti iki 60 kortų.');
  return { q, warn };
};

const OR_EQUAL = (word) => new RegExp(`(?:${word})[^,.;]*?\\b(?:ar|arba|ir)\\s+lyg|(?:${word})[a-z]*\\s+(?:(?:nei|uz)\\s+)?lyg|\\blyg[a-z]*\\s+(?:ar|arba|ir)\\s+(?:${word})`);
const AT_LEAST = OR_EQUAL('daugiau|didesn|virs'), AT_MOST = OR_EQUAL('maziau|mazesn');
const cmpOf = given => { const s = given.replace(/([<>])\s+=|=\s+([<>])/g, (m, a, b) => `${a || b}=`); return /(ne daugiau|daugiausia|nedaugiau|<=|=<|≤)/.test(s) || AT_MOST.test(s) ? ['le', 0] : /(ne maziau|nemaziau|bent|maziausiai|>=|=>|≥)/.test(s) || AT_LEAST.test(s) || /\d\s*\+(?!\s*\d)/.test(s) ? ['ge', 0] : /(daugiau|didesn|virs|>)/.test(s) ? ['ge', 1] : /(maziau|mazesn|<)/.test(s) ? ['le', -1] : /(tiksliai|lygi|lygiai|=)/.test(s) ? ['eq', 0] : null; };
const NONE = /\bn[ei]i? (?:vien|karto)[a-z]*/g;
const FACE_WORDS = /(?:vienet|dvejet|trejet|ketvert|penket|seset|septynet|astuonet|devynet)[a-z]*/g;
const parseDice = s => {
  const given = digits(s);
  // viena sąlyga: suma, vienodi arba vienas akių skaičius; kitaip kuri nors dingtų tylomis
  if ((/sum/.test(s) ? 1 : 0) + (/vienod/.test(s) ? 1 : 0) + (s.match(FACE_WORDS) || []).length > 1) fail('Klausime kelios sąlygos iš karto, o moku tik vieną: sumą, vienodų skaičių arba vieno akių skaičiaus pasikartojimą (pvz., „3 kauliukai, suma bent 10“).');
  if (/\d\s*d\s*\d+\s*[+-]\s*\d/.test(s)) fail('Priedo prie sumos (pvz., „2d6+3“) neskaičiuoju.');
  s = digits(s.replace(NONE, ' tiksliai 0 ')); let n = 1, sides = 6, m;
  if ((m = /(\d+)\s*d\s*(\d+)/.exec(s))) { n = +m[1]; sides = +m[2]; s = s.replace(m[0], ' '); } else if ((m = /(\d+)\s*(?:[a-z]+\s+)?kauliuk[a-z]*/.exec(s))) { n = +m[1]; s = s.replace(m[0], ' '); }
  if ((m = /(?:po\s+)?(\d+)\s*(?:sien|pus)[a-z]*/.exec(s))) { sides = +m[1]; s = s.replace(m[0], ' '); }
  if (/\b(?:ar|arba|ir)\s+(?:daugiau|maziau)\b(?!\s+(?:nei|kaip|uz))/.test(s)) fail('„… ar daugiau / ar mažiau“ suprantu ne visada teisingai. Rašykite „bent 10“ arba „ne daugiau kaip 10“.');
  const c = cmpOf(s), q = { n, s: sides };
  // „10 kartų“, „15 metimų“ nėra akių suma; „šešetas bent 2 kartus“ – tik kai ne daugiau, nei kauliukų
  if ((m = /(\d+)\s*(?:(metim|bandym)[a-z]*|kart(?:a|as|u|us|ai)\b)/.exec(s)) && +m[1] > 1 && (m[2] || !s.match(FACE_WORDS) || +m[1] > n)) fail(`Nesupratau, ką reiškia „${m[0]}“: apie pakartotinius kauliukų metimus neskaičiuoju.`);
  // „metami 2 kartus“, „kauliukus 2 kartus“ – pakartoti metimai, o ne kiek kartų iškrito akis
  if (/(?:\b(?:met(?:a|am|ame|ami|ant|u|amas|ama|ate)|mes(?:ti|iu|im|ime|damas)|ridena[a-z]*)|kauliuk[a-z]*)\s+(?:po\s+)?(?:[2-9]|\d{2,})\s*kart|\b(?:[2-9]|\d{2,})\s*kart(?:a|as|u|us|ai)\s+(?:is eiles\s+)?(?:metam|metant|metu|mesti|ridena)/.test(given)) fail('Apie pakartotinius kauliukų metimus neskaičiuoju. Klauskite apie vieną metimą, pvz., „3 kauliukai, bent 1 šešetas“.');
  if (/sum/.test(s)) { m = /\d+/.exec(s.replace(/^[^]*?sum/, '')) || /\d+/.exec(s); if (!m) return { ...q, mode: 'dist' }; const [k, d] = c || ['eq', 0]; return { ...q, mode: 'sum', cmp: k, k: +m[0] + d }; }
  if ((m = /(\d+)?\s*vienod/.exec(s))) { const [k, d] = c || ['ge', 0]; if (k === 'le') fail('Apie vienodus moku tik „bent“ ir „tiksliai“, ne „ne daugiau“ ar „mažiau“.'); const v = (m[1] ? +m[1] : /visi/.test(s) ? n : 2) + d; if (v < 2) fail('Vienodų turi būti bent 2.'); return { ...q, mode: 'same', cmp: k === 'eq' ? 'eq' : 'ge', k: v, assumed: !c && Boolean(m[1]) }; }
  const F = [['vienet', 1], ['dvejet', 2], ['trejet', 3], ['ketvert', 4], ['penket', 5], ['seset', 6], ['septynet', 7], ['astuonet', 8], ['devynet', 9]], f = F.find(x => s.includes(x[0]));
  if (f) { m = /(\d+)\s*[a-z]*et/.exec(s) || /\d+/.exec(s); const [k, d] = c || ['ge', 0]; const times = m ? +(m[1] || m[0]) : 1; return { ...q, mode: 'face', face: f[1], cmp: !c && times === 0 ? 'eq' : k, k: times + d, assumed: !c && times > 0 && Boolean(m) }; }
  if (/\d/.test(s)) fail('Nesupratau, ko ieškoti metant kauliukus. Pvz.: „3 kauliukai, suma bent 15“, „5 kauliukai, bent 2 šešetai“, „4 kauliukai, 3 vienodi“.');
  return { ...q, mode: 'dist' };
};
const parseTrials = s => {
  s = digits(s.replace(NONE, ' tiksliai 0 ')); let m, p, what = 'sėkm.', n;
  if (/monet/.test(s)) { p = rat(1n, 2n); what = 'herbai'; } 
  const coins = /(\d+)\s*monet/.exec(s), times = /(\d+)\s*(?:kart|metim)/.exec(s);
  if (coins && times && +coins[1] > 1 && +times[1] > 1) fail(`Neaišku, kiek bandymų: „${coins[0]}“ ar „${times[0]}“. Parašykite vieną skaičių, pvz., „10 monetų“.`);
  if ((m = new RegExp(`(?:tikimyb|sans|sekm)[a-z]*\\s*(?:yra|=|:|po|lygi)?\\s*(\\d+)\\s*(?:/|\\bis\\b)\\s*(\\d+)`).exec(s))) { if (!+m[2]) fail('Dalyba iš nulio.'); p = rat(BigInt(m[1]), BigInt(m[2])); }
  else if ((m = /(\d+(?:[.,]\d+)?)\s*(?:%|proc[a-z]*)/.exec(s))) p = R.div(num(m[1]), rat(100n)); else if ((m = /(?:tikimyb|sans)[a-z]*\s*(?:yra|=|:)?\s*(\d+(?:[.,]\d+)?)/.exec(s))) p = num(m[1]);
  if (m && p && p.n === p.d && !/%|proc|\/|\bis\b/.test(m[0])) fail('Tikimybė 1 reikštų 100 %. Parašykite ją su „%“ arba trupmena, pvz., „1/6“.');
  if (m) s = s.replace(m[0], ' ; '); if (!p) return null;
  if (/(?<![\d,.])\d+[.,]\d+(?![,.]?\d)/.test(s) || /(?:^|[\s(])[-−–]\s*\d/.test(s)) fail('Bandymų ir sėkmių skaičius turi būti sveikas ir neneigiamas.');
  m = /(\d+)\s*(?:bandym|kart|monet|metim|suvi|zaidim)[a-z]*/.exec(s); if (!m) fail('Kiek bandymų? Pvz.: „20 bandymų, tikimybė 30 %, bent 8 sėkmės“.'); n = +m[1]; s = s.replace(m[0], ' ; ');
  // „3 ar 4 kartus“, „3-5 kartus“: atsakyti tik apie pirmą skaičių būtų kitas klausimas
  if ((s.replace(/\b1\s*monet[a-z]*/g, ' ').match(/\d+/g) || []).length > 1) fail('Skaičių daugiau, nei moku panaudoti. Klauskite apie vieną: „bent 3“, „tiksliai 4“ arba „ne daugiau kaip 5“.');
  const given = cmpOf(s), [c, d] = given || ['ge', 0]; m = /\d+/.exec(s); const k = m ? +m[0] : 1;
  return { n, p, cmp: !given && k === 0 ? 'eq' : c, k: k + d, what, assumed: !given && k > 0 && Boolean(m) };
};

// ---------- deriniai, gretiniai (variacijos), kėliniai ----------
const CN = { C: 'Deriniai (tvarka nesvarbi)', A: 'Gretiniai, arba variacijos (tvarka svarbi)', P: 'Kėliniai (visų elementų perstatymai)' };
const listCombos = (type, rep, items, k, lim) => {
  const out = [], cur = [], used = new Set(), n = items.length;
  const go = from => { if (out.length >= lim) return; if (cur.length === k) { out.push(cur.map(i => items[i]).join(' ')); return; } // derinyje paskutinės vietos negali būti per arti galo: kitaip perrenkami visi aklavietės poaibiai
  const end = type === 'C' && !rep ? n - (k - cur.length) + 1 : n; for (let i = type === 'C' ? from : 0; i < end; i++) { if (type !== 'C' && !rep && used.has(i)) continue; cur.push(i); used.add(i); go(type === 'C' ? (rep ? i : i + 1) : 0); cur.pop(); if (!rep) used.delete(i); } };
  go(0); return out;
};
const comboResult = (type, n, k, rep, items) => {
  if (n > 1e6 || k > 20000) fail('Per dideli skaičiai: elementų iki 1 000 000, renkama iki 20 000.');
  let v, f, sub;
  if (type === 'P') { k = n; if (rep) { type = 'A'; } }
  if (type === 'P') { v = SK.factBig(BigInt(n)); f = `P(${n}) = ${n}!`; }
  else if (type === 'C') { const m = rep ? n + k - 1 : n; if (Math.min(k, m - k) > 20000) fail('Per dideli skaičiai.'); v = binom(m, k); f = rep ? `C(${n} + ${k} − 1; ${k}) = C(${m}; ${k})` : k > n ? 'renkama daugiau, nei yra' : `C(${n}; ${k}) = ${n}! / (${k}! · ${n - k > -1 ? n - k : `(${n}−${k})`}!)`; }
  else if (rep) { v = C.pow(I(n), I(k)).a.n; f = `${n}^${k}`; } else { v = k > n ? 0n : prodRange(n - k + 1, n); f = k > n ? 'renkama daugiau, nei yra' : `A(${n}; ${k}) = ${n}! / ${n - k}!`; }
  const steps = [{ h: CN[type] + (rep ? ', su pasikartojimais' : ''), l: [f] }];
  if (type !== 'P' && !rep && k <= n && k > 0 && k <= 12) { const top = Array.from({ length: k }, (_, i) => n - i).join(' · '); steps[0].l.push(type === 'C' ? `= (${top}) / (${Array.from({ length: k }, (_, i) => k - i).join(' · ')})` : `= ${top}`); }
  if (type === 'P' && n <= 12 && n > 1) steps[0].l.push('= ' + Array.from({ length: n }, (_, i) => n - i).join(' · '));
  steps[0].l.push('= ' + short(fmtInt(v), 400));
  const names = items || (n <= 60 ? Array.from({ length: n }, (_, i) => String(i + 1)) : null), LIM = 1000;
  const list = names && v > 0n && k > 0 && v * BigInt(k) <= 2000000n && k <= 60 ? listCombos(type === 'P' ? 'A' : type, rep, names, k, LIM) : null;
  return { type: 'Variantai', title: type === 'P' ? `${n} elementų` : `iš ${n} po ${k}`, answer: fmtInt(v), sub: CN[type] + (rep ? ', su pasikartojimais' : ', be pasikartojimų'), steps, notes: [], extra: SK.digitsOf(v) > 15 ? [`Skaitmenų: ${SK.digitsOf(v)}`, `≈ ${SK.fmtSig(rat(v), 10)}`] : [], list: list && { total: fmtInt(v), items: list, cut: v > BigInt(LIM) } };
};
const parseCombo = (s, orig) => {
  const type = /derin|kombinacij|\bporu\b|komand/.test(s) ? 'C' : /gretin|variacij|variscij/.test(s) ? 'A' : /kelin|perstat|permutac/.test(s) ? 'P' : null; if (!type) return null;
  const rep = /pasikartoj|kartojim|kartotin/.test(s) && !/be (?:pasi)?karto/.test(s); let m, items = null;
  // žodis eina po „žodžio“ ar „raidžių“; „iš“ ir patys tie žodžiai nėra perstatomas žodis
  const TASK_WORD = '(?:is|su|be|po|raidz[a-z]*|zodz[a-z]*|perstat[a-z]*|kelin[a-z]*|permutac[a-z]*|derin[a-z]*|variacij[a-z]*|gretin[a-z]*|kombinacij[a-z]*|skirting[a-z]*)(?![\\p{L}\\d])';
  if (type === 'P' && (m = /(?:zodz[a-z]*|zodis)\s+is\s+(\d+)\s+(?:skirting[a-z]*\s+)?(?:raidz|raides)/.exec(s))) fail(`Žodis iš ${m[1]} raidžių: jei visos raidės skirtingos, rašykite „kėliniai ${m[1]}“, o jei kartojasi – parašykite patį žodį, pvz., „kėliniai žodžio MAMA“.`);
  // „žodžio X“ įvardija patį žodį X, koks jis bebūtų; kitur užduoties žodžiai juo nelaikomi
  if (type === 'P' && (m = /zodzio\s+[„"“']?([\p{L}\d]+)/u.exec(s) || new RegExp(`(?:zodz[a-z]*|raidz[a-z]*)\\s+(?:is\\s+)?(?:raidz[a-z]*\\s+)?[„"“']?(?!${TASK_WORD})([\\p{L}\\d]+)(?!\\s*,)`, 'u').exec(s))) {
    if (/\bpo\s+\d/.test(s)) fail('Kėliniai perstato visas raides. Jei renkate po kelias, skaičiuoti iš žodžio nemoku.');
    const w = [...orig.slice(m.index + m[0].length - m[1].length, m.index + m[0].length)], c = {}; w.forEach(x => { x = x.toUpperCase(); c[x] = (c[x] || 0) + 1; });
    const den = Object.values(c).reduce((a, b) => a * fact(b), 1n), v = fact(w.length) / den, dup = Object.values(c).filter(x => x > 1);
    return { type: 'Variantai', title: `Žodis ${w.join('').toUpperCase()}`, answer: fmtInt(v), sub: 'Skirtingų raidžių perstatymų', notes: [], steps: [{ h: 'Kėliniai su vienodomis raidėmis', l: [`${w.length} raidės: ${Object.entries(c).map(([a, b]) => `${a}×${b}`).join(', ')}`, `${w.length}!${dup.length ? ` / (${dup.map(x => x + '!').join(' · ')})` : ''} = ${fmtInt(v)}`] }] };
  }
  if ((m = /(?:\bis|:)\s+([\p{L}\d]+(?:\s*,\s*[\p{L}\d]+)+)/u.exec(s))) { const st = m.index + m[0].length - m[1].length; items = orig.slice(st, st + m[1].length).split(/\s*,\s*/); s = s.replace(m[0], ` is ${items.length} `); }
  if (type === 'P') {
    if (/\bpo\s+\d/.test(s)) fail('Kėliniai perstato visus elementus. Jei renkate po k, rašykite „gretiniai iš 4 po 2“.');
    // vienodi išvardyti elementai vienas nuo kito nesiskiria, kaip ir raidės žodyje
    if (items && new Set(items).size < items.length) {
      const c = {}; items.forEach(x => { c[x] = (c[x] || 0) + 1; });
      const v = fact(items.length) / Object.values(c).reduce((a, b) => a * fact(b), 1n), dup = Object.values(c).filter(x => x > 1);
      return { type: 'Variantai', title: `${items.length} elementai, iš jų pasikartojančių yra`, answer: fmtInt(v), sub: 'Skirtingų perstatymų', notes: [], steps: [{ h: 'Kėliniai su vienodais elementais', l: [`Elementai: ${Object.entries(c).map(([a, b]) => `${a}×${b}`).join(', ')}`, `${items.length}! / (${dup.map(x => x + '!').join(' · ')}) = ${fmtInt(v)}`] }] };
    }
  } else if (items && new Set(items).size < items.length) fail('Sąraše yra vienodų elementų, o taip moku skaičiuoti tik kėlinius (perstatymus).');
  s = digits(s); let n, k;
  if ((m = /(\d+)\s*(?:[a-z]+\s+){0,3}is\s+(\d+)/.exec(s))) { k = +m[1]; n = +m[2]; }
  if ((m = /is\s+(\d+)[^\d]*?\bpo\s+(\d+)/.exec(s))) { n = +m[1]; k = +m[2]; } else if ((m = /\bpo\s+(\d+)[^\d]*?is\s+(\d+)/.exec(s))) { k = +m[1]; n = +m[2]; }
  if (n === undefined && (m = /(\d+)[^\d]+?(\d+)/.exec(s))) { n = Math.max(+m[1], +m[2]); k = Math.min(+m[1], +m[2]); }
  if (n === undefined && (m = /\d+/.exec(s))) { n = +m[0]; if (/\bporu\b/.test(s)) k = 2; }
  if (n === undefined) fail('Trūksta skaičių. Pvz.: „deriniai iš 10 po 3“ arba „kėliniai 8“.');
  if (type !== 'P' && k === undefined) fail('Po kiek rinkti? Pvz.: „variacijos iš 10 po 3“.');
  return comboResult(type, n, k, rep, items);
};

// ---------- procentai ----------
const money = r => fmtR(r).includes('/') ? '≈ ' + SK.fmtSig(r, 12) : fmtR(r);
const parsePercent = s => {
  const P = '\\s*(?:%|proc[a-z]*)'; let m; const r = (answer, l, sub = '', title = l[l.length - 1].replace(/\s*=.*$/, '')) => ({ type: 'Procentai', title, answer, sub, notes: [], steps: [{ h: 'Skaičiavimas', l }] }), H = rat(100n);
  // šios taisyklės – tik klausimams apie procentus: „100/8“ ar „10 minus 3 plius 2“ yra ne jų reikalas
  if (!/%|proc|pvm|palukan|pakit|pokyt|skirtum|padidej|sumazej|pasikeit|isaug|nukrit/.test(s)) return null;
  if (/\d\s*\/\s*\d/.test(s)) fail('Trupmenų procentų uždaviniuose neskaičiuoju. Rašykite dešimtainį skaičių, pvz., „0,5“.');
  if (/palukan/.test(s) && /(?:^|\s)[-−]\s*\d/.test(s)) fail('Neigiamoms sumoms palūkanų neskaičiuoju.');
  if (/palukan/.test(s) && (m = new RegExp(`${NUM}[^\\d%]*?${NUM}${P}[^\\d]*?(\\d+)\\s*(?:m\\b|met)`).exec(s))) {
    const a = num(m[1]), p = num(m[2]), y = Number(m[3]); if (y > 1000) fail('Metų gali būti iki 1000.'); const g = R.add(rat(1n), R.div(p, H)), v = R.mul(a, { n: g.n ** BigInt(y), d: g.d ** BigInt(y) }), c = SK.C && FNround(v);
    return r(c, [`Sudėtinės palūkanos, skaičiuojamos kartą per metus`, `${fmtR(a)} · (1 + ${fmtR(p)}/100)^${y} ≈ ${c}`, `Uždirbta palūkanų: ${FNround(R.sub(v, a))}`], `Suma po ${y} m.`, `${fmtR(a)}, ${fmtR(p)} % per metus, ${y} m., sudėtinės palūkanos`);
  }
  if (/palukan/.test(s) && /\d+\s*(?:m\b|met)/.test(s)) fail('Palūkanas su metais suprantu tik tokia tvarka: „palūkanos 1000 eurų 5% 10 metų“.');
  if ((m = new RegExp(`${NUM}\\s*(?:yra|sudaro)\\s*kiek${P}\\s*(?:nuo|is)\\s*${NUM}`).exec(s)) || (m = new RegExp(`kiek${P}\\s*(?:yra|sudaro)?\\s*${NUM}\\s*(?:yra|sudaro)?\\s*(?:nuo|is)\\s*${NUM}`).exec(s))) { const a = num(m[1]), b = num(m[2]), v = R.mul(R.div(a, b), H); return r(money(v) + NB + '%', [`${fmtR(a)} / ${fmtR(b)} · 100 % = ${money(v)} %`], '', `kiek procentų ${fmtR(a)} sudaro nuo ${fmtR(b)}`); }
  if (/pakit|pokyt|skirtum|padidej|sumazej|pasikeit|isaug|nukrit/.test(s) && (m = new RegExp(`nuo\\s*${NUM}[^\\d-]*?iki\\s*${NUM}`).exec(s))) { if (!/%|proc|pokyt|pakit/.test(s) && /skirtum|\bkiek\b/.test(s)) fail('Ar klausiate, kiek procentų pasikeitė, ar skirtumo skaičiais? Rašykite „kiek procentų padidėjo nuo 80 iki 100“ arba „100 - 80“.'); const a = num(m[1]), b = num(m[2]), v = R.mul(R.div(R.sub(b, a), R.abs(a)), H); return r((v.n > 0n ? money(v).replace(/^(≈ )?/, '$1+') : money(v)) + NB + '%', [`(${fmtR(b)} − ${fmtR(a)}) / ${fmtR(R.abs(a))} · 100 % = ${money(v)} %`], v.n > 0n ? 'Padidėjo' : v.n < 0n ? 'Sumažėjo' : 'Nepakito', `pokytis nuo ${fmtR(a)} iki ${fmtR(b)} procentais`); }
  if (/nuolaid|atpig|pabrang|padidej|sumazej|nukrit/.test(s) && /\bkiek\s+(?:(?:ji|jis|tada|pries\s+tai|anksciau)\s+)*(?:kainavo|buvo)(?![a-z]|\s*\d)/.test(s)) fail('Klausiate kainos prieš pakeitimą. Jos tylomis neskaičiuoju: jei po 25 % nuolaidos kaina 60, rašykite „60 / 0,75“.');
  if (/nuolaid|atpig/.test(s)) {
    if ([...s.matchAll(new RegExp(`${NUM}${P}`, 'g'))].some(x => R.num(num(x[1])) > 100)) fail('Kaina negali atpigti daugiau kaip 100 %.');
    // „3 prekės su 20% nuolaida“ – trys prekės, o ne 3 eurų kaina
    const item = '(?:prek|bat|keln|daikt|bilet|knyg|marskin|suknel|strik|megztin|telefon|televizor|kompiuter|paslaug)[a-z]*';
    const counted = new RegExp(`(?<![\\d.,])\\d+\\s+${item}|(?<![a-z])${item}\\s+\\d+(?![\\d.,]|\\s*(?:%|proc|eur|€))`);
    if (counted.test(s) && !/\d\s*(?:eur|€)/.test(s)) fail('Neaišku, ar skaičius yra kaina, ar prekių kiekis. Parašykite kainą su „eur“, pvz., „80 eur prekė su 20% nuolaida“.');
  }
  const after = new RegExp(`\\bpo\\s+${NUM}${P}`).test(s) || /\bpo\s+(?:nuolaid|padidin|pabrang|atpig|sumazin|pakel|brangim|pigim)/.test(s);
  // „kiek bus 100 po 10 % pabrangimo“ – aišku; „80 eurų po 25 % nuolaidos“ – kaina prieš ar po?
  if (after && !/\b(?:kiek (?:bus|kainuos|kainuotu|reikes moketi)|kokia bus)\b/.test(s)) fail('Neaišku, ar suma yra kaina prieš pakeitimą, ar po jo. Jei prieš, rašykite, pvz., „80 minus 25%“ (ar „plius“); jei po, pradinę kainą gausite padaliję, pvz., „80 / 0,75“.');
  if (new RegExp(`\\biki\\s+${NUM}${P}`).test(s)) fail('„iki N %“ ir „po N %“ suprantu ne taip, kaip gali būti parašyta. Rašykite, pvz., „20% nuo 80“, „80 minus 20%“ arba „80 plius 20%“.');
  const vat = /\bpvm\b/.test(s), more = /padidin|pakel|prided|pridek|\bplius\b|pabrang/.test(s), dn = /sumazin|nuolaid|atim|atpig|\bminus\b/.test(s);
  if (vat && /pvm\s*(?:yra|sudaro|=)\s*\d+(?:[.,]\d+)?(?!\d|[.,]\d|\s*(?:%|proc))/.test(s)) fail('Žinomas tik PVM dydis. Sumą be PVM gausite padaliję, pvz., „21 / 0,21“.');
  if (vat && /\b(?:su|be|is)\s+(?:\d+(?:[.,]\d+)?\s*(?:%|proc[a-z]*)\s*)?pvm|iskaic|kiek\b[^%\d]*\bpvm/.test(s)) fail('Apie PVM dalį sumoje ar kainą be PVM neaišku, nuo kokios sumos skaičiuoti. Rašykite, pvz., „21% nuo 100“, „100 plius 21%“ arba „121 / 1,21“.');
  if (vat && dn) fail('„Atimti PVM“ gali reikšti du dalykus: kainą be PVM arba 21 % mažesnę sumą. Rašykite „121 / 1,21“ arba „121 minus 21%“.');
  if (more && dn) fail('Klausime ir pridėjimas, ir atėmimas – skaičiuoju tik vieną veiksmą. Klauskite po vieną.');
  const up = more || vat;
  if (/\b(?:nuo|is)\s+(?:minus\b|[-−]\s*\d)/.test(s)) fail('Procentų nuo neigiamo skaičiaus neskaičiuoju.');
  if ((m = new RegExp(`${NUM}${P}(?:\\s+(?!(?:nuo|is)\\b)[a-z]+){0,2}?\\s*\\b(nuo|is)\\s*${NUM}`).exec(s))) {
    const p = num(m[1]), a = num(m[3]), v = R.div(R.mul(a, p), H), part = `${fmtR(a)} · ${fmtR(p)} / 100 = ${fmtR(v)}`;
    // „atimk 20% iš 150“ vienareikšmiška; kiti veiksmai prie „% nuo“ – ne
    if (dn && m[2] === 'is' && /\batim/.test(s) && !/sumazin|nuolaid|atpig|\bminus\b/.test(s)) return r(fmtR(R.sub(a, v)), [part, `${fmtR(a)} − ${fmtR(v)} = ${fmtR(R.sub(a, v))}`], '', `${fmtR(a)} − ${fmtR(p)} %`);
    if (dn) fail('Neaišku, ar klausiate nuolaidos dydžio, ar kainos su nuolaida. Rašykite „20% nuo 150“ (dydis) arba „150 minus 20%“ (kas lieka).');
    if (more) fail('Klausime ir „% nuo“, ir pridėjimas, todėl neaišku, ko klausiate. Rašykite „15% nuo 200“ (dalis) arba „200 plius 15%“ (suma su priedu).');
    return r(fmtR(v), [part], '', `${fmtR(p)} % nuo ${fmtR(a)}`);
  }
  if ((up || dn) && (m = new RegExp(`${NUM}${P}`).exec(s))) { const p = num(m[1]), x = new RegExp(NUM).exec(s.replace(m[0], ' ')); if (x) { const a = num(x[1]), d = R.div(R.mul(a, p), H), v = up ? R.add(a, d) : R.sub(a, d); return r(fmtR(v), [`${fmtR(p)} % nuo ${fmtR(a)} = ${fmtR(d)}`, `${fmtR(a)} ${up ? '+' : '−'} ${fmtR(d)} = ${fmtR(v)}`], '', `${fmtR(a)} ${up ? '+' : '−'} ${fmtR(p)} %`); } }
  return null;
};
const FNround = r => { const n = r.n * 100n, q = (2n * n + r.d) / (2n * r.d), s = q.toString().padStart(3, '0'); return fmtInt(BigInt(s.slice(0, -2))) + ',' + s.slice(-2); };

// ---------- lygtys ----------
const eqResult = parts => {
  const es = parts.map(p => { const n = SK.parse(p); if (n.t !== 'eq') fail('Kiekvienoje lygtyje turi būti ženklas „=“.'); return n; });
  const polys = es.map(e => SK.toPoly({ t: 'b', o: '-', a: e.a, b: e.b })), vars = [...new Set(polys.flatMap(p => [...p.keys()].flatMap(k => [...k])))].sort();
  const steps = [], res = { type: 'Lygtys', title: es.map(SK.str).join('; '), notes: [], steps: [{ h: 'Sprendimas', l: steps }] };
  if (es.length === 1 && vars.length <= 1) {
    const v = vars[0], P = polys[0];
    if (!v) { const ok = !P.size; if (!SK.hasVar(es[0])) return { ...res, answer: ok ? 'Lygybė teisinga' : 'Lygybė neteisinga', sub: '' }; steps.push('Nežinomasis susiprastina.'); return { ...res, answer: ok ? 'Tinka bet kuris skaičius' : 'Sprendinių nėra', sub: '' }; }
    const deg = Math.max(...[...P.keys()].map(k => k.length)), c = Array.from({ length: deg + 1 }, (_, k) => P.get(v.repeat(k)) || I(0));
    steps.push(`Viską perkėlus į vieną pusę: ${SK.polyText(c, v)} = 0`);
    const roots = SK.solvePoly(c, v, steps), line = (r, i) => `${v}${roots.length > 1 ? '₀₁₂₃₄₅₆₇₈₉'[(i + 1) % 10] && String(i + 1).replace(/\d/g, d => '₀₁₂₃₄₅₆₇₈₉'[d]) : ''} ${r.form ? `= ${r.form} ≈ ${SK.fmt({ ...r.v, a: SK.roundSig(r.v.a, 15), b: SK.roundSig(r.v.b, 15) })}` : `${r.v.x ? '≈' : '='} ${r.v.x ? fmt({ ...r.v, a: SK.roundSig(r.v.a, 15), b: SK.roundSig(r.v.b, 15) }) : fmt(r.v)}`}${r.m > 1 ? ` (kartotinė, ${r.m} k.)` : ''}`;
    const L = roots.map(line); steps.push(...L); return { ...res, answer: L.join('\n'), sub: roots.some(r => !SK.isReal(r.v)) ? 'Dalis sprendinių menamieji (i = √−1).' : '' , check: roots.map(r => ({ v: r.v, x: r.v.x })) };
  }
  if (polys.some(p => [...p.keys()].some(k => k.length > 1))) fail('Kelių nežinomųjų sistemas sprendžiu tik tiesines (be x², xy ir pan.).');
  let M = polys.map(p => [...vars.map(v => p.get(v) || I(0)), C.neg(p.get('') || I(0))]), r = 0; const piv = [];
  vars.forEach((v, j) => { const k = M.findIndex((row, i) => i >= r && !SK.isZero(row[j])); if (k < 0) return; [M[r], M[k]] = [M[k], M[r]]; M[r] = M[r].map(z => z); const d = M[r][j]; M[r] = M[r].map(z => C.div(z, d)); M = M.map((row, i) => { if (i === r || SK.isZero(row[j])) return row; const f = row[j]; return row.map((z, c) => C.sub(z, C.mul(f, M[r][c]))); }); piv.push(j); r++;
    steps.push(`Išreiškus ${v}: ` + M.filter(row => row.some(z => !SK.isZero(z))).map(row => rowText(row, vars)).join(';  ')); });
  if (M.some(row => row.slice(0, -1).every(SK.isZero) && !SK.isZero(row[row.length - 1]))) return { ...res, answer: 'Sprendinių nėra', sub: 'Lygtys prieštarauja viena kitai.' };
  if (piv.length < vars.length) return { ...res, answer: 'Be galo daug sprendinių', sub: M.slice(0, r).map(row => rowText(row, vars)).join('; ') };
  return { ...res, answer: vars.map((v, i) => `${v} ${M[i][vars.length].x ? '≈' : '='} ${fmt(M[i][vars.length])}`).join('\n'), sub: 'Vienintelis sprendinys' };
};
const rowText = (row, vars) => { let s = ''; row.slice(0, -1).forEach((z, i) => { if (SK.isZero(z)) return; const neg = SK.isReal(z) && z.a.n < 0n; let t = short(fmt(neg ? C.neg(z) : z)); if (t === '1') t = ''; else if (/[/ ]/.test(t)) t = `(${t})`; s += (s ? (neg ? ' − ' : ' + ') : neg ? '−' : '') + t + vars[i]; }); return `${s || '0'} = ${short(fmt(row[row.length - 1]))}`; };

// ---------- reiškiniai ----------
const exprResult = src => {
  const n = SK.parse(src), log = [];
  try {
    const v = SK.evalNode(n, log); let extra = SK.valueLines(v);
    const doubled = x => !!x && typeof x === 'object' && (x.t === 'p' && x.o === '!!' || [x.a, x.b, ...(x.args || [])].some(doubled));
    if (doubled(n)) extra.unshift('„!!“ – dvigubas faktorialas: n · (n − 2) · (n − 4) · … (pvz., 5!! = 5 · 3 · 1). Faktorialo faktorialas rašomas „(5!)!“.');
    if (n.t === 'f' && n.v === 'sqrt' && v.x && n.args[0].t === 'n' && n.args[0].v.a.d === 1n && SK.isReal(n.args[0].v)) { const [k, m] = SK.surd(SK.babs(n.args[0].v.a.n)); if (k > 1n) extra.unshift(`Suprastinta: ${fmtInt(k)}√${fmtInt(m)}${n.args[0].v.a.n < 0n ? '·i' : ''}`); }
    return { type: 'Skaičiavimas', title: SK.str(n), answer: (v.x ? '≈ ' : '') + fmt(v), sub: v.x ? 'Apytikslė reikšmė, 30 reikšminių skaitmenų tikslumu' : SK.isReal(v) ? '' : 'Kompleksinis skaičius', extra, notes: [], steps: [{ h: 'Veiksmai iš eilės', l: log.length ? log : ['Veiksmų nėra – tai tiesiog skaičius.'] }] };
  } catch (e) {
    if (!(e instanceof SK.TooBig)) throw e;
    return { type: 'Skaičiavimas', title: SK.str(n), answer: e.text(), sub: 'Per didelis visiems skaitmenims parodyti (riba 100 000), todėl tik įvertis', extra: e.small ? [] : [`Skaitmenų: ${fmtInt(e.exp + 1n)}`], notes: [], steps: [{ h: 'Kaip įvertinta', l: ['Suskaičiuotas dešimtainis logaritmas: jo sveikoji dalis duoda skaitmenų kiekį, o trupmeninė – pirmuosius skaitmenis.'] }] };
  }
};
const parsePrime = s => {
  let m = /(?:pirmin|skaidy|isskaid|daugikli|dalikli)[^\d]*(\d[\d ]*)/.exec(s) || /(\d[\d ]*)\s*(?:yra |ar )*pirmin/.exec(s); if (!m) return null;
  if (/\b(?:po|koks|kelint[a-z]*)\b|pirminiu skaiciu|pirminiai skaiciai/.test(s)) fail('Pirminių skaičių eilės ar sąrašo neskaičiuoju. Galiu patikrinti skaičių, pvz., „ar 97 pirminis“, arba jį išskaidyti, pvz., „išskaidyk 60“.');
  const below = /(?:^|\s)(?:[-−]\s*|minus\s+)(\d+)/.exec(s), small = below ? '−' + below[1] : /^[01]$/.test(m[1].trim()) ? m[1].trim() : null;
  if (small && !/skaid|daugikli|dalikli|\b(?:po|iki|nuo|kiek)\b/.test(s)) return { type: 'Pirminiai', title: small, answer: `Ne – ${small} nėra pirminis skaičius`, sub: 'Pirminis yra už 1 didesnis skaičius, kuris dalijasi tik iš 1 ir savęs.', notes: [], steps: [{ h: 'Kodėl', l: [`${small} nėra didesnis už 1, todėl jis nėra nei pirminis, nei sudėtinis.`] }] };
  if (/\b(?:iki|nuo)\b/.test(s)) fail('Pirminių skaičių intervale neskaičiuoju. Galiu patikrinti vieną skaičių, pvz., „ar 97 pirminis“.');
  if (/[-−]\s*\d|\bminus\b/.test(s)) fail('Pirminiai dauginamieji apibrėžti skaičiams nuo 2.');
  if (/\bkiek\b/.test(s) && /pirmin/.test(s)) fail('Pirminių skaičių neskaičiuoju. Galiu skaičių išskaidyti, pvz., „išskaidyk 60“.');
  const n = BigInt(m[1].replace(/ /g, '')); if (n < 2n) fail('Pirminiai dauginamieji apibrėžti skaičiams nuo 2.');
  const f = SK.factorize(n), t = f.map(([p, e]) => fmtInt(p) + (e > 1 ? SK.sup(e) : '')).join(' · '), prime = f.length === 1 && f[0][1] === 1, dv = f.reduce((a, [, e]) => a * (e + 1), 1);
  const counted = /\bkiek\b/.test(s) && /dalikli/.test(s);
  return { type: 'Pirminiai', title: fmtInt(n), answer: counted ? `Daliklių: ${fmtInt(dv)}` : prime ? `${fmtInt(n)} yra pirminis` : `${fmtInt(n)} = ${t}`, sub: counted ? `${fmtInt(n)} = ${t}` : prime ? 'Dalijasi tik iš 1 ir savęs' : 'Nėra pirminis', notes: [], steps: [{ h: 'Skaidymas pirminiais', l: [`${fmtInt(n)} = ${t}`, `Daliklių skaičius: ${f.map(([, e]) => `(${e}+1)`).join('·')} = ${fmtInt(dv)}`] }] };
};
// „loterija – 6 iš 49“: brūkšnys po žodžio, atskirtas tarpais, yra skyryba, o ne minusas
const undash = s => s.replace(/(?<=[a-z]{3}\s)[-−–](?=\s+\d)/g, ' ');
// „sin(30 laipsnių)“ yra laipsniai kampui; kitur „laipsniu“ kalba apie kėlimą ir praleidžiamas
const degrees = s => /(?<![a-z])(?:sin|cos|tan|tg)(?![a-z])/.test(s) && !/pakel/.test(s) ? s.replace(/(\d)\s*laipsni(?:u|ai|o)(?![a-z])/g, '$1°') : s;
const wordsToMath = s => degrees(s).replace(/(\d)\s+pakel(?:ti|tas|ta|kite|k)\s+(\d+)(?![.,]?\d)(?:\s*laipsni[a-z]*)?/g, '$1^$2').replace(/^\s*(?:labas[,.!]?\s*)?(?:prasau\s*)?(?:kiek (?:yra|bus|gausis)|suskaiciuok|paskaiciuok|apskaiciuok|suskaiciuot|kam lygu|kiek)\s+/, '').replace(/\bsaknis is\b/g, 'sqrt ').replace(/\bplius\b/g, '+').replace(/\bminus\b/g, '-').replace(/\b(?:padauginti is|padauginta is|kart|kartus)\b/g, '*').replace(/\b(?:padalinti is|padalinta is|padalyti is|dalinti is)\b/g, '/').replace(/\bkvadratu\b/g, '^2').replace(/\bkubu\b/g, '^3').replace(/\bpakelti\b|\blaipsniu\b/g, ' ').replace(/\bfaktorialas\b/g, '!').replace(/[?]\s*$/, '').replace(/=\s*$/, '');

// Kasdienės paprasto skaičiavimo formuluotės. Kiekvienas šablonas turi atitikti visą klausimą,
// todėl ilgesnis ar kitoks sakinys lieka kitiems skaitytuvams. Grąžina reiškinį arba null.
const AMOUNT = '(\\d+(?:[.,]\\d+)?)', UNIT = '(?:\\s*(?:eur[a-z]*|€|ct|kg|km|min[a-z]*|val[a-z]*))?', PERCENT = '\\s*(?:%|proc[a-z]*\\.?)', KEPT = '(?:\\s*(eur[a-z]*|€|ct|kg|km|min[a-z]*|val[a-z]*))?';
const full = pattern => new RegExp(`^${pattern}$`);
const MORE = full(`${AMOUNT}${PERCENT}\\s+(daugiau|maziau)\\s+(?:nei|negu|uz)\\s+${AMOUNT}${UNIT}`);
const AFTER = full(`(?:is\\s+)?${AMOUNT}${KEPT}\\s+(atemus|pridejus)\\s+${AMOUNT}(${PERCENT})?${KEPT}(\\s*pvm)?`);
const BEFORE_OF = full(`(atemus|pridejus)\\s+${AMOUNT}(${PERCENT})?${KEPT}\\s+(?:is|nuo|prie)\\s+${AMOUNT}${KEPT}`);
// „2 val atėmus 30“ – 30 ko? Eurai gali būti parašyti tik prie vieno skaičiaus, matai – prie abiejų arba nė vieno
const sameUnit = (a = '', b = '') => { const kind = u => /^(?:eur|€)/.test(u) ? '' : u.slice(0, 3); if (kind(a) !== kind(b)) fail('Neaišku, kokiais vienetais skaičiai: parašykite abu tais pačiais, pvz., „500 km atėmus 200 km“.'); };
const PART = full(`(?:(\\d+|du|dvi|tris|trys|keturis|keturi|penkis|penki|sesis|sesi|septynis|septyni|astuonis|astuoni|devynis|devyni)\\s+)?(pus|trecdal|ketvirtadal|ketvirc|ketvirt|penktadal|sestadal|septintadal|astuntadal|devintadal|desimtadal|simtadal)([a-z]*)\\s+(?:nuo|is)\\s+${AMOUNT}${UNIT}`);
const PARTS = { pus: 2, trecdal: 3, ketvirtadal: 4, ketvirc: 4, ketvirt: 4, penktadal: 5, sestadal: 6, septintadal: 7, astuntadal: 8, devintadal: 9, desimtadal: 10, simtadal: 100 };
const COUNTS = { du: 2, dvi: 2, tris: 3, trys: 3, ketur: 4, penk: 5, ses: 6, septyn: 7, astuon: 8, devyn: 9 };
const ROOT = /(?:(kvadratin[a-z]*|kubin[a-z]*)\s+)?\bsakn(?:is|i|ies)\s+is\s+/g;
const everyday = s0 => {
  if (s0.length > 300) return null;
  let s = s0.replace(/[\u00a0\u202f]/g, ' ').trim()
    .replace(/^(?:labas[,.!]?\s*)?(?:prasau\s*)?(?:(?:kiek (?:yra|bus|gausis)|kiek|suskaiciuok|paskaiciuok|apskaiciuok|suskaiciuot|kam lygu|kas yra|istrauk(?:ite)?)(?![a-z])\s*:?\s*)?/, '')
    .replace(/\s*(?:=\s*)?[?.]*\s*$/, '');
  let changed = false;
  const scale = new RegExp(`\\d\\s*${SCALE}`).test(s);
  if (scale) {
    // „1 mln!“ – šūksnis, o ne milijono faktorialas
    if (s.includes('!')) return null;
    if (new RegExp(`\\^\\s*\\d+(?:[.,]\\d+)?\\s*${SCALE}|\\d\\s*${SCALE}\\.?\\s*\\^`).test(s)) fail('Neaišku, ar dauginti iš „mln“ prieš kėlimą laipsniu, ar po jo. Rašykite skaičių pilnai, pvz., „2000000^2“.');
    // „1 mln 500 tūkst“ – vienas skaičius
    s = s.replace(new RegExp(`\\d+(?:[.,]\\d+)?\\s*${SCALE}\\.?(?:\\s+\\d+(?:[.,]\\d+)?\\s*${SCALE}\\.?)+`, 'g'), m => `(${m.replace(/(?<=[a-z]\.?)\s+(?=\d)/g, ' + ')})`);
    s = expand(joinThousands(s)).replace(/ {2,}/g, ' ').replace(/\( /g, '(').replace(/ \)/g, ')').trim();
  }
  let m;
  if ((m = MORE.exec(s))) return `${m[3]} ${m[2] === 'daugiau' ? '+' : '-'} ${m[1]}%`;
  const after = AFTER.exec(s), before = BEFORE_OF.exec(s);
  if (after) {
    const [, a, unit, verb, b, percent, other, vat] = after;
    if (vat) fail('„Atimti PVM“ gali reikšti du dalykus: kainą be PVM arba mažesnę sumą. Rašykite „121 / 1,21“ arba „121 minus 21%“.');
    if (!percent) sameUnit(unit, other);
    return `${a} ${verb === 'atemus' ? '-' : '+'} ${b}${percent ? '%' : ''}`;
  }
  if (before) { const [, verb, b, percent, other, a, unit] = before; if (!percent) sameUnit(unit, other); return `${a} ${verb === 'atemus' ? '-' : '+'} ${b}${percent ? '%' : ''}`; }
  if ((m = PART.exec(s))) {
    const [, said, stem, ending, of] = m, count = said === undefined ? 1 : /^\d/.test(said) ? +said : COUNTS[Object.keys(COUNTS).find(k => said.startsWith(k))];
    // „pusė“, „trečdalis“, „trečdalį“ – viena dalis; „du trečdaliai“ – dvi; „trečdaliai“ be skaičiaus – neaišku kiek
    const one = stem === 'pus' ? /^(?:e|es)$/.test(ending) : stem !== 'ketvirc' ? /^(?:is|i|io)$/.test(ending) : ending === 'io';
    const many = stem !== 'pus' && /^(?:iai|ius|iu|iais)$/.test(ending);
    if (!one && !many) return null;
    if (said === undefined ? !one : stem === 'pus' || (count === 1 ? !one || stem.startsWith('ketvir') : !many)) return null;
    const d = PARTS[stem]; return count === 1 ? `${of} / ${d}` : `${of} * ${count} / ${d}`;
  }
  // šaknis: „šaknis iš 16 + 9“ – iš 16 ar iš visko?
  const roots = [...s.matchAll(ROOT)];
  if (roots.length && !s.includes('=')) {
    if (/\bsakn(?:is|i|ies)\s+is\s+-?\d+(?:[.,]\d+)?\s*(?:(?:[-+*\/^]|×|÷|:|(?:plius|minus|kart|padaug|padal|dalint)[a-z]*)(?!\s*(?:kvadratin|kubin)?[a-z]*\s*sakn)|kvadratu|kubu)/.test(s)) fail('Neaišku, ar šaknis tik iš pirmo skaičiaus, ar iš viso reiškinio. Rašykite „šaknis iš (16 + 9)“ arba „√16 + 9“.');
    if (roots.some(r => r[1])) { s = s.replace(ROOT, (all, kind) => kind && kind[1] === 'u' ? 'cbrt ' : 'sqrt ').replace(/\b(sqrt|cbrt) (-\d+(?:[.,]\d+)?)/g, '$1($2)'); changed = true; }
  }
  // „12 x 12“: daugyba, kai „x“ visur stovi tarp skaičių ir nėra lygybės.
  // „24x7“ ir „4x4“ be klausimo dažniausiai reiškia visai ką kita
  if (!(/^(?:4[xх]4|24[xх]7)$/.test(s) && !/kiek|skaiciuok|kam lygu/.test(s0)) && /[xх]/.test(s) && /^[\d\s().,+\-−*\/^%!√×÷xх]+$/.test(s) && !/(?:^|[^\d.,])0[xх]/.test(s)) {
    const times = s.replace(/(?<=[\d)!%]\s*)[xх](?=\s*[\d√]|\s+\()/g, '*');
    if (!/[xх]/.test(times)) { s = times; changed = true; }
  }
  if (changed) return s;
  if (!scale) return null;
  // „1,5 mln eurų + 2“: daugiklis išskleistas ir liko tik skaičiai (su eurais) ir veiksmai
  const bare = s.replace(/(\d)\s*(?:eur[a-z]*|€)/g, '$1').replace(/\bplius\b/g, '+').replace(/\bminus\b/g, '-');
  if (/^[\d\s().,+\-−*\/^%!√×÷:]+$/.test(bare)) return bare;
  if (new RegExp(`^[\\d\\s().,+\\-−*\\/^%√×÷:]*(?:\\d\\s*${SCALE}\\.?[\\d\\s().,+\\-−*\\/^%√×÷:]*)+$`).test(bare)) fail('Skaičiaus su „mln“ ar „tūkst.“ tiksliai išskleisti negaliu – parašykite jį pilnai, pvz., „1500000 + 2“.');
  return null;
};

const solve = text => {
  const orig = text.replace(/[\u00a0\u202f\t]/g, ' ').trim(); if (!orig) fail('Parašyk užduotį.'); if (orig.length > 20000) fail('Užduotis per ilga (riba 20 000 ženklų).');
  if (/\d[.,]\(\d/.test(orig)) fail('Periodinių trupmenų įvesti nemoku. Rašykite paprastąja trupmena, pvz., „1/3“.');
  // „1.500“ – pusantro tūkstančio ar pusantro?
  if (/(?<![\d.,])[1-9]\d{0,2}\.\d{3}(?![\d])/.test(orig)) fail('Neaišku, ar taškas skiria tūkstančius, ar dešimtąsias. Tūkstančius rašykite be taško („1500“), o dešimtaines – su kableliu („1,5“).');
  // „2026-12-24“ ir „1:30 + 2:45“ būtų perskaityti kaip atimtis ir dalyba
  if (/(?<!\d)(?:19|20)\d\d-(?:0?[1-9]|1[0-2])-(?:0?[1-9]|[12]\d|3[01])(?!\d)/.test(orig)) fail('Datų neskaičiuoju.');
  if (/(?<![\d:])\d{1,2}:[0-5]\d\s*(?:[-+−–]|plius\b|minus\b|ir\b)\s*\d{1,2}:[0-5]\d(?![\d:])/i.test(orig)) fail('Laiko neskaičiuoju. Jei tai dalyba, dvitaškį apsupkite tarpais, pvz., „100 : 25 + 2“.');
  const s0 = strip(orig), words = /[a-z]{3,}/.test(s0.replace(/sqrt|cbrt|root|abs|exp|log|sin|cos|tan|asin|acos|atan|sinh|cosh|tanh|floor|ceil|round|fact|conj|arg|dbd|gcd|mbk|lcm|max|min|fib|arc|mod|saknis/g, ' '));
  let [s, trials] = words ? takeTrials(joinThousands(s0)) : [s0, 0]; if (words) s = expand(s); const out = r => ({ warn: [], extra: [], ...r, trials: r.sim ? trials : 0, input: orig });
  const special = SK.special(orig); if (special) return { ...special(), input: orig };
  const plain = everyday(joinThousands(s0)); if (plain !== null) return out(exprResult(plain));
  if (words) {
    if (/\bpalukan/.test(s)) { const r = parsePercent(undash(s)); if (r) return out(r); }
    const dice = /kauliuk/.test(s) || /\b\d+\s*d\s*\d+\b/.test(s), combo = /derin|gretin|variacij|variscij|kelin|perstat|permutac/.test(s) || (/kombinacij|\bporu\b/.test(s) && !/poker/.test(s));
    const cardWord = KW.slice(4).some(([, re]) => new RegExp('(?<![a-z])(?:' + re.source + ')').test(s));
    const lotto = /loter|loto|jackpot|biliet/.test(s), trial = /monet|bandym|sekm|tikimyb|metim/.test(s), cards = STRONG.test(s) || CARDY.test(s) || cardWord;
    if (dice || combo || lotto || trial || /pirmin|skaidy|isskaid|daugikli|dalikli/.test(s)) s = undash(s);
    // „2,5 kauliuko“, „kėliniai -5“: nuskaičius tik sveikus teigiamus, būtų atsakyta apie kitą skaičių
    if (dice || combo || lotto) {
      if (/(?<![\d,.])\d+[.,]\d+(?![,.]?\d)/.test(s)) fail('Čia reikia sveikų skaičių, o klausime yra trupmena.');
      if (/(?:^|[\s(])[-−–]\s*\d/.test(s)) fail('Čia reikia neneigiamų skaičių, o klausime yra minusas.');
      if (dice && /\d\s*[-−–]\s*\d/.test(s) && !/\d\s*d\s*\d/.test(s)) fail('Intervalo su brūkšniu čia nesuprantu. Rašykite „bent 8“ arba „ne daugiau kaip 10“.');
    }
    if (dice) { const q = parseDice(s); return out(SK.diceResult(q)); }
    if (STRONG.test(s) || (CARDY.test(s) && !combo) || (cardWord && !combo && !/zmon|=/.test(s))) { const { q, warn } = parseCards(s); return out({ ...SK.cardsResult(q), warn }); }
    const p0 = parsePrime(s); if (p0) return out(p0);
    if (combo) { const s1 = trials ? s : joinThousands(s0); const r = parseCombo(trials ? s : s0.length === s1.length ? s0 : s1, s0.length === s1.length && !trials ? orig : s1); if (r) return out(r); }
    if (/monet|bandym|sekm|tikimyb|metim/.test(s)) { const q = parseTrials(s); if (q) return out(SK.trialsResult(q)); }
    let m = /(\d+)\s*(?:[a-z]+\s+)?is\s+(\d+)(?:([^\d]*)(\d+)\s*(?:[a-z]+\s+)?is\s+(\d+))?/.exec(s);
    if (m && /loter|loto|jackpot|biliet/.test(s)) {
      // antra pora skaičiuojama tik kaip papildomas būgnas, ne kaip „ar“ ar „atspėti 3 iš 6“
      if (m[4] && (!(/\+|plius|bonus|papildom|aukso/.test(m[3]) || (/^\s*ir\s*$/.test(m[3]) && +m[4] < +m[1] && +m[5] < +m[2])) || /\b(?:ar|arba|geriau)\b|atspe/.test(s))) fail('Du „iš“ skaičiuoju tik kaip pagrindinį ir papildomą būgną, pvz., „5 iš 50 + 2 iš 12“. Kitaip klauskite po vieną.');
      return out(SK.lottoResult({ k: +m[1], n: +m[2], k2: +(m[4] || 0), n2: +(m[5] || 0) }));
    }
    const r = parsePercent(s); if (r) return out(r);
  }
  let m = /^\s*(\d+)\s*is\s*(\d+)(?:\s*(?:\+|ir)\s*(\d+)\s*is\s*(\d+))?\s*$/.exec(s0); if (m) return out(SK.lottoResult({ k: +m[1], n: +m[2], k2: +(m[3] || 0), n2: +(m[4] || 0) }));
  { const r = /%/.test(s0) && /\b(nuo|is|kiek)\b/.test(s0) ? parsePercent(expand(joinThousands(s0))) : null; if (r) return out(r); }
  // „rask x: …“, „išspręsk x, kai …“: įvardytas nežinomasis nėra lygties dalis
  const body = wordsToMath(s0).replace(/^\s*(?:is?spr?[a-z]*|spr[a-z]*|rask)(?![a-z])\s*(?:lygt[a-z]*|sistem[a-z]*)?\s*(?:[xyz](?:\s*(?:,|ir)\s*[xyz])*(?=\s*(?::|,|kai\b|jei\b)|\s+\d|\s+[xyz](?![a-z])))?\s*[:,]?\s*(?:(?:kai|jei|jeigu)\b)?\s*:?/, '');
  if (/=/.test(body)) {
    if (/\d\s*x\s*\d/.test(body)) fail('Neaišku, ar „x“ čia daugybos ženklas, ar nežinomasis. Daugybą rašykite „*“, pvz., „7 * 8 = 56“.');
    if (/(?<![a-z])[a-z]\d/.test(body)) fail('Neaišku, ką reiškia raidė su skaičiumi (pvz., „x2“). Kvadratą rašykite „x^2“, o nežinomuosius – skirtingomis raidėmis.');
    if (/[-+−]\s*\d+(?:[.,]\d+)?\s*%/.test(body)) fail('Procentų pridėjimas lygtyje dviprasmis. Rašykite daugiklį, pvz., „x * 1,1 = 110“.'); const parts = body.split(/\n|;|,\s+|\s+ir\s+/).map(x => x.trim()).filter(Boolean); if (parts.length > 12) fail('Sprendžiu iki 12 lygčių vienu metu.'); return out(eqResult(parts)); }
  if (words && /[a-z]{3,}.*\s[a-z]{3,}/.test(body)) fail('Šios užduoties nesupratau. Nespėlioju, kad nesuklaidinčiau. Pabandyk trumpiau, pagal vieną iš pavyzdžių.');
  return out(exprResult(body));
};
Object.assign(SK, { solve, parseCards, comboResult, everyday, exprResult, digits, joinThousands });
}
