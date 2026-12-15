import { writeFileSync } from "node:fs";
import { parseArgs } from "node:util";
import { listProjects, loadProject, type Project } from "./project.js";
import { coverageAt, mcnemar, type Rec } from "./metrics.js";
import { listSplits, loadResults, loadRuns, rerunCommand, THRESHOLDS, type RunResult } from "./runs.js";
import { leaderboardSvg } from "./svg.js";

const { values } = parseArgs({
  options: {
    project: { type: "string" }, // one project; default: every project
    split: { type: "string" }, // one split; default: every split that has results
    target: { type: "string", default: "99" }, // accuracy target for the "auto" column, in %
  },
});
const target = Number(values.target);

const fmt = (x: number | null | undefined, d = 1) => (x === null || x === undefined ? "–" : x.toFixed(d));
const csvNum = (x: number | null, d = 1) => (x === null ? "" : x.toFixed(d));
const today = new Date().toLocaleDateString("sv"); // YYYY-MM-DD, local time
const STATUS_TEXT = { ok: "current", stale: "stale", incomplete: "incomplete", unknown: "unknown" } as const;

// Every pair of models compared on the same messages: McNemar test with a Bonferroni correction
function headToHead(all: RunResult[], runs: Map<string, Rec[]>) {
  if (all.length < 2) return "";
  const pairs = (all.length * (all.length - 1)) / 2;
  const alpha = 0.05 / pairs; // Bonferroni: stricter bar because we test several pairs
  const name = (m: RunResult) =>
    m.status.state === "stale" || m.status.state === "incomplete" ? `${m.model} (${m.status.state})` : m.model;

  let md = `## Head-to-head (McNemar test)\n\n`;
  md += `Compares two models message by message. Only messages where exactly one of them is right count. `;
  md += `If both were equally good, these would split 50/50. With ${pairs} comparison${pairs === 1 ? "" : "s"}, `;
  md += `a difference counts as established at p < ${Number(alpha.toPrecision(2))} (Bonferroni).\n\n`;
  md += `| Model A | Model B | Compared | Only A right | Only B right | p-value | Verdict |\n|---|---|---|---|---|---|---|\n`;
  for (let i = 0; i < all.length; i++) {
    for (let j = i + 1; j < all.length; j++) {
      const a = all[i]!;
      const b = all[j]!;
      const r = mcnemar(runs.get(a.model) ?? [], runs.get(b.model) ?? []);
      const compared = r.onlyA + r.onlyB + r.both + r.neither;
      const pText = r.p < 0.0001 ? "< 0.0001" : r.p.toFixed(4);
      const verdict =
        r.p < alpha ? `**${r.onlyA > r.onlyB ? a.model : b.model} is better**` : "no established difference";
      md += `| ${name(a)} | ${name(b)} | ${compared} | ${r.onlyA} | ${r.onlyB} | ${pText} | ${verdict} |\n`;
    }
  }
  return md + "\n";
}

function report(p: Project, split: string, all: RunResult[], runs: Map<string, Rec[]>) {
  const { bench, criteriaHash, labels } = p;
  const crit = bench.critical;
  const n = Math.max(...all.map((m) => m.status.total || m.n));
  const problems = all.filter((m) => m.status.state === "stale" || m.status.state === "incomplete");

  let md = `# ${bench.name} – benchmark report (split: ${split})\n\n`;
  md += `${bench.description} ${n.toLocaleString("en-US")} messages, ${all.length} models. `;
  md += `Criteria \`${criteriaHash}\`, generated ${today}.\n\n`;
  md += `![Leaderboard](leaderboard-${split}.svg)\n\n`;

  if (problems.length) {
    md += `> [!WARNING]\n> Some runs are not comparable with the rest:\n`;
    for (const m of problems) {
      const command = rerunCommand(p, m.model, split, m.status.state === "stale");
      const fix = command ? ` ${m.status.state === "stale" ? "Re-run" : "Finish it"}: \`${command}\`` : "";
      md += `> - **${m.model}**: ${m.status.reason}.${fix}\n`;
    }
    md += `\n`;
  }

  md += `## Summary\n\n`;
  md += `| Model | Run | Strict (95 % CI) | Lenient | Clear | Ambiguous strict / lenient | Macro-F1 |${crit ? ` ${crit.title} |` : ""} Auto @ ${target} % | p50 / p95 ms | $ per 1,000 | ECE | AUROC |\n`;
  md += `|---|---|---|---|---|---|---|${crit ? "---|" : ""}---|---|---|---|---|\n`;
  for (const m of all) {
    const auto = coverageAt(m, target);
    md += `| ${m.model} | ${STATUS_TEXT[m.status.state]} | **${fmt(m.strict)} %** (${fmt(m.ciLow)}–${fmt(m.ciHigh)}) | ${fmt(m.lenient)} % | ${fmt(m.clearStrict)} % | ${fmt(m.ambigStrict)} / ${fmt(m.ambigLenient)} % | ${fmt(m.macroF1, 3)} |`;
    if (crit) md += ` ${m.missedCritical}/${m.criticalTotal} |`;
    md += ` ${auto ? `${fmt(auto.coverage)} % (t = ${auto.t.toFixed(2)})` : "–"} | ${m.p50} / ${m.p95} | ${fmt(m.usdPer1000, 4)} | ${fmt(m.ece, 3)} | ${fmt(m.auroc, 3)} |\n`;
  }

  md += `
### How to read this

- **Strict**: the prediction equals the expected label. The 95 % CI (Wilson) shows how much the number could move by chance; when two intervals overlap, the difference is not established.
- **Lenient**: the prediction is one of the acceptable labels. Differs from strict only for ambiguous messages.
- **Clear / Ambiguous**: strict accuracy on messages with one obvious label vs. messages that mix two needs.${crit ? `\n- **${crit.title}**: ${crit.description}` : ""}
- **Auto @ ${target} %**: the largest share of messages a model can handle on its own while staying at least ${target} % correct, by only accepting answers above a confidence threshold t. Only for models that return probabilities.
- **ECE** (expected calibration error): average gap between stated confidence and actual accuracy (0 = perfectly calibrated).
- **AUROC**: how well the confidence separates right from wrong answers (0.5 = coin flip, 1.0 = perfect). High AUROC means a threshold catches the errors.

`;
  md += headToHead(all, runs);
  md += `## Details per model\n`;

  for (const m of all) {
    const s = m.status;
    md += `\n### ${m.model}\n\n`;
    md += `Run ${STATUS_TEXT[s.state]}${s.reason ? ` (${s.reason})` : ""} · ${m.n} messages · ${m.errors} errors · ${m.invalid} invalid answers`;
    md += ` · started ${s.date?.slice(0, 10) ?? "unknown"} · criteria \`${s.criteriaHash ?? "?"}\` · prompt \`${s.promptHash ?? "?"}\` · total cost $${m.totalUsd.toFixed(4)}\n\n`;

    if (m.thresholds.length) {
      md += `| Threshold | Handled automatically | Accuracy on those |\n|---|---|---|\n`;
      for (const t of m.thresholds.filter((t) => t.t >= 0.3 && t.t <= 0.95 && Math.round(t.t * 100) % 5 === 0)) {
        md += `| ${t.t.toFixed(2)} | ${t.count}/${m.n} (${fmt(t.coverage)} %) | ${t.accuracy === null ? "–" : fmt(t.accuracy) + " %"} |\n`;
      }
    } else {
      md += `Returns no probabilities, so there is no threshold analysis.\n`;
    }
    md += `\n**Confusion matrix** (row = expected, column = predicted)\n\n| | ${labels.join(" | ")} | invalid |\n|---|${labels.map(() => "---").join("|")}|---|\n`;
    m.confusion.forEach(
      (row, i) =>
        (md += `| **${labels[i]}** | ${row.map((v, j) => (i === j ? `**${v}**` : v ? String(v) : "·")).join(" | ")} |\n`),
    );
  }
  return md;
}

// Writes report, leaderboard image and CSVs for one split of one project
function writeSplit(p: Project, split: string): boolean {
  const all = loadResults(p, split, THRESHOLDS);
  if (!all.length) return false;

  const summaryCsv = [
    "model,status,n,errors,invalid,strict,strict_ci_low,strict_ci_high,lenient,clear_strict,ambig_strict,ambig_lenient,macro_f1,missed_critical,critical_total,auto_coverage,auto_threshold,p50_ms,p95_ms,usd_per_1000,ece,auroc",
  ];
  const thresholdCsv = ["model,threshold,coverage,accuracy_on_auto"];
  const calibrationCsv = ["model,bin_low,bin_high,count,avg_confidence,accuracy"];
  for (const m of all) {
    const auto = coverageAt(m, target);
    summaryCsv.push(
      [
        m.model,
        m.status.state,
        m.n,
        m.errors,
        m.invalid,
        csvNum(m.strict),
        csvNum(m.ciLow),
        csvNum(m.ciHigh),
        csvNum(m.lenient),
        csvNum(m.clearStrict),
        csvNum(m.ambigStrict),
        csvNum(m.ambigLenient),
        csvNum(m.macroF1, 3),
        m.missedCritical ?? "",
        m.criticalTotal ?? "",
        auto ? csvNum(auto.coverage) : "",
        auto ? auto.t.toFixed(2) : "",
        m.p50,
        m.p95,
        csvNum(m.usdPer1000, 4),
        csvNum(m.ece, 3),
        csvNum(m.auroc, 3),
      ].join(","),
    );
    for (const t of m.thresholds)
      thresholdCsv.push(`${m.model},${t.t.toFixed(2)},${csvNum(t.coverage)},${csvNum(t.accuracy)}`);
    for (const c of m.calibration)
      calibrationCsv.push(`${m.model},${c.lo},${c.hi},${c.count},${c.avgConf.toFixed(3)},${c.accuracy.toFixed(3)}`);
  }

  const n = Math.max(...all.map((m) => m.status.total || m.n));
  writeFileSync(p.file(`results/report-${split}.md`), report(p, split, all, loadRuns(p, split)));
  writeFileSync(
    p.file(`results/leaderboard-${split}.svg`),
    leaderboardSvg(all, {
      title: `${p.bench.name}: ${n.toLocaleString("en-US")} messages (split: ${split})`,
      subtitle: `Strict accuracy with 95 % confidence interval, median latency, cost, and the share handled automatically at ≥ ${target} % accuracy`,
      footer: `decision-bench · criteria ${p.criteriaHash} · ${today}`,
      target,
    }),
  );
  writeFileSync(p.file(`results/summary-${split}.csv`), summaryCsv.join("\n") + "\n");
  writeFileSync(p.file(`results/thresholds-${split}.csv`), thresholdCsv.join("\n") + "\n");
  writeFileSync(p.file(`results/calibration-${split}.csv`), calibrationCsv.join("\n") + "\n");

  const flags = all.filter((m) => m.status.state !== "ok").map((m) => `${m.model}: ${m.status.state}`);
  console.log(
    `${p.dir}/results/report-${split}.md + leaderboard-${split}.svg + 3 CSV${flags.length ? `  (${flags.join(", ")})` : ""}`,
  );
  return true;
}

let written = 0;
for (const slug of values.project ? [values.project] : listProjects().map((x) => x.slug)) {
  const p = loadProject(slug);
  for (const split of values.split ? [values.split] : listSplits(p)) {
    if (writeSplit(p, split)) written++;
    else console.warn(`${slug}: no results for split=${split}`);
  }
}
if (!written) console.log("No results yet. Run a benchmark first: npm run bench -- --model all --split dev");
