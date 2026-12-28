// Natūralios lietuviškos formuluotės. Žinomos frazės apie kortas ir kauliukus perrašomos į
// vienareikšmę formą, kurią supranta skaitytuvas („8 vienos spalvos“ → „flush 8“).
// Kas turi dvi prasmes, neperrašoma, o grąžinama kaip priežastis neatsakyti.
{
const END = '(?:i|is|ios|ias|iu|iems|ioms|iais|iomis)';
// skaitvardžiai visais linksniais; „viena“, „vienos“ paliekami, nes „vienos rūšies“ nėra skaičius
const NUMBERS = [
  [2, 'du|dvi|dvieju|dviem|dvejus|dvejas'], [3, 'trys|tris|triju|trim|trims|trimis|trejus|trejas'],
  [4, 'ketur' + END + '|ketveri(?:us|as)'], [5, 'penk' + END], [6, 'ses' + END], [7, 'septyn' + END], [8, 'astuon' + END], [9, 'devyn' + END],
  [10, 'desimt(?:i|ies|imi)?'], [11, 'vienuolik[a-z]{1,4}'], [12, 'dvylik[a-z]{1,4}'], [13, 'trylik[a-z]{1,4}'], [14, 'keturiolik[a-z]{1,4}'],
  [15, 'penkiolik[a-z]{1,4}'], [16, 'sesiolik[a-z]{1,4}'], [17, 'septyniolik[a-z]{1,4}'], [18, 'astuoniolik[a-z]{1,4}'], [19, 'devyniolik[a-z]{1,4}'],
  [20, 'dvidesimt'], [30, 'trisdesimt'],
].map(([n, forms]) => [new RegExp('\\b(?:' + forms + ')\\b', 'g'), String(n)]);
const digits = s => NUMBERS.reduce((t, [re, n]) => t.replace(re, n), s);

const all = (s, pattern, to) => s.replace(new RegExp(pattern, 'g'), to);
const FLUSH = '(?:flush|flash|flas|fles)[a-z]*';
const STRAIGHT = '(?:straight|strait|streit|strit)[a-z]*';
const KORT = '(?:[ \\t]+kort[a-z]*)?';
const SUIT = '(?:vienos|tos pacios|vienodos)[ \\t]+(?:rusies|spalvos|masties|zenklo)';
const RUN = 'is eiles';
const HALF = '(\\d+|quads?|kare|ketvert[a-z]*|trips|trijul[a-z]*|set(?:as)?|pora|pair)';
const size = w => /^\d/.test(w) ? +w : /^(?:q|kare|ketv)/.test(w) ? 4 : /^(?:pora|pair)/.test(w) ? 2 : 3;
const fullHouse = (a, b) => ` full house ${Math.max(a, b)}+${Math.min(a, b)} `;
const COMPARE = /\b(?:reciau|dazniau|sunkiau|lengviau|geriau|geriausia[a-z]*|stipriau[a-z]*|stipresn[a-z]*)\b/;
const COMBO = '(?:straight flush|straight|flush|full house(?: \\d\\+\\d)?|quads?|trips|por(?:a|os|as|u)|vienod[a-z]*|tuz[a-z]*|karal[a-z]*|dam(?:a|os|as|u)|valet[a-z]*|sird[a-z]*|bugn[a-z]*|kryz[a-z]*|pik(?:as|ai|u|us)|vyn(?:as|ai|u|us))';
const JOINED = new RegExp('\\b' + COMBO + '(?:[ \\t]+\\d+)*[ \\t]*,?[ \\t]*(?:(?:\\bir\\b|\\bar\\b|\\barba\\b|\\bbei\\b|\\bsu\\b|\\bplius\\b|\\bo\\b|\\+|&|/)[ \\t]*)+(?:\\d+[ \\t]+)*' + COMBO);

// „Negauti“, „bent viena“, „abi kartu“: atpažįstama tik prie pat kombinacijos arba su aiškiu žodžiu;
// atpažinta frazė išimama, o visi kiti neiginiai lieka ir klausimas atmetamas.
const NOUN = '(?:straight flush|straight|flush|full house|quads|trips|por|vienod|tuz|karal|dam|valet|sird|bugn|kryz|vyn|pik)';
const NEG = 'ne(?:gauti|gausiu|gausime|gaunu|gausi|surinkti|surinksiu|istraukti|istrauksiu|tureti|turesiu|bus|iskris|iskristi|pasitaikys|pasitaikyti)';
const BOTH = '(?=[ \\t]*(?:kombinacij|kartu\\b|is[ \\t]+karto|[:,;?.!]|$))';
const ANY = [
  '\\b(?:bent|nors)[ \\t]+(?:viena|vienas|vieno)(?![ \\t]*(?:kart|kort|tuz|karal|dam|valet|sird|bugn|kryz|vyn|pik|por|vienod))(?:[ \\t]+is[ \\t]+(?:ju|siu|tu|abieju|2)(?:[ \\t]+2)?)?(?:[ \\t]+kombinacij[a-z]*)?',
  '\\bbet[ \\t]+kuri[a-z]*(?:[ \\t]+viena)?[ \\t]+is[ \\t]+(?:ju|siu|abieju|2)',
  `\\b(?:ar|arba)[ \\t]+(?:abu|abi)\\b${BOTH}(?:[ \\t]+kartu\\b)?`,
];
const ALL = [
  `\\b(?:abi|abu)\\b${BOTH}(?:[ \\t]+kombinacij[a-z]*)?(?:[ \\t]+(?:kartu|is[ \\t]+karto)\\b)?`,
  '\\b(?:tuo[ \\t]+(?:pat|paciu)|vienu)[ \\t]+metu\\b',
  '\\b(?:vienoje|toje[ \\t]+pacioje|tose[ \\t]+paciose)[ \\t]+(?:rankoje|kortose)\\b',
  '\\bis[ \\t]+karto\\b',
  // „kartu“, bet ne „15 mln. kartų“ ar „kiek kartų“
  '(?<!(?:\\d{3}|mln|milijon[a-z]*|tukst[a-z]*|kiek)\\.?[ \\t]*)\\bkartu\\b(?![ \\t]+su[ \\t]+(?:\\d+[ \\t]+)?(?:dz|j)oker)(?:[ \\t]+su\\b)?',
];
const operator = input => {
  let s = input; const found = [];
  const take = (patterns, name) => { for (const p of patterns) s = s.replace(new RegExp(p, 'g'), () => { if (!found.includes(name)) found.push(name); return ' '; }); };
  take(ANY, 'any');
  take(ALL, 'all');
  const negated = s.match(new RegExp(`\\b${NEG}\\b`, 'g')) || [];
  if (negated.length === 1) {
    const before = new RegExp(`\\b${NEG}\\b(?=[ \\t]+(?:bent[ \\t]+)?(?:\\d+[ \\t]+)?${NOUN})`);
    const after = new RegExp(`(${NOUN}[a-z]*(?:[ \\t]+\\d+(?:\\+\\d+)?)?[ \\t]+)${NEG}\\b`);
    if (before.test(s)) { s = s.replace(before, ' '); found.push('not'); } else if (after.test(s)) { s = s.replace(after, '$1'); found.push('not'); }
  }
  return { s, found };
};

// Kaip perklausti, kai „ir“, „ar“ ar neiginys dviprasmis: su tomis pačiomis kombinacijomis.
const rephrase = s => {
  try {
    const { q, warn } = SK.parseCards(s);
    if (q.targets.length !== 2 || warn.length || q.targets.some(t => t.kind === 'sf')) return null;
    const [a, b] = q.targets.map(t => SK.targetLabel(t).replace(/^./, c => c.toLowerCase()));
    const hand = `su ${q.n} kortų` + (q.R !== 13 ? ` iš ${q.R * 4} kortų kaladės` : '') + (q.D > 1 ? `, ${q.D} kaladės` : '') + (q.J ? `, ${q.J} džokeriai` : '');
    return [`„${hand}, bent vieną: ${a} arba ${b}“`, ...(q.J ? [] : [`„${hand}, ${a} ir ${b} kartu“`]), `„${hand}, kas rečiau: ${a} ar ${b}“`];
  } catch (e) { if (e instanceof SK.SkError) return null; throw e; }
};

// „Nė vienos“ iš dviejų yra lentelės eilutė atsakyme apie „bent vieną“.
const neither = s => {
  const ways = rephrase(s.replace(new RegExp(`\\b(?:${NEG}|nei|ne[ \\t]+(?:vienos|1)|ne)\\b`, 'g'), ' '));
  return 'Apie dvi kombinacijas neiginio tiesiogiai neskaičiuoju. ' + (ways ? `Klauskite ${ways[0]}` : 'Klauskite „bent vieną: … arba …“') + ' – atsakyme yra eilutė „Nė vienos“.';
};

const cards = input => {
  let s = input, game = false, m;
  // žaidimo pavadinimas ir įžanginiai žodžiai skaičiaus nekeičia
  s = s.replace(/\bs[vw][iy]t[a-z]*/g, () => { game = true; return ' '; });
  s = all(s, '\\b(?:sakyk|sakykim|sakykime|sakykym|tarkim|tarkime|pasakyk|pasakykit|pasakykite|zaidziant|zaidime|zaidimo|zaidimas|idomu|zinai|man|gal|tai|va|pvz)\\b', ' ');
  s = all(s, '\\b(?:pokeri(?:o|s|je|ui)?|kuri|kokia)[ \\t]+kombinacij[a-z]*', ' ');
  s = all(s, '\\b(?:mazesne|maziausia) tikimyb[a-z]*|\\bmaziau (?:tiketin[a-z]*|tikimyb[a-z]*)', ' reciau ');
  s = all(s, '\\b(?:didesne|didziausia) tikimyb[a-z]*|\\b(?:labiau|daugiau) (?:tiketin[a-z]*|tikimyb[a-z]*)', ' dazniau ');
  s = all(s, 'full?[ \\t-]*(?:house|hauz|haus)[a-z]*', 'full house');
  s = digits(s);
  // full house: „quads + trips“, „4 ir 3“, „keturias ir tris vienodas“
  s = s.replace(new RegExp(`full house[ \\t]*(?:[+:=][ \\t]*)?(?:\\([ \\t]*)?${HALF}[ \\t]*(?:\\+|\\bir\\b|\\bbei\\b)[ \\t]*${HALF}(?:[ \\t]+vienod[a-z]*)?(?![ \\t]*(?:\\d|por|tuz))[ \\t]*\\)?`, 'g'), (x, a, b) => fullHouse(size(a), size(b)));
  s = s.replace(/\(?[ \t]*\b(?:quads?|kare)\b[ \t]*(?:\+|\bir\b)[ \t]*\b(?:trips|trijul[a-z]*)\b[ \t]*\)?/g, () => fullHouse(4, 3));
  s = s.replace(new RegExp(`(?<!(?:\\d|${FLUSH}|${STRAIGHT})[ \\t]*)\\b(\\d+)${KORT}(?:[ \\t]+vienod[a-z]*)?[ \\t]*(?:\\+|\\bir\\b|\\bbei\\b)[ \\t]*(\\d+)${KORT}[ \\t]+vienod(?!os[ \\t]+(?:rusies|spalvos))[a-z]*`, 'g'), (x, a, b) => +a > 1 && +b > 1 ? fullHouse(+a, +b) : x);
  // „8 vienos spalvos“ → flush 8; su „iš eilės“ → straight flush 8
  s = all(s, `\\b(\\d+)${KORT}[ \\t]+(?:${SUIT}${KORT}[ \\t]+${RUN}|${RUN}[ \\t]+${SUIT})${KORT}`, ' straight flush $1 ');
  s = all(s, `\\b(\\d+)${KORT}[ \\t]+${SUIT}${KORT}`, ' flush $1 ');
  s = all(s, `\\b${SUIT}[ \\t]+(\\d+)(?![ \\t]*\\+)${KORT}`, ' flush $1 ');
  // „8 iš eilės“, stovintis atskirai (po „ar“, kablelio ar palyginimo žodžio), yra straight 8
  s = all(s, `(?<=(?:^|,|:|\\b(?:ar|arba|reciau|dazniau|sunkiau|lengviau))[ \\t]*)\\b(\\d+)${KORT}[ \\t]+${RUN}`, ' straight $1 ');
  // kortų rankoje: „kai turiu 15 kortų“, „turint 15 kortų“
  const notCombo = `(?![ \\t]+(?:${FLUSH}|${STRAIGHT}))`;
  s = s.replace(new RegExp(`\\b(?:kai|jei|jeigu|kada)[ \\t]+(?:as[ \\t]+)?(?:(?:turiu|turime|turi|yra|gaunu|gaunam|gauname|dalina|rankoje)[ \\t]+)?(\\d+)[ \\t]*kort[a-z]*(?:[ \\t]+rankoje)?`, 'g'), (x, n) => +n >= 5 ? ` su ${n} kortu ` : x);
  s = all(s, `\\b(?:turiu|turime|turint|gavus|gaunu|gaunant|turedamas|turedama)[ \\t]+(\\d+)[ \\t]*kort[a-z]*\\b${notCombo}(?:[ \\t]+rankoje)?`, ' su $1 kortu ');
  // „8 kortų flush“, „flushas iš 8 kortų“, „spalva iš 8 kortų“ → flush 8. Ilgis – iki 13; daugiau yra
  // rankos dydis. „su 7 kortom“ ir „po 7 kortas“ visada rankos dydis, todėl čia neliečiama.
  let ofCards = null;
  const of = (to) => (x, n) => { if (+n > 13) return x; ofCards = x.trim(); return ` ${to} ${n} `; };
  for (const [word, to] of [[FLUSH, 'flush'], [STRAIGHT, 'straight']]) {
    s = s.replace(new RegExp(`(?<!\\b(?:su|is|po)[ \\t]+|\\d[ \\t]*)\\b(\\d+)[ \\t]*kort[a-z]*[ \\t]+(?<!straight )${word}(?![ \\t]*(?:is[ \\t]+)?\\d|[ \\t-]*fl)`, 'g'), of(to));
    s = s.replace(new RegExp(`(?<!straight )\\b${word}[ \\t]+is[ \\t]+(\\d+)[ \\t]*kort[a-z]*`, 'g'), of(to));
    if (/kort/.test(s)) s = all(s, `(?<!straight )\\b${word}[ \\t]+is[ \\t]+(\\d+)(?![ \\t]*\\d)`, ` ${to} $1 `);
  }
  s = s.replace(/\bspalv(?:a|os|u)[ \t]+is[ \t]+(\d+)[ \t]*kort[a-z]*/g, of('flush'));
  s = s.replace(/\beil(?:e|es|iu)[ \t]+is[ \t]+(\d+)[ \t]*kort[a-z]*/g, of('straight'));
  // „flush 8 ar daugiau“ – tas pats, kas bent flush 8
  s = s.replace(/\b((?:flush|straight) \d+)[ \t]+(?:ar|arba|ir)[ \t]+daugiau\b(?![ \t]+(?:nei|kaip|uz))/g, '$1 ');
  // „flush 8 iš 15“: skaičius po „iš“ yra ranka, nebent tai kaladės dydis
  const handless = !/\b\d+[ \t]*kort/.test(s);
  if (handless) {
    s = s.replace(/\b((?:straight flush|flush|straight) \d+|\d+ vienod[a-z]*|full house \d\+\d)[ \t]+is[ \t]+(\d+)(?=[ \t]*(?:$|[?.!,;]))/g, (x, what, n) => [24, 32, 36, 52, 54].includes(+n) || +n > 60 ? x : `${what} su ${n} kortu`);
    s = s.replace(/\bsu (\d+)(?=[ \t]*(?:$|[?.!]))/g, 'su $1 kortu');
  }

  const { s: rest, found } = operator(s);
  const op = found[0] || null;
  let problem = null;
  const hands = new Set([...s.matchAll(/\bsu (\d+)[ \t]*kort/g)].map(x => x[1]));
  if (ofCards && !/\b\d+[ \t]*kort/.test(s)) problem = `Neaišku, ką reiškia „${ofCards}“: kombinaciją iš tiek kortų ar tiek kortų rankoje? Parašykite abu, pvz., „su 15 kortų flush 8“.`;
  else if (/\b(?:turiu|turime|turint|turedam[a-z]*|jau)[ \t]+(?:\d+[ \t]+)?(?:straight|flush|full|quads|trips|por|tuz|karal|dam|valet|sird|bugn|kryz|vyn|pik)/.test(s)) problem = 'Sąlyginės tikimybės (kai dalis kortų jau rankoje) skaičiuoti nemoku.';
  else if (hands.size > 1) problem = 'Nurodyti keli kortų skaičiai, todėl nežinau, kiek kortų rankoje.';
  else if (/\bkiek[ \t]+(?:reikia[ \t]+)?kort[a-z]*\b(?![ \t]*\d)/.test(s)) problem = 'Atvirkštinio klausimo (kiek kortų reikia) skaičiuoti nemoku.';
  else if (/full house[ \t]*(?:\+[ \t]*(?![ \t\d])|\()/.test(s)) problem = 'Nesupratau, iš ko sudarytas jūsų full house. Rašykite, pvz., „full house 4+3“.';
  else if (found.length > 1) problem = 'Klausime kartu yra keli iš „negauti“, „bent viena“ ir „abi kartu“ – tokio derinio neskaičiuoju. Klauskite po vieną.';
  else if (op && COMPARE.test(rest)) problem = 'Palyginti („kas rečiau“) su „negauti“, „bent viena“ ar „abi kartu“ dar nemoku. Klauskite apie kiekvieną atskirai.';
  else if (op && /\b(?:tiksliai|lygiai|tik)\b/.test(rest)) problem = 'Su „negauti“, „bent viena“ ar „abi kartu“ moku tik „gauti bent tiek“, ne „tiksliai“.';
  else if (op === 'all' && new RegExp(`\\b${COMBO}(?:[ \\t]+\\d+)*[ \\t]*,?[ \\t]*\\b(?:ar|arba)\\b`).test(rest)) problem = '„Ar“ tarp kombinacijų prieštarauja „abi kartu“. Rašykite „… ir … kartu“ arba „bent vieną: … arba …“.';
  else if ((op === 'not' && JOINED.test(rest)) || (!op && new RegExp(`\\b(?:${NEG}|nei|ne[ \\t]+vienos)\\b`).test(s) && !/\\b(?:bet|o)\\b/.test(s) && (s.match(new RegExp(`\\b${COMBO}`, 'g')) || []).length === 2)) {
    problem = neither(s);
  } else if (!op && (m = JOINED.exec(s)) && (!COMPARE.test(s) || [...s.matchAll(new RegExp(JOINED.source, 'g'))].some(([x]) => /\+|&|\/|\b(?:ir|su|bei|plius)\b/.test(x.replace(/\d\+\d/g, ''))))) {
    const ways = rephrase(s);
    problem = '„Ir“, „ar“ ar „+“ tarp kombinacijų čia dviprasmiški: abi kartu, bent viena ar kiekviena atskirai? ' + (ways ? `Perklauskite, pvz.: ${ways.join(', ')}.` : 'Rašykite „… ir … kartu“, „bent vieną: … arba …“ arba „kas rečiau … ar …“.');
  }
  return { text: rest.replace(/[ \t]+/g, ' ').trim(), game, problem, op };
};

// „3 kauliukais išmesti bent 15“: skaičius, didesnis už sienelių skaičių, gali būti tik akių suma.
const dice = input => {
  let s = digits(input), problem = null;
  const tail = '(?![ \\t]+(?:nei|kaip|uz|kauliuk))';
  for (const [than, to] of [['(?:daugiau|didesn[a-z]*)', 'bent'], ['(?:maziau|mazesn[a-z]*)', 'ne daugiau kaip']]) {
    s = s.replace(new RegExp(`\\b${than}[ \\t]+(?:ar|arba)[ \\t]+lygu[ \\t]+(\\d+)`, 'g'), ` ${to} $1 `);
    s = s.replace(new RegExp(`\\b(\\d+)((?:[ \\t]+ak(?:iu|is|ys))?)[ \\t]+(?:ar|arba|ir)[ \\t]+${than}\\b${tail}`, 'g'), ` ${to} $1$2 `);
  }
  if (/\bkiek[ \t]+(?:reikia[ \t]+)?kauliuk/.test(s)) problem = 'Atvirkštinio klausimo (kiek kauliukų reikia) skaičiuoti nemoku.';
  else if (!/sum|vienod|vienet|dvejet|trejet|ketvert|penket|seset|septynet|astuonet|devynet/.test(s)) {
    const count = /(\d+)\s*(?:[a-z]+\s+)?kauliuk[a-z]*/.exec(s), sides = /(\d+)\s*(?:sien|pus)[a-z]*/.exec(s);
    if (count && !/\d\s*d\s*\d/.test(s)) {
      let rest = s; for (const x of [count, sides]) if (x) rest = rest.slice(0, x.index) + ' '.repeat(x[0].length) + rest.slice(x.index + x[0].length);
      const left = [...rest.matchAll(/\d+/g)];
      if (left.length === 1) {
        const k = +left[0][0];
        if (k > (sides ? +sides[1] : 6) && k > +count[1]) s = s.slice(0, left[0].index) + 'suma ' + s.slice(left[0].index);
        else problem = `Neaišku, ką reiškia „${k}“: akučių sumą ar kauliuko akis? Parašykite, pvz., „suma bent ${k}“ arba „bent ${k} šešetai“.`;
      }
    }
  }
  return { text: s, game: false, problem };
};

const normalise = input => {
  // pirma skaičiai: ar tarpai tarp jų perskaitomi vienareikšmiškai
  const numbers = SK.readNumbers(input);
  if (numbers.problem) return { text: input, game: false, problem: numbers.problem };
  // be diakritikų „ne vienas“ (daugiau nei vienas) ir „nė vienas“ (nei vienas) atrodo vienodai, todėl tikrinama prieš jas numetant
  if (/(?<![\p{L}])(?<!(?:negau[\p{L}]*|nebus|neiškr[\p{L}]*|neiskr[\p{L}]*)\s+)ne\s+vien(?:as|a|ą|o|am|u|os)(?![\p{L}])/iu.test(input.normalize('NFC'))) return { text: input, game: false, problem: '„Ne vienas“ gali reikšti „daugiau nei vienas“ arba „nė vienas“. Rašykite „bent 2“ arba „nė vieno“.' };
  // sakiniai, kuriuos skaito engine-everyday.js, toliau neperrašomi
  try {
    if (SK.special(input)) return { text: input, game: false, problem: null };
  } catch (e) {
    if (!(e instanceof SK.SkError)) throw e;
    return { text: input, game: false, problem: e.message };
  }
  // „dvidešimt du“ būtų perskaityta kaip du skaičiai, o „du tūkstančiai“ – kaip du
  if (/\b(?:dvidesimt|trisdesimt)\s+(?:vien|du\b|dvi|try|tri|ketur|penk|ses|septyn|astuon|devyn)|\b(?:simt[a-z]*|tukstanc[a-z]+)\b/.test(SK.strip(input)) && !/\d\s*tukst/.test(SK.strip(input))) return { text: input, game: false, problem: 'Sudėtinius skaičius rašykite skaitmenimis, pvz., „22“ arba „2000“.' };
  const text = numbers.text || input, note = numbers.note;
  const s = SK.strip(text.normalize('NFC').replace(/kartų/giu, 'kartus')), same = { text, game: false, problem: null, note };
  if (/derin|variacij|variscij|gretin|kelin|perstat|permutac|loterij|monet/.test(s)) return same;
  if (/kauliuk/.test(s)) return dice(s);
  return /kort|flush|fl[aeo]s|full|straight|stre?it|poker|quads|trips|vienos (?:rusies|spalvos)|vienod/.test(s) ? cards(s) : same;
};
Object.assign(SK, { normalise });
}
