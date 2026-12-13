import { appendFileSync, mkdirSync } from "node:fs";
import { parseArgs } from "node:util";
import { criteria } from "../config.js";
import { chatJSON, pick, pool, readJsonl, rng, shuffle, totalCost } from "./util.js";
import { CHANNELS, DETAILS, LENGTHS, PERSONAS, QUIRKS, NAMES } from "./styles.js";

const { values } = parseArgs({
  options: {
    model: { type: "string" },                        // generator model (must NOT be in the benchmark)
    "per-label": { type: "string", default: "20" },   // clear messages per category
    ambiguous: { type: "string", default: "0.2" },    // extra ambiguous messages, as a share of all clear ones
    batch: { type: "string", default: "10" },         // messages per API call
    concurrency: { type: "string", default: "4" },
    seed: { type: "string", default: "42" },
    out: { type: "string", default: "data/generated/raw.jsonl" },
  },
});
if (!values.model) throw new Error("Pass a generator model, e.g. --model <provider/model-id>");

const labels = Object.keys(criteria.criteria);
const ESC = "escalate_to_human", DISC = "discount_code", MEM = "membership_question";
const perLabel = Number(values["per-label"]);
const batch = Number(values.batch);
const seed = Number(values.seed);

type Job = { jobId: string; kind: "clear" | "ambiguous"; primary: string; secondary?: string; n: number };
const jobs: Job[] = [];

for (const l of labels) {
  for (let done = 0, k = 0; done < perLabel; done += batch, k++) {
    jobs.push({ jobId: `c-${l}-${k}`, kind: "clear", primary: l, n: Math.min(batch, perLabel - done) });
  }
}

// Ambiguous pairs; the main label follows the labeling rules (escalation wins, discount beats membership)
const pairs: [string, string][] = [];
for (const a of labels) for (const b of labels) {
  if (a === b) continue;
  let p = a, s = b;
  if (s === ESC) [p, s] = [s, p];
  else if (p === MEM && s === DISC) [p, s] = [s, p];
  if (!pairs.some(([x, y]) => x === p && y === s)) pairs.push([p, s]);
}
const ambTotal = Math.round(perLabel * labels.length * Number(values.ambiguous));
for (let done = 0, k = 0; done < ambTotal; done += batch, k++) {
  const [p, s] = pairs[k % pairs.length];
  jobs.push({ jobId: `a-${k}`, kind: "ambiguous", primary: p, secondary: s, n: Math.min(batch, ambTotal - done) });
}

mkdirSync("data/generated", { recursive: true });
const doneJobs = new Set(readJsonl<{ jobId: string }>(values.out!).map((x) => x.jobId));

const rules = criteria.labeling_rules.map((x) => `- ${x}`).join("\n");
const desc = (l: string) => `${l}: ${criteria.criteria[l]}`;
const SYSTEM = `You create realistic test messages for a benchmark. Customers write to a yoga studio called "Studio Flow". Write in English (imperfect English is fine when the persona calls for it). Never mention category names. Every message must differ in wording and situation. Return JSON only: {"messages": ["...", "..."]}`;

function prompt(job: Job, r: () => number) {
  const head =
    job.kind === "clear"
      ? `Write ${job.n} different customer messages. Every message must clearly belong to this category:\n${desc(job.primary)}\n\nIt must not fit any of these categories:\n${labels.filter((l) => l !== job.primary).map(desc).join("\n")}`
      : `Write ${job.n} different customer messages. Each message mixes two topics, the way real customers do:\n- Main need: ${desc(job.primary)}\n- Second need: ${desc(job.secondary!)}\n\nThe main need should take up most of the message; the second need is a side remark or follow-up question. Under the labeling rules below, the single correct label must be "${job.primary}", but "${job.secondary}" should be an understandable second guess. Do NOT use ordering words like "first", "then", "after that", "before anything else" or "priority".`;

  const SHORT = "2 to 5 words";
  const styles = Array.from({ length: job.n }, (_, i) => {
    // Ambiguous messages need room for two topics; very short messages get no extra context
    const length = job.kind === "ambiguous" ? pick(r, LENGTHS.filter((l) => l !== SHORT)) : pick(r, LENGTHS);
    const quirk = length === SHORT ? pick(r, QUIRKS.filter((q) => q !== "mentions a short personal reason or context")) : pick(r, QUIRKS);
    return `${i + 1}. Persona: ${pick(r, PERSONAS)}. Channel: ${pick(r, CHANNELS)}. Length: ${length}. Style: ${quirk}. Name for a sign-off, if any: ${pick(r, NAMES)}.`;
  }).join("\n");
  const details =
    `Classes: ${shuffle(r, DETAILS.classes).slice(0, 4).join(", ")}. Teachers: ${shuffle(r, DETAILS.teachers).slice(0, 2).join(", ")}. ` +
    `Plans: ${shuffle(r, DETAILS.plans).slice(0, 2).join(", ")}. Events: ${pick(r, DETAILS.events)}.`;
  return `${head}\n\nLabeling rules of the dataset:\n${rules}\n\nUse one style per message, in this order:\n${styles}\n\nStudio details you may use: ${details}`;
}

let count = 0;
const todo = jobs.filter((j) => !doneJobs.has(j.jobId));
console.log(`${jobs.length} jobs total, ${todo.length} to do (≈ ${todo.reduce((a, j) => a + j.n, 0)} messages)`);

await pool(todo, Number(values.concurrency), async (job) => {
  const r = rng(seed * 1000 + jobs.indexOf(job)); // same job → same styles, independent of order
  try {
    const out = await chatJSON(values.model!, SYSTEM, prompt(job, r), 1.0);
    const msgs: string[] = (out.messages ?? [])
      .filter((m: unknown) => typeof m === "string" && m.trim().length > 0)
      .slice(0, job.n);
    const rows = msgs.map((m, i) => ({
      id: `g-${job.jobId}-${i}`,
      jobId: job.jobId,
      message: m.trim(),
      expected: job.primary,
      acceptable: job.kind === "clear" ? [job.primary] : [job.primary, job.secondary],
      ambiguous: job.kind === "ambiguous",
      split: "large",
      note: job.kind === "ambiguous" ? `Generated: ${job.primary} + ${job.secondary}` : "Generated",
      genModel: values.model,
    }));
    if (rows.length) appendFileSync(values.out!, rows.map((x) => JSON.stringify(x)).join("\n") + "\n");
    count += rows.length;
    console.log(`${job.jobId.padEnd(32)} +${rows.length}  (total ${count}, $${totalCost.toFixed(3)})`);
  } catch (e) {
    console.error(`${job.jobId} FAILED, run again later to retry: ${(e as Error).message.slice(0, 120)}`);
  }
});

console.log(`\nDone: ${count} new messages, cost of this run: $${totalCost.toFixed(3)} → ${values.out}`);