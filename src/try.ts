// Quick sanity check from the terminal:
//   npm run try                                  → a few sample messages, every model
//   npm run try -- "Do teachers get a discount?" → your message, every model
//   npm run try -- --model jev-1.13 "…"          → one model (--project <slug> for another benchmark)
import { parseArgs } from "node:util";
import { loadModels } from "./config.js";
import { classify } from "./classify.js";
import { loadProject } from "./project.js";

const { values, positionals } = parseArgs({
  options: { model: { type: "string" }, project: { type: "string" } },
  allowPositionals: true,
});
const p = loadProject(values.project);
const models = loadModels();
const messages = positionals.length ? positionals : p.bench.examples.slice(0, 3);
const selected = values.model ? models.filter((m) => m.name === values.model) : models;
if (!selected.length)
  throw new Error(`Unknown model "${values.model}". Available: ${models.map((m) => m.name).join(", ")}`);

for (const m of selected) {
  console.log(`\n${m.name}`);
  for (const msg of messages) {
    try {
      const r = await classify(p, m, msg);
      const top = r.probabilities
        ? `${Math.round(100 * Math.max(...Object.values(r.probabilities)))} %`.padStart(5)
        : "   – ";
      console.log(
        `  ${r.predicted.padEnd(20)} ${top}  ${r.latencyMs.toFixed(0).padStart(5)} ms  $${r.costUsd.toFixed(6)}  │ ${msg}`,
      );
    } catch (e) {
      console.log(`  ERROR ${(e as Error).message.slice(0, 160)}  │ ${msg}`);
    }
  }
}
