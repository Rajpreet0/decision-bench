// Step 1 of 4: generate synthetic test messages with an LLM (see README, "Use it for your own task")
import { parseArgs } from "node:util";
import { loadProject } from "../project.js";
import { generateMessages, genFiles } from "./pipeline.js";
import { totalCost } from "./util.js";

const { values } = parseArgs({
  options: {
    project: { type: "string" },
    model: { type: "string" }, // generator model (must NOT be in the benchmark)
    "per-label": { type: "string", default: "20" }, // clear messages per category
    ambiguous: { type: "string", default: "0.2" }, // extra ambiguous messages, as a share of all clear ones
    batch: { type: "string", default: "10" }, // messages per API call
    concurrency: { type: "string", default: "4" },
    seed: { type: "string", default: "42" },
    split: { type: "string", default: "large" }, // split name written into every row
    out: { type: "string" }, // default: projects/<slug>/generated/raw.jsonl
  },
});
if (!values.model) throw new Error("Pass a generator model, e.g. --model <provider/model-id>");
const p = loadProject(values.project);

const { count } = await generateMessages(p, {
  model: values.model,
  perLabel: Number(values["per-label"]),
  ambiguous: Number(values.ambiguous),
  batch: Number(values.batch),
  concurrency: Number(values.concurrency),
  seed: Number(values.seed),
  split: values.split!,
  ...(values.out ? { out: values.out } : {}),
  onProgress: (e) => {
    if (e.type === "plan") console.log(`${e.jobs} jobs total, ${e.todo} to do (≈ ${e.messages} messages)`);
    if (e.type === "generated")
      console.log(`${String(e.job).padEnd(32)} +${e.added}  (total ${e.count}, $${totalCost().toFixed(3)})`);
    if (e.type === "warning") console.error(e.message);
  },
});
console.log(
  `\nDone: ${count} new messages, cost of this run: $${totalCost().toFixed(3)} → ${values.out ?? genFiles(p).raw}`,
);
console.log(`Next: npm run gen:label -- --project ${p.slug} --model <judge model, not the generator>`);
