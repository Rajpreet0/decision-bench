import { readdirSync, readFileSync, writeFileSync } from "node:fs";
import { parseArgs } from "node:util";

type Rec = {
  id: string; model: string; predicted: string | null; expected: string; acceptable: string[];
  ambiguous: boolean; correctStrict: boolean; correctLenient: boolean;
  probabilities: Record<string, number> | null; latencyMs?: number; costUsd?: number; error: string | null;
};

const { values } = parseArgs({ options: { split: { type: "string", default: "dev" } } });
const split = values.split!;
const labels: string[] = Object.keys(JSON.parse(readFileSync("data/criteria.json", "utf8")).criteria);
const ESCALATE = "escalate_to_human";

// ---------- Load results: one file per model ----------
const runs = new Map<string, Rec[]>();
for (const f of readdirSync("results").filter((f) => f.endsWith(`-${split}.jsonl`))) {
  const rows = readFileSync(`results/${f}`, "utf8").split("\n").filter(Boolean).map((l) => JSON.parse(l) as Rec);
  runs.set(f.replace(`-${split}.jsonl`, ""), rows);
}
if (!runs.size) throw new Error(`No results for split=${split} in results/`);

// ---------- Helpers ----------
const pct = (a: number, b: number) => (b ? (100 * a) / b : 0);
const fmt = (x: number, d = 1) => x.toFixed(d);
const top = (r: Rec) => (r.probabilities ? Math.max(...Object.values(r.probabilities)) : null);

const quantile = (xs: number[], q: number) => {
  const s = [...xs].sort((a, b) => a - b);
  return s.length ? s[Math.min(s.length - 1, Math.ceil(q * s.length) - 1)] : 0;
};

// Wilson score interval: 95 % confidence interval for a proportion
function wilson(correct: number, n: number, z = 1.96) {
  if (!n) return [0, 0];
  const p = correct / n;
  const denom = 1 + (z * z) / n;
  const center = (p + (z * z) / (2 * n)) / denom;
  const half = (z * Math.sqrt((p * (1 - p)) / n + (z * z) / (4 * n * n))) / denom;
  return [100 * (center - half), 100 * (center + half)];
}

function macroF1(rows: Rec[]) {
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

// Expected Calibration Error over 10 bins of the top probability
function calibration(model: string, rows: Rec[], csv: string[]) {
  let ece = 0;
  for (let b = 0; b < 10; b++) {
    const lo = b / 10, hi = (b + 1) / 10;
    const inBin = rows.filter((r) => { const t = top(r)!; return t >= lo && (b === 9 ? t <= hi : t < hi); });
    if (!inBin.length) continue;
    const avgConf = inBin.reduce((a, r) => a + top(r)!, 0) / inBin.length;
    const acc = inBin.filter((r) => r.correctStrict).length / inBin.length;
    ece += (inBin.length / rows.length) * Math.abs(acc - avgConf);
    csv.push(`${model},${lo},${hi},${inBin.length},${fmt(avgConf, 3)},${fmt(acc, 3)}`);
  }
  return ece;
}

// ---------- Build report ----------
const summaryCsv = [
  "model,n,errors,strict,strict_ci_low,strict_ci_high,lenient,clear_strict,ambig_strict,ambig_lenient,macro_f1,missed_escalations,escalations_total,p50_ms,p95_ms,usd_per_1000,ece,auroc",
];
const thresholdCsv = ["model,threshold,coverage,accuracy_on_auto"];
const calibrationCsv = ["model,bin_low,bin_high,count,avg_confidence,accuracy"];

const summaryRows: { strict: number; line: string }[] = [];
const details: string[] = [];

for (const [model, rows] of runs) {
  const n = rows.length;
  const ok = rows.filter((r) => !r.error);
  const clear = rows.filter((r) => !r.ambiguous);
  const amb = rows.filter((r) => r.ambiguous);

  const nStrict = rows.filter((r) => r.correctStrict).length;
  const strict = pct(nStrict, n);
  const [ciLo, ciHi] = wilson(nStrict, n);
  const lenient = pct(rows.filter((r) => r.correctLenient).length, n);
  const clearS = pct(clear.filter((r) => r.correctStrict).length, clear.length);
  const ambS = pct(amb.filter((r) => r.correctStrict).length, amb.length);
  const ambL = pct(amb.filter((r) => r.correctLenient).length, amb.length);
  const f1 = macroF1(rows);

  const escalTotal = rows.filter((r) => r.expected === ESCALATE).length;
  const escalMissed = rows.filter((r) => r.expected === ESCALATE && r.predicted !== ESCALATE).length;

  const lat = ok.map((r) => r.latencyMs ?? 0);
  const p50 = quantile(lat, 0.5), p95 = quantile(lat, 0.95);
  const cost = (ok.reduce((a, r) => a + (r.costUsd ?? 0), 0) / Math.max(ok.length, 1)) * 1000;

  const withP = ok.filter((r) => r.probabilities);
  const ece = withP.length ? calibration(model, withP, calibrationCsv) : null;
  const auc = withP.length ? auroc(withP) : null;

  summaryRows.push({
    strict,
    line: `| ${model} | ${n} | ${fmt(strict)} % (${fmt(ciLo)}–${fmt(ciHi)}) | ${fmt(lenient)} % | ${fmt(clearS)} % | ${fmt(ambS)} / ${fmt(ambL)} % | ${fmt(f1, 3)} | ${escalMissed}/${escalTotal} | ${p50} / ${p95} | ${fmt(cost, 4)} | ${ece === null ? "–" : fmt(ece, 3)} | ${auc === null ? "–" : fmt(auc, 3)} |`,
  });
  summaryCsv.push([
    model, n, n - ok.length, fmt(strict), fmt(ciLo), fmt(ciHi), fmt(lenient), fmt(clearS), fmt(ambS), fmt(ambL),
    fmt(f1, 3), escalMissed, escalTotal, p50, p95, fmt(cost, 4),
    ece === null ? "" : fmt(ece, 3), auc === null ? "" : fmt(auc, 3),
  ].join(","));

  // Threshold table
  let d = `### ${model}\n\n`;
  if (withP.length) {
    d += `| Threshold | Auto-handled | Accuracy on auto-handled |\n|---|---|---|\n`;
    for (let i = 0; i <= 13; i++) {
      const t = 0.3 + i * 0.05;
      const auto = withP.filter((r) => top(r)! >= t - 1e-9);
      const acc = pct(auto.filter((r) => r.correctStrict).length, auto.length);
      d += `| ${fmt(t, 2)} | ${auto.length}/${n} (${fmt(pct(auto.length, n))} %) | ${auto.length ? fmt(acc) + " %" : "–"} |\n`;
      thresholdCsv.push(`${model},${fmt(t, 2)},${fmt(pct(auto.length, n))},${auto.length ? fmt(acc) : ""}`);
    }
  } else {
    d += `No probabilities → no threshold analysis.\n`;
  }

  // Confusion matrix: rows = expected, columns = predicted
  d += `\n**Confusion matrix** (row = expected, column = predicted)\n\n| | ${labels.join(" | ")} | invalid |\n|---|${labels.map(() => "---").join("|")}|---|\n`;
  for (const e of labels) {
    const row = rows.filter((r) => r.expected === e);
    const cells = labels.map((p) => row.filter((r) => r.predicted === p).length);
    const invalid = row.filter((r) => !r.predicted || !labels.includes(r.predicted)).length;
    d += `| ${e} | ${cells.join(" | ")} | ${invalid} |\n`;
  }
  details.push(d);
}

// Best model first
summaryRows.sort((a, b) => b.strict - a.strict);

let md = `# Studio Flow Benchmark – split: ${split}\n\nGenerated: ${new Date().toISOString()}\n\n`;
md += `## Summary\n\n`;
md += `| Model | n | Strict (95 % CI) | Lenient | Clear cases | Ambiguous strict / lenient | Macro-F1 | Missed escalations | p50 / p95 ms | $ per 1,000 | ECE | AUROC |\n`;
md += `|---|---|---|---|---|---|---|---|---|---|---|---|\n`;
md += summaryRows.map((r) => r.line).join("\n") + "\n\n";
md += `- **Strict**: prediction equals the expected label. The 95 % CI (Wilson) shows how much the number could move by chance; overlapping intervals mean the difference is not established.\n`;
md += `- **Lenient**: prediction is one of the acceptable labels (only differs for ambiguous cases).\n`;
md += `- **Missed escalations**: messages that needed a human but were routed elsewhere. The most costly kind of error.\n`;
md += `- **ECE** (Expected Calibration Error): how far stated confidence is from actual accuracy, on average (0 = perfectly calibrated).\n`;
md += `- **AUROC**: how well the top probability separates correct from wrong answers (0.5 = random, 1.0 = perfect). High AUROC = a confidence threshold catches the errors.\n\n`;
md += `## Details per model\n\n${details.join("\n")}`;

writeFileSync(`results/report-${split}.md`, md);
writeFileSync(`results/summary-${split}.csv`, summaryCsv.join("\n"));
writeFileSync(`results/thresholds-${split}.csv`, thresholdCsv.join("\n"));
writeFileSync(`results/calibration-${split}.csv`, calibrationCsv.join("\n"));
console.log(`Report written: results/report-${split}.md (+ 3 CSV files)`);