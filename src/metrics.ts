// Pure metric calculations over result records. No file access, so the report and the dashboard always agree.

export type Rec = {
  id: string;
  model: string;
  predicted: string | null;
  expected: string;
  acceptable: string[];
  ambiguous: boolean;
  correctStrict: boolean;
  correctLenient: boolean;
  probabilities: Record<string, number> | null;
  confidence?: number | null;
  latencyMs?: number;
  costUsd?: number;
  error: string | null;
  raw?: string;
};

export type ThresholdPoint = { t: number; coverage: number; accuracy: number | null; count: number };

export type ModelMetrics = {
  model: string;
  n: number;
  errors: number;
  invalid: number;
  strict: number;
  ciLow: number;
  ciHigh: number;
  lenient: number;
  clearStrict: number | null;
  ambigStrict: number | null;
  ambigLenient: number | null;
  macroF1: number;
  missedCritical: number | null;
  criticalTotal: number | null;
  p50: number;
  p95: number;
  usdPer1000: number;
  totalUsd: number;
  ece: number | null;
  auroc: number | null;
  thresholds: ThresholdPoint[];
  calibration: { lo: number; hi: number; count: number; avgConf: number; accuracy: number }[];
  confusion: number[][]; // rows = expected label, columns = predicted label + "invalid"
};

const pct = (a: number, b: number) => (b ? (100 * a) / b : 0);
const pctOrNull = (a: number, b: number) => (b ? (100 * a) / b : null);
export const top = (r: Rec) => (r.probabilities ? Math.max(...Object.values(r.probabilities)) : null);

// Nearest-rank quantile
function quantile(xs: number[], q: number) {
  const s = [...xs].sort((a, b) => a - b);
  return s.length ? s[Math.min(s.length - 1, Math.max(0, Math.ceil(q * s.length) - 1))]! : 0;
}

// Wilson score interval: 95 % confidence interval for a proportion, in percent
function wilson(correct: number, n: number, z = 1.96): [number, number] {
  if (!n) return [0, 0];
  const p = correct / n;
  const denom = 1 + (z * z) / n;
  const center = (p + (z * z) / (2 * n)) / denom;
  const half = (z * Math.sqrt((p * (1 - p)) / n + (z * z) / (4 * n * n))) / denom;
  return [100 * (center - half), 100 * (center + half)];
}

function macroF1(rows: Rec[], labels: string[]) {
  const f1s = labels.map((l) => {
    const tp = rows.filter((r) => r.predicted === l && r.expected === l).length;
    const fp = rows.filter((r) => r.predicted === l && r.expected !== l).length;
    const fn = rows.filter((r) => r.expected === l && r.predicted !== l).length;
    return 2 * tp + fp + fn ? (2 * tp) / (2 * tp + fp + fn) : 0;
  });
  return f1s.reduce((a, b) => a + b, 0) / f1s.length;
}

// AUROC: how well the top probability separates correct from wrong answers (0.5 = random, 1.0 = perfect)
function auroc(rows: Rec[]) {
  const pos = rows.filter((r) => r.correctStrict).map((r) => top(r)!);
  const neg = rows.filter((r) => !r.correctStrict).map((r) => top(r)!);
  if (!pos.length || !neg.length) return null;
  let wins = 0;
  for (const p of pos) for (const n of neg) wins += p > n ? 1 : p === n ? 0.5 : 0;
  return wins / (pos.length * neg.length);
}

// Largest share of messages a model can handle on its own while staying at or above the target accuracy
export function coverageAt(m: ModelMetrics, targetAccuracy: number): ThresholdPoint | null {
  const ok = m.thresholds.filter((t) => t.accuracy !== null && t.accuracy >= targetAccuracy);
  return ok.length ? ok.reduce((a, b) => (b.coverage > a.coverage ? b : a)) : null;
}

export type McNemar = { onlyA: number; onlyB: number; both: number; neither: number; p: number };

// McNemar test (exact binomial version): compares two models on the same messages.
// Only messages where exactly one model is right count. If both models were equally good,
// those would split 50/50 like coin flips. A small p means the gap is unlikely to be chance.
export function mcnemar(a: Rec[], b: Rec[]): McNemar {
  const byId = new Map(b.map((r) => [r.id, r]));
  let onlyA = 0;
  let onlyB = 0;
  let both = 0;
  let neither = 0;
  for (const r of a) {
    const s = byId.get(r.id);
    if (!s) continue;
    if (r.correctStrict && s.correctStrict) both++;
    else if (r.correctStrict) onlyA++;
    else if (s.correctStrict) onlyB++;
    else neither++;
  }
  // Two-sided exact binomial test with p = 0.5, computed in log space to avoid underflow
  const n = onlyA + onlyB;
  const k = Math.min(onlyA, onlyB);
  let p = 1;
  if (n > 0) {
    let logTerm = n * Math.log(0.5);
    let sum = Math.exp(logTerm);
    for (let i = 1; i <= k; i++) {
      logTerm += Math.log((n - i + 1) / i);
      sum += Math.exp(logTerm);
    }
    p = Math.min(1, 2 * sum);
  }
  return { onlyA, onlyB, both, neither, p };
}

export function computeMetrics(
  model: string,
  rows: Rec[],
  labels: string[],
  thresholds: number[],
  criticalLabel: string | null,
): ModelMetrics {
  const n = rows.length;
  const ok = rows.filter((r) => !r.error);
  const clear = rows.filter((r) => !r.ambiguous);
  const amb = rows.filter((r) => r.ambiguous);
  const nStrict = rows.filter((r) => r.correctStrict).length;
  const [ciLow, ciHigh] = wilson(nStrict, n);
  const lat = ok.map((r) => r.latencyMs ?? 0);
  const withP = ok.filter((r) => r.probabilities);
  const totalUsd = ok.reduce((a, r) => a + (r.costUsd ?? 0), 0);
  const critical = criticalLabel ? rows.filter((r) => r.expected === criticalLabel) : null;

  // Calibration: 10 bins by top probability
  const calibration: ModelMetrics["calibration"] = [];
  let ece: number | null = null;
  if (withP.length) {
    ece = 0;
    for (let b = 0; b < 10; b++) {
      const lo = b / 10;
      const hi = (b + 1) / 10;
      const inBin = withP.filter((r) => {
        const t = top(r)!;
        return t >= lo && (b === 9 ? t <= hi : t < hi);
      });
      if (!inBin.length) continue;
      const avgConf = inBin.reduce((a, r) => a + top(r)!, 0) / inBin.length;
      const accuracy = inBin.filter((r) => r.correctStrict).length / inBin.length;
      ece += (inBin.length / withP.length) * Math.abs(accuracy - avgConf);
      calibration.push({ lo, hi, count: inBin.length, avgConf, accuracy });
    }
  }

  return {
    model,
    n,
    errors: n - ok.length,
    invalid: ok.filter((r) => !r.predicted || !labels.includes(r.predicted)).length,
    strict: pct(nStrict, n),
    ciLow,
    ciHigh,
    lenient: pct(rows.filter((r) => r.correctLenient).length, n),
    clearStrict: pctOrNull(clear.filter((r) => r.correctStrict).length, clear.length),
    ambigStrict: pctOrNull(amb.filter((r) => r.correctStrict).length, amb.length),
    ambigLenient: pctOrNull(amb.filter((r) => r.correctLenient).length, amb.length),
    macroF1: macroF1(rows, labels),
    missedCritical: critical ? critical.filter((r) => r.predicted !== criticalLabel).length : null,
    criticalTotal: critical ? critical.length : null,
    p50: quantile(lat, 0.5),
    p95: quantile(lat, 0.95),
    usdPer1000: (totalUsd / Math.max(ok.length, 1)) * 1000,
    totalUsd,
    ece,
    auroc: withP.length ? auroc(withP) : null,
    thresholds: withP.length
      ? thresholds.map((t) => {
          const auto = withP.filter((r) => top(r)! >= t - 1e-9);
          return {
            t,
            coverage: pct(auto.length, n),
            count: auto.length,
            accuracy: auto.length ? pct(auto.filter((r) => r.correctStrict).length, auto.length) : null,
          };
        })
      : [],
    calibration,
    confusion: labels.map((e) => {
      const row = rows.filter((r) => r.expected === e);
      return [
        ...labels.map((p) => row.filter((r) => r.predicted === p).length),
        row.filter((r) => !r.predicted || !labels.includes(r.predicted)).length,
      ];
    }),
  };
}
