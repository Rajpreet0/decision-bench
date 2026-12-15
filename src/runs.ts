// Reading result files and checking whether each run is complete and up to date
import { existsSync, readdirSync, readFileSync } from "node:fs";
import { loadModels } from "./config.js";
import { promptHash } from "./classify.js";
import { computeMetrics, type ModelMetrics, type Rec } from "./metrics.js";
import { datasetHash, loadSplit, type Project } from "./project.js";

const FILE_RE = /^(.+)-([a-z0-9_]+)\.jsonl$/; // <model>-<split>.jsonl

// Confidence thresholds 0.00, 0.01 … 1.00 for the "how much can be automated" analysis
export const THRESHOLDS = Array.from({ length: 101 }, (_, i) => i / 100);

// The command that brings a run up to date, or null if the project is frozen and the run has to stay as it is
export const rerunCommand = (p: Project, model: string, split: string, fresh: boolean) =>
  fresh && p.bench.frozen
    ? null
    : `npm run bench -- --project ${p.slug} --model ${model} --split ${split}${fresh ? " --fresh" : ""}`;

export type RunStatus = {
  state: "ok" | "stale" | "incomplete" | "unknown";
  reason: string | null;
  done: number;
  total: number;
  date: string | null;
  criteriaHash: string | null;
  promptHash: string | null;
};

export type RunResult = ModelMetrics & { status: RunStatus };

export function listSplits(p: Project): string[] {
  const dir = p.file("results");
  if (!existsSync(dir)) return [];
  const splits = new Set<string>();
  for (const f of readdirSync(dir)) {
    const m = f.match(FILE_RE);
    if (m) splits.add(m[2]!);
  }
  return [...splits].sort();
}

export function loadRuns(p: Project, split: string): Map<string, Rec[]> {
  const runs = new Map<string, Rec[]>();
  const dir = p.file("results");
  if (!existsSync(dir)) return runs;
  for (const f of readdirSync(dir).sort()) {
    const m = f.match(FILE_RE);
    if (!m || m[2] !== split) continue;
    const rows = readFileSync(`${dir}/${f}`, "utf8")
      .split("\n")
      .filter(Boolean)
      .map((l) => JSON.parse(l) as Rec);
    if (rows.length) runs.set(m[1]!, rows);
  }
  return runs;
}

export function runStatus(
  p: Project,
  model: string,
  split: string,
  done: number,
  total: number,
  currentDataset: string | null,
): RunStatus {
  const metaPath = p.file(`results/${model}-${split}.meta.json`);
  const meta = existsSync(metaPath) ? JSON.parse(readFileSync(metaPath, "utf8")) : null;
  const cfg = loadModels().find((m) => m.name === model);
  const base = {
    done,
    total,
    date: meta?.date ?? null,
    criteriaHash: meta?.criteriaHash ?? null,
    promptHash: meta?.promptHash ?? null,
  };
  const fmt = (n: number) => n.toLocaleString("en-US");

  if (meta?.criteriaHash && meta.criteriaHash !== p.criteriaHash) {
    return { ...base, state: "stale", reason: "criteria changed since this run" };
  }
  if (cfg && meta?.promptHash && meta.promptHash !== promptHash(p, cfg)) {
    return { ...base, state: "stale", reason: "prompt changed since this run" };
  }
  if (currentDataset && meta?.datasetHash && meta.datasetHash !== currentDataset) {
    return { ...base, state: "stale", reason: "dataset changed since this run" };
  }
  if (total && done < total) return { ...base, state: "incomplete", reason: `${fmt(done)} of ${fmt(total)} messages` };
  if (!meta?.criteriaHash || !meta?.promptHash || !cfg) {
    return { ...base, state: "unknown", reason: cfg ? "no fingerprint recorded" : "model not in models.json" };
  }
  return { ...base, state: "ok", reason: null };
}

// Metrics plus status for every model that has results for this split, best strict accuracy first
export function loadResults(p: Project, split: string, thresholds: number[]): RunResult[] {
  const rows = loadSplit(p, split);
  const total = rows.length;
  const current = total ? datasetHash(rows) : null;
  return [...loadRuns(p, split)]
    .map(([model, recs]) => ({
      ...computeMetrics(model, recs, p.labels, thresholds, p.bench.critical?.label ?? null),
      status: runStatus(p, model, split, recs.length, total, current),
    }))
    .sort((a, b) => b.strict - a.strict);
}
