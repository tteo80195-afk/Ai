// Skaičių skaitymas. Tarpas gali skirti tūkstančius („1 000“) arba du skaičius („48 180“).
// Kur gali būti keli skaičiai (dbd, mbk, max, min, log, round, kortos, kauliukai, deriniai),
// dviprasmis tarpas neatspėjamas, o perklausiama. Kur vietos yra tik vienam skaičiui, jis
// skaitomas kaip tūkstančių tarpas, ir tai parašoma atsakyme.
{
const { strip } = SK;
const SPACE = '[ \\t\\u00a0\\u202f]';
const NUM = '-?\\d+(?:[.,]\\d+)?';
// skaitmenų grupės, atskirtos vien tarpais
const RUN = new RegExp('(?<![\\d.,])-?\\d+(?:[.,]\\d+)?(?:' + SPACE + '+\\d+(?:[.,]\\d+)?)+', 'g');

// Grupė iš trijų skaitmenų po 1–3 skaitmenų skaičiaus gali būti jo tūkstančiai. Jei ji prasideda
// nuliu, kitaip perskaityti negalima; jei ne – dviprasmiška (tada laikoma tūkstančiais).
const split = run => {
  const groups = run.trim().split(new RegExp(SPACE + '+')), numbers = [groups[0]]; let unsure = false;
  for (const g of groups.slice(1)) {
    const last = numbers[numbers.length - 1];
    if (/^-?[1-9]\d{0,2}(?: \d{3})*$/.test(last) && /^\d{3}(?:[.,]\d+)?$/.test(g)) { if (g[0] !== '0') unsure = true; numbers[numbers.length - 1] = last + ' ' + g; } else numbers.push(g);
  }
  return { numbers, unsure, groups };
};
const runs = s => [...s.matchAll(RUN)].map(m => ({ text: m[0], at: m.index, ...split(m[0]) }));
const joined = n => n.replace(/ /g, '');
const two = r => `Neaišku, kaip skaityti „${r.text}“: keli skaičiai ar vienas su tūkstančių tarpu?`;

const MANY = 'dbd|gcd|mbk|lcm|max|min'; // bet kiek skaičių, bent du
const FEW = 'log|lg|round|apvalink'; // vienas arba du
const CALL = new RegExp('(?<![a-z])(' + MANY + '|' + FEW + ')(?![a-z0-9])', 'g');
const many = name => new RegExp('^(?:' + MANY + ')$').test(name);
const LIST = new RegExp('^(?:' + NUM + ')(?:(?:\\s*;\\s*|\\s*,\\s+|\\s+,\\s*|\\s+ir\\s+|\\s+)(?:' + NUM + '))*$');
const APART = /\s*;\s*|\s*,\s+|\s+,\s*|\s+ir\s+/;
const TAIL = /(?:\s*(?:[?.!=]|kiek (?:yra|bus|gausis)))+\s*$/;

const listed = (name, parts) => `Jei skaičiai atskiri, rašykite „${name} ${parts.join(' ir ')}“; tūkstančius rašykite be tarpo.`;
const atLeastTwo = name => `${name.toUpperCase()} reikia bent dviejų skaičių, pvz., „${name} 48 ir 180“.`;

// Sąrašas be skliaustų: „48 ir 180“, „4 6“, „48, 180“. Grąžina skaičius arba priežastį.
const readList = (name, text) => {
  const numbers = [];
  for (const chunk of text.split(APART)) {
    const r = split(chunk);
    if (r.unsure) return { problem: `${two({ text: chunk.trim() })} ${listed(name, r.groups)}` };
    numbers.push(...r.numbers);
  }
  // log ir round vienas skaičius su kableliu – įprasta dešimtainė trupmena
  if (many(name) && numbers.length === 1 && /,/.test(numbers[0])) return { problem: `„${numbers[0]}“ – vienas skaičius su kableliu ar du skaičiai? Du rašykite atskirai, pvz., „${name} ${numbers[0].split(',').join(' ir ')}“.` };
  return { numbers };
};

// name( … ): skliaustų viduje skiria kabliataškis, „ir“ arba kablelis su tarpu.
const inside = (name, body) => {
  if ((!many(name) || /^(?:max|min)$/.test(name)) && /^\s*-?\d+,\d+\s*$/.test(body)) return { problem: `„${name}(${body.trim()})“ dviprasmiška: ${body.trim().replace(',', ' ir ')} – du skaičiai ar vienas su kableliu? Rašykite „${name}(${body.trim().replace(',', '.')})“ arba „${name}(${body.trim().replace(',', '; ')})“.` };
  let text = body;
  if (/\d\s*,\s+-?\d|\d\s+,\s*-?\d|\d\s+ir\s+-?\d/.test(text)) text = text.replace(/\s*,\s+|\s+,\s*|\s+ir\s+/g, '; ');
  for (const r of runs(text).reverse()) {
    if (r.unsure) return { problem: `${two(r)} Jei tai atskiri skaičiai, skliaustuose rašykite „${r.groups.join('; ')}“, jei vienas – „${joined(r.text)}“.` };
    if (r.numbers.length > 1) text = text.slice(0, r.at) + r.numbers.join('; ') + text.slice(r.at + r.text.length);
  }
  if (many(name) && /^\s*(?:-?\d+(?:[ .,]\d+)*)?\s*$/.test(text) && !/[;,]/.test(text)) return { problem: atLeastTwo(name) };
  return { text };
};

const closing = (s, open) => { let d = 0; for (let i = open; i < s.length; i++) { if (s[i] === '(') d++; else if (s[i] === ')' && !--d) return i; } return -1; };

const functions = s => {
  let out = s;
  // iš galo, kad ankstesnės vietos nepasislinktų (vidinės funkcijos apdorojamos pirmos)
  for (const m of [...s.matchAll(CALL)].reverse()) {
    const name = m[1], after = m.index + name.length, rest = out.slice(after), before = out.slice(0, m.index);
    const paren = /^\s*\(/.exec(rest);
    if (paren) {
      const open = after + paren[0].length - 1, end = closing(out, open); if (end < 0) continue;
      const got = inside(name, out.slice(open + 1, end)); if (got.problem) return got;
      out = out.slice(0, open + 1) + got.text + out.slice(end); continue;
    }
    const tail = rest.replace(TAIL, '').replace(/^\s*:?\s*(?:(?:skaiciu|is)\s+)?/, '').trim();
    const head = before.replace(/^\s*(?:kiek (?:yra|bus|gausis)|apskaiciuok|suskaiciuok|paskaiciuok|rask)\s+/, '').trim();
    if (name === 'min' && tail && /\d\s*$/.test(before)) return { problem: 'Neaišku, ar „min“ čia minutės, ar mažiausio skaičiaus funkcija. Funkciją rašykite „min(4; 6)“.' };
    let list = null, start = m.index;
    if (LIST.test(tail)) list = tail;
    else if (!tail && LIST.test(head) && /^(?:dbd|gcd|mbk|lcm)$/.test(name)) { list = head; start = before.lastIndexOf(head); }
    if (list === null) {
      if (!/^-?\d/.test(tail)) continue;
      const unsure = runs(tail).find(r => r.unsure);
      if (unsure) return { problem: `${two(unsure)} ${listed(name, unsure.groups)}` };
      if (many(name)) return { problem: `Nesupratau, kurie skaičiai priklauso ${name}. Rašykite skliaustuose, pvz., „${name}(48; 180)“.` };
      continue;
    }
    const got = readList(name, list); if (got.problem) return got;
    const n = got.numbers.length;
    if (many(name) && n < 2) return { problem: atLeastTwo(name) };
    if (!many(name)) {
      const [a, b] = got.numbers;
      if (n > 1) return { problem: /^l/.test(name) ? `Neaišku, kuris skaičius yra pagrindas. Rašykite skliaustuose: „${name}(${b}; ${a})“ – skaičiaus ${b} logaritmas pagrindu ${a}, o „${name}(${a}; ${b})“ – atvirkščiai.` : `Du skaičius rašykite skliaustuose: „${name}(skaičius; kiek ženklų po kablelio)“, pvz., „${name}(3,14159; 2)“.` };
      continue;
    }
    out = out.slice(0, start) + `${name}(${got.numbers.join('; ')})`;
  }
  return { text: out };
};

const CARDS_DICE = /kort|kalad|poker|flush|fl[aeo]s|straight|stre?it|full|quads|trips|vienod|por(?:a|os|as|u)\b|tuz|karal|dam(?:a|os|as|u)\b|valet|sird|bugn|kryz|\bpik|\bvyn|\bkare\b|ketvert|trijul|kauliuk|\d\s*d\s*\d/;
const CHOOSING = /derin|gretin|variacij|variscij|kelin|perstat|permutac|kombinacij|loter|loto/;
const PRIMES = /pirmin|skaidy|isskaid|daugikli|dalikli/;

// Grąžina { problem } (neatsakyti, o paklausti), { text } (perrašyta funkcija) arba
// { note } (ką atsakyme pasakyti apie tūkstančių tarpą).
SK.readNumbers = input => {
  let s = strip(input.normalize('NFC')).replace(/[\u00a0\u202f\t]/g, ' ');
  const before = s;
  s = s.replace(/\bdidziaus[a-z]* bendr[a-z]* dalikl[a-z]*/g, 'dbd').replace(/\bmaziaus[a-z]* bendr[a-z]* (?:kartotin|daugiklin)[a-z]*/g, 'mbk');
  if (/\bbendr[a-z]* (?:dalikl|kartotin)/.test(s)) return { problem: 'Moku tik didžiausią bendrą daliklį ir mažiausią bendrą kartotinį, pvz., „dbd 48 ir 180“ arba „mbk 4 ir 6“.' };

  const cardsOrDice = CARDS_DICE.test(s);
  if (cardsOrDice) {
    const r = runs(s).find(x => x.unsure);
    if (r) return { problem: `${two(r)} Atskirkite skaičius kableliu (${r.groups.join(', ')}), o tūkstančius rašykite be tarpo (${joined(r.text)}).` };
  } else {
    const got = functions(s); if (got.problem) return got; s = got.text;
  }
  if (!cardsOrDice && CHOOSING.test(s)) {
    const r = runs(s).find(x => x.unsure && !/\b(?:is|po)\s+$/.test(s.slice(0, x.at)));
    if (r) return { problem: `${two(r)} Jei tai atskiri skaičiai, atskirkite juos žodžiais (pvz., „iš … po …“), jei vienas – rašykite be tarpo (${joined(r.text)}).` };
    // Kėliniams reikia vieno skaičiaus; antrą variklis tylomis praleistų.
    if (/kelin|perstat|permutac/.test(s) && !/derin|gretin|variacij|variscij/.test(s)) {
      const bare = s.replace(/(?:\bis|:)\s+[a-z\d]+(?:\s*,\s*[a-z\d]+)+/g, ' ').replace(/(\d) (?=\d{3}(?!\d))/g, '$1');
      const numbers = bare.match(/\d+/g) || [];
      if (numbers.length > 1) return { problem: `Kėliniams reikia vieno skaičiaus (visų elementų perstatymai), o supratau ${numbers.length}: ${numbers.join(', ')}. Jei renkate dalį, rašykite, pvz., „variacijos iš 5 po 3“.` };
    }
  }
  if (!cardsOrDice && PRIMES.test(s)) {
    const numbers = (s.replace(RUN, run => split(run).numbers.map(joined).join(' ; ')).match(/\d+/g) || []);
    if (numbers.length > 1) return { problem: `Pirminiais daugikliais skaidau po vieną skaičių, o matau kelis: ${numbers.join(', ')}. Klauskite apie kiekvieną atskirai.` };
  }
  const unsure = runs(s).filter(r => r.unsure);
  const note = unsure.length && !cardsOrDice ? `Tarpą skaičiuje supratau kaip tūkstančių skirtuką: ${unsure.map(r => `„${r.text}“ = ${joined(r.text)}`).join(', ')}.` : null;
  return { text: s === before ? null : s, note };
};
}
