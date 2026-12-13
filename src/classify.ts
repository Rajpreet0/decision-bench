import type { ModelConfig, Prediction } from "./types.js";
import { classifySystemOne } from "./adapters/systemone.js";
import { classifyChat } from "./adapters/chat.js";

export function classify(m: ModelConfig, message: string): Promise<Prediction> {
  return m.adapter === "systemone" ? classifySystemOne(m, message) : classifyChat(m, message);
}