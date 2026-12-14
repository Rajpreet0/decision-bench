// Step 3 of 4: you decide every disputed label, plus a random audit sample that measures label quality.
// The app has the same review with keyboard shortcuts (New benchmark → Review).
import readline from "node:readline/promises";
import { stdin as input, stdout as output } from "node:process";
import { parseArgs } from "node:util";
import { loadProject } from "../project.js";
import { reviewQueue, saveDecision, type Decision } from "./pipeline.js";

const { values } = parseArgs({
  options: {
    project: { type: "string" },
    sample: { type: "string", default: "100" }, // random agreed items to audit (measures label quality)
    seed: { type: "string", default: "7" },
  },
});
const p = loadProject(values.project);
const { items, disputed, total } = reviewQueue(p, Number(values.sample), Number(values.seed));

console.log(
  `${items.length} items left (${disputed} disputed, ${total - disputed} audit sample). Every answer is saved immediately.`,
);
const rl = readline.createInterface({ input, output });

for (const [k, r] of items.entries()) {
  console.log(`\n[${k + 1}/${items.length}] ${r.kind.toUpperCase()}  ${r.id}`);
  console.log(`  "${r.message}"`);
  const also = r.acceptable.filter((a) => a !== r.expected);
  console.log(`  dataset: ${r.expected}${also.length ? ` (also ok: ${also.join(", ")})` : ""}   judge: ${r.judge}`);
  console.log("  " + p.labels.map((l, i) => `${i + 1}=${l}`).join("  "));
  const ans = (
    await rl.question(`  [a] keep dataset  [j] use judge  [1-${p.labels.length}] set label  [d] drop  [q] quit > `)
  )
    .trim()
    .toLowerCase();

  if (ans === "q") break;
  let d: Decision | null = null;
  if (ans === "a") d = { id: r.id, kind: r.kind, action: "keep" };
  else if (ans === "j" && p.labels.includes(r.judge)) d = { id: r.id, kind: r.kind, action: "relabel", label: r.judge };
  else if (ans === "d") d = { id: r.id, kind: r.kind, action: "drop" };
  else if (/^\d+$/.test(ans) && Number(ans) >= 1 && Number(ans) <= p.labels.length)
    d = { id: r.id, kind: r.kind, action: "relabel", label: p.labels[Number(ans) - 1]! };

  if (!d) {
    console.log("  (not recognized, skipped for now)");
    continue;
  }
  saveDecision(p, d);
}
rl.close();
console.log(`\nNext: npm run gen:build -- --project ${p.slug}`);
