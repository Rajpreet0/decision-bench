import { appendFileSync, existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { createHash } from "node:crypto";
import { parseArgs } from "node:util";
import { models } from "./config.js";
import { classify } from "./classify.js";
import { HttpError, type Prediction } from "./types.js";

type Row = {
  id: string; message: string; expected: string; acceptable: string[];
  ambiguous: boolean; split: string; note: string;
};

const { values } = parseArgs({
  options: {
    model: { type: "string" },
    split: { type: "string", default: "dev" },   // dev | test | demo | all
    data: { type: "string", default: "data/dataset.json" },
  },
});

const m = models.find((x) => x.name === values.model);
if (!m) throw new Error(`Unbekanntes Modell "${values.model}". Verfügbar: ${models.map((x) => x.name).join(", ")}`);

const rows: Row[] = JSON.parse(readFileSync(values.data!, "utf8")).filter(
  (r: Row) => values.split === "all" || r.split === values.split
);

mkdirSync("results", { recursive: true });
const out = `results/${m.name}-${values.split}.jsonl`;

// Metadaten: wann, womit, mit welcher Version der Kategorien
const criteriaHash = createHash("sha256").update(readFileSync("data/criteria.json")).digest("hex").slice(0, 12);
writeFileSync(
  `results/${m.name}-${values.split}.meta.json`,
  JSON.stringify({ model: m, split: values.split, criteriaHash, date: new Date().toISOString(), node: process.version }, null, 2)
);

// Fortsetzen: bereits erledigte IDs überspringen
const done = new Set<string>();
if (existsSync(out)) {
  for (const line of readFileSync(out, "utf8").split("\n")) if (line.trim()) done.add(JSON.parse(line).id);
}

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

async function withRetry(fn: () => Promise<Prediction>) {
  for (let attempt = 1; ; attempt++) {
    try {
      return { p: await fn(), attempts: attempt };
    } catch (e) {
      const retryable =
        (e instanceof HttpError && (e.status === 429 || e.status >= 500)) || e instanceof TypeError; // TypeError = Netzwerkfehler
      if (!retryable || attempt === 4) throw e;
      await sleep(1000 * 2 ** (attempt - 1)); // 1 s, 2 s, 4 s
    }
  }
}

// Warm-up: lädt das Modell, wird nicht gemessen
try {
  await classify(m, "Hello, what time do you open on Sundays?");
} catch (e) {
  console.error(`Warm-up fehlgeschlagen: ${(e as Error).message}`);
  process.exit(1);
}

console.log(`${m.name} | split=${values.split} | ${rows.length} Nachrichten | ${done.size} schon erledigt | criteria ${criteriaHash}`);

let i = 0, strict = 0, total = 0;
for (const r of rows) {
  i++;
  if (done.has(r.id)) continue;

  let record: Record<string, unknown>;
  try {
    const { p, attempts } = await withRetry(() => classify(m, r.message));
    record = {
      id: r.id, model: m.name, predicted: p.predicted, expected: r.expected, acceptable: r.acceptable,
      ambiguous: r.ambiguous, correctStrict: p.predicted === r.expected,
      correctLenient: r.acceptable.includes(p.predicted),
      probabilities: p.probabilities ?? null, confidence: p.confidence ?? null,
      latencyMs: Math.round(p.latencyMs), inputTokens: p.inputTokens ?? null,
      outputTokens: p.outputTokens ?? null, costUsd: p.costUsd, attempts, error: null,
    };
  } catch (e) {
    record = { id: r.id, model: m.name, predicted: null, expected: r.expected, acceptable: r.acceptable,
      ambiguous: r.ambiguous, correctStrict: false, correctLenient: false, error: (e as Error).message };
  }

  appendFileSync(out, JSON.stringify(record) + "\n");
  total++;
  if (record.correctStrict) strict++;
  const mark = record.error ? "ERR" : record.correctStrict ? " ✓ " : " ✗ ";
  console.log(`[${String(i).padStart(3)}/${rows.length}] ${mark} ${r.id.padEnd(6)} ${String(record.predicted).padEnd(20)} (erwartet: ${r.expected})`);
}

if (total) console.log(`\nFertig: ${strict}/${total} streng korrekt (${((100 * strict) / total).toFixed(1)} %) → ${out}`);