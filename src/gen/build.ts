// Step 4 of 4: apply review decisions, drop duplicates and write the final dataset + label-quality stats
import { parseArgs } from "node:util";
import { loadProject } from "../project.js";
import { buildDataset } from "./pipeline.js";

const { values } = parseArgs({
  options: {
    project: { type: "string" },
    in: { type: "string" },
    review: { type: "string" },
    out: { type: "string", default: "data/dataset_large.json" }, // relative to the project folder
    split: { type: "string", default: "large" },
  },
});
const p = loadProject(values.project);
const summary = buildDataset(p, {
  out: values.out!,
  split: values.split!,
  ...(values.in ? { in: values.in } : {}),
  ...(values.review ? { review: values.review } : {}),
});
console.log(summary);
console.log(`→ ${p.file(values.out!)}`);
console.log(`Next: npm run bench -- --project ${p.slug} --model all --split ${values.split}`);
