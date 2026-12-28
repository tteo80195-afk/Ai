// Tikslūs skaičiai: trupmenos (BigInt), kompleksiniai skaičiai, reiškiniai, lygtys.
// Apytikslės reikšmės laikomos ta pačia trupmena, suapvalinta iki 60 reikšminių skaitmenų, su žyma x=true.
const SK = {};
{
const SIG = 60, SHOW = 30, MAX_DIGITS = 100000;
class SkError extends Error {}
const fail = m => { throw new SkError(m); };
const babs = a => a < 0n ? -a : a;
const gcd = (a, b) => { a = babs(a); b = babs(b); while (b) [a, b] = [b, a % b]; return a; };
const p10 = k => 10n ** BigInt(k);
const digitsOf = n => babs(n).toString().length;

// ---------- trupmenos ----------
const rat = (n, d = 1n) => {
  if (d === 0n) fail('Dalyba iš nulio neapibrėžta.');
  if (d < 0n) { n = -n; d = -d; }
  if (d === 1n) return { n, d };
  if (n % d === 0n) return { n: n / d, d: 1n };
  const g = gcd(n, d); return { n: n / g, d: d / g };
};
const R0 = rat(0n), R1 = rat(1n);
const R = {
  add: (a, b) => a.d === b.d ? rat(a.n + b.n, a.d) : rat(a.n * b.d + b.n * a.d, a.d * b.d),
  sub: (a, b) => R.add(a, { n: -b.n, d: b.d }),
  mul: (a, b) => rat(a.n * b.n, a.d * b.d),
  div: (a, b) => rat(a.n * b.d, a.d * b.n),
  neg: a => ({ n: -a.n, d: a.d }),
  abs: a => ({ n: babs(a.n), d: a.d }),
  cmp: (a, b) => { const x = a.n * b.d - b.n * a.d; return x < 0n ? -1 : x > 0n ? 1 : 0; },
  num: a => {
    const dn = digitsOf(a.n), dd = digitsOf(a.d);
    if (dn < 300 && dd < 300) return Number(a.n) / Number(a.d);
    const k = 25 - (dn - dd); // atskirai mantisė ir eilė
    const q = k >= 0 ? a.n * p10(k) / a.d : a.n / (a.d * p10(-k));
    return Number(`${q}e${-k}`);
  },
  floor: a => { const q = a.n / a.d; return a.n < 0n && q * a.d !== a.n ? q - 1n : q; },
};
const divRound = (a, b) => { // b > 0, pusės apvalinamos nuo nulio
  const s = a < 0n ? -1n : 1n; a = babs(a);
  return s * ((2n * a + b) / (2n * b));
};
const roundSig = (r, p = SIG) => {
  if (r.n === 0n) return r;
  const k = p - (digitsOf(r.n) - digitsOf(r.d));
  return k >= 0 ? rat(divRound(r.n * p10(k), r.d), p10(k)) : rat(divRound(r.n, r.d * p10(-k)) * p10(-k));
};

// ---------- fiksuoto kablelio funkcijos ----------
const FP = 95, S = p10(FP);
const toF = r => r.n * S / r.d;
const fromF = f => rat(f, S);
const isqrt = n => {
  if (n < 2n) return n;
  let x = 1n << BigInt(Math.ceil(n.toString(16).length * 2) + 1);
  for (;;) { const y = (x + n / x) >> 1n; if (y >= x) return x; x = y; }
};
const iroot = (n, k) => { // sveikoji k-ojo laipsnio šaknis
  if (n < 2n) return n;
  const K = BigInt(k), bits = n.toString(2).length;
  let x = 1n << BigInt(Math.ceil(bits / k) + 1);
  for (;;) { const y = ((K - 1n) * x + n / x ** (K - 1n)) / K; if (y >= x) return x; x = y; }
};
const atanInv = q => { let t = S / q, s = t, k = 1n; const q2 = q * q; while (t) { t /= -q2; k += 2n; s += t / k; } return s; };
const atanhF = z => { let t = z, s = z, k = 1n; const z2 = z * z / S; while (t) { t = t * z2 / S; k += 2n; s += t / k; } return s; };
const PIF = 4n * (4n * atanInv(5n) - atanInv(239n));
const LN2 = 2n * atanhF(S / 3n);
const lnR = r => {
  let k = r.n.toString(2).length - r.d.toString(2).length;
  let n = r.n, d = r.d; if (k > 0) d <<= BigInt(k); else n <<= BigInt(-k);
  let m = n * S / d; // (0.5, 2)
  if (2n * m > 3n * S) { m /= 2n; k++; } else if (4n * m < 3n * S) { m *= 2n; k--; }
  return fromF(2n * atanhF((m - S) * S / (m + S)) + BigInt(k) * LN2);
};
const LN10 = lnR(rat(10n));
const expR = r => {
  const v = R.num(r);
  if (Math.abs(v) > MAX_DIGITS * 2.3) fail(v > 0 ? 'Rezultatas per didelis: daugiau nei 100 000 skaitmenų.' : 'Rezultatas per arti nulio, kad jį parodyčiau.');
  const x = toF(r), k = divRound(x, LN2), y = (x - k * LN2) >> 10n;
  let t = S, s = S; for (let i = 1n; t; i++) { t = t * y / S / i; s += t; }
  for (let i = 0; i < 10; i++) s = s * s / S;
  return k >= 0n ? rat(s << k, S) : rat(s, S << -k);
};
const sincos = r => {
  if (Math.abs(R.num(r)) > 1e25) fail('Kampas per didelis tiksliai trigonometrijai.');
  let x = toF(r); x -= divRound(x, 2n * PIF) * 2n * PIF;
  const x2 = x * x / S; let t = x, s = x, u = S, c = S;
  for (let i = 1n; t || u; i++) { u = -u * x2 / S / ((2n * i - 1n) * 2n * i); c += u; t = -t * x2 / S / (2n * i * (2n * i + 1n)); s += t; }
  const z = f => babs(f) < p10(FP - 50) ? 0n : f;
  return [fromF(z(s)), fromF(z(c))];
};
const atanR = r => {
  if (r.n < 0n) return R.neg(atanR(R.neg(r)));
  if (r.n > r.d) return R.sub(fromF(PIF / 2n), atanR(rat(r.d, r.n)));
  let x = toF(r);
  for (let i = 0; i < 4; i++) x = x * S / (S + isqrt(S * S + x * x));
  let t = x, s = x, k = 1n; const x2 = x * x / S;
  while (t) { t = -t * x2 / S; k += 2n; s += t / k; }
  return fromF(s * 16n);
};
const sqrtExact = r => { const a = isqrt(r.n), b = isqrt(r.d); return a * a === r.n && b * b === r.d ? rat(a, b) : null; };
const sqrtR = r => { // r >= 0
  const k = Math.max(0, SIG + 5 - Math.floor((digitsOf(r.n) - digitsOf(r.d)) / 2));
  return rat(isqrt(r.n * p10(2 * k) / r.d), p10(k));
};

// ---------- kompleksiniai skaičiai {a, b, x} ----------
const cx = (a, b = R0, x = false) => x ? { a: roundSig(a), b: roundSig(b), x } : { a, b, x };
const I = n => cx(rat(BigInt(n)));
const isReal = z => z.b.n === 0n, isZero = z => z.a.n === 0n && z.b.n === 0n;
const isInt = z => !z.x && isReal(z) && z.a.d === 1n;
const snap = (r, a, b) => { // apytikslis likutis, kuris tėra apvalinimo triukšmas
  const m = R.cmp(R.abs(a), R.abs(b)) > 0 ? R.abs(a) : R.abs(b);
  return r.n !== 0n && R.cmp(R.mul(R.abs(r), rat(p10(50))), m) < 0 ? R0 : r;
};
// Apytikslė reikšmė laiko 60 skaitmenų. Kai mažas dėmuo dingsta šalia milžiniško, tolesnė
// atimtis ar lygybė būtų melas („10^60 + √2 = 10^60“), todėl geriau neskaičiuoti.
const TINY = rat(1n, p10(30)), HUGE = rat(p10(30)), LOST = rat(p10(45)); // lieka bent 15 mažojo dėmens skaitmenų
const absorbed = (a, b) => {
  const [small, big] = R.cmp(R.abs(a), R.abs(b)) < 0 ? [R.abs(a), R.abs(b)] : [R.abs(b), R.abs(a)];
  return R.cmp(big, HUGE) > 0 && R.cmp(small, TINY) > 0 && R.cmp(R.mul(small, LOST), big) < 0;
};
const C = {
  add: (p, q) => {
    const x = p.x || q.x; let a = R.add(p.a, q.a), b = R.add(p.b, q.b);
    if (x && (absorbed(p.a, q.a) || absorbed(p.b, q.b))) fail('Skaičiai per daug skiriasi dydžiu: apytiksliam skaičiavimui neužtenka tikslumo, todėl rezultato nerodau.');
    if (x) { a = snap(a, p.a, q.a); b = snap(b, p.b, q.b); }
    return cx(a, b, x);
  },
  neg: p => ({ a: R.neg(p.a), b: R.neg(p.b), x: p.x }),
  sub: (p, q) => C.add(p, C.neg(q)),
  mul: (p, q) => {
    const x = p.x || q.x;
    if (isReal(p) && isReal(q)) return cx(R.mul(p.a, q.a), R0, x);
    const ac = R.mul(p.a, q.a), bd = R.mul(p.b, q.b), ad = R.mul(p.a, q.b), bc = R.mul(p.b, q.a);
    let a = R.sub(ac, bd), b = R.add(ad, bc);
    if (x) { a = snap(a, ac, bd); b = snap(b, ad, bc); }
    return cx(a, b, x);
  },
  div: (p, q) => {
    if (isZero(q)) fail('Dalyba iš nulio neapibrėžta.');
    if (isReal(q)) return cx(R.div(p.a, q.a), R.div(p.b, q.a), p.x || q.x);
    const m = R.add(R.mul(q.a, q.a), R.mul(q.b, q.b));
    const t = C.mul(p, { a: q.a, b: R.neg(q.b), x: q.x });
    return cx(R.div(t.a, m), R.div(t.b, m), t.x);
  },
  abs: z => isReal(z) ? cx(R.abs(z.a), R0, z.x) : C.sqrt(cx(R.add(R.mul(z.a, z.a), R.mul(z.b, z.b)), R0, z.x)),
  arg: z => {
    if (isZero(z)) fail('Nulio argumentas neapibrėžtas.');
    if (isReal(z)) return z.a.n > 0n ? I(0) : PI;
    if (z.a.n === 0n) return cx(fromF(z.b.n > 0n ? PIF / 2n : -PIF / 2n), R0, true);
    let t = atanR(R.div(z.b, z.a));
    if (z.a.n < 0n) t = R.add(t, fromF(z.b.n > 0n ? PIF : -PIF));
    return cx(t, R0, true);
  },
  sqrt: z => {
    if (isReal(z)) {
      const m = R.abs(z.a), e = z.x ? null : sqrtExact(m), v = e || sqrtR(m), x = !e;
      return z.a.n < 0n ? cx(R0, v, x) : cx(v, R0, x);
    }
    const m = C.abs(z), a = C.sqrt(C.div(C.add(m, cx(z.a, R0, z.x)), I(2))), b = C.sqrt(C.div(C.sub(m, cx(z.a, R0, z.x)), I(2)));
    return cx(a.a, z.b.n < 0n ? R.neg(b.a) : b.a, a.x || b.x);
  },
  exp: z => {
    if (isZero(z)) return I(1);
    const m = z.a.n === 0n ? R1 : expR(z.a);
    if (isReal(z)) return cx(m, R0, true);
    const [s, c] = sincos(z.b); return cx(R.mul(m, c), R.mul(m, s), true);
  },
  ln: z => {
    if (isZero(z)) fail('Nulio logaritmas neapibrėžtas.');
    if (isReal(z) && z.a.n > 0n) { const d = R.sub(z.a, R1); if (d.n !== 0n && R.cmp(R.abs(d), rat(1n, p10(30))) < 0) fail('Logaritmo argumentas per arti vieneto, kad užtektų tikslumo.'); }
    if (isReal(z) && z.a.n > 0n) return !z.x && z.a.n === z.a.d ? I(0) : cx(lnR(z.a), R0, true);
    const m = R.add(R.mul(z.a, z.a), R.mul(z.b, z.b));
    return cx(R.div(lnR(m), rat(2n)), C.arg(z).a, true);
  },
  pow: (p, q) => {
    if (isInt(q)) {
      const e = q.a.n;
      if (e === 0n) return I(1);
      if (isZero(p)) { if (e < 0n) fail('Nulio kelti neigiamu laipsniu negalima.'); return p; }
      const size = Math.max(...[p.a.n, p.a.d, p.b.n, p.b.d].map(v => v === 0n ? 0 : Math.log10(Number(babs(v).toString().slice(0, 15))) + Math.max(0, digitsOf(v) - 15)));
      if (!p.x && size * Number(babs(e)) > MAX_DIGITS && size > 0) throw tooBigPow(p, q);
      if (p.x && babs(e) > 2000n) return C.exp(C.mul(q, C.ln(p)));
      if (!p.x && isReal(p)) {
        if (babs(p.a.n) === 1n && p.a.d === 1n) return e % 2n === 0n ? I(1) : p;
        const n = babs(e), r = { n: p.a.n ** n, d: p.a.d ** n };
        return cx(e > 0n ? r : rat(r.d, r.n));
      }
      let r = I(1), b = p, k = babs(e);
      while (k) { if (k & 1n) r = C.mul(r, b); k >>= 1n; if (k) b = C.mul(b, b); }
      return e > 0n ? r : C.div(I(1), r);
    }
    if (isZero(p)) { if (q.a.n <= 0n) fail('Nulį kelti šiuo laipsniu negalima.'); return p; }
    if (!p.x && !q.x && isReal(p) && isReal(q) && p.a.n > 0n && q.a.d <= 1000n) {
      const k = Number(q.a.d), a = iroot(p.a.n, k), b = iroot(p.a.d, k);
      if (a ** q.a.d === p.a.n && b ** q.a.d === p.a.d) return C.pow(cx(rat(a, b)), cx(rat(q.a.n)));
    }
    return C.exp(C.mul(q, C.ln(p)));
  },
};
const PI = cx(fromF(PIF), R0, true), IM = cx(R0, R1), Ec = C.exp(I(1));

// Per dideli skaičiai: skaitmenų kiekis ir pirmieji skaitmenys iš logaritmo
class TooBig extends SkError {
  constructor(L, sign) { // L = log10(reikšmės), trupmena
    const e = R.floor(L), m = expR(R.mul(R.sub(L, rat(e)), LN10));
    super('Per didelis skaičius');
    const lost = digitsOf(e), sig = Math.max(1, Math.min(12, SIG - lost - 5));
    this.lead = (sign < 0 ? '−' : '') + fmtSig(m, sig);
    this.exp = e; this.small = e < 0n;
  }
  text() {
    return this.small ? `≈ ${this.lead} · 10^${fmtInt(this.exp)}` : `≈ ${this.lead} · 10^${fmtInt(this.exp)}`;
  }
}
const tooBigPow = (p, q) => {
  if (!isReal(p)) return new SkError('Rezultatas per didelis: daugiau nei 100 000 skaitmenų.');
  if (digitsOf(q.a.n) > 45) return new SkError('Laipsnio rodiklis per didelis net apytiksliam įvertinimui.');
  const L = R.div(R.mul(q.a, lnR(R.abs(p.a))), LN10);
  return new TooBig(L, p.a.n < 0n && q.a.n % 2n !== 0n ? -1 : 1);
};
const FCACHE = [1n];
const prodRange = (a, b) => { // a..b sandauga
  if (a > b) return 1n; if (b - a < 8) { let r = 1n; for (let i = a; i <= b; i++) r *= BigInt(i); return r; }
  const m = (a + b) >> 1; return prodRange(a, m) * prodRange(m + 1, b);
};
const fact = n => {
  if (n <= 400) { for (let i = FCACHE.length; i <= n; i++) FCACHE[i] = FCACHE[i - 1] * BigInt(i); return FCACHE[n]; }
  return prodRange(1, n);
};
const doubleFact = n => { // n!! = n · (n − 2) · (n − 4) · …
  if (n < 0n) fail('Dvigubas faktorialas čia apibrėžtas tik neneigiamiems sveikiesiems skaičiams.');
  if (n > 20000n) fail('Dvigubą faktorialą skaičiuoju iki 20 000!!.');
  const go = (low, count) => count < 8 ? Array.from({ length: count }, (_, i) => BigInt(low + 2 * i)).reduce((a, b) => a * b, 1n) : go(low, count >> 1) * go(low + 2 * (count >> 1), count - (count >> 1));
  const top = Number(n); return go(top % 2 ? 1 : 2, Math.ceil(top / 2));
};
const factBig = n => { // n: BigInt
  if (n < 0n) fail('Faktorialas apibrėžtas tik sveikiesiems neneigiamiems skaičiams.');
  if (n <= 25000n) return fact(Number(n));
  if (digitsOf(n) > 40) fail('Per didelis skaičius net apytiksliam faktorialo įvertinimui.');
  // Stirlingo eilutė: paklaida < 1/(1680 n^7), kai n > 25000, tai < 1e-33
  const N = rat(n), t = R.mul(R.add(N, rat(1n, 2n)), lnR(N));
  let L = R.add(R.sub(t, N), R.div(lnR(fromF(2n * PIF)), rat(2n)));
  L = R.add(L, rat(1n, 12n * n)); L = R.sub(L, rat(1n, 360n * n ** 3n)); L = R.add(L, rat(1n, 1260n * n ** 5n));
  throw new TooBig(R.div(L, LN10), 1);
};
const BC = new Map();
const binom = (n, k) => { // n, k: Number
  if (k < 0 || k > n) return 0n; k = Math.min(k, n - k);
  const key = n * 65536 + k; let r = n < 65536 ? BC.get(key) : undefined; if (r !== undefined) return r;
  r = 1n; for (let i = 1; i <= k; i++) r = r * BigInt(n - k + i) / BigInt(i);
  if (BC.size < 20000) BC.set(key, r); return r;
};

// ---------- formatavimas ----------
const NB = '\u00a0';
const group = s => { let o = s.slice(0, s.length % 3); const p = o ? [o] : []; for (let i = s.length % 3; i < s.length; i += 3) p.push(s.slice(i, i + 3)); return p.join(NB); };
const fmtInt = n => (n < 0n ? '−' : '') + group(babs(BigInt(n)).toString());
const SUP = '⁰¹²³⁴⁵⁶⁷⁸⁹';
const sup = e => (e < 0 ? '⁻' : '') + String(Math.abs(e)).replace(/\d/g, d => SUP[d]);
const fmtSig = (r, p = SHOW, sci = true) => { // apvalina iki p reikšminių skaitmenų
  if (r.n === 0n) return '0';
  const sg = r.n < 0n ? '−' : ''; r = R.abs(r);
  let e = digitsOf(r.n) - digitsOf(r.d);
  if (R.cmp(r, e >= 0 ? rat(p10(e)) : rat(1n, p10(-e))) < 0) e--; // r = m·10^e, 1<=m<10
  const k = p - 1 - e;
  let q = k >= 0 ? divRound(r.n * p10(k), r.d) : divRound(r.n, r.d * p10(-k));
  let s = q.toString(); if (s.length > p) { e++; s = s.slice(0, p); }
  const trim = t => t.replace(/0+$/, '');
  if (sci && (e > 24 || e < -7)) { const f = trim(s.slice(1)); return `${sg}${s[0]}${f ? ',' + f : ''} · 10${sup(e)}`; }
  if (e < 0) return `${sg}0,${'0'.repeat(-e - 1)}${trim(s)}`;
  if (s.length <= e + 1) return sg + group(s.padEnd(e + 1, '0'));
  const f = trim(s.slice(e + 1)); return sg + group(s.slice(0, e + 1)) + (f ? ',' + f : '');
};
const decimalInfo = r => { // baigtinė arba periodinė dešimtainė trupmena
  let d = r.d, a = 0, b = 0;
  if (digitsOf(d) > 400) return null;
  while (d % 2n === 0n) { d /= 2n; a++; } while (d % 5n === 0n) { d /= 5n; b++; }
  const pre = Math.max(a, b), n = babs(r.n), int = n / r.d, sg = r.n < 0n ? '−' : '';
  if (d === 1n) { const f = (n % r.d * p10(pre) / r.d).toString().padStart(pre, '0'); return { finite: true, len: pre, text: sg + group(int.toString()) + (pre ? ',' + f : '') }; }
  let per = 1, t = 10n % d; while (t !== 1n && per <= 60) { t = t * 10n % d; per++; }
  if (t !== 1n || pre > 20) return null;
  const f = (n % r.d * p10(pre + per) / r.d).toString().padStart(pre + per, '0');
  return { finite: false, len: per, text: `${sg}${group(int.toString())},${f.slice(0, pre)}(${f.slice(pre)})` };
};
const fmtR = (r, x) => {
  if (x) return fmtSig(r);
  if (r.d === 1n) return fmtInt(r.n);
  const d = decimalInfo(r); if (d && d.finite && d.len <= 40) return d.text;
  return `${fmtInt(r.n)}/${fmtInt(r.d)}`;
};
const fmt = z => {
  if (isReal(z)) return fmtR(z.a, z.x);
  const im = R.abs(z.b), t = fmtR(im, z.x).replace(/^1$/, '');
  const it = (t.includes('/') || t.includes('·') ? `(${t})` : t) + 'i';
  if (z.a.n === 0n) return (z.b.n < 0n ? '−' : '') + it;
  return `${fmtR(z.a, z.x)} ${z.b.n < 0n ? '−' : '+'} ${it}`;
};
const short = (s, m = 60) => s.length > m ? `${s.slice(0, 24)}…${s.slice(-12)} (${s.replace(/\D/g, '').length} skaitm.)` : s;

// ---------- reiškinių skaitymas ----------
const FN = {}; // vardas -> {min, max, f}
const alias = {};
const def = (names, min, max, f) => { const [n, ...r] = names.split(' '); FN[n] = { min, max, f }; r.forEach(a => alias[a] = n); };
const needInt = (z, w) => isInt(z) ? z.a.n : fail(`${w}: reikia sveikojo skaičiaus, o ne ${short(fmt(z))}.`);
const needNat = (z, w, max = 1000000) => { const n = needInt(z, w); if (n < 0n) fail(`${w}: skaičius negali būti neigiamas.`); if (n > BigInt(max)) fail(`${w}: skaičius per didelis (riba ${fmtInt(max)}).`); return Number(n); };
const needReal = (z, w) => isReal(z) ? z.a : fail(`${w}: menamiesiems skaičiams neapibrėžta.`);
// floor, ceil, round ir mod šokinėja ties sveikuoju skaičiumi, o apytikslė reikšmė nepasako, kurioje pusėje ji yra
const clear = (r, z, w) => {
  if (!z) return r;
  const k = R.floor(R.add(r, rat(1n, 2n))), size = R.cmp(R.abs(r), R1) > 0 ? R.abs(r) : R1;
  if (R.cmp(R.mul(R.abs(R.sub(r, rat(k))), rat(p10(40))), size) < 0) fail(`${w}: reikšmė apytikslė ir yra ties pačia riba, todėl negaliu pasakyti, į kurią pusę.`);
  return r;
};
// sin, ln ir kiti su beveik nuliniu (bet ne nuliniu) argumentu pamestų visus reikšminius skaitmenis
const notTiny = (r) => { if (r.n !== 0n && R.cmp(R.abs(r), TINY) < 0) fail('Argumentas per mažas, kad užtektų tikslumo.'); return r; };
const one = I(1), two = I(2);
const trig = z => { // sin ir cos
  if (isReal(z)) { if (isZero(z) && !z.x) return [I(0), I(1)]; notTiny(z.a); const [s, c] = sincos(z.a); return [cx(s, R0, true), cx(c, R0, true)]; }
  const iz = C.mul(IM, z), p = C.exp(iz), q = C.exp(C.neg(iz));
  return [C.div(C.sub(p, q), C.mul(two, IM)), C.div(C.add(p, q), two)];
};
const tan = z => { const [s, c] = trig(z); if (isZero(c)) fail('Tangentas šiame taške neapibrėžtas.'); return C.div(s, c); };
const asin = z => {
  if (isReal(z)) {
    const a = R.abs(z.a), c = R.cmp(a, R1);
    if (c === 0) return cx(fromF(z.a.n > 0n ? PIF / 2n : -PIF / 2n), R0, true);
    if (c < 0) return isZero(z) ? z : cx(atanR(R.div(z.a, C.sqrt(C.sub(one, C.mul(z, z))).a)), R0, true);
  }
  return C.neg(C.mul(IM, C.ln(C.add(C.mul(IM, z), C.sqrt(C.sub(one, C.mul(z, z)))))));
};
const bigBinom = (n, k) => {
  if (k > n) return 0n; const m = Math.min(k, n - k);
  if (m > 20000) fail('Derinių skaičius per didelis (daugiau nei 20 000 dauginamųjų).'); return binom(n, k);
};
def('sqrt saknis', 1, 1, C.sqrt);
def('cbrt', 1, 1, z => isReal(z) && z.a.n < 0n ? C.neg(FN.cbrt.f(C.neg(z))) : isZero(z) ? z : C.pow(z, cx(rat(1n, 3n))));
def('root', 2, 2, (z, n) => { if (isZero(n)) fail('Nulinio laipsnio šaknis neapibrėžta.'); return isInt(n) && n.a.n % 2n !== 0n && isReal(z) && z.a.n < 0n ? C.neg(C.pow(C.neg(z), C.div(one, n))) : C.pow(z, C.div(one, n)); });
def('abs modulis', 1, 1, C.abs); def('exp', 1, 1, C.exp); def('ln', 1, 1, C.ln);
def('log lg', 1, 2, (z, b) => {
  b = b || I(10);
  if (isInt(z) && isInt(b) && z.a.n > 0n && b.a.n > 1n) { let n = z.a.n, k = 0; while (n % b.a.n === 0n) { n /= b.a.n; k++; } if (n === 1n) return I(k); }
  return C.div(C.ln(z), C.ln(b));
});
def('log2 lb', 1, 1, z => FN.log.f(z, two));
def('sin', 1, 1, z => trig(z)[0]); def('cos', 1, 1, z => trig(z)[1]); def('tan tg', 1, 1, tan);
def('asin arcsin', 1, 1, asin); def('acos arccos', 1, 1, z => C.sub(C.div(PI, two), asin(z)));
def('atan arctan arctg', 1, 1, z => isReal(z) ? (isZero(z) ? z : cx(atanR(z.a), R0, true)) : C.mul(C.div(IM, two), C.sub(C.ln(C.sub(one, C.mul(IM, z))), C.ln(C.add(one, C.mul(IM, z))))));
def('sinh', 1, 1, z => C.div(C.sub(C.exp(z), C.exp(C.neg(z))), two)); def('cosh', 1, 1, z => C.div(C.add(C.exp(z), C.exp(C.neg(z))), two));
def('tanh', 1, 1, z => C.div(FN.sinh.f(z), FN.cosh.f(z)));
def('re', 1, 1, z => cx(z.a, R0, z.x)); def('im', 1, 1, z => cx(z.b, R0, z.x)); def('conj', 1, 1, z => ({ a: z.a, b: R.neg(z.b), x: z.x })); def('arg', 1, 1, C.arg);
def('floor', 1, 1, z => cx(rat(R.floor(clear(needReal(z, 'floor'), z.x, 'floor'))))); def('ceil', 1, 1, z => cx(rat(-R.floor(R.neg(clear(needReal(z, 'ceil'), z.x, 'ceil'))))));
def('round apvalink', 1, 2, (z, k) => { const p = p10(k ? needNat(k, 'round', 1000) : 0), r = needReal(z, 'round'); if (z.x) clear(R.add(R.mul(R.abs(r), rat(p)), rat(1n, 2n)), true, 'round'); return cx(rat(divRound(r.n * p, r.d), p)); });
def('fact', 1, 1, z => cx(rat(factBig(needInt(z, 'Faktorialas')))));
def('c derin', 2, 2, (n, k) => cx(rat(bigBinom(needNat(n, 'C(n; k)'), needNat(k, 'C(n; k)')))));
def('a gretin', 2, 2, (n, k) => { const N = needNat(n, 'A(n; k)'), K = needNat(k, 'A(n; k)'); if (K > 20000) fail('Gretinių skaičius per didelis.'); return cx(rat(K > N ? 0n : prodRange(N - K + 1, N))); });
def('p kelin', 1, 1, z => FN.fact.f(z));
def('dbd gcd', 1, 99, (...a) => cx(rat(a.map(z => needInt(z, 'DBD')).reduce(gcd)))); def('mbk lcm', 1, 99, (...a) => cx(rat(a.map(z => babs(needInt(z, 'MBK'))).reduce((x, y) => x && y ? x / gcd(x, y) * y : 0n))));
const ext = s => (...a) => a.reduce((x, y) => R.cmp(needReal(x, 'min/max'), needReal(y, 'min/max')) * s >= 0 ? x : y);
def('max', 1, 99, ext(1)); def('min', 1, 99, ext(-1));
def('fib', 1, 1, z => { let n = needNat(z, 'fib', 200000), a = 0n, b = 1n; for (const c of n.toString(2)) { const x = a * (2n * b - a), y = a * a + b * b; [a, b] = c === '1' ? [y, x + y] : [x, y]; } return cx(rat(a)); });

const strip = s => { const m = { ą: 'a', č: 'c', ę: 'e', ė: 'e', į: 'i', š: 's', ų: 'u', ū: 'u', ž: 'z' }; return s.toLowerCase().replace(/[ąčęėįšųūž]/g, c => m[c]); };
const prep = s => {
  s = s.replace(/[×·∙⋅]/g, '*').replace(/[÷:]/g, '/').replace(/[−–—]/g, '-').replace(/\*\*/g, '^').replace(/π/g, ' pi ').replace(/√/g, ' √ ')
    .replace(/[⁰¹²³⁴⁵⁶⁷⁸⁹]+/g, m => '^' + [...m].map(c => SUP.indexOf(c)).join('')).replace(/[\u00a0\u202f]/g, ' ');
  s = s.replace(/(?<![\d.,])\d{1,3}(?: \d{3})+(?!\d)/g, m => m.replace(/ /g, ''));
  // kablelis: funkcijose su keliais argumentais – skirtukas, kitur – dešimtainis
  const out = [...s], st = [{ sep: false }];
  for (let i = 0; i < out.length; i++) {
    if (out[i] === '(') {
      const name = strip((/([\p{L}]+\d*)\s*$/u.exec(s.slice(0, i)) || [])[1] || ''), f = FN[alias[name] || name];
      let d = 0, semi = false; for (let j = i; j < s.length; j++) { if (s[j] === '(') d++; else if (s[j] === ')' && --d === 0) break; else if (s[j] === ';' && d === 1) semi = true; }
      st.push({ sep: !!f && f.max > 1 && !semi });
    } else if (out[i] === ')') { if (st.length > 1) st.pop(); }
    else if (out[i] === ',') out[i] = st[st.length - 1].sep ? ';' : '.';
  }
  return out.join('');
};
const lex = s => {
  const t = []; let i = 0;
  while (i < s.length) {
    const c = s[i];
    if (/\s/.test(c)) { i++; continue; }
    let m = /^(\d+\.?\d*|\.\d+)(?:e([+-]?\d+)(?![\p{L}\d]))?/iu.exec(s.slice(i));
    if (m) {
      const [ip, fp = ''] = m[1].split('.'), ex = Number(m[2] || 0);
      if (Math.abs(ex) > MAX_DIGITS) fail('Skaičiaus eilė per didelė.');
      let r = rat(BigInt((ip || '0') + fp), p10(fp.length)); r = ex >= 0 ? R.mul(r, rat(p10(ex))) : R.div(r, rat(p10(-ex)));
      t.push({ k: 'n', v: cx(r) }); i += m[0].length; continue;
    }
    m = /^\p{L}+\d*/u.exec(s.slice(i));
    if (m) {
      let w = m[0], k = strip(w); k = alias[k] || k;
      if (FN[k] && (k.length > 1 || /^\s*\(/.test(s.slice(i + w.length)))) t.push({ k: 'f', v: k });
      else if (k === 'pi' || k === 'mod') t.push({ k: k === 'pi' ? 'c' : 'o', v: k });
      else {
        w = /^\p{L}+/u.exec(w)[0];
        if (w.length > 1 && !(/^[xyzei]+$/.test(w))) fail(`Nesuprantu žodžio „${m[0]}“.`);
        for (const ch of w) t.push(ch === 'i' || ch === 'e' ? { k: 'c', v: ch } : { k: 'v', v: ch });
        i += w.length; continue;
      }
      i += m[0].length; continue;
    }
    if ('+-*/^!%°()√;='.includes(c)) { t.push({ k: 'o', v: c }); i++; continue; }
    fail(`Nesuprantu ženklo „${c}“.`);
  }
  return t;
};
const parse = src => {
  const t = lex(prep(src)); let i = 0, depth = 0;
  const is = v => t[i] && t[i].k === 'o' && t[i].v === v, eat = v => is(v) ? (i++, true) : false;
  const need = v => eat(v) || fail(`Trūksta „${v}“.`);
  const sum = () => { if (++depth > 400) fail('Reiškinys per giliai įdėtas.'); let a = term(); for (;;) { if (eat('+')) a = { t: 'b', o: '+', a, b: term() }; else if (eat('-')) a = { t: 'b', o: '-', a, b: term() }; else { depth--; return a; } } };
  const term = () => { let a = unary(); for (;;) {
    if (eat('*')) a = { t: 'b', o: '*', a, b: unary() }; else if (eat('/')) a = { t: 'b', o: '/', a, b: unary() }; else if (eat('mod')) a = { t: 'b', o: 'mod', a, b: unary() };
    else if (t[i] && (t[i].k !== 'o' || t[i].v === '(' || t[i].v === '√')) {
      if (t[i].k === 'n' && t[i - 1].k === 'n') fail('Tarp dviejų skaičių trūksta veiksmo ženklo.');
      a = { t: 'b', o: '*', a, b: power() };
    } else return a; } };
  const unary = () => eat('-') ? { t: 'neg', a: unary() } : eat('+') ? unary() : power();
  const power = () => { const a = post(); return eat('^') ? { t: 'b', o: '^', a, b: unary() } : a; };
  const post = () => { let a = atom(); for (;;) {
    if (is('!')) { let k = 0; while (eat('!')) k++; if (k > 2) fail('Neaišku, ką reiškia trys ir daugiau šauktukų. Faktorialą kartokite su skliaustais, pvz., „((3!)!)!“.'); a = { t: 'p', o: k === 2 ? '!!' : '!', a }; }
    else if (is('%') || is('°')) a = { t: 'p', o: t[i++].v, a }; else return a; } };
  const atom = () => {
    const k = t[i++]; if (!k) fail('Reiškinys nebaigtas.');
    if (k.k === 'n') return { t: 'n', v: k.v };
    if (k.k === 'c') return { t: 'c', v: k.v };
    if (k.k === 'v') return { t: 'v', v: k.v };
    if (k.k === 'f') {
      const f = FN[k.v], args = [];
      if (eat('(')) { do args.push(sum()); while (eat(';')); need(')'); } else {
        args.push(power());
        // „apvalink 10/3“ apvalintų vien 10, o tai nieko nedaro
        if (/^(?:round|floor|ceil)$/.test(k.v) && t[i] && t[i].k === 'o' && ['+', '-', '*', '/', 'mod'].includes(t[i].v)) fail('Neaišku, ką apvalinti. Rašykite su skliaustais, pvz., „apvalink(10/3)“ arba „apvalink(10) / 3“.');
      }
      if (args.length < f.min || args.length > f.max) fail(`Funkcijai ${k.v} reikia ${f.min === f.max ? f.min : `${f.min}–${f.max}`} argum., o yra ${args.length}.`);
      return { t: 'f', v: k.v, args };
    }
    if (k.v === '(') { const a = sum(); need(')'); return a; }
    if (k.v === '√') return { t: 'f', v: 'sqrt', args: [eat('-') ? { t: 'neg', a: post() } : post()] };
    fail(`Netikėtas ženklas „${k.v}“.`);
  };
  const l = sum(); let r = null; if (eat('=')) r = sum();
  if (i < t.length) fail(`Netikėtas ženklas „${t[i].v && t[i].v.a ? fmt(t[i].v) : t[i].v}“.`);
  return r ? { t: 'eq', a: l, b: r } : l;
};
const PREC = { '+': 1, '-': 1, '*': 2, '/': 2, mod: 2, '^': 4 };
const OPS = { '*': ' · ', '/': ' / ', '+': ' + ', '-': ' − ', mod: ' mod ', '^': '^' };
const prec = n => n.t === 'b' ? PREC[n.o] : n.t === 'neg' ? 3 : n.t === 'n' && (n.v.a.n < 0n || !isReal(n.v) || fmt(n.v).includes('/')) ? 1.5 : 9;
const wrap = (n, p, strict) => { const q = prec(n), s = str(n); return q < p || (strict && q === p) ? `(${s})` : s; };
const str = n => {
  switch (n.t) {
    case 'n': return short(fmt(n.v)); case 'c': return n.v === 'pi' ? 'π' : n.v; case 'v': return n.v;
    case 'neg': return '−' + wrap(n.a, 3); case 'p': return (n.o[0] === '!' && (n.a.t === 'p' && n.a.o[0] === '!' || n.a.t === 'f' && n.a.v === 'fact') ? `(${str(n.a)})` : wrap(n.a, 5)) + n.o;
    case 'f': return n.v === 'sqrt' ? `√${n.args[0].t === 'n' && prec(n.args[0]) > 5 ? str(n.args[0]) : `(${str(n.args[0])})`}` : n.v === 'fact' ? wrap(n.args[0], 5) + '!' : `${n.v.length === 1 ? n.v.toUpperCase() : n.v}(${n.args.map(str).join('; ')})`;
    case 'eq': return `${str(n.a)} = ${str(n.b)}`;
    default: if (n.o === '*' && n.a.t === 'n' && prec(n.a) > 5 && [n.b, n.b.o === '^' ? n.b.a : 0].some(m => m && (m.t === 'c' || m.t === 'v'))) return str(n.a) + str(n.b);
      return n.o === '^' ? (n.a.t === 'f' && n.a.v === 'sqrt' ? `(${str(n.a)})` : wrap(n.a, 4, true)) + '^' + wrap(n.b, 4) : wrap(n.a, PREC[n.o]) + OPS[n.o] + wrap(n.b, PREC[n.o], n.o !== '+' && n.o !== '*');
  }
};
const evalNode = (n, log, root = true) => {
  const sub = m => evalNode(m, log, false), N = v => ({ t: 'n', v });
  const done = (node, v, note) => { if (log && log.length < 300) log.push(`${str(node)} ${v.x ? '≈' : '='} ${short(fmt(v))}${note || ''}`); return v; };
  try {
    switch (n.t) {
      case 'n': return n.v;
      case 'c': return n.v === 'pi' ? PI : n.v === 'e' ? Ec : IM;
      case 'v': return fail(`Nežinau, kam lygus „${n.v}“. Jei tai lygtis, parašyk ją su „=“, pvz. 2x + 5 = 11.`);
      case 'neg': { const a = sub(n.a), v = C.neg(a); if (n.a.t !== 'n' && log && log.length < 300) log.push(`minusas prieš ${short(fmt(a))}: ${short(fmt(v))}`); return v; }
      case 'p': { const a = sub(n.a), v = n.o === '!' ? FN.fact.f(a) : n.o === '!!' ? cx(rat(doubleFact(needInt(a, 'Dvigubas faktorialas')))) : n.o === '%' ? C.div(a, I(100)) : C.div(C.mul(a, PI), I(180)); return done({ ...n, a: N(a) }, v); }
      case 'f': { if (n.v === 'exp' && n.args[0].t === 'n' && isZero(n.args[0].v)) return one; const a = n.args.map(sub); return done({ ...n, args: a.map(N) }, FN[n.v].f(...a)); }
      case 'b': {
        const a = sub(n.a);
        if ((n.o === '+' || n.o === '-') && n.b.t === 'p' && n.b.o === '%') {
          const p = sub(n.b.a), d = C.div(C.mul(a, p), I(100)), v = n.o === '+' ? C.add(a, d) : C.sub(a, d);
          return done({ t: 'b', o: n.o, a: N(a), b: { t: 'p', o: '%', a: N(p) } }, v, ` (${short(fmt(p))} % nuo ${short(fmt(a))} yra ${short(fmt(d))})`);
        }
        const b = sub(n.b); let v;
        if (n.o === '+') v = C.add(a, b); else if (n.o === '-') v = C.sub(a, b); else if (n.o === '*') v = C.mul(a, b); else if (n.o === '/') v = C.div(a, b);
        else if (n.o === 'mod') { const x = needReal(a, 'mod'), y = needReal(b, 'mod'); if (!y.n) fail('Dalyba iš nulio neapibrėžta.'); clear(R.div(x, y), a.x || b.x, 'mod'); v = cx(R.sub(x, R.mul(y, rat(R.floor(R.div(x, y))))), R0, a.x || b.x); }
        else v = n.a.t === 'c' && n.a.v === 'e' ? C.exp(b) : C.pow(a, b);
        if (n.o === '*' && n.b.t === 'c' && n.b.v === 'i') return v; // „2i“ – ne atskiras veiksmas
        return done({ t: 'b', o: n.o, a: N(a), b: N(b) }, v);
      }
    }
    fail('Lygybės ženklas čia netinka.');
  } catch (e) {
    if (e instanceof TooBig && !root) fail(`Tarpinis rezultatas ${str(n)} per didelis (${e.text()}), todėl viso reiškinio tiksliai suskaičiuoti negaliu.`);
    throw e;
  }
};

// ---------- pirminiai skaičiai ----------
const modpow = (b, e, m) => { let r = 1n; b %= m; while (e) { if (e & 1n) r = r * b % m; b = b * b % m; e >>= 1n; } return r; };
const SMALL = [2n, 3n, 5n, 7n, 11n, 13n, 17n, 19n, 23n, 29n, 31n, 37n, 41n];
const isPrime = n => { // deterministinis iki 3,3·10^24
  if (n < 2n) return false; for (const p of SMALL) if (n % p === 0n) return n === p;
  let d = n - 1n, s = 0; while (!(d & 1n)) { d >>= 1n; s++; }
  next: for (const a of SMALL) { let x = modpow(a, d, n); if (x === 1n || x === n - 1n) continue; for (let i = 1; i < s; i++) { x = x * x % n; if (x === n - 1n) continue next; } return false; }
  // virš šios ribos yra sudėtinių skaičių, praeinančių visas šias bazes, pvz., pati riba
  if (n >= 3317044064679887385961981n) fail('Virš 3,3·10^24 mano pirminumo patikra neįrodo, kad skaičius pirminis, todėl to netvirtinu.');
  return true;
};
const factorize = n => {
  if (digitsOf(n) > 30) fail('Skaidau pirminiais skaičius iki 30 skaitmenų.');
  const f = new Map(), add = p => f.set(p, (f.get(p) || 0) + 1);
  for (let p = 2n; p < 2000n && p * p <= n; p += p === 2n ? 1n : 2n) while (n % p === 0n) { add(p); n /= p; }
  const rho = m => {
    if (m === 1n) return; if (isPrime(m)) return add(m);
    const q = isqrt(m); if (q * q === m) { rho(q); rho(q); return; }
    for (let c = 1n; ; c++) { let x = 2n, y = 2n, d = 1n; while (d === 1n) { let q = 1n, xs = x, ys = y; for (let i = 0; i < 128; i++) { x = (x * x + c) % m; y = (y * y + c) % m; y = (y * y + c) % m; q = q * babs(x - y) % m; } d = gcd(q, m); if (d === m) { x = xs; y = ys; d = 1n; while (d === 1n) { x = (x * x + c) % m; y = (y * y + c) % m; y = (y * y + c) % m; d = gcd(babs(x - y), m); } } } if (d !== m) { rho(d); rho(m / d); return; } }
  };
  rho(n); return [...f].sort((a, b) => a[0] < b[0] ? -1 : 1);
};
const surd = n => { // n = k²·m, m be kvadratų (mažiems dalikliams)
  let k = 1n; for (let p = 2n; p < 5000n && p * p <= n; p++) while (n % (p * p) === 0n) { n /= p * p; k *= p; }
  const q = isqrt(n); return q * q === n ? [k * q, 1n] : [k, n];
};

// ---------- lygtys: daugianariai kaip {vienanaris: koeficientas} ----------
const pAdd = (p, q, s = 1) => { const r = new Map(p); for (const [k, v] of q) { const w = s > 0 ? v : C.neg(v), z = r.has(k) ? C.add(r.get(k), w) : w; isZero(z) ? r.delete(k) : r.set(k, z); } return r; };
const pMul = (p, q) => { let r = new Map(); for (const [k, v] of p) { const t = new Map(); for (const [l, w] of q) t.set([...(k + l)].sort().join(''), C.mul(v, w)); r = pAdd(r, t); } return r; };
const toPoly = n => {
  if (!hasVar(n)) { const v = evalNode(n); return isZero(v) ? new Map() : new Map([['', v]]); }
  if (n.t === 'v') return new Map([[n.v, one]]);
  if (n.t === 'neg') return pMul(new Map([['', I(-1)]]), toPoly(n.a));
  if (n.t === 'b') {
    if (n.o === '+' || n.o === '-') return pAdd(toPoly(n.a), toPoly(n.b), n.o === '+' ? 1 : -1);
    if (n.o === '*') return pMul(toPoly(n.a), toPoly(n.b));
    if (n.o === '/' && !hasVar(n.b)) return pMul(toPoly(n.a), new Map([['', C.div(one, evalNode(n.b))]]));
    if (n.o === '^' && !hasVar(n.b)) { const e = evalNode(n.b); if (isInt(e) && e.a.n >= 0n && e.a.n <= 30n) { let r = new Map([['', one]]); const b = toPoly(n.a); for (let i = 0n; i < e.a.n; i++) r = pMul(r, b); return r; } }
  }
  fail('Sprendžiu lygtis, kuriose nežinomasis yra tik sudedamas, dauginamas ir keliamas sveikuoju laipsniu iki 30. Čia nežinomasis vardiklyje, šaknyje arba funkcijoje.');
};
const hasVar = n => n.t === 'v' || [n.a, n.b, ...(n.args || [])].some(m => m && m.t && hasVar(m));
const polyText = (c, v) => { // c[k] – koeficientas prie v^k
  let s = ''; for (let k = c.length - 1; k >= 0; k--) {
    if (isZero(c[k])) continue; let z = c[k], neg = isReal(z) && z.a.n < 0n; if (neg) z = C.neg(z);
    let t = short(fmt(z)); if (!isReal(z) || t.includes('/')) t = `(${t})`; if (k && t === '1') t = '';
    s += (s ? (neg ? ' − ' : ' + ') : neg ? '−' : '') + t + (k ? v + (k > 1 ? sup(k) : '') : '');
  } return s || '0';
};
const evalP = (c, z) => c.reduceRight((r, k) => C.add(C.mul(r, z), k), I(0));
const derP = c => c.slice(1).map((v, k) => C.mul(v, I(k + 1)));
const trimP = c => { while (c.length && isZero(c[c.length - 1])) c.pop(); return c; };
const divP = (a, b) => { a = a.slice(); const q = []; for (let k = a.length - b.length; k >= 0; k--) { const f = C.div(a[k + b.length - 1], b[b.length - 1]); q[k] = f; b.forEach((v, j) => a[k + j] = C.sub(a[k + j], C.mul(f, v))); } return [q, trimP(a.slice(0, b.length - 1))]; };
const gcdP = (a, b) => { while (b.length) [a, b] = [b, divP(a, b)[1]]; return a.map(v => C.div(v, a[a.length - 1])); };
const numericRoots = c => { // paprastos šaknys: Durand–Kerner, tada Niutonas 60 skaitmenų tikslumu
  const n = c.length - 1, m = c.map(v => { const w = C.div(v, c[n]); return [R.num(w.a), R.num(w.b)]; });
  const rad = 1 + Math.max(...m.slice(0, n).map((v, k) => Math.hypot(...v) ** (1 / (n - k))));
  let z = m.slice(0, n).map((_, k) => [rad * Math.cos(2 * Math.PI * k / n + .4), rad * Math.sin(2 * Math.PI * k / n + .4)]);
  const mul = (a, b) => [a[0] * b[0] - a[1] * b[1], a[0] * b[1] + a[1] * b[0]], div = (a, b) => { const d = b[0] ** 2 + b[1] ** 2; return [(a[0] * b[0] + a[1] * b[1]) / d, (a[1] * b[0] - a[0] * b[1]) / d]; };
  for (let it = 0; it < 2000; it++) { let mv = 0; z.forEach((v, k) => { let p = [1, 0], q = [1, 0]; for (let j = n - 1; j >= 0; j--) { p = mul(p, v); p = [p[0] + m[j][0], p[1] + m[j][1]]; } z.forEach((w, j) => { if (j !== k) q = mul(q, [v[0] - w[0], v[1] - w[1]]); }); const d = div(p, q); z[k] = [v[0] - d[0], v[1] - d[1]]; mv = Math.max(mv, Math.hypot(...d) / (1e-300 + Math.hypot(...v))); }); if (mv < 1e-14) break; }
  const fr = x => { if (!isFinite(x)) fail('Šaknų skaičiavimas nesukonvergavo.'); return roundSig(parse(String(Math.abs(x))).v.a, 20); };
  const d = derP(c), out = [];
  for (const [a, b] of z) {
    let v = cx(a < 0 ? R.neg(fr(a)) : fr(a), b < 0 ? R.neg(fr(b)) : fr(b), true), step;
    for (let i = 0; i < 12; i++) { const e = evalP(d, v); if (isZero(e)) break; step = C.div(evalP(c, v), e); v = C.sub(v, step); if (isZero(step)) break; }
    const s = v, eps = r => R.cmp(R.abs(r), rat(1n, p10(40))) < 0;
    if (step && !(eps(step.a) && eps(step.b))) fail('Šaknų skaičiavimas nesukonvergavo.');
    out.push(cx(eps(s.a) ? R0 : s.a, eps(s.b) ? R0 : s.b, true));
  }
  for (let i = 0; i < out.length; i++) for (let j = 0; j < i; j++) if (R.cmp(C.abs(C.sub(out[i], out[j])).a, rat(1n, p10(30))) < 0) fail('Šaknų skaičiavimas nesukonvergavo.');
  return out;
};
const solvePoly = (c, v, steps) => {
  const roots = polyRoots(c, v, steps);
  // laisvasis narys ne nulis, tad nulis nėra sprendinys – tai pamestas mažas skaičius
  if (!isZero(c[0]) && roots.some(r => isZero(r.v))) fail('Viena šaknis per maža, kad užtektų tikslumo ją parodyti.');
  return roots;
};
const polyRoots = (c, v, steps) => {
  const deg = c.length - 1, exact = c.every(z => !z.x), real = c.every(isReal);
  if (deg === 1) { const x = C.div(C.neg(c[0]), c[1]); steps.push(`${v} = ${short(fmt(C.neg(c[0])))} / ${prec({ t: 'n', v: c[1] }) < 5 ? `(${fmt(c[1])})` : short(fmt(c[1]))} = ${short(fmt(x))}`); return [{ v: x, m: 1 }]; }
  if (deg === 2) {
    const [q, b, a] = c, D = C.sub(C.mul(b, b), C.mul(I(4), C.mul(a, q))), s = C.sqrt(D), a2 = C.mul(two, a);
    steps.push(`Diskriminantas D = b² − 4ac = ${short(fmt(D))}`);
    if (isZero(D)) { const x = C.div(C.neg(b), a2); steps.push(`D = 0, todėl viena dviguba šaknis: ${v} = −b / (2a) = ${fmt(x)}`); return [{ v: x, m: 2 }]; }
    if (real) steps.push(D.a.n > 0n ? 'D > 0, todėl dvi realios šaknys.' : 'D < 0, todėl realių šaknų nėra, bet yra dvi menamosios.');
    steps.push(`${v} = (−b ± √D) / (2a)`);
    let form = null;
    if (exact && real && s.x) { // p ± k√m
      const N = babs(D.a.n * D.a.d); if (digitsOf(N) < 40) { const [k, m] = surd(N), kk = R.abs(R.div(rat(k, D.a.d), a2.a)), p = R.div(R.neg(b.a), a2.a);
        const root = (kk.n === 1n ? '' : fmtInt(kk.n)) + `√${fmtInt(m)}` + (D.a.n < 0n ? '·i' : '') + (kk.d === 1n ? '' : `/${fmtInt(kk.d)}`); form = sg => (p.n === 0n ? (sg < 0 ? '−' : '') : fmtInt(p.n) + (p.d === 1n ? '' : '/' + fmtInt(p.d)) + (sg < 0 ? ' − ' : ' + ')) + root; } }
    const flip = isReal(a2) && a2.a.n < 0n ? -1 : 1;
    return [-1, 1].map(sg => ({ v: C.div(C.add(C.neg(b), sg * flip < 0 ? C.neg(s) : s), a2), m: 1, form: form && form(sg) }));
  }
  if (!exact) { steps.push('Šaknys rastos skaitiškai (60 skaitmenų tikslumu).'); return numericRoots(c).map(r => ({ v: r, m: 1 })); }
  // bekvadratis skaidymas (Yun), kad kartotinės šaknys būtų tikslios
  const out = []; let d = derP(c), a = gcdP(c, d), b = divP(c, a)[0], e = divP(d, a)[0], m = 1;
  while (b.length > 1) {
    const f = trimP(e.map((z, k) => C.sub(z, derP(b)[k] || I(0)))), g = f.length ? gcdP(b, f) : b.map(z => C.div(z, b[b.length - 1]));
    if (g.length > 1) {
      let p = g; const L = p.reduce((l, z) => l * z.a.d / gcd(l, z.a.d), 1n);
      if (real) for (const r of ratRoots(p.map(z => z.a.n * L / z.a.d))) { out.push({ v: cx(r), m }); p = divP(p, [cx(R.neg(r)), one])[0]; steps.push(`Racionali šaknis ${v} = ${fmtR(r)}${m > 1 ? ` (kartotinumas ${m})` : ''}`); }
      if (p.length === 2 || p.length === 3) { if (p.length === 3) steps.push(`Lieka kvadratinė lygtis ${polyText(p, v)} = 0`); out.push(...solvePoly(p, v, steps).map(r => ({ ...r, m }))); }
      else if (p.length > 3) { steps.push(`Lieka ${polyText(p, v)} = 0 – šaknys rastos skaitiškai, 60 skaitmenų tikslumu.`); out.push(...numericRoots(p).map(r => ({ v: r, m }))); }
    }
    b = divP(b, g)[0]; e = f.length ? divP(f, g)[0] : []; m++;
    if (m > deg) break;
  }
  if (!out.length) fail('Šios lygties šaknų suskaičiuoti nepavyko.');
  return out;
};
const ratRoots = c => { // sveikieji koeficientai
  const out = []; if (c[0] === 0n) { out.push(R0); c = c.slice(1); if (c[0] === 0n) return out; }
  const divs = n => { n = babs(n); if (digitsOf(n) > 15) return null; let d = [1n]; for (const [p, e] of factorize(n)) d = d.flatMap(x => Array.from({ length: e + 1 }, (_, k) => x * p ** BigInt(k))); return d; };
  const P = divs(c[0]), Q = divs(c[c.length - 1]); if (!P || !Q || P.length * Q.length > 20000) return out;
  for (const p of P) for (const q of Q) if (gcd(p, q) === 1n) for (const s of [p, -p]) { let v = 0n, qk = 1n; for (let k = c.length - 1; k >= 0; k--) { v = v * s + c[k] * qk; qk *= q; } if (v === 0n) out.push(rat(s, q)); }
  return out.sort(R.cmp);
};

const valueLines = z => { // papildomos to paties skaičiaus formos
  const l = [];
  if (z.x) return l;
  if (isReal(z)) {
    const r = z.a;
    if (r.d === 1n) { const k = digitsOf(r.n); if (k > 15) l.push(`Skaitmenų: ${fmtInt(k)}`, `≈ ${fmtSig(r, 10)}`); }
    else { const d = decimalInfo(r); if (d && d.finite && d.len <= 40) l.push(`Trupmena: ${fmtInt(r.n)}/${fmtInt(r.d)}`); else { l.push(`≈ ${fmtSig(r)}`); if (d) l.push(`${d.finite ? 'Tiksliai' : 'Periodinė trupmena'}: ${d.text}`); } if (R.cmp(R.abs(r), R1) > 0) { const w = r.n / r.d; l.push(`Mišrusis skaičius: ${fmtInt(w)} ${fmtInt(babs(r.n % r.d))}/${fmtInt(r.d)}`); } }
  } else { if (z.a.d !== 1n || z.b.d !== 1n) l.push(`≈ ${fmt({ ...z, x: true })}`); l.push(`Modulis |z| ${C.abs(z).x ? '≈' : '='} ${fmt(C.abs(z))}`); }
  return l;
};
Object.assign(SK, { SkError, TooBig, fail, rat, R, R0, R1, C, cx, I, isReal, isZero, isInt, roundSig, fact, factBig, binom, prodRange, fmtInt, fmtSig, fmtR, fmt, short, group, sup, decimalInfo, strip, parse, str, evalNode, hasVar, toPoly, polyText, solvePoly, trimP, isPrime, factorize, surd, valueLines, digitsOf, babs, gcd, NB, evalP });
}
