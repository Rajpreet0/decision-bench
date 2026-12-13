import { readdirSync, readFileSync, writeFileSync } from "node:fs";
import { parseArgs } from "node:util";

type Rec = {
  id: string; model: string; predicted: string | null; expected: string; acceptable: string[];
  ambiguous: boolean; correctStrict: boolean; correctLenient: boolean;
  probabilities: Record<string, number> | null; latencyMs?: number; costUsd?: number; error: string | null;
};

const { values } = parseArgs({ options: { split: { type: "string", default: "dev" } } });
const split = values.split!;
const labels = Object.keys(JSON.parse(readFileSync("data/criteria.json", "utf8")).criteria);

// Load results: one file per model
const runs = new Map<string, Rec[]>();
for (const f of readdirSync("results").filter((f) => f.endsWith(`-${split}.jsonl`))) {
  const rows = readFileSync(`results/${f}`, "utf8").split("\n").filter(Boolean).map((l) => JSON.parse(l) as Rec);
  runs.set(f.replace(`-${split}.jsonl`, ""), rows);
}
if (!runs.size) throw new Error(`No results for split=${split} in results/`);

// Helpers
const pct = (a: number, b: number) => (b ? (100 * a) / b : 0);
const fmt = (x: number, d = 1) => x.toFixed(d);
const top = (r: Rec) => (r.probabilities ? Math.max(...Object.values(r.probabilities)) : null);
const quantile = (xs: number[], q: number) => {
  const s = [...xs].sort((a, b) => a - b);
  return s.length ? s[Math.min(s.length - 1, Math.ceil(q * s.length) - 1)] : 0;
};
function macroF1(rows: Rec[]) {
  const f1s = labels.map((l) => {
    const tp = rows.filter((r) => r.predicted === l && r.expected === l).length;
    const fp = rows.filter((r) => r.predicted === l && r.expected !== l).length;
    const fn = rows.filter((r) => r.expected === l && r.predicted !== l).length;
    return 2 * tp + fp + fn ? (2 * tp) / (2 * tp + fp + fn) : 0;
  });
  return f1s.reduce((a, b) => a + b, 0) / f1s.length;
}

let md = `# Studio Flow Benchmark – split: ${split}\n\nGenerated: ${new Date().toISOString()}\n\n`;
const summaryCsv = ["model,n,errors,strict,lenient,clear_strict,ambig_strict,ambig_lenient,macro_f1,p50_ms,p95_ms,usd_per_1000,ece"];
const thresholdCsv = ["model,threshold,coverage,accuracy_on_auto"];
const calibrationCsv = ["model,bin_low,bin_high,count,avg_confidence,accuracy"];

md += `## Summary\n\n| Model | n | Strict | Lenient | Clear cases | Ambiguous strict / lenient | Macro-F1 | p50 / p95 ms | $ per 1,000 | ECE |\n|---|---|---|---|---|---|---|---|---|---|\n`;

const details: string[] = [];
for (const [model, rows] of runs) {
  const n = rows.length;
  const ok = rows.filter((r) => !r.error);
  const clear = rows.filter((r) => !r.ambiguous);
  const amb = rows.filter((r) => r.ambiguous);
  const strict = pct(rows.filter((r) => r.correctStrict).length, n);
  const lenient = pct(rows.filter((r) => r.correctLenient).length, n);
  const clearS = pct(clear.filter((r) => r.correctStrict).length, clear.length);
  const ambS = pct(amb.filter((r) => r.correctStrict).length, amb.length);
  const ambL = pct(amb.filter((r) => r.correctLenient).length, amb.length);
  const lat = ok.map((r) => r.latencyMs ?? 0);
  const p50 = quantile(lat, 0.5), p95 = quantile(lat, 0.95);
  const cost = (ok.reduce((a, r) => a + (r.costUsd ?? 0), 0) / Math.max(ok.length, 1)) * 1000;
  const f1 = macroF1(rows);

  // Calibration: 10 bins by top probability
  const withP = ok.filter((r) => r.probabilities);
  let ece: number | null = null;
  if (withP.length) {
    ece = 0;
    for (let b = 0; b < 10; b++) {
      const lo = b / 10, hi = (b + 1) / 10;
      const inBin = withP.filter((r) => { const t = top(r)!; return t >= lo && (b === 9 ? t <= hi : t < hi); });
      if (!inBin.length) continue;
      const avgConf = inBin.reduce((a, r) => a + top(r)!, 0) / inBin.length;
      const acc = inBin.filter((r) => r.correctStrict).length / inBin.length;
      ece += (inBin.length / withP.length) * Math.abs(acc - avgConf);
      calibrationCsv.push(`${model},${lo},${hi},${inBin.length},${fmt(avgConf, 3)},${fmt(acc, 3)}`);
    }
  }

  md += `| ${model} | ${n} | ${fmt(strict)} % | ${fmt(lenient)} % | ${fmt(clearS)} % | ${fmt(ambS)} / ${fmt(ambL)} % | ${fmt(f1, 3)} | ${p50} / ${p95} | ${fmt(cost, 4)} | ${ece === null ? "–" : fmt(ece, 3)} |\n`;
  summaryCsv.push([model, n, n - ok.length, fmt(strict), fmt(lenient), fmt(clearS), fmt(ambS), fmt(ambL), fmt(f1, 3), p50, p95, fmt(cost, 4), ece === null ? "" : fmt(ece, 3)].join(","));

  // Threshold table
  let d = `### ${model}\n\n`;
  if (withP.length) {
    d += `| Threshold | Auto-handled | Accuracy on auto-handled |\n|---|---|---|\n`;
    for (let t = 0.3; t <= 0.951; t += 0.05) {
      const auto = withP.filter((r) => top(r)! >= t);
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

md += `\nECE = Expected Calibration Error: how far a model's stated confidence is from its actual accuracy, on average (0 = perfectly calibrated).\n\n## Details per model\n\n${details.join("\n")}`;

writeFileSync(`results/report-${split}.md`, md);
writeFileSync(`results/summary-${split}.csv`, summaryCsv.join("\n"));
writeFileSync(`results/thresholds-${split}.csv`, thresholdCsv.join("\n"));
writeFileSync(`results/calibration-${split}.csv`, calibrationCsv.join("\n"));
console.log(`Report written: results/report-${split}.md (+ 3 CSV files)`);