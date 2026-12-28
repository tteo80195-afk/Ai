// Griežtumo patikra. Skaitytuvas (engine-text.js) nepažįstamus žodžius praleidžia, todėl
// „tikimybė negauti flush“ jam tas pats kas „gauti flush“. Čia surandama, ko jis nesuprato:
// neiginiai, nepažįstami žodžiai ir nepanaudoti skaičiai. Varikliui ir puslapiui bendra.
{
// Tik šių rūšių užduotyse tekstas skaitomas laisvai; reiškinius ir lygtis variklis tikrina pats.
const FREE = new Set(['Kortos', 'Kauliukai', 'Monetos', 'Bandymai', 'Loterija', 'Variantai', 'Procentai', 'Pirminiai']);
const words = list => new RegExp('^(?:' + list + ')$');
const NUMBER_WORD = 'viena|vienas|vieno|vienos|du|dvi|dvieju|trys|tris|triju|(?:keturi|penki|sesi|septyni|astuoni|devyni)(?:os)?|(?:keturi|penki|sesi|septyni|astuoni|devyni)(?:s|as|u)|(?:vienuolik|dvylik|trylik|keturiolik|penkiolik|sesiolik|septyniolik|astuoniolik|devyniolik|dvidesimt|trisdesimt|desimt)[a-z]*';
const COMMON = words(NUMBER_WORD + '|su|is|ir|ar|o|a|kas|kuri|kuris|kokia|koks|kokie|kokios|kiek|yra|bus|gausis|bent|tiksliai|lygiai|arba|po|nuo|iki|per|man|kad|tik|'
  + 'tikimyb[a-z]*|sans(?:as|ai|u|us)|procent[a-z]*|proc|reciau|dazniau|sunkiau|lengviau|geriau|geriausia|geriausiai|stipriau[a-z]*|stipresn[a-z]*|'
  + 'gaut(?:i|um|u)?|gausiu|gausime|surinkti|istraukti|traukiant|turiu|turi|turint|pasitaiko|skaiciuok[a-z]*|suskaiciuok[a-z]*|apskaiciuok[a-z]*|paskaiciuok[a-z]*|'
  + 'butu|gaut[a-z]*|kart(?:a|as|u|us|ai)?|mln|milijon[a-z]*|tukst[a-z]*|test[a-z]*|patikrin[a-z]*|simuliuo[a-z]*');
const BY_TYPE = {
  Kortos: words('traukiu|trauksiu|istrauksiu|kort[a-z]{0,4}|cards?|kalad[a-z]*|poker[a-z]*|flush[a-z]*|fl[aeo]s[a-z]*|straight[a-z]*|stre?it[a-z]*|full?|fullhouse|fullhaus|house[a-z]*|haus[a-z]*|'
    + 'por(?:a|os|as|u|omis)|pairs?|vienod[a-z]*|of|kind|trijul[a-z]*|trips|set(?:as|ai)?|quads?|kare|ketvert[a-z]*|tuz[a-z]*|karal[a-z]*|dam(?:a|os|as|u)|valet[a-z]*|'
    + 'sird[a-z]*|bugn[a-z]*|kryz[a-z]*|vyn(?:as|ai|u|us)|pik(?:as|ai|u|us)|(?:dz|j)oker[a-z]*|eil(?:e|es|iu|ese)|spalvot[a-z]*|spalvos|rusies|vienos|standartin[a-z]*|'
    + 'ranka|rankoje|zem[a-z]*|auksta[a-z]*|gali|buti|kombinacij[a-z]*'),
  Kauliukai: words('kauliuk[a-z]*|d|met[a-z]*|ismet[a-z]*|mes(?:ti|damas|dama|im)[a-z]*|ismes[a-z]*|iskris[a-z]*|iskrenta|sum[a-z]*|sien[a-z]*|pusi[a-z]*|ak(?:iu|is|ys|u|utes|uciu)|vienet[a-z]*|dvejet[a-z]*|trejet[a-z]*|ketvert[a-z]*|'
    + 'penket[a-z]*|seset[a-z]*|septynet[a-z]*|astuonet[a-z]*|devynet[a-z]*|vienod[a-z]*|visi|daugiau|maziau|daugiausia[a-z]*|maziausiai|nedaugiau|nemaziau|didesn[a-z]*|mazesn[a-z]*|virs|lygi|lygu|ne|nei|ne?vieno|kaip|uz'),
};
BY_TYPE.Monetos = BY_TYPE.Bandymai = words('monet[a-z]*|herb[a-z]*|bandym[a-z]*|sekm[a-z]*|suvi[a-z]*|zaidim[a-z]*|met[a-z]*|ismet[a-z]*|iskris[a-z]*|iskrenta|daugiau|maziau|daugiausia[a-z]*|maziausiai|nedaugiau|nemaziau|virs|ne|nei|kaip|uz');
BY_TYPE.Loterija = words('loterij[a-z]*|loto|jackpot|biliet[a-z]*|skaici[a-z]*|atspe[a-z]*|laime[a-z]*|pagrindin[a-z]*|aukso');
BY_TYPE.Variantai = words('derin[a-z]*|variacij[a-z]*|variscij[a-z]*|gretin[a-z]*|kelin[a-z]*|perstat[a-z]*|permutac[a-z]*|kombinacij[a-z]*|pasikartoj[a-z]*|kartojim[a-z]*|kartotin[a-z]*|be|'
  + 'zodz[a-z]*|raidz[a-z]*|element[a-z]*|objekt[a-z]*|zmon[a-z]*|zmog[a-z]*|komand[a-z]*|poru|rinkti|isrinkti|budu|budai|galima|skirting[a-z]*');
BY_TYPE.Procentai = words('pakit[a-z]*|pokyt[a-z]*|skirtum[a-z]*|padidej[a-z]*|sumazej[a-z]*|pasikeit[a-z]*|isaug[a-z]*|nukrit[a-z]*|padidin[a-z]*|sumazin[a-z]*|pakel[a-z]*|pabrang[a-z]*|atpig[a-z]*|'
  + 'nuolaid[a-z]*|palukan[a-z]*|prided[a-z]*|pridek|prideti|atim[a-z]*|plius|minus|pvm|sudaro|met(?:ai|u|us|ams|ais)|m|eur[a-z]*|ct|suma|sumos|kain[a-z]*');
BY_TYPE.Pirminiai = words('pirmin[a-z]*|skaidy[a-z]*|isskaid[a-z]*|daugikli[a-z]*|dalikli[a-z]*|dauginam[a-z]*|skaici[a-z]*|turi');

const NONE = /\bn[ei]i? (?=(?:vien|karto))/g;
// Žodžiai pažįstami, bet skaitytuvas juos supranta ne taip, kaip parašyta.
const misread = (s, type) => {
  if (/\b(?:daugiau|maziau)\s+(?:ar|arba)\s+lygu|\d[^,.;]*?\s(?:ar|arba|ir)\s+(?:daugiau|maziau)\b/.test(s)) return '„ar daugiau / ar mažiau“ suprantu ne taip, kaip parašyta. Rašykite „bent 10“ arba „ne daugiau kaip 10“.';
  if (type === 'Procentai' || type === 'Variantai' || type === 'Pirminiai' || type === 'Loterija') return null;
  if (/\b(?:nuo|iki)\b/.test(s.replace(/\d\s*(?:-|\biki\b)\s*(?=\d)/g, type === 'Kortos' ? '' : '$&'))) return '„nuo“ ir „iki“ čia nesuprantu. Rašykite „bent“ arba „ne daugiau kaip“.';
  if (/\btik(?:tai)?\b(?!\s+(?:aukst|virs|zem))/.test(s)) return '„tik“ suprantu dviprasmiškai. Rašykite „tiksliai“ arba „bent“.';
  if (/\bvisi\b(?!\s+(?:\d+\s+)?(?:vienod|skirting))/.test(s)) return 'Vietoj „visi“ parašykite, kiek tiksliai (pvz., „bent 3 šešetai“).';
  if (/\bdaugiausia[a-z]*(?!\s*\d)(?![a-z])/.test(s)) return 'Po „daugiausiai“ parašykite skaičių, pvz., „daugiausiai 2“.';
  if (/\bdaugiausia/.test(s) && /(?<![a-z])(?:bent|daugiau|maziau)(?![a-z])/.test(s.replace(/\bne\s+(?:daugiau|maziau)/g, ''))) return 'Klausime dvi palyginimo sąlygos („daugiausiai“ ir kita). Palikite vieną.';
  if (type === 'Kortos' && /\bis eiles\b/.test(s) && /flush|fl[aeo]s/.test(s) && !/(?:straight|stre?it)[a-z]*\s*-?\s*fl/.test(s)) return 'Ar turite omenyje straight flush? Taip ir parašykite.';
  return null;
};
const review = (input, r) => {
  const out = { denied: null, unknown: [], numbers: null };
  // engine-everyday.js šablonai atitinka visą klausimą, todėl nepanaudotų žodžių jame nelieka
  if (r.checked || !FREE.has(r.type)) return out;
  let s = SK.strip(input).replace(/\b(?:maziau|labiau|daugiau)\s+tiketin[a-z]*/g, ' reciau ');
  const counted = r.type === 'Kauliukai' || r.type === 'Monetos' || r.type === 'Bandymai'; // tik čia „nė vieno“ suprantama
  if (counted) s = s.replace(NONE, ' ');
  // „flush be džokerių“ ir „be pasikartojimų“ suprantama, kiti neiginiai – ne
  const no = /\bne(?!\s+(?:daugiau|maziau)\b)\b|\bne(?!daugiau\b|maziau\b)[a-z]{3,}|\bn[ei]i? (?=(?:vien|karto))|\bbe\b(?!\s+(?:dzoker|joker|pasikarto|karto))|\bisskyrus\b/.exec(s);
  if (no) { out.denied = no[0].trim(); return out; }
  // „daugiau nei“, „rečiau flush nei“ yra palyginimas; kitas „nei“ – neiginys
  if (/\bnei\b/.test(s) && !/\b(?:daugiau|maziau|didesn[a-z]*|mazesn[a-z]*|reciau|dazniau|geriau|sunkiau|lengviau|stipr[a-z]*)\b[^,;]*?\bnei\b/.test(s)) { out.denied = 'nei'; return out; }
  out.numbers = misread(s, r.type); // tas pats laukas: priežastis, kodėl atsakymu pasikliauti negalima
  if (out.numbers) return out;
  // išvardytos raidės ir perstatomas žodis nėra užduoties žodžiai
  if (r.type === 'Variantai') s = s.replace(/(?:\bis|:)\s+[a-z\d]+(?:\s*,\s*[a-z\d]+)+/g, ' ').replace(/\b((?:zodz|raidz)[a-z]*)\s+[„"“']?[a-z\d]+/g, '$1 ');
  const vocab = BY_TYPE[r.type];
  out.unknown = [...new Set((s.match(/[a-z]+/g) || []).filter(w => !COMMON.test(w) && !(vocab && vocab.test(w))))];
  if (out.unknown.length || r.type === 'Kortos') return out; // kortų skaitytuvas nepanaudotus skaičius praneša pats

  // Kiti skaitytuvai nereikalingus skaičius praleidžia tylomis, todėl jie suskaičiuojami.
  // testo dydis („patikrink 15 mln kartų“) nėra užduoties skaičius; kiti „mln“ – yra
  if (/test|simuli|patikrin|pasitvirtin/.test(s)) s = s.replace(/\d+(?:[.,]\d+)?\s*(?:mln|milijon[a-z]*|tukst[a-z]*)\.?(?:\s*kart[a-z]*)?/g, ' ');
  s = s.replace(/(\d)\s+(?=\d{3}(?!\d))/g, '$1')
    .replace(/[a-z]+/g, w => new RegExp('^(?:' + NUMBER_WORD + ')$').test(w) ? ' 1 ' : w);
  const count = t => (t.match(/\d+(?:[.,]\d+)?(?:\s*\/\s*\d+)?/g) || []).length;
  let max = 2;
  if (r.type === 'Kauliukai') {
    const dn = /\d+\s*d\s*\d+/.test(s), n = /\d+\s*(?:[a-z]+\s+)?kauliuk/.test(s), sides = /\d+\s*(?:sien|pus)/.test(s);
    if (!dn && !n) { out.numbers = 'Nenurodyta, kiek kauliukų (pvz., „3 kauliukai“).'; return out; }
    max = 2 + (dn || sides ? 1 : 0);
  } else if (r.type === 'Monetos' || r.type === 'Bandymai') max = /monet/.test(s) && !/tikimyb|sans|%|proc/.test(s) ? 2 : 3;
  else if (r.type === 'Loterija') { if (count(s) !== 2 && count(s) !== 4) out.numbers = 'Supratau tik formą „6 iš 48“ (arba „5 iš 50 + 2 iš 12“).'; return out; }
  else if (r.type === 'Procentai') max = /palukan/.test(s) ? 3 : 2;
  else if (r.type === 'Pirminiai') max = 1;
  if (count(s) > max) out.numbers = 'Užduotyje daugiau skaičių, nei moku panaudoti.';
  return out;
};
Object.assign(SK, { review });
}
