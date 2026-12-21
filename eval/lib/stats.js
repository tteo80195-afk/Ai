// Small-sample statistics for the evaluation report. Everything random is
// seeded, so the same results always give the same report.

// mulberry32: a tiny deterministic generator, good enough for resampling.
export function rng(seed) {
  let state = seed >>> 0;
  return () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = state;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function mean(values) {
  return values.length ? values.reduce((sum, value) => sum + value, 0) / values.length : NaN;
}

export function median(values) {
  if (values.length === 0) return NaN;
  const sorted = [...values].sort((a, b) => a - b);
  const middle = sorted.length >> 1;
  return sorted.length % 2 ? sorted[middle] : (sorted[middle - 1] + sorted[middle]) / 2;
}

// Mean with a 95% percentile-bootstrap confidence interval.
export function meanWithInterval(values, { iterations = 4000, seed = 1 } = {}) {
  if (values.length === 0) return { mean: NaN, low: NaN, high: NaN, n: 0 };
  const random = rng(seed);
  const means = new Float64Array(iterations);
  for (let i = 0; i < iterations; i++) {
    let sum = 0;
    for (let j = 0; j < values.length; j++) sum += values[Math.floor(random() * values.length)];
    means[i] = sum / values.length;
  }
  means.sort();
  return {
    mean: mean(values),
    low: means[Math.floor(iterations * 0.025)],
    high: means[Math.min(iterations - 1, Math.ceil(iterations * 0.975) - 1)],
    n: values.length,
  };
}

// Compares two systems on the same tasks. `a` and `b` are scores in the same
// task order. The interval is a paired bootstrap on the differences; p is a
// two-sided sign-flip permutation test of "no difference".
export function pairedComparison(a, b, { iterations = 4000, seed = 1 } = {}) {
  if (a.length !== b.length) throw new Error("paired comparison needs equally long lists");
  const differences = a.map((value, index) => value - b[index]);
  const interval = meanWithInterval(differences, { iterations, seed });
  const observed = Math.abs(interval.mean);
  const random = rng(seed + 1);
  let extreme = 0;
  for (let i = 0; i < iterations; i++) {
    let sum = 0;
    for (const difference of differences) sum += random() < 0.5 ? difference : -difference;
    if (Math.abs(sum / differences.length) >= observed - 1e-12) extreme += 1;
  }
  return {
    n: differences.length,
    difference: interval.mean,
    low: interval.low,
    high: interval.high,
    wins: differences.filter((d) => d > 1e-9).length,
    ties: differences.filter((d) => Math.abs(d) <= 1e-9).length,
    losses: differences.filter((d) => d < -1e-9).length,
    p: differences.length ? (extreme + 1) / (iterations + 1) : NaN,
  };
}
