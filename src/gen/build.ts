import { readFileSync, writeFileSync } from "node:fs";
import { parseArgs } from "node:util";
import { readJsonl } from "./util.js";

type L = { id: string; message: string; expected: string; acceptable: string[]; ambiguous: boolean; note: string;
  genModel: string; judge: string; judgeModel: string; agreed: boolean };
type D = { id: string; kind: "disputed" | "audit"; action: "keep" | "relabel" | "drop"; label?: string };

const { values } = parseArgs({
  options: {
    in: { type: "string", default: "data/generated/labeled.jsonl" },
    review: { type: "string", default: "data/generated/review.jsonl" },
    out: { type: "string", default: "data/dataset_large.json" },
  },
});

const rows = readJsonl<L>(values.in!);
const byId = new Map(rows.map((r) => [r.id, r]));
const decisions = new Map(readJsonl<D>(values.review!).map((d) => [d.id, d]));

const norm = (s: string) => s.toLowerCase().replace(/[^a-z0-9 ]+/g, " ").replace(/\s+/g, " ").trim();
const tokens = (s: string) => new Set(s.split(" ").filter(Boolean));
const jaccard = (a: Set<string>, b: Set<string>) => {
  let inter = 0;
  for (const t of a) if (b.has(t)) inter++;
  return inter / (a.size + b.size - inter || 1);
};

// Never reuse messages from the original hand-written dataset
const original: { message: string }[] = JSON.parse(readFileSync("data/dataset.json", "utf8"));
const seen = new Set(original.map((o) => norm(o.message)));
const keptTokens = new Map<string, Set<string>[]>();

const stats = { raw: rows.length, droppedInReview: 0, unreviewedDisputed: 0, exactDuplicates: 0, nearDuplicates: 0, kept: 0 };
const final: unknown[] = [];

for (const r of rows) {
  const d = decisions.get(r.id);
  if (d?.action === "drop") { stats.droppedInReview++; continue; }
  if (!d && !r.agreed) { stats.unreviewedDisputed++; continue; }

  let expected = r.expected, acceptable = r.acceptable;
  if (d?.action === "relabel" && d.label) {
    expected = d.label;
    acceptable = r.ambiguous ? [...new Set([d.label, ...r.acceptable])] : [d.label];
  }

  const n = norm(r.message);
  if (seen.has(n)) { stats.exactDuplicates++; continue; }
  const toks = tokens(n);
  const bucket = keptTokens.get(expected) ?? [];
  if (bucket.some((t) => jaccard(t, toks) >= 0.85)) { stats.nearDuplicates++; continue; }
  seen.add(n);
  bucket.push(toks);
  keptTokens.set(expected, bucket);

  final.push({ id: r.id, message: r.message, expected, acceptable, ambiguous: r.ambiguous, split: "large",
    note: r.note, genModel: r.genModel, judgeModel: r.judgeModel });
}
stats.kept = final.length;

// Label quality from the random audit sample
const audits = [...decisions.values()].filter((d) => d.kind === "audit");
const changed = audits.filter((d) => d.action === "drop" || (d.action === "relabel" && d.label !== byId.get(d.id)?.expected)).length;
const agreement = rows.length ? rows.filter((r) => r.agreed).length / rows.length : 0;

const perLabel: Record<string, number> = {};
for (const f of final as { expected: string }[]) perLabel[f.expected] = (perLabel[f.expected] ?? 0) + 1;
const ambiguous = (final as { ambiguous: boolean }[]).filter((f) => f.ambiguous).length;

const summary = {
  ...stats,
  ambiguous,
  perLabel,
  judgeAgreement: +(100 * agreement).toFixed(1),
  auditSample: audits.length,
  auditCorrected: changed,
  auditCorrectedPct: audits.length ? +((100 * changed) / audits.length).toFixed(1) : null,
};

writeFileSync(values.out!, JSON.stringify(final, null, 2));
writeFileSync("data/generated/stats.json", JSON.stringify(summary, null, 2));
console.log(summary);
console.log(`→ ${values.out}`);