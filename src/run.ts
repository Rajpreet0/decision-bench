// npm run bench -- --model <name|all> --split <split> [--project <slug>] [--fresh]
import { parseArgs } from "node:util";
import { loadModels } from "./config.js";
import { runModel } from "./bench.js";
import { loadProject } from "./project.js";

const { values } = parseArgs({
  options: {
    project: { type: "string" }, // folder name in projects/ (default: studio-flow)
    model: { type: "string" }, // a name from models.json, or "all"
    split: { type: "string", default: "dev" }, // dev | test | large | … | all
    fresh: { type: "boolean", default: false }, // delete earlier results of this model + split first
  },
});

const p = loadProject(values.project);
const split = values.split!;
if (!/^[a-z0-9_]+$/.test(split)) throw new Error(`Split names may only use a-z, 0-9 and _ (got "${split}")`);

const models = loadModels();
const selected = values.model === "all" ? models : models.filter((x) => x.name === values.model);
if (!selected.length) {
  throw new Error(
    `Unknown model "${values.model ?? ""}". Use --model all or one of: ${models.map((x) => x.name).join(", ")}`,
  );
}

const failed: string[] = [];
for (const m of selected) {
  let strict = 0;
  let n = 0;
  let cost = 0;
  try {
    await runModel(p, m, split, {
      fresh: values.fresh,
      onEvent: (e) => {
        if (e.type === "start") {
          console.log(
            `\n${p.bench.name} · ${m.name} · split=${split} · ${e.total} messages · ${e.done} already done · criteria ${e.criteriaHash} · prompt ${e.promptHash}`,
          );
        } else if (e.type === "result") {
          const r = e.record;
          n++;
          cost += r.costUsd ?? 0;
          if (r.correctStrict) strict++;
          const mark = r.error ? "ERR" : r.correctStrict ? " ✓ " : " ✗ ";
          const w = String(e.total).length;
          console.log(
            `[${String(e.index).padStart(w)}/${e.total}] ${mark} ${r.id.padEnd(10)} ${String(r.predicted).padEnd(20)} (expected: ${r.expected})`,
          );
        } else if (e.type === "finish") {
          console.log(
            n
              ? `Done: ${strict}/${n} strictly correct (${((100 * strict) / n).toFixed(1)} %), $${cost.toFixed(4)}`
              : `Nothing to do: all ${e.total} messages are already done. Use --fresh to run again.`,
          );
        }
      },
    });
  } catch (e) {
    if (selected.length === 1) throw e;
    console.error(`\n${m.name} skipped: ${(e as Error).message}`);
    failed.push(m.name);
  }
}
if (failed.length) {
  console.error(`\nNot finished: ${failed.join(", ")}`);
  process.exitCode = 1;
}
console.log(`\nNext: npm run report -- --project ${p.slug} --split ${split}`);
