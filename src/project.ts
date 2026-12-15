// A project = one benchmark: projects/<slug>/ with benchmark.json, criteria.json, datasets, results
import { existsSync, readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { readJson, shortHash } from "./config.js";
import type { Benchmark, Criteria, Row } from "./types.js";

export const PROJECTS_DIR = "projects";
export const SLUG_RE = /^[a-z0-9][a-z0-9-]{0,47}$/;

export type Project = {
  slug: string;
  dir: string;
  bench: Benchmark;
  criteria: Criteria;
  labels: string[];
  criteriaHash: string; // fingerprint of criteria.json; stored with every run
  instructions: string; // instructions plus labeling rules, exactly as every model receives them
  file: (rel: string) => string;
};

export function listProjects() {
  if (!existsSync(PROJECTS_DIR)) return [];
  return readdirSync(PROJECTS_DIR, { withFileTypes: true })
    .filter((d) => d.isDirectory() && SLUG_RE.test(d.name) && existsSync(join(PROJECTS_DIR, d.name, "benchmark.json")))
    .map((d) => {
      const b = readJson<Benchmark>(join(PROJECTS_DIR, d.name, "benchmark.json"));
      return { slug: d.name, name: b.name, description: b.description };
    })
    .sort((a, b) => a.slug.localeCompare(b.slug));
}

// --project, then $PROJECT, then studio-flow, then the first project
export function defaultProjectSlug(): string {
  const all = listProjects().map((p) => p.slug);
  const wanted = process.env.PROJECT;
  if (wanted && all.includes(wanted)) return wanted;
  if (all.includes("studio-flow")) return "studio-flow";
  if (!all.length)
    throw new Error(`No projects in ${PROJECTS_DIR}/. Create one in the app (npm run ui → New benchmark).`);
  return all[0]!;
}

export function loadProject(slug = defaultProjectSlug()): Project {
  if (!SLUG_RE.test(slug)) throw new Error(`Invalid project name "${slug}"`);
  const dir = join(PROJECTS_DIR, slug);
  if (!existsSync(join(dir, "benchmark.json"))) {
    throw new Error(
      `Unknown project "${slug}". Available: ${
        listProjects()
          .map((p) => p.slug)
          .join(", ") || "none"
      }`,
    );
  }
  const file = (rel: string) => join(dir, rel);
  const bench = readJson<Benchmark>(file("benchmark.json"));
  // Git on Windows may check files out with CRLF; the fingerprint must be the same on every machine
  const raw = readFileSync(file("criteria.json"), "utf8").replace(/\r\n/g, "\n");
  const criteria = JSON.parse(raw) as Criteria;
  return {
    slug,
    dir,
    bench,
    criteria,
    file,
    labels: Object.keys(criteria.criteria),
    criteriaHash: shortHash(raw),
    instructions: criteria.instructions + "\nRules:\n" + criteria.labeling_rules.map((r) => `- ${r}`).join("\n"),
  };
}

export function loadDataset(p: Project, rel: string): Row[] {
  return readJson<Row[]>(p.file(rel));
}

// All rows of one split ("all" = every row) from the project's dataset files
export function loadSplit(p: Project, split: string): Row[] {
  return p.bench.datasets
    .filter((f) => existsSync(p.file(f)))
    .flatMap((f) => loadDataset(p, f))
    .filter((r) => split === "all" || r.split === split);
}

// Every split that exists in the project's datasets
export function datasetSplits(p: Project): string[] {
  return [...new Set(loadSplit(p, "all").map((r) => r.split))].sort();
}

// Fingerprint of the messages and labels of a split. If it changes, earlier results are stale.
export const datasetHash = (rows: Row[]) =>
  shortHash(JSON.stringify(rows.map((r) => [r.id, r.message, r.expected, r.acceptable])));
