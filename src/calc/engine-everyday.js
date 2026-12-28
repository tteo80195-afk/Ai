// Sakiniai, kurių kiti skaitytuvai nesupranta: kauliukų, kortų ir monetų sąlygos („suma lyginė“,
// „daugiausiai 2 tūzai“, „visi herbai“), kainos su nuolaida ir trumpi tekstiniai uždaviniai.
// Kiekvienas šablonas turi atitikti VISĄ klausimą. Kas neatitinka, lieka kitiems skaitytuvams,
// o kas atitinka, bet gali reikšti du dalykus, perklausiama.
{
const { fail, rat, R, strip, binom, fmtInt, pct, oneIn, digits, joinThousands, exprResult, comboResult } = SK;

const clean = input => strip(input).replace(/[\u00a0\u202f\t]/g, ' ').replace(/^\s*(?:labas|sveiki|prasau)\s*[,!.]?\s*/, '').replace(/^\s*(?:raskite|rask|raskit|apskaiciuokite|apskaiciuok|suskaiciuok|paskaiciuok)\s+/, '').replace(/[?.!\s]+$/, '').replace(/(?<!proc|tukst|pvm)\.\s+(?=(?:kiek|kokia|koks)(?![a-z]))/g, ', ').replace(/ {2,}/g, ' ').trim();
const full = pattern => new RegExp(`^(?:${pattern})$`);
const without = words => new RegExp(`(?<![a-z])(?:${words})(?![a-z])`, 'g');
const tidy = s => s.replace(/ {2,}/g, ' ').replace(/^[\s,]+|[\s,]+$/g, '').trim();
const ready = r => ({ warn: [], extra: [], notes: [], trials: 0, checked: true, ...r });
// „nė vieno“ prieš skaičių žodžius keičiant virstų „1“
const NONE = 'NIEKO';
const numbers = s => digits(s.replace(/(?<![a-z])ne\s+vien(?:as|a|o|am|u|os)(?![a-z])/g, NONE));
const list = a => a.length < 2 ? a.join('') : `${a.slice(0, -1).join(', ')} arba ${a[a.length - 1]}`;

// vienas įvykis: tinkančių variantų c iš T
const chance = (type, title, c, T, lines) => () => ready({
  type, title, answer: pct(c, T),
  sub: c === 0n ? 'Tai neįmanoma.' : c === T ? 'Tai pavyksta visada.' : `Vidutiniškai 1 kartą iš ${oneIn(c, T)}.`,
  steps: [{ h: 'Skaičiavimas', l: [...lines, `Tikimybė: ${fmtInt(c)} / ${fmtInt(T)} = ${pct(c, T)}`] }],
});

// ---------- kauliukai ----------

const FACES = { vienet: 1, dvejet: 2, trejet: 3, ketvert: 4, penket: 5, seset: 6, septynet: 7, astuonet: 8, devynet: 9 };
const FACE = `(${Object.keys(FACES).join('|')})[a-z]*`;
const DICE_FILLER = without('kokia|koks|yra|tikimybe|tikimybes|sansas|sansai|kad|metant|metus|metami|metame|metam|metu|mesim|mesti|ridenant|ridenam|ismetus|ismesti|iskris|iskrenta|iskristu|bus|butu|gauti|gausiu|gausime|akiu|akys|akis|su|ant');
const sums = (n, s) => { let P = [1n]; for (let i = 0; i < n; i++) { const Q = new Array(P.length + s).fill(0n); let w = 0n; for (let j = 0; j < Q.length; j++) { if (j - 1 >= 0 && j - 1 < P.length) w += P[j - 1]; if (j - 1 - s >= 0) w -= P[j - 1 - s] || 0n; Q[j] = w; } P = Q; } return P; };
const isPrime = x => { if (x < 2) return false; for (let d = 2; d * d <= x; d++) if (x % d === 0) return false; return true; };

const dice = s => {
  if (!/kauliuk/.test(s) || /kort|monet/.test(s) || (s.match(/kauliuk/g) || []).length > 1) return null;
  let t = numbers(s), m = /(\d+)\s*kauliuk[a-z]*/.exec(t); if (!m) return null;
  const n = +m[1]; t = t.replace(m[0], ' ');
  let sides = 6; if ((m = /(?:po\s+)?(\d+)\s*sienel?[a-z]*/.exec(t))) { sides = +m[1]; t = t.replace(m[0], ' '); }
  t = tidy(t.replace(DICE_FILLER, ' '));
  let want, said;
  if ((m = full(`sum[a-z]*\\s+(lygin|nelygin|pirmin)[a-z]*(?:\\s+skaici[a-z]*)?|(lygin|nelygin|pirmin)[a-z]*\\s+(?:skaici[a-z]*\\s+)?sum[a-z]*`).exec(t))) {
    const kind = m[1] || m[2];
    want = kind === 'lygin' ? x => x % 2 === 0 : kind === 'nelygin' ? x => x % 2 === 1 : isPrime;
    said = `suma ${kind === 'lygin' ? 'lyginė' : kind === 'nelygin' ? 'nelyginė' : 'pirminis skaičius'}`;
  } else if ((m = full('sum[a-z]*\\s+(?:bus\\s+)?ne\\s+(didesn|mazesn)[a-z]*\\s+(?:kaip|nei|uz|negu)\\s+(\\d+)').exec(t))) { const k = +m[2], top = m[1] === 'didesn'; want = x => top ? x <= k : x >= k; said = `suma ${top ? 'ne daugiau' : 'ne mažiau'} kaip ${k}`; }
  else if ((m = full('sum[a-z]*\\s+tarp\\s+(\\d+)\\s+ir\\s+(\\d+)(\\s+imtinai)?').exec(t))) {
    const a = +m[1], b = +m[2];
    if (!m[3]) fail(`„Tarp ${a} ir ${b}“ gali būti su pačiais ${a} ir ${b} arba be jų. Rašykite „nuo ${a} iki ${b}“ arba „nuo ${a + 1} iki ${b - 1}“.`);
    if (a > b) fail('Intervalo pradžia didesnė už pabaigą. Rašykite, pvz., „suma nuo 5 iki 7“.');
    want = x => x >= a && x <= b; said = `suma nuo ${a} iki ${b} imtinai`;
  } else if ((m = full('sum[a-z]*\\s+daugiausia[a-z]*\\s+(\\d+)').exec(t))) { const k = +m[1]; want = x => x <= k; said = `suma ne daugiau kaip ${k}`; }
  else if ((m = full('sum[a-z]*\\s+(?:ne|nera|nebus|nelygi|nelygu)\\s+(\\d+)').exec(t))) { const k = +m[1]; want = x => x !== k; said = `suma ne ${k}`; }
  else if ((m = full('sum[a-z]*\\s+(?:nuo\\s+(\\d+)\\s+iki\\s+(\\d+)|(\\d+)\\s*(?:-|–|iki)\\s*(\\d+))(?:\\s+imtinai)?').exec(t))) {
    const a = +(m[1] ?? m[3]), b = +(m[2] ?? m[4]); if (a > b) fail('Intervalo pradžia didesnė už pabaigą. Rašykite, pvz., „suma nuo 5 iki 7“.');
    want = x => x >= a && x <= b; said = `suma nuo ${a} iki ${b} imtinai`;
  } else if ((m = full('sum[a-z]*\\s+(\\d+(?:\\s*(?:,|arba|ar)\\s*\\d+)*\\s*(?:arba|ar)\\s*\\d+)').exec(t))) {
    const set = [...new Set(m[1].match(/\d+/g).map(Number))]; want = x => set.includes(x); said = `suma ${list(set)}`;
  }
  const distinct = !want && full('(?:vis(?:i|os)\\s+)?(?:skaiciai\\s+)?skirting[a-z]*(?:\\s+skaici[a-z]*)?').test(t);
  const absent = !want && !distinct && (full(`(?:be|negauti(?:\\s+${NONE})?|neiskr[a-z]*(?:\\s+${NONE})?|nebus(?:\\s+${NONE})?)\\s+${FACE}`).exec(t) || full(`${FACE}\\s+(?:neiskr[a-z]*|nebus)(?:\\s+ne(?:i)?\\s+karto)?`).exec(t));
  if (!want && !distinct && !absent) return null;
  if (n < 1 || n > 100 || sides < 2 || sides > 100) fail('Kauliukų gali būti 1–100, sienelių 2–100.');
  const T = BigInt(sides) ** BigInt(n), name = `${n} kaul. po ${sides} sieneles`, all = `Iš viso variantų: ${sides}^${n} = ${fmtInt(T)}`;
  if (distinct) {
    let c = n > sides ? 0n : 1n; for (let i = 0; i < n && c; i++) c *= BigInt(sides - i);
    return chance('Kauliukai', `${name}; visi skaičiai skirtingi`, c, T, [all, n > sides ? 'Kauliukų daugiau nei sienelių, todėl kuris nors skaičius pasikartoja.' : `Skirtingi: ${Array.from({ length: Math.min(n, 12) }, (_, i) => sides - i).join(' · ')}${n > 12 ? ' · …' : ''} = ${fmtInt(c)}`]);
  }
  if (absent) {
    const face = FACES[absent[1]]; if (face > sides) fail(`Kauliukas su ${sides} sienelėm neturi akučių skaičiaus ${face}.`);
    const c = BigInt(sides - 1) ** BigInt(n);
    return chance('Kauliukai', `${name}; skaičius ${face} neiškrenta nė karto`, c, T, [all, `Be ${face}: ${sides - 1}^${n} = ${fmtInt(c)}`]);
  }
  const P = sums(n, sides); let c = 0n; const fit = [];
  for (let x = n; x <= n * sides; x++) if (want(x)) { c += P[x] || 0n; fit.push(x); }
  return chance('Kauliukai', `${name}; ${said}`, c, T, [all, `Tinkančios sumos: ${fit.length > 30 ? `${fit.slice(0, 30).join(', ')}, … (iš viso ${fit.length})` : fit.join(', ') || 'nėra'}`, `Variantų su tokia suma: ${fmtInt(c)}`]);
};

// ---------- kortos: kiek rankoje tūzų, širdžių ir pan. ----------

const CARDS = { tuz: ['tūzų', 0], karalien: ['damų', 0], karal: ['karalių', 0], dam: ['damų', 0], valet: ['valetų', 0], sirdz: ['širdžių', 1], sird: ['širdžių', 1], bugn: ['būgnų', 1], kryz: ['kryžių', 1], pik: ['pikų', 1], vyn: ['vynų', 1] };
const CARD = `(${Object.keys(CARDS).join('|')})[a-z]*`;
const CARD_FILLER = without('kokia|koks|yra|tikimybe|tikimybes|sansas|kad|gauti|gausiu|gausime|gaunu|turet[a-z]*|turesiu|bus|butu|istraukti|istraukus|istraukiant|traukiant|rankoj[a-z]*|ranka|traukiu|trauksiu|istrauksiu|is|su');
const THAN = '(?:kaip|nei|uz|negu)';

const cards = s => {
  if (!/kort/.test(s) || /dzoker|joker|monet|kauliuk/.test(s)) return null;
  let t = numbers(s), m, deck = 52;
  if ((m = /(?:is\s+)?(\d+)\s*kort[a-z]*\s+kalad[a-z]*/.exec(t))) { deck = +m[1]; t = t.replace(m[0], ' '); }
  if (!(m = /(?:su\s+)?(\d+)\s*kort(?:om|omis|oms|as|u|a)(?![a-z])/.exec(t))) return null;
  const n = +m[1]; t = tidy(t.replace(m[0], ' ').replace(CARD_FILLER, ' '));
  let want, said;
  const k = i => +m[i];
  if ((m = full(`(?:daugiausia[a-z]*|ne\\s+daugiau(?:\\s+${THAN})?)\\s+(\\d+)\\s+${CARD}`).exec(t)) || (m = full(`(\\d+)\\s+(?:ar|arba)\\s+maziau\\s+${CARD}`).exec(t))) { const top = k(1); want = j => j <= top; said = `ne daugiau kaip ${top}`; }
  else if ((m = full(`maziau\\s+${THAN}\\s+(\\d+)\\s+${CARD}`).exec(t))) { const top = k(1); want = j => j < top; said = `mažiau nei ${top}`; }
  else if ((m = full(`daugiau\\s+${THAN}\\s+(\\d+)\\s+${CARD}`).exec(t))) { const low = k(1); want = j => j > low; said = `daugiau nei ${low}`; }
  else if ((m = full(`(?:negauti(?:\\s+${NONE})?|negausiu(?:\\s+${NONE})?|nebus(?:\\s+${NONE})?|${NONE}|be)\\s+${CARD}`).exec(t))) { want = j => j === 0; said = 'nė vieno'; }
  else if ((m = full(`(?:nuo\\s+(\\d+)\\s+iki\\s+(\\d+)|(\\d+)\\s*(?:-|–)\\s*(\\d+))\\s+${CARD}`).exec(t))) {
    const a = +(m[1] ?? m[3]), b = +(m[2] ?? m[4]); if (a > b) fail('Intervalo pradžia didesnė už pabaigą. Rašykite, pvz., „nuo 1 iki 2 tūzų“.');
    want = j => j >= a && j <= b; said = `nuo ${a} iki ${b}`;
  } else if ((m = full(`(\\d+(?:\\s*,\\s*\\d+)*)\\s+(?:ar|arba)\\s+(\\d+)\\s+${CARD}`).exec(t))) {
    const set = [...new Set([...m[1].match(/\d+/g), m[2]].map(Number))]; want = j => set.includes(j); said = `tiksliai ${list(set)}`;
  } else return null;
  const [name, suit] = CARDS[m[m.length - 1]];
  if (deck % 4 || deck < 16 || deck > 52) fail(`Kaladės iš ${deck} kortų nesuprantu. Tinka 52, 36, 32, 24.`);
  if (n < 1 || n > deck) fail(`Rankoje gali būti nuo 1 iki ${deck} kortų.`);
  const K = suit ? deck / 4 : 4, T = binom(deck, n), rows = [];
  for (let j = 0; j <= Math.min(K, n); j++) if (want(j) && n - j <= deck - K) rows.push([j, binom(K, j) * binom(deck - K, n - j)]);
  const c = rows.reduce((a, r) => a + r[1], 0n);
  const terms = rows.length <= 8 ? rows.map(([j, v]) => `Tiksliai ${j}: C(${K}; ${j}) · C(${deck - K}; ${n - j}) = ${fmtInt(v)}`) : [`Sudėta ${rows.length} dėmenų C(${K}; j) · C(${deck - K}; ${n} − j).`];
  return chance('Kortų tikimybė', `${n} kortos iš ${deck}; ${name}: ${said}`, c, T, [`Iš viso rankų: C(${deck}; ${n}) = ${fmtInt(T)}; ${name} kaladėje ${K}`, ...terms, ...(rows.length > 1 ? [`Tinkančių rankų: ${fmtInt(c)}`] : [])]);
};

// ---------- monetos: „visi herbai“, „bent 2 skaičiai“ ----------

const COIN_FILLER = without('kokia|koks|yra|tikimybe|tikimybes|sansas|kad|metant|metus|metam|metame|mesim|mesti|metu|ismetus|iskris|iskrenta|bus|gauti|gausiu|monet[a-z]*|kartus|karta|su');
const coins = s => {
  if (!/monet/.test(s) || /kort|kauliuk/.test(s)) return null;
  let t = numbers(s), m, n;
  const each = /(\d+)\s*monet[a-z]*/.exec(t), times = /(\d+)\s*kart[a-z]*/.exec(t);
  if (each && times && +each[1] > 1 && +times[1] > 1) return null;
  const counted = times && +times[1] > 1 ? times : each || times; if (!counted) return null;
  n = +counted[1]; t = tidy(t.replace(counted[0], ' ').replace(COIN_FILLER, ' '));
  let side, cmp = 'ge', k, assumed = false;
  if ((m = full('vis(?:i|os|us|as|ada)(?:\\s+kart[a-z]*)?\\s+(herb|skaici)[a-z]*|(herb|skaici)[a-z]*\\s+vis(?:i|us|os|ada)(?:\\s+kart[a-z]*)?').exec(t))) { side = m[1] || m[2]; cmp = 'eq'; k = n; }
  else if ((m = full(`(?:${NONE}|be|negauti(?:\\s+${NONE})?|nebus(?:\\s+${NONE})?)\\s+(herb|skaici)[a-z]*`).exec(t))) { side = m[1]; cmp = 'eq'; k = 0; }
  // „bent 7 herbai“ moka ir senasis skaitytuvas; čia – tik skaičiaus pusė
  else if ((m = full(`(?:(bent|tiksliai|lygiai|daugiausia[a-z]*|ne\\s+daugiau\\s+${THAN}|ne\\s+maziau\\s+${THAN}|maziau\\s+${THAN}|daugiau\\s+${THAN})\\s+)?(\\d+)\\s+(skaici)[a-z]*`).exec(t))) {
    const q = m[1] || ''; side = m[3]; k = +m[2]; assumed = !q && k > 0;
    if (/^(?:tiksliai|lygiai)/.test(q) || (!q && k === 0)) cmp = 'eq';
    else if (/^(?:daugiausia|ne\s+daugiau)/.test(q)) cmp = 'le';
    else if (/^maziau/.test(q)) { cmp = 'le'; k -= 1; }
    else if (/^daugiau/.test(q)) k += 1;
  } else return null;
  if (n < 1 || n > 1000) fail('Monetų gali būti nuo 1 iki 1000.');
  const T = 1n << BigInt(n), fits = j => cmp === 'ge' ? j >= k : cmp === 'le' ? j <= k : j === k;
  let c = 0n; for (let j = 0; j <= n; j++) if (fits(j)) c += binom(n, j);
  const what = side === 'herb' ? 'herbų' : 'skaičių', words = { ge: 'bent', le: 'ne daugiau kaip', eq: 'tiksliai' };
  const made = chance('Monetos', `${n} metimai; ${what}: ${words[cmp]} ${k}`, c, T, [`Iš viso baigčių: 2^${n} = ${fmtInt(T)}`, `Tinkančių (suma C(${n}; j)): ${fmtInt(c)}`]);
  return assumed ? () => ({ ...made(), extra: [`Skaičiavau „bent ${k}“. Jei klausėte „tiksliai ${k}“: ${pct(k <= n ? binom(n, k) : 0n, T)}.`] }) : made;
};

// ---------- kainos, procentai ir trumpi tekstiniai uždaviniai ----------

const N = '(\\d+(?:[.,]\\d+)?)', EUR = '(?:\\s*(?:eur[a-z]*|€))?', PCT = '\\s*(?:%|proc[a-z]*\\.?)';
const ITEM = '(?:(?:prek(?:e|es|ei|iu)|daiktas|daikto|paslauga|batai|batu|striuke|megztinis|telefonas|bilietas|knyga|kelnes|suknele|televizorius|kompiuteris)\\s+)?';
// „3 su 20% nuolaida“ gali būti trys prekės: turi matytis, kad skaičius yra kaina
const priced = t => /\d\s*(?:eur|€)/.test(t) || /(?<!kiek\s)(?:kaina(?:\s+buvo)?|kainavo|kainuoja)\s+\d/.test(t);
const PRICE_Q = '(?:kiek\\s+(?:(?:dabar|ji|jis)\\s+){0,2}(?:kainuoja|kainuos|kainuotu|moketi|mokesiu|mokesime|reikes\\s+moketi|reiks\\s+moketi|sumoketi|sumokesiu)(?:\\s+dabar)?|kokia\\s+(?:dabar\\s+)?(?:yra\\s+)?(?:nauja\\s+)?kaina(?:\\s+dabar)?)';
const UP = 'pabrango|pakilo|padidejo|isaugo', DOWN = 'atpigo|nukrito|sumazejo';
const WAS = `(?:(?:prekes\\s+)?kaina\\s+)?${ITEM}(?:kainavo|kainuoja|buvo)\\s+${N}${EUR}\\s*,?\\s*(?:(?:o|ir)\\s+)?(?:(?:po\\s+to|dabar)\\s+)?(${UP}|${DOWN})\\s+${N}${PCT}\\s*,?\\s*(?:ir\\s+|tai\\s+)?`;
const APPLIED = '(?:(?:jiems|jai|jam|joms)\\s+)?(?:taikoma|taikom[a-z]*|suteikiama|duodama)';
const PRICE = [
  full(`${WAS}${PRICE_Q}`),
  full(`${ITEM}${N}${EUR}\\s+${ITEM}su\\s+${N}${PCT}\\s+(nuolaida)\\s*,?\\s*(?:tai\\s+)?${PRICE_Q}`),
  full(`kiek\\s+(?:kainuos|kainuoja|kainuotu|mokesiu|mokesime|reikes\\s+moketi)\\s+(?:uz\\s+)?${N}${EUR}\\s+${ITEM}su\\s+${N}${PCT}\\s+(nuolaida)`),
  full(`(?:(?:prekes\\s+)?kaina\\s+)?${ITEM}(?:(?:kainuoja|kainavo)\\s+)?${N}${EUR}\\s*,?\\s*(nuolaida)\\s+${N}${PCT}\\s*,?\\s*(?:tai\\s+)?${PRICE_Q}`),
  full(`${ITEM}(?:kainuoja|kainavo)\\s+${N}${EUR}\\s*,?\\s*${APPLIED}\\s+${N}${PCT}\\s+(nuolaida)\\s*,?\\s*(?:tai\\s+)?${PRICE_Q}`),
];
const OFF_FIRST = full(`${N}${PCT}\\s+nuolaida\\s+nuo\\s+${N}\\s*(?:eur[a-z]*|€)\\s*,?\\s*(?:tai\\s+)?(?:kiek\\s+(?:liks|reikes|reiks)\\s+(?:su)?moketi|${PRICE_Q})`);
// „kiek atpigo“ klausia ne naujos kainos, o skirtumo
const CHANGE_Q = '(?:kiek\\s+(?:(?:eur[a-z]*|€)\\s+)?(?:atpigo|pabrango|sutaupysiu|sutaupysime|sutaupau|sutaupoma)(?:\\s+eur[a-z]*)?|kokia\\s+(?:yra\\s+)?nuolaidos\\s+suma)';
const SAVED_FIRST = full(`${CHANGE_Q}\\s*,?\\s*(?:jei|jeigu|kai)\\s+${N}${EUR}\\s+(?:prekei|daiktui|batams|bilietui|telefonui)\\s+${APPLIED}\\s+${N}${PCT}\\s+nuolaida`);
const DIFFERENCE = [
  full(`${WAS}${CHANGE_Q}`),
  full(`${ITEM}${N}${EUR}\\s+${ITEM}su\\s+${N}${PCT}\\s+(nuolaida)\\s*,?\\s*(?:tai\\s+)?${CHANGE_Q}`),
];
const UNITS = '(?:\\s*(?!proc|mln|tukst|kart)([a-z€]+))?';
const SPENT = full(`(?:as\\s+)?(?:turejau|turiu|buvo)\\s+${N}${UNITS}\\s*,?\\s*(?:o\\s+|ir\\s+)?(isleidau|sumokejau|atidaviau|praradau|pamecau|suvalgiau|gavau|uzdirbau|radau|laimejau)\\s+${N}${UNITS}\\s*,?\\s*(?:tai\\s+)?kiek\\s+(?:man\\s+)?(?:dabar\\s+)?(liko|beliko|liks|turiu|turesiu)(?:\\s+dabar)?(?:\\s+([a-z€]+))?`);
const GROUPS = full(`(?:(?:yra|turiu)\\s+)?${N}\\s+([a-z]+)\\s+po\\s+${N}(?:\\s+(?!kiek)([a-z]+))?\\s*[.,]?\\s*(?:tai\\s+)?kiek\\s+(?:tai\\s+)?(?:yra\\s+)?(?:(?:is\\s+)?viso(?:\\s+([a-z]+))?|([a-z]+)(\\s+(?:yra\\s+)?is\\s+viso|\\s+yra)?)`);
const LIST = '-?\\d+(?:[.,]\\d+)?(?:(?:\\s*;\\s*|,\\s+|\\s+ir\\s+|\\s+)-?\\d+(?:[.,]\\d+)?)+';
const MEAN = full(`(?:(?:koks|kiek)\\s+(?:yra\\s+)?)?(?:(?:aritmetinis\\s+)?vidurk[a-z]*(?:\\s+(?:is|skaiciu|tarp))?\\s*:?\\s*(${LIST})|(?:skaiciu\\s+)?(${LIST})\\s+(?:aritmetinis\\s+)?vidurk[a-z]*)`);
// visas klausimas apie vidurkį, tik skaičiai parašyti neaiškiai
const MEAN_LOOSE = full(`(?:(?:koks|kiek)\\s+(?:yra\\s+)?)?(?:(?:aritmetinis\\s+)?vidurk[a-z]*(?:\\s+(?:is|skaiciu|tarp))?\\s*:?\\s*[\\d,.;\\s-]+(?:ir\\s+[\\d,.]+)?|[\\d,.;\\s-]+(?:ir\\s+[\\d,.]+\\s+)?(?:aritmetinis\\s+)?vidurk[a-z]*)`);
const DIVIDING = '(?:dalinant|dalijant|padalijant|padalijus|padalinus|dalinus|padalinti|dalinti)';
const REMAINDER = full(`(?:kokia\\s+(?:yra\\s+)?)?(?:liekana\\s*,?\\s*(?:kai\\s+)?(\\d+)\\s+${DIVIDING}\\s+is\\s+(\\d+)|liekana\\s+${DIVIDING}\\s+(\\d+)\\s+is\\s+(\\d+)|(\\d+)\\s+${DIVIDING}\\s+is\\s+(\\d+)\\s*,?\\s*(?:kokia\\s+)?liekana)`);
const PLACE = '(?:(?:kambar(?:ys|io)|staciakamp(?:is|io)|sklyp(?:as|o)|grind(?:ys|u)|sien(?:a|os)|stal(?:as|o)|kilim(?:as|o)|aikstel(?:e|es))\\s+)';
const SIDES = `${N}\\s*(mm|cm|dm|km|m)?\\s*(?:x|х|×|\\*|ant)\\s*${N}\\s*(mm|cm|dm|km|m)`;
const AREA_WORD = '(plot[a-z]*|kvadratini[a-z]*\\s+metr[a-z]*)';
const AREA = [
  full(`(?:koks\\s+)?${PLACE}?(?:yra\\s+)?${SIDES}\\s*,?\\s*(?:(?:koks|kokia|koki|kiek)\\s+(?:yra\\s+)?(?:(?:jo|jos|kambario)\\s+)?)?${AREA_WORD}`),
  full(`(?:koks\\s+)?${AREA_WORD}\\s+${PLACE}?${SIDES}`),
];
const UNIT = '(mm|cm|dm|km|m)';
const AREA_ASKED = '(?:koks|kokia|koki|kiek)\\s+(?:yra\\s+)?(?:(?:jo|jos|kambario)\\s+)?';
const AREA_MORE = [
  // kiekvienas: [šablonas, kraštinės a, ua, b, ub, klausiamas žodis]
  [full(`${SIDES}\\s+${PLACE}${AREA_WORD}`), 1, 2, 3, 4, 5],
  [full(`${PLACE}?ilgis\\s+${N}\\s*${UNIT}\\s*,?\\s*(?:o\\s+|ir\\s+)?plotis\\s+${N}\\s*${UNIT}\\s*,?\\s*${AREA_ASKED}${AREA_WORD}`), 1, 2, 3, 4, 5],
  [full(`${PLACE}krastines\\s+(?:yra\\s+)?${N}\\s*${UNIT}?\\s+ir\\s+${N}\\s*${UNIT}\\s*,?\\s*${AREA_ASKED}${AREA_WORD}`), 1, 2, 3, 4, 5],
  [full(`kiek\\s+(kvadratini[a-z]*\\s+metr[a-z]*)\\s+(?:yra\\s+)?${SIDES}\\s+(?:dydzio\\s+)?(?:kambar(?:ys|yje)|staciakamp(?:is|yje)|sklyp(?:as|e)|grind(?:ys|yse)|sien(?:a|oje))`), 2, 3, 4, 5, 1],
];
const CHOOSE = '(?:issirinkti|isrinkti|parinkti|atrinkti|pasirinkti)';
const WAYS = '(?:keliais\\s+(?:skirtingais\\s+)?budais|kiek\\s+(?:yra\\s+)?(?:skirtingu\\s+)?budu)\\s+(?:yra\\s+)?(?:galima\\s+)?';
// tik atskiri, vienas nuo kito besiskiriantys daiktai: „poras“ ar „rūšis“ rinktųsi kitaip
const THING = '(?:spalv|zmon|zmog|mokin|student|draug|drauges|knyg|dalyk|daikt|skaiciu|kort|kandidat|zaidej|darbuotoj|atstov|nari|element|vaik|mergin|vaikin|berniuk|mergait|dalyvi)[a-z]*';
const SOME = `(?:\\s+(?:skirting[a-z]*\\s+)?${THING})?`;
// prieš „iš“ tinka bet kuris daiktas, išskyrus tuos, kurie rinktųsi kitaip
const PICKED = '(?:\\s+(?:skirting[a-z]*\\s+)?(?!(?:por|rus|tip|kart|vienod|skirting|komand|grup|trejet|ketvert|eil|rat|bud|dal|is(?![a-z]))[a-z]*)[a-z]+)?';
const CHOICE = [full(`${WAYS}${CHOOSE}\\s+(\\d+)${PICKED}\\s+is\\s+(\\d+)${SOME}`), full(`${WAYS}is\\s+(\\d+)${SOME}\\s+${CHOOSE}\\s+(\\d+)${PICKED}`)];
// „iš 6 mokinių“ pirma: grupės dydis, tada kiek renkama
const FROM_FIRST = [
  full(`keliais\\s+(?:skirtingais\\s+)?budais\\s+is\\s+(\\d+)${SOME}\\s+(?:yra\\s+)?galima\\s+${CHOOSE}\\s+(\\d+)${SOME}`),
  full(`is\\s+(\\d+)${SOME}\\s+(?:reikia\\s+|norime\\s+|noriu\\s+)?${CHOOSE}\\s+(\\d+)${SOME}\\s*,?\\s*keliais\\s+(?:skirtingais\\s+)?budais\\s+(?:tai\\s+)?(?:galima\\s+)?(?:tai\\s+)?padaryti`),
];
const CHOOSING = new RegExp(`^${WAYS}(?:.*\\s)?${CHOOSE}(?![a-z])`);

const sum = (expr, unit = '') => () => { const r = exprResult(expr); return ready({ ...r, answer: r.answer + unit }); };
const money = u => /^(?:eur|€)/.test(u) ? 'eur' : u.slice(0, 3);
// skaičius, parašytas žodžiu, būtų tyliai pamestas („po 5 tūkstančius“)
const BIG = /(?<![a-z])(?:simt|tukst|mln|mlrd|milij|bilij|trilij|tuzin|desimtis|desimtys|desimciu|desimtimis|desimti(?![a-z]))[a-z]*/;
// ta pati žodžio šaknis: „valandas“ ir „valandų“
const same = (a, b = '') => a.slice(0, 4) === b.slice(0, 4);
const CONTAINER = /^(?:dez|krepsi|maise|pakel|pak|lentyn|eil|klas|vaz|stal|aplank|kuprin|paket|indel|leksc)/;
// matai, kurių nevalia sudėti vienų su kitais
const MEASURE = /^(?:eur|€|ct$|cent|doler|svar|kg|kilogram|g$|gram|ton|km|kilometr|m$|metr|cm|mm|l$|litr|ml$|val|min|sek)/;
// „po 5 metų“ – tai „praėjus 5 metams“, o ne „po penkerius“
const AFTER_TIME = /^(?:(?:metu|meteliu|pamoku|dienu|menesiu|savaiciu|valandu|minuciu|sekundziu|paru)$|(?:val|min|sek|sav|men|d|m)$)/;

const worded = s => {
  let m;
  const t = joinThousands(s);
  const up = change => new RegExp(`^(?:${UP})$`).test(change);
  const off = percent => { if (+percent.replace(',', '.') > 100) fail('Kaina negali atpigti daugiau kaip 100 %.'); return percent; };
  for (const pattern of PRICE) if (priced(t) && (m = pattern.exec(t))) {
    const [price, change, percent] = pattern === PRICE[0] || pattern === PRICE[3] ? [m[1], m[2], m[3]] : [m[1], m[3], m[2]];
    return sum(up(change) ? `${price} + ${percent}%` : `${price} - ${off(percent)}%`);
  }
  if ((m = OFF_FIRST.exec(t))) return sum(`${m[2]} - ${off(m[1])}%`);
  if (priced(t) && (m = SAVED_FIRST.exec(t))) return sum(`${m[1]} * ${off(m[2])}%`);
  for (const pattern of DIFFERENCE) if (priced(t) && (m = pattern.exec(t))) {
    const [price, change, percent] = pattern === DIFFERENCE[0] ? [m[1], m[2], m[3]] : [m[1], m[3], m[2]];
    // klausiama „kiek pabrango“, nors atpigo, – ne tas klausimas
    if (/sutaup/.test(t) ? up(change) : /pabrango(?: eur[a-z]*)?$/.test(t) ? !up(change) : /atpigo(?: eur[a-z]*)?$/.test(t) && up(change)) return null;
    return sum(`${price} * ${up(change) ? percent : off(percent)}%`);
  }
  // „30 iš 120 kiek procentų“
  if ((m = full(`${N}${EUR}\\s+(?:is|nuo)\\s+${N}${EUR}\\s*[,–-]?\\s*(?:tai\\s+)?(?:yra\\s+)?kiek\\s+(?:tai\\s+)?(?:yra\\s+)?(?:procent[a-z]*|proc\\.?|%)`).exec(t))) {
    const [, a, b] = m; return () => ready(SK.solve(`kiek procentų ${a} sudaro nuo ${b}`));
  }
  if ((m = full(`(?:koki\\s+procenta|kiek\\s+procentu)\\s+sudaro\\s+${N}${EUR}\\s+is\\s+${N}${EUR}`).exec(t))) {
    const [, a, b] = m; return () => ready(SK.solve(`kiek procentų ${a} sudaro nuo ${b}`));
  }
  if ((m = full(`(?:kiek\\s+(?:yra|bus)\\s+)?${N}\\s*proc\\.?\\s+nuo\\s+${N}${EUR}`).exec(t))) return sum(`${m[2]} * ${m[1]}%`);
  if ((m = full(`prie\\s+${N}${EUR}\\s+(?:pridek|prideti|pridejus|pridekite)\\s+${N}(${PCT})?`).exec(t))) return sum(`${m[1]} + ${m[2]}${m[3] ? '%' : ''}`);
  // „50% nuo 20% nuo 1000“
  if ((m = full(`(?:kiek\\s+(?:yra|bus)\\s+)?((?:\\d+(?:[.,]\\d+)?${PCT}\\s+nuo\\s+){2,})${N}${EUR}`).exec(t))) {
    const parts = m[1].match(/\d+(?:[.,]\d+)?/g); return sum(`${m[2]} * ${parts.reverse().map(p => `${p}%`).join(' * ')}`);
  }
  // „100 plius 10% minus 10%“
  if ((m = full(`(?:kiek\\s+(?:yra|bus)\\s+)?${N}${EUR}((?:\\s*(?:plius|minus|\\+|-|−)\\s*\\d+(?:[.,]\\d+)?${PCT}){2,})`).exec(t))) {
    const steps = [...m[2].matchAll(/(plius|minus|\+|-|−)\s*(\d+(?:[.,]\d+)?)/g)].map(x => `${/plius|\+/.test(x[1]) ? '+' : '-'} ${x[2]}%`); return sum(`${m[1]} ${steps.join(' ')}`);
  }
  if (!BIG.test(t) && (m = SPENT.exec(t))) {
    const [, had, unit, verb, amount, other, asked, about] = m, gained = /^(?:gavau|uzdirbau|radau|laimejau)$/.test(verb);
    if (gained && /liko|liks/.test(asked)) return null;
    // „kiek liko dienų“ klausia ne to, kas skaičiuota
    const named = [unit, other].filter(Boolean).map(money);
    if (about && !named.includes(money(about)) && !(/^(?:pinig|eur|€)/.test(about) && named.every(u => u === 'eur'))) return null;
    if (unit && other && money(unit) !== money(other)) {
      if (!MEASURE.test(unit) || !MEASURE.test(other)) return null;
      fail('Skaičiai skirtingais vienetais. Parašykite abu tais pačiais, pvz., „turėjau 100 centų, išleidau 50 centų, kiek liko“.');
    }
    if (!gained && +amount.replace(',', '.') > +had.replace(',', '.')) fail('Išleista daugiau, nei turėta. Patikrinkite skaičius.');
    return sum(`${had} ${gained ? '+' : '-'} ${amount}`);
  }
  if (!BIG.test(t) && (m = GROUPS.exec(t))) {
    const [, count, group, size, thing, total, named] = m, asked = total || named;
    // „kiek kiaušinių“ be „iš viso“ – tik apie tą patį daiktą, kuris suskaičiuotas
    if (named && (!thing || named.slice(0, 4) !== thing.slice(0, 4))) return null;
    // „3 kauliukai po 6 sienas, kiek iš viso“ gali klausti ir variantų; „… iš viso komandų“ – ne sandaugos
    if (/^(?:kauliuk|monet|kart|proc|eur|ct$|cent|doler)/.test(group) || (thing && (/^sien/.test(thing) || AFTER_TIME.test(thing))) || /^(?:por|komand|grup|variant|kombinac|derin|bud|proc|dien|metu|metai|metus|menes|savait|valand|minu)/.test(asked && !same(asked, thing) ? asked : '')) return null;
    // „12 obuolių po 3, kiek krepšių“ yra dalyba: nepasakius, kas sudėta, klausti galima tik apie tarą
    if (asked && !thing && !(CONTAINER.test(group) && !CONTAINER.test(asked))) return null;
    if (asked && (thing ? !same(asked, thing) : same(asked, group))) return null;
    return sum(`${count} * ${size}`);
  }
  if (/vidurk/.test(s)) {
    if (/\d,\d+,\d/.test(s) && MEAN_LOOSE.test(s)) fail('Neaišku, kur baigiasi vienas skaičius. Skaičius atskirkite tarpu po kablelio arba „;“, pvz., „2,4; 9“.');
    if ((m = MEAN.exec(s))) {
      const given = m[1] || m[2];
      if (/(?<![\d,.])\d{1,3} \d{3}(?!\d)/.test(given)) fail('Neaišku, ar tarpas skiria du skaičius, ar tūkstančius. Skaičius atskirkite kableliu su tarpu arba „ir“.');
      const items = given.match(/-?\d+(?:[.,]\d+)?/g);
      return sum(`(${items.join(' + ')}) / ${items.length}`.replace(/\+ -/g, '- '));
    }
  }
  if ((m = REMAINDER.exec(s))) { const [a, b] = m.slice(1).filter(x => x !== undefined); return sum(`${a} mod ${b}`); }
  for (const [pattern, ...at] of [[AREA[0], 1, 2, 3, 4, 5], [AREA[1], 2, 3, 4, 5, 1], ...AREA_MORE]) if ((m = pattern.exec(s))) {
    const [a, ua, b, ub, asked] = at.map(i => m[i]);
    if (ua && ua !== ub) fail('Kraštinės skirtingais vienetais. Parašykite abi tais pačiais, pvz., „4 x 5 m“.');
    if (/^kvadratini/.test(asked) && ub !== 'm') fail('Klausiate kvadratinių metrų, o kraštinės ne metrais. Parašykite jas metrais, pvz., „0,4 x 0,5 m“.');
    return sum(`${a} * ${b}`, ` ${ub}²`);
  }
  const d = digits(s);
  if (CHOOSING.test(d)) {
    if (/pasikart|kartot|kartoj|pakart|vienod|nebutinai|paeiliui|eiles|tvark/.test(d) && /\d+[^\d]+is\s+\d+|is\s+\d+[^\d]+\d+/.test(d)) fail('Patikslinkite, ar svarbi tvarka ir ar galima imti tą patį kelis kartus. Rašykite, pvz., „derinių iš 6 po 4 su pasikartojimais“ (tvarka nesvarbi) arba „gretinių iš 6 po 4“ (tvarka svarbi).');
    for (const pattern of CHOICE) if ((m = pattern.exec(d))) {
      const [k, n] = pattern === CHOICE[0] ? [+m[1], +m[2]] : [+m[2], +m[1]];
      if (k > n) fail(`Iš ${n} negalima išsirinkti ${k} be pasikartojimų.`);
      return () => ready(comboResult('C', n, k, false, null));
    }
  }
  for (const pattern of FROM_FIRST) if ((m = pattern.exec(d))) {
    const n = +m[1], k = +m[2];
    if (k > n) fail(`Iš ${n} negalima išsirinkti ${k} be pasikartojimų.`);
    return () => ready(comboResult('C', n, k, false, null));
  }
  // klausimas aiškiai apie rinkimą, bet pasakytas kitaip: modelis čia spėtų
  if (CHOOSING.test(d) && /\d+[^\d]*?\sis\s+\d+|is\s+\d+[^\d]+\d+/.test(d)) fail('Nesupratau, iš ko ir kaip renkama. Jei tvarka nesvarbi ir nieko neimama du kartus, rašykite „derinių iš 10 po 3“.');
  return null;
};

// null – ne šių šablonų klausimas; funkcija – atsakymas; klaida – perklausiama.
const special = input => {
  if (typeof input !== 'string' || input.length > 300) return null;
  const s = clean(input);
  return s ? dice(s) || cards(s) || coins(s) || worded(s) : null;
};
Object.assign(SK, { special });
}
