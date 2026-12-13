import { appendFileSync } from "node:fs";
import readline from "node:readline/promises";
import { stdin as input, stdout as output } from "node:process";
import { parseArgs } from "node:util";
import { criteria } from "../config.js";
import { readJsonl, rng, shuffle } from "./util.js";

type L = { id: string; message: string; expected: string; acceptable: string[]; ambiguous: boolean; judge: string; agreed: boolean };
type D = { id: string; kind: "disputed" | "audit"; action: "keep" | "relabel" | "drop"; label?: string };

const { values } = parseArgs({
  options: {
    sample: { type: "string", default: "100" },   // random agreed items to audit (measures label quality)
    seed: { type: "string", default: "7" },
    in: { type: "string", default: "data/generated/labeled.jsonl" },
    out: { type: "string", default: "data/generated/review.jsonl" },
  },
});

const labels = Object.keys(criteria.criteria);
const rows = readJsonl<L>(values.in!);
const decided = new Set(readJsonl<D>(values.out!).map((d) => d.id));
const disputed = rows.filter((r) => !r.agreed);
const audit = shuffle(rng(Number(values.seed)), rows.filter((r) => r.agreed)).slice(0, Number(values.sample));
const queue = [
  ...disputed.map((r) => ({ r, kind: "disputed" as const })),
  ...audit.map((r) => ({ r, kind: "audit" as const })),
].filter((q) => !decided.has(q.r.id));

console.log(`${queue.length} items left (${disputed.length} disputed, ${audit.length} audit sample). Every answer is saved immediately.`);
const rl = readline.createInterface({ input, output });

for (const [k, { r, kind }] of queue.entries()) {
  console.log(`\n[${k + 1}/${queue.length}] ${kind.toUpperCase()}  ${r.id}`);
  console.log(`  "${r.message}"`);
  const also = r.acceptable.filter((a) => a !== r.expected);
  console.log(`  dataset: ${r.expected}${also.length ? ` (also ok: ${also.join(", ")})` : ""}   judge: ${r.judge}`);
  console.log("  " + labels.map((l, i) => `${i + 1}=${l}`).join("  "));
  const ans = (await rl.question("  [a] keep dataset  [j] use judge  [1-6] set label  [d] drop  [q] quit > ")).trim().toLowerCase();

  if (ans === "q") break;
  let d: D | null = null;
  if (ans === "a") d = { id: r.id, kind, action: "keep" };
  else if (ans === "j" && labels.includes(r.judge)) d = { id: r.id, kind, action: "relabel", label: r.judge };
  else if (ans === "d") d = { id: r.id, kind, action: "drop" };
  else if (/^\d$/.test(ans) && Number(ans) >= 1 && Number(ans) <= labels.length) d = { id: r.id, kind, action: "relabel", label: labels[Number(ans) - 1] };

  if (!d) { console.log("  (not recognized, skipped for now)"); continue; }
  appendFileSync(values.out!, JSON.stringify(d) + "\n");
}
rl.close();