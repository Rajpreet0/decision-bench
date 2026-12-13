import "dotenv/config";
import { readFileSync } from "node:fs";
import type { Criteria, ModelConfig } from "./types.js";

export const criteria: Criteria = JSON.parse(readFileSync("data/criteria.json", "utf8"));

const dataset = JSON.parse(readFileSync("data/dataset.json", "utf8"));
const missing = [...new Set(dataset.flatMap((r: any) => r.acceptable))].filter(
  (l) => !(l as string in criteria.criteria)
);
if (missing.length) throw new Error(`Kategorien fehlen in criteria.json: ${missing.join(", ")}`);

export const models: ModelConfig[] = JSON.parse(readFileSync("models.json", "utf8"));

export const instructions = criteria.instructions + "\nRules:\n" + criteria.labeling_rules.map((r) => `- ${r}`).join("\n");

export function endpoint(m: ModelConfig) {
    if (m.baseUrl === "ollama") {
        return { url: process.env.OLLAMA_URL ?? "http://localhost:11434", headers: {} };
    }
    const key = process.env.OPENROUTER_API_KEY;
    if (!key) throw new Error("OPENROUTER_API_KEY fehlt in .env");
    return {
        url: "https://openrouter.ai/api",
        headers: { Authorization: `Bearer ${key}` }
    }
}