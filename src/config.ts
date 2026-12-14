// Global settings shared by every project: the models to compare and how to reach them
import "dotenv/config";
import { createHash } from "node:crypto";
import { readFileSync, writeFileSync } from "node:fs";
import type { ModelConfig } from "./types.js";

export const readJson = <T>(path: string): T => JSON.parse(readFileSync(path, "utf8")) as T;
export const writeJson = (path: string, data: unknown) => writeFileSync(path, JSON.stringify(data, null, 2) + "\n");

export const shortHash = (data: string | Buffer) => createHash("sha256").update(data).digest("hex").slice(0, 12);

export const MODELS_FILE = "models.json";
export const loadModels = () => readJson<ModelConfig[]>(MODELS_FILE);
export const saveModels = (models: ModelConfig[]) => writeJson(MODELS_FILE, models);

// OpenRouter-compatible base URL (override to use a proxy or another compatible gateway)
export const openRouterUrl = () => (process.env.OPENROUTER_URL ?? "https://openrouter.ai/api").replace(/\/$/, "");

export function endpoint(m: ModelConfig) {
  if (m.baseUrl === "ollama") {
    return { url: process.env.OLLAMA_URL ?? "http://localhost:11434", headers: {} };
  }
  const key = process.env.OPENROUTER_API_KEY;
  if (!key) throw new Error("OPENROUTER_API_KEY is missing: add it to .env or in the app under Settings");
  return { url: openRouterUrl(), headers: { Authorization: `Bearer ${key}` } };
}
