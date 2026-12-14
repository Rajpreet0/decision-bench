// The dataset pipeline as functions, shared by the CLI scripts and the app:
// draft → generate → label → review → build
import { appendFileSync, existsSync, mkdirSync, writeFileSync } from "node:fs";
import { writeJson } from "../config.js";
import { loadDataset, PROJECTS_DIR, SLUG_RE, type Project } from "../project.js";
import type { Benchmark, Criteria } from "../types.js";
import { chatJSON, pick, pool, readJsonl, rng, shuffle, type Meter } from "./util.js";
import { CHANNELS, LENGTHS, NAMES, PERSONAS, QUIRKS } from "./styles.js";

export type GenRow = {
  id: string;
  jobId: string;
  message: string;
  expected: string;
  acceptable: string[];
  ambiguous: boolean;
  split: string;
  note: string;
  genModel: string;
};
export type LabeledRow = GenRow & { judge: string; judgeModel: string; agreed: boolean };
export type Decision = { id: string; kind: "disputed" | "audit"; action: "keep" | "relabel" | "drop"; label?: string };
type Progress = (e: Record<string, unknown>) => void;

export const genFiles = (p: Project) => ({
  raw: p.file("generated/raw.jsonl"),
  labeled: p.file("generated/labeled.jsonl"),
  review: p.file("generated/review.jsonl"),
  stats: p.file("generated/stats.json"),
});

// ---------------------------------------------------------------- generate

type Job = { jobId: string; kind: "clear" | "ambiguous"; primary: string; secondary?: string; n: number };

export function planJobs(p: Project, perLabel: number, ambiguousShare: number, batch: number): Job[] {
  const jobs: Job[] = [];
  for (const l of p.labels) {
    for (let done = 0, k = 0; done < perLabel; done += batch, k++) {
      jobs.push({ jobId: `c-${l}-${k}`, kind: "clear", primary: l, n: Math.min(batch, perLabel - done) });
    }
  }
  // Ambiguous pairs. Which need is the main one follows the labeling rules, encoded in benchmark.json as
  // generator.primaryWins: [winner, loser] pairs, "*" = wins against every other label.
  const wins = (a: string, b: string) =>
    p.bench.generator.primaryWins.some(([w, l]) => w === a && (l === "*" || l === b));
  const pairs: [string, string][] = [];
  for (const a of p.labels)
    for (const b of p.labels) {
      if (a === b) continue;
      const [pr, s] = wins(b, a) ? [b, a] : [a, b];
      if (!pairs.some(([x, y]) => x === pr && y === s)) pairs.push([pr, s]);
    }
  const ambTotal = Math.round(perLabel * p.labels.length * ambiguousShare);
  for (let done = 0, k = 0; done < ambTotal; done += batch, k++) {
    const [pr, s] = pairs[k % pairs.length]!;
    jobs.push({ jobId: `a-${k}`, kind: "ambiguous", primary: pr, secondary: s, n: Math.min(batch, ambTotal - done) });
  }
  return jobs;
}

export function generatorSystem(p: Project) {
  const gen = p.bench.generator;
  return `You create realistic test messages for a benchmark. ${gen.context} Write in ${gen.language}. Never mention category names. Every message must differ in wording and situation. Return JSON only: {"messages": ["...", "..."]}`;
}

export function generatorPrompt(p: Project, job: Job, r: () => number) {
  const gen = p.bench.generator;
  const rules = p.criteria.labeling_rules.map((x) => `- ${x}`).join("\n");
  const desc = (l: string) => `${l}: ${p.criteria.criteria[l]}`;
  const head =
    job.kind === "clear"
      ? `Write ${job.n} different customer messages. Every message must clearly belong to this category:\n${desc(job.primary)}\n\nIt must not fit any of these categories:\n${p.labels
          .filter((l) => l !== job.primary)
          .map(desc)
          .join("\n")}`
      : `Write ${job.n} different customer messages. Each message mixes two topics, the way real customers do:\n- Main need: ${desc(job.primary)}\n- Second need: ${desc(job.secondary!)}\n\nThe main need should take up most of the message; the second need is a side remark or follow-up question. Under the labeling rules below, the single correct label must be "${job.primary}", but "${job.secondary}" should be an understandable second guess. Do NOT use ordering words like "first", "then", "after that", "before anything else" or "priority".`;

  const SHORT = "2 to 5 words";
  const styles = Array.from({ length: job.n }, (_, i) => {
    // Ambiguous messages need room for two topics; very short messages get no extra context
    const length =
      job.kind === "ambiguous"
        ? pick(
            r,
            LENGTHS.filter((l) => l !== SHORT),
          )
        : pick(r, LENGTHS);
    const quirk =
      length === SHORT
        ? pick(
            r,
            QUIRKS.filter((q) => q !== "mentions a short personal reason or context"),
          )
        : pick(r, QUIRKS);
    return `${i + 1}. Persona: ${pick(r, PERSONAS)}. Channel: ${pick(r, CHANNELS)}. Length: ${length}. Style: ${quirk}. Name for a sign-off, if any: ${pick(r, NAMES)}.`;
  }).join("\n");
  // Domain details from benchmark.json, a different random selection per job
  const details = gen.details
    .map((d) => `${d.name}: ${d.count === 1 ? pick(r, d.values) : shuffle(r, d.values).slice(0, d.count).join(", ")}.`)
    .join(" ");
  return `${head}\n\nLabeling rules of the dataset:\n${rules}\n\nUse one style per message, in this order:\n${styles}\n\n${gen.detailsHeading} you may use: ${details}`;
}

export async function generateMessages(
  p: Project,
  o: {
    model: string;
    perLabel: number;
    ambiguous: number;
    batch: number;
    concurrency: number;
    seed: number;
    split: string;
    out?: string;
    meter?: Meter;
    signal?: AbortSignal;
    onProgress?: Progress;
  },
) {
  const out = o.out ?? genFiles(p).raw;
  mkdirSync(p.file("generated"), { recursive: true });
  const jobs = planJobs(p, o.perLabel, o.ambiguous, o.batch);
  const doneJobs = new Set(readJsonl<{ jobId: string }>(out).map((x) => x.jobId));
  const todo = jobs.filter((j) => !doneJobs.has(j.jobId));
  const target = todo.reduce((a, j) => a + j.n, 0);
  const system = generatorSystem(p);
  let count = 0;
  o.onProgress?.({ type: "plan", jobs: jobs.length, todo: todo.length, messages: target });

  await pool(todo, o.concurrency, async (job) => {
    if (o.signal?.aborted) return;
    const r = rng(o.seed * 1000 + jobs.indexOf(job)); // same job → same styles, independent of order
    try {
      const res = await chatJSON(o.model, system, generatorPrompt(p, job, r), 1.0, 8000, {
        ...(o.meter ? { meter: o.meter } : {}),
        ...(o.signal ? { signal: o.signal } : {}),
      });
      const msgs: string[] = (res.messages ?? [])
        .filter((m: unknown) => typeof m === "string" && m.trim().length > 0)
        .slice(0, job.n);
      const rows: GenRow[] = msgs.map((m, i) => ({
        id: `g-${job.jobId}-${i}`,
        jobId: job.jobId,
        message: m.trim(),
        expected: job.primary,
        acceptable: job.kind === "clear" ? [job.primary] : [job.primary, job.secondary!],
        ambiguous: job.kind === "ambiguous",
        split: o.split,
        note: job.kind === "ambiguous" ? `Generated: ${job.primary} + ${job.secondary}` : "Generated",
        genModel: o.model,
      }));
      if (rows.length) appendFileSync(out, rows.map((x) => JSON.stringify(x)).join("\n") + "\n");
      count += rows.length;
      o.onProgress?.({
        type: "generated",
        job: job.jobId,
        added: rows.length,
        count,
        target,
        samples: rows.slice(0, 2).map((x) => ({ message: x.message, label: x.expected })),
      });
    } catch (e) {
      o.onProgress?.({
        type: "warning",
        message: `${job.jobId} failed, run again to retry: ${(e as Error).message.slice(0, 160)}`,
      });
    }
  });
  return { count, target };
}

// ---------------------------------------------------------------- label

export function judgeSystem(p: Project) {
  return `${p.instructions}

Categories:
${p.labels.map((l) => `- ${l}: ${p.criteria.criteria[l]}`).join("\n")}

You receive a list of messages. Label each one independently. Return JSON only: {"labels": {"<id>": "<category>"}} with exactly one category per id, chosen from: ${p.labels.join(", ")}`;
}

export async function labelMessages(
  p: Project,
  o: {
    model: string;
    batch: number;
    concurrency: number;
    in?: string;
    out?: string;
    meter?: Meter;
    signal?: AbortSignal;
    onProgress?: Progress;
  },
) {
  const files = genFiles(p);
  const input = o.in ?? files.raw;
  const out = o.out ?? files.labeled;
  const raw = readJsonl<GenRow>(input);
  const done = new Set(readJsonl<{ id: string }>(out).map((x) => x.id));
  const todo = raw.filter((r) => !done.has(r.id));
  const batches: GenRow[][] = [];
  for (let i = 0; i < todo.length; i += o.batch) batches.push(todo.slice(i, i + o.batch));
  const system = judgeSystem(p);
  let n = 0;
  let agreed = 0;
  o.onProgress?.({ type: "label-plan", messages: todo.length, batches: batches.length });

  await pool(batches, o.concurrency, async (b) => {
    if (o.signal?.aborted) return;
    try {
      const res = await chatJSON(
        o.model,
        system,
        JSON.stringify({ messages: b.map((r) => ({ id: r.id, message: r.message })) }),
        0,
        8000,
        { ...(o.meter ? { meter: o.meter } : {}), ...(o.signal ? { signal: o.signal } : {}) },
      );
      const rows: LabeledRow[] = b.map((r) => {
        const j: unknown = res.labels?.[r.id];
        const judge = typeof j === "string" && p.labels.includes(j) ? j : "invalid";
        const ok = r.acceptable.includes(judge);
        n++;
        if (ok) agreed++;
        return { ...r, judge, judgeModel: o.model, agreed: ok };
      });
      appendFileSync(out, rows.map((x) => JSON.stringify(x)).join("\n") + "\n");
      o.onProgress?.({ type: "labeled", count: n, target: todo.length, agreement: n ? agreed / n : 1 });
    } catch (e) {
      o.onProgress?.({
        type: "warning",
        message: `a batch failed, run again to retry: ${(e as Error).message.slice(0, 160)}`,
      });
    }
  });
  return { count: n, agreed };
}

// ---------------------------------------------------------------- review

// Every disagreement between generator and judge, plus a random audit sample of agreed labels
export function reviewQueue(p: Project, sample = 0, seed = 7) {
  const files = genFiles(p);
  const rows = readJsonl<LabeledRow>(files.labeled);
  const decided = new Set(readJsonl<Decision>(files.review).map((d) => d.id));
  const disputed = rows.filter((r) => !r.agreed);
  const audit = shuffle(
    rng(seed),
    rows.filter((r) => r.agreed),
  ).slice(0, sample);
  const all = [
    ...disputed.map((r) => ({ ...r, kind: "disputed" as const })),
    ...audit.map((r) => ({ ...r, kind: "audit" as const })),
  ];
  return {
    total: all.length,
    disputed: disputed.length,
    labeled: rows.length,
    items: all.filter((q) => !decided.has(q.id)),
  };
}

export function saveDecision(p: Project, d: Decision) {
  appendFileSync(genFiles(p).review, JSON.stringify(d) + "\n");
}

// ---------------------------------------------------------------- build

export function buildDataset(p: Project, o: { in?: string; review?: string; out: string; split: string }) {
  const files = genFiles(p);
  const rows = readJsonl<LabeledRow>(o.in ?? files.labeled);
  const byId = new Map(rows.map((r) => [r.id, r]));
  const decisions = new Map(readJsonl<Decision>(o.review ?? files.review).map((d) => [d.id, d]));

  const norm = (s: string) =>
    s
      .toLowerCase()
      .replace(/[^a-z0-9 ]+/g, " ")
      .replace(/\s+/g, " ")
      .trim();
  const tokens = (s: string) => new Set(s.split(" ").filter(Boolean));
  const jaccard = (a: Set<string>, b: Set<string>) => {
    let inter = 0;
    for (const t of a) if (b.has(t)) inter++;
    return inter / (a.size + b.size - inter || 1);
  };

  // Never reuse messages from the project's other datasets (e.g. a hand-written one)
  const others = p.bench.datasets.filter((f) => f !== o.out && existsSync(p.file(f))).flatMap((f) => loadDataset(p, f));
  const seen = new Set(others.map((x) => norm(x.message)));
  const keptTokens = new Map<string, Set<string>[]>();

  const stats = {
    raw: rows.length,
    droppedInReview: 0,
    unreviewedDisputed: 0,
    exactDuplicates: 0,
    nearDuplicates: 0,
    kept: 0,
  };
  const final: Record<string, unknown>[] = [];

  for (const r of rows) {
    const d = decisions.get(r.id);
    if (d?.action === "drop") {
      stats.droppedInReview++;
      continue;
    }
    if (!d && !r.agreed) {
      stats.unreviewedDisputed++;
      continue;
    }

    let expected = r.expected;
    let acceptable = r.acceptable;
    if (d?.action === "relabel" && d.label) {
      expected = d.label;
      acceptable = r.ambiguous ? [...new Set([d.label, ...r.acceptable])] : [d.label];
    }

    const n = norm(r.message);
    if (seen.has(n)) {
      stats.exactDuplicates++;
      continue;
    }
    const toks = tokens(n);
    const bucket = keptTokens.get(expected) ?? [];
    if (bucket.some((t) => jaccard(t, toks) >= 0.85)) {
      stats.nearDuplicates++;
      continue;
    }
    seen.add(n);
    bucket.push(toks);
    keptTokens.set(expected, bucket);

    final.push({
      id: r.id,
      message: r.message,
      expected,
      acceptable,
      ambiguous: r.ambiguous,
      split: o.split,
      note: r.note,
      genModel: r.genModel,
      judgeModel: r.judgeModel,
    });
  }
  stats.kept = final.length;

  // Label quality from the random audit sample
  const audits = [...decisions.values()].filter((d) => d.kind === "audit");
  const changed = audits.filter(
    (d) => d.action === "drop" || (d.action === "relabel" && d.label !== byId.get(d.id)?.expected),
  ).length;
  const agreement = rows.length ? rows.filter((r) => r.agreed).length / rows.length : 0;
  const perLabel: Record<string, number> = {};
  for (const f of final as { expected: string }[]) perLabel[f.expected] = (perLabel[f.expected] ?? 0) + 1;

  const summary = {
    ...stats,
    ambiguous: (final as { ambiguous: boolean }[]).filter((f) => f.ambiguous).length,
    perLabel,
    judgeAgreement: +(100 * agreement).toFixed(1),
    auditSample: audits.length,
    auditCorrected: changed,
    auditCorrectedPct: audits.length ? +((100 * changed) / audits.length).toFixed(1) : null,
  };

  mkdirSync(p.file("data"), { recursive: true });
  writeFileSync(p.file(o.out), JSON.stringify(final, null, 2));
  writeFileSync(files.stats, JSON.stringify(summary, null, 2));

  // Make sure the benchmark finds the new dataset
  if (!p.bench.datasets.includes(o.out)) {
    p.bench.datasets.push(o.out);
    writeJson(p.file("benchmark.json"), p.bench);
  }
  return summary;
}

// ---------------------------------------------------------------- draft a new project

export type Draft = {
  name: string;
  description: string;
  question: string;
  instructions: string;
  categories: { label: string; description: string }[];
  labeling_rules: string[];
  critical: Benchmark["critical"];
  examples: string[];
  generator: Benchmark["generator"];
};

const DRAFT_SYSTEM = `You design classification benchmarks for language models. The user describes a real use case where incoming messages must be routed to exactly one category. Design the benchmark so a careful human would label every message the same way.

Return JSON only, with this shape:
{
  "name": "2 to 4 word name of the use case, like a product name",
  "description": "One sentence: what is classified, for whom.",
  "question": "snake_case name of the decision, e.g. intent",
  "instructions": "One or two sentences that tell a model what it classifies and to pick the single category that best matches what the sender needs.",
  "categories": [{"label": "snake_case", "description": "When to use it. Concrete, with the boundary to similar categories."}],
  "labeling_rules": ["Rules that decide overlaps, e.g. which need wins when a message contains two."],
  "critical": {"label": "the category whose misses are the most costly", "title": "Missed <plural noun>", "description": "One sentence: why a miss here hurts."},
  "primaryWins": [["winning_label", "losing_label or *"]],
  "examples": ["realistic messages"],
  "context": "One sentence: who writes to whom, e.g. Customers write to an online shoe shop called \\"Stride\\".",
  "detailsHeading": "<Domain> details",
  "details": [{"name": "Products", "count": 3, "values": ["concrete", "values"]}]
}

Requirements:
- 4 to 8 categories. Exactly one of them is a catch-all that sends the message to a human (complaints, problems, anything the others do not cover).
- Category descriptions are specific and mutually exclusive; mention edge cases.
- 3 to 5 labeling rules. The first rule makes the human/escalation category win whenever there is a problem, complaint or risk.
- primaryWins mirrors the rules: ["<escalation label>", "*"] plus pairs for other overlaps.
- 8 examples in the user's language: short and long, typos and slang, at least 3 that mix two needs.
- 2 to 4 detail groups with 8 to 16 invented but plausible values each (products, plans, places, names of staff …); count is how many to show per batch (1 to 4).`;

export async function draftProject(
  description: string,
  o: { model: string; language: string; meter?: Meter },
): Promise<Draft> {
  const user = `Use case: ${description.trim()}\nLanguage of the messages: ${o.language}`;
  const d = await chatJSON(o.model, DRAFT_SYSTEM, user, 0.4, 6000, o.meter ? { meter: o.meter } : {});
  return normalizeDraft(d, o.language);
}

const snake = (s: unknown) =>
  String(s ?? "")
    .toLowerCase()
    .normalize("NFKD")
    .replace(/[^a-z0-9]+/g, "_")
    .replace(/^_+|_+$/g, "")
    .slice(0, 40);

// Cleans up whatever the model returned (or the user edited) into a valid draft
export function normalizeDraft(d: any, language: string): Draft {
  const categories: Draft["categories"] = [];
  for (const c of Array.isArray(d?.categories) ? d.categories : []) {
    const label = snake(c?.label);
    if (label && !categories.some((x) => x.label === label) && String(c?.description ?? "").trim()) {
      categories.push({ label, description: String(c.description).trim() });
    }
  }
  if (categories.length < 2) throw new Error("The draft needs at least two categories");
  const labels = categories.map((c) => c.label);
  const critLabel = snake(d?.critical?.label);
  const details = (Array.isArray(d?.details) ? d.details : (d?.generator?.details ?? []))
    .map((g: any) => {
      const values = (Array.isArray(g?.values) ? g.values : [])
        .map((v: unknown) => String(v).trim())
        .filter(Boolean)
        .slice(0, 24);
      return {
        name: String(g?.name ?? "").trim() || "Details",
        count: Math.max(1, Math.min(values.length, Number(g?.count) || 2)),
        values,
      };
    })
    .filter((g: { values: string[] }) => g.values.length > 0);
  const wins: [string, string][] = (Array.isArray(d?.primaryWins) ? d.primaryWins : (d?.generator?.primaryWins ?? []))
    .map((w: unknown[]) => [snake(w?.[0]), w?.[1] === "*" ? "*" : snake(w?.[1])] as [string, string])
    .filter(([a, b]: [string, string]) => labels.includes(a) && (b === "*" || labels.includes(b)) && a !== b);
  const text = (v: unknown, fallback: string) => String(v ?? "").trim() || fallback;

  return {
    name: text(d?.name, "My benchmark").slice(0, 60),
    description: text(d?.description, ""),
    question: snake(d?.question) || "category",
    instructions: text(
      d?.instructions,
      "Classify this message. Pick the single category that best matches what the sender needs.",
    ),
    categories,
    labeling_rules: (Array.isArray(d?.labeling_rules) ? d.labeling_rules : [])
      .map((r: unknown) => String(r).trim())
      .filter(Boolean),
    critical: labels.includes(critLabel)
      ? {
          label: critLabel,
          title: text(d?.critical?.title, `Missed ${critLabel.replaceAll("_", " ")}`),
          description: text(d?.critical?.description, ""),
        }
      : null,
    examples: (Array.isArray(d?.examples) ? d.examples : [])
      .map((e: unknown) => String(e).trim())
      .filter(Boolean)
      .slice(0, 12),
    generator: {
      context: text(d?.context ?? d?.generator?.context, "Customers write to a company."),
      language: text(d?.generator?.language, language),
      detailsHeading: text(d?.detailsHeading ?? d?.generator?.detailsHeading, "Details"),
      primaryWins: wins,
      details,
    },
  };
}

export function slugify(name: string) {
  const base = snake(name).replaceAll("_", "-").slice(0, 40) || "benchmark";
  let slug = base;
  let i = 2;
  while (existsSync(`${PROJECTS_DIR}/${slug}`)) slug = `${base}-${i++}`;
  if (!SLUG_RE.test(slug)) throw new Error(`Cannot make a folder name from "${name}"`);
  return slug;
}

// Writes projects/<slug>/benchmark.json + criteria.json from a (possibly edited) draft
export function createProject(draft: Draft): string {
  const slug = slugify(draft.name);
  const dir = `${PROJECTS_DIR}/${slug}`;
  mkdirSync(`${dir}/data`, { recursive: true });
  const criteria: Criteria = {
    question: draft.question,
    type: "choice",
    instructions: draft.instructions,
    criteria: Object.fromEntries(draft.categories.map((c) => [c.label, c.description])),
    labeling_rules: draft.labeling_rules,
  };
  const bench: Benchmark = {
    name: draft.name,
    description: draft.description,
    datasets: [],
    critical: draft.critical,
    examples: draft.examples,
    generator: draft.generator,
  };
  writeJson(`${dir}/criteria.json`, criteria);
  writeJson(`${dir}/benchmark.json`, bench);
  return slug;
}
