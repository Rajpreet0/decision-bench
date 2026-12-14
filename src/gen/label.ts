// Step 2 of 4: a second, independent model labels every generated message; disagreements go to review
import { parseArgs } from "node:util";
import { loadProject } from "../project.js";
import { labelMessages } from "./pipeline.js";
import { totalCost } from "./util.js";

const { values } = parseArgs({
  options: {
    project: { type: "string" },
    model: { type: "string" }, // judge model (must NOT be in the benchmark, not the generator)
    batch: { type: "string", default: "20" },
    concurrency: { type: "string", default: "4" },
    in: { type: "string" },
    out: { type: "string" },
  },
});
if (!values.model) throw new Error("Pass a judge model, e.g. --model <provider/model-id>");
const p = loadProject(values.project);

const { count, agreed } = await labelMessages(p, {
  model: values.model,
  batch: Number(values.batch),
  concurrency: Number(values.concurrency),
  ...(values.in ? { in: values.in } : {}),
  ...(values.out ? { out: values.out } : {}),
  onProgress: (e) => {
    if (e.type === "label-plan") console.log(`${e.messages} messages to label in ${e.batches} batches`);
    if (e.type === "labeled")
      console.log(
        `labeled ${e.count}/${e.target}, agreement ${(100 * Number(e.agreement)).toFixed(1)} %, $${totalCost().toFixed(3)}`,
      );
    if (e.type === "warning") console.error(e.message);
  },
});
console.log(
  `\nDone. Agreement with generator labels: ${((100 * agreed) / Math.max(count, 1)).toFixed(1)} %, cost $${totalCost().toFixed(3)}`,
);
console.log(`Next: npm run gen:review -- --project ${p.slug}   (or review in the app)`);
