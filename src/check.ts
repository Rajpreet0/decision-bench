// npm run check: validates criteria, benchmark.json, datasets, models, API keys and existing results.
// Run it after every change to your setup. Exits with code 1 if something is broken.
import { existsSync } from "node:fs";
import { parseArgs } from "node:util";
import { loadModels } from "./config.js";
import { listProjects, loadDataset, loadProject, type Project } from "./project.js";
import { listSplits, loadResults, rerunCommand, THRESHOLDS } from "./runs.js";
import type { Row } from "./types.js";

const { values } = parseArgs({ options: { project: { type: "string" } } }); // default: every project

let errors = 0;
let warnings = 0;
const ok = (msg: string) => console.log(`  ✓ ${msg}`);
const warn = (msg: string) => {
  warnings++;
  console.log(`  ⚠ ${msg}`);
};
const fail = (msg: string) => {
  errors++;
  console.log(`  ✗ ${msg}`);
};
const list = (xs: string[], max = 5) =>
  xs.slice(0, max).join(", ") + (xs.length > max ? ` (+${xs.length - max} more)` : "");

function checkProject(p: Project) {
  const { bench, criteria, criteriaHash, labels } = p;
  console.log(`\n${bench.name} (projects/${p.slug})`);
  console.log(`\nCriteria (criteria.json, fingerprint ${criteriaHash})`);
  if (labels.length < 2) fail("needs at least two categories");
  else ok(`${labels.length} categories: ${labels.join(", ")}`);
  const undescribed = labels.filter((l) => !criteria.criteria[l]?.trim());
  if (undescribed.length) fail(`categories without a description: ${undescribed.join(", ")}`);
  if (!criteria.instructions?.trim()) fail("instructions are empty");

  console.log(`\nBenchmark (benchmark.json)`);
  ok(`"${bench.name}"`);
  if (bench.critical && !labels.includes(bench.critical.label))
    fail(`critical.label "${bench.critical.label}" is not a category`);
  else if (bench.critical) ok(`critical label: ${bench.critical.label} (“${bench.critical.title}”)`);
  const unknownWins = bench.generator.primaryWins.flat().filter((l) => l !== "*" && !labels.includes(l));
  if (unknownWins.length) fail(`generator.primaryWins uses unknown categories: ${unknownWins.join(", ")}`);

  console.log(`\nDatasets`);
  const allIds = new Map<string, string>();
  const splitCounts = new Map<string, number>();
  for (const file of bench.datasets) {
    if (!existsSync(p.file(file))) {
      fail(`${file} does not exist`);
      continue;
    }
    let rows: Row[];
    try {
      rows = loadDataset(p, file);
    } catch (e) {
      fail(`${file} is not valid JSON: ${(e as Error).message}`);
      continue;
    }
    const bad = (pred: (r: Row) => boolean) => rows.filter(pred).map((r) => r.id ?? "?");
    const problems: [string[], string][] = [
      [bad((r) => !r.id || !r.message?.trim()), "missing id or message"],
      [bad((r) => !labels.includes(r.expected)), "expected label is not a category"],
      [
        bad((r) => !Array.isArray(r.acceptable) || !r.acceptable.includes(r.expected)),
        "expected label missing from acceptable",
      ],
      [bad((r) => r.acceptable?.some((a) => !labels.includes(a))), "acceptable contains unknown categories"],
      [bad((r) => !r.split || !/^[a-z0-9_]+$/.test(r.split)), "split missing or not a-z, 0-9, _"],
    ];
    for (const r of rows) {
      if (allIds.has(r.id)) problems.push([[r.id], `id also used in ${allIds.get(r.id)}`]);
      allIds.set(r.id, file);
      splitCounts.set(r.split, (splitCounts.get(r.split) ?? 0) + 1);
    }
    for (const [ids, what] of problems) if (ids.length) fail(`${file}: ${ids.length} rows with ${what}: ${list(ids)}`);
    const mismatch = bad((r) => r.ambiguous !== r.acceptable?.length > 1);
    if (mismatch.length)
      warn(
        `${file}: ${mismatch.length} rows where "ambiguous" does not match the number of acceptable labels: ${list(mismatch)}`,
      );
    const missing = labels.filter((l) => !rows.some((r) => r.expected === l));
    if (missing.length) warn(`${file}: no messages for ${missing.join(", ")}`);
    const splits = [...new Set(rows.map((r) => r.split))].map(
      (s) => `${s} ${rows.filter((r) => r.split === s).length}`,
    );
    ok(`${file}: ${rows.length} messages (${splits.join(", ")}), ${rows.filter((r) => r.ambiguous).length} ambiguous`);
  }

  console.log(`\nResults (projects/${p.slug}/results/)`);
  const resultSplits = listSplits(p);
  if (bench.frozen) ok("frozen: saved runs cannot be deleted or run again");
  if (!resultSplits.length)
    console.log(
      `  none yet. Next: npm run bench -- --project ${p.slug} --model all --split ${[...splitCounts.keys()][0] ?? "dev"}`,
    );
  for (const split of resultSplits) {
    const runs = loadResults(p, split, THRESHOLDS);
    const fine = runs.filter((r) => r.status.state === "ok").map((r) => r.model);
    if (fine.length) ok(`${split}: ${fine.join(", ")}`);
    for (const r of runs.filter((x) => x.status.state !== "ok")) {
      const command = r.status.state === "unknown" ? null : rerunCommand(p, r.model, split, r.status.state === "stale");
      const fix = command ? ` → ${command}` : "";
      warn(`${split}: ${r.model} is ${r.status.state} (${r.status.reason})${fix}`);
    }
  }
}

const projects = values.project ? [values.project] : listProjects().map((x) => x.slug);
if (!projects.length) fail("no projects in projects/");
for (const slug of projects) checkProject(loadProject(slug));

const models = loadModels();
console.log(`\nModels (models.json)`);
const names = models.map((m) => m.name);
const dupes = names.filter((n, i) => names.indexOf(n) !== i);
if (dupes.length) fail(`duplicate model names: ${dupes.join(", ")}`);
for (const m of models) {
  if (!/^[A-Za-z0-9._-]+$/.test(m.name))
    fail(`"${m.name}": names may only use letters, digits, . _ - (used in file names)`);
  if (!["systemone", "chat"].includes(m.adapter)) fail(`"${m.name}": adapter must be "systemone" or "chat"`);
  if (!["ollama", "openrouter"].includes(m.baseUrl)) fail(`"${m.name}": baseUrl must be "ollama" or "openrouter"`);
}
if (!errors) ok(`${models.length} models: ${names.join(", ")}`);

if (models.some((m) => m.baseUrl === "openrouter")) {
  if (process.env.OPENROUTER_API_KEY) ok("OPENROUTER_API_KEY is set");
  else fail("OPENROUTER_API_KEY is missing: copy .env.example to .env and add your key");
}
if (models.some((m) => m.baseUrl === "ollama")) {
  const url = process.env.OLLAMA_URL ?? "http://localhost:11434";
  try {
    const res = await fetch(`${url}/api/tags`, { signal: AbortSignal.timeout(2000) });
    const tags = ((await res.json()) as { models?: { name: string }[] }).models?.map((t) => t.name) ?? [];
    ok(`Ollama is running at ${url}`);
    for (const m of models.filter((x) => x.baseUrl === "ollama")) {
      if (!tags.some((t) => t === m.model || t === `${m.model}:latest`))
        warn(`"${m.name}": model ${m.model} is not pulled in Ollama`);
    }
  } catch {
    warn(`Ollama is not reachable at ${url}: local models will fail until you start it`);
  }
}

console.log(
  `\n${errors ? `✗ ${errors} problem(s)` : "✓ Setup looks good"}${warnings ? `, ${warnings} warning(s)` : ""}\n`,
);
process.exitCode = errors ? 1 : 0;
