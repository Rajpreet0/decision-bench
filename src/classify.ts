import { shortHash } from "./config.js";
import type { Project } from "./project.js";
import type { ModelConfig, Prediction } from "./types.js";
import { classifySystemOne, systemoneQuestions } from "./adapters/systemone.js";
import { chatParams, chatSystemPrompt, classifyChat } from "./adapters/chat.js";

export function classify(p: Project, m: ModelConfig, message: string, signal?: AbortSignal): Promise<Prediction> {
  return m.adapter === "systemone" ? classifySystemOne(p, m, message, signal) : classifyChat(p, m, message, signal);
}

// Fingerprint of exactly what the model receives besides the message. If it changes, old results are stale.
export function promptHash(p: Project, m: ModelConfig): string {
  return shortHash(
    m.adapter === "systemone"
      ? JSON.stringify(systemoneQuestions(p))
      : JSON.stringify({ systemPrompt: chatSystemPrompt(p), ...chatParams }),
  );
}
