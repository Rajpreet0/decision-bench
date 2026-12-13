import { models } from "./config.js";
import { classifySystemOne } from "./adapters/systemone.js";
import { classify } from "./classify.js";

const messages = [
    "Do teachers get a discount?",
    "I was charged 89€ but the plan is 69€. Why?",
    "can u sign me up for hatha on tuesday evening",
];


/*for (const m of models.filter((m) => m.adapter === "systemone")) {
    console.log(`\n=== ${m.name} ===`);
    for (const msg of messages) {
        try {
            const p = await classifySystemOne(m, msg);
            const top = Math.max(...Object.values(p.probabilities ?? {}));
            console.log(
                `${p.predicted.padEnd(20)} top=${top.toFixed(2)} ${p.latencyMs.toFixed(0).padStart(5)} ms $${p.costUsd.toFixed(6)} | ${msg}`
            );
        } catch (e) {
            console.log(`FEHLER: ${(e as Error).message}`);
        }
    }
}*/

for (const m of models) {
  console.log(`\n=== ${m.name} ===`);
  for (const msg of messages) {
    try {
      const p = await classify(m, msg);
      const top = p.probabilities ? Math.max(...Object.values(p.probabilities)).toFixed(2) : " -- ";
      console.log(
        `${p.predicted.padEnd(20)} top=${top}  ${p.latencyMs.toFixed(0).padStart(5)} ms  $${p.costUsd.toFixed(6)}  | ${msg}`
      );
    } catch (e) {
      console.log(`FEHLER: ${(e as Error).message}`);
    }
  }
}