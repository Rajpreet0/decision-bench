import { appendFileSync } from "node:fs";
import { parseArgs } from "node:util";
import { criteria, instructions } from "../config.js";
import { chatJSON, pool, readJsonl, totalCost } from "./util.js";

type Row = { id: string; message: string; expected: string; acceptable: string[]; ambiguous: boolean; [k: string]: unknown };

const { values } = parseArgs({
  options: {
    model: { type: "string" },                      // judge model (must NOT be in the benchmark, not the generator)
    batch: { type: "string", default: "20" },
    concurrency: { type: "string", default: "4" },
    in: { type: "string", default: "data/generated/raw.jsonl" },
    out: { type: "string", default: "data/generated/labeled.jsonl" },
  },
});
if (!values.model) throw new Error("Pass a judge model, e.g. --model <provider/model-id>");

const labels = Object.keys(criteria.criteria);
const raw = readJsonl<Row>(values.in!);
const done = new Set(readJsonl<{ id: string }>(values.out!).map((x) => x.id));
const todo = raw.filter((r) => !done.has(r.id));

const batches: Row[][] = [];
for (let i = 0; i < todo.length; i += Number(values.batch)) batches.push(todo.slice(i, i + Number(values.batch)));

const SYSTEM = `${instructions}

Categories:
${labels.map((l) => `- ${l}: ${criteria.criteria[l]}`).join("\n")}

You receive a list of messages. Label each one independently. Return JSON only: {"labels": {"<id>": "<category>"}} with exactly one category per id, chosen from: ${labels.join(", ")}`;

let n = 0, agreed = 0;
console.log(`${todo.length} messages to label in ${batches.length} batches`);

await pool(batches, Number(values.concurrency), async (b) => {
  try {
    const out = await chatJSON(values.model!, SYSTEM, JSON.stringify({ messages: b.map((r) => ({ id: r.id, message: r.message })) }), 0);
    const rows = b.map((r) => {
      const j = out.labels?.[r.id];
      const judge = labels.includes(j) ? j : "invalid";
      const ok = r.acceptable.includes(judge);
      n++; if (ok) agreed++;
      return { ...r, judge, judgeModel: values.model, agreed: ok };
    });
    appendFileSync(values.out!, rows.map((x) => JSON.stringify(x)).join("\n") + "\n");
    console.log(`labeled ${n}/${todo.length}, agreement ${((100 * agreed) / n).toFixed(1)} %, $${totalCost.toFixed(3)}`);
  } catch (e) {
    console.error(`batch FAILED, run again later to retry: ${(e as Error).message.slice(0, 120)}`);
  }
});

console.log(`\nDone. Agreement with generator labels: ${((100 * agreed) / Math.max(n, 1)).toFixed(1)} %, cost $${totalCost.toFixed(3)}`);