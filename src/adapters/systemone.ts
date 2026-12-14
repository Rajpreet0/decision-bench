import { endpoint } from "../config.js";
import type { Project } from "../project.js";
import { HttpError, type ModelConfig, type Prediction } from "../types.js";

// The question as a decision model receives it: one choice question with instructions and category descriptions
export function systemoneQuestions(p: Project) {
  return {
    [p.criteria.question]: { type: p.criteria.type, instructions: p.instructions, criteria: p.criteria.criteria },
  };
}

export async function classifySystemOne(
  p: Project,
  m: ModelConfig,
  message: string,
  signal?: AbortSignal,
): Promise<Prediction> {
  const { url, headers } = endpoint(m);
  const body = { model: m.model, state: message, questions: systemoneQuestions(p) };

  const t0 = performance.now();
  const res = await fetch(`${url}/v1/systemone`, {
    method: "POST",
    headers: { "Content-Type": "application/json", ...headers },
    body: JSON.stringify(body),
    ...(signal ? { signal } : {}),
  });

  if (!res.ok) throw new HttpError(res.status, await res.text());

  const json: any = await res.json();
  const latencyMs = performance.now() - t0; // measured until the complete answer has arrived

  const a = json.answers?.[p.criteria.question];
  if (!a?.choice) throw new Error(`Unexpected response: ${JSON.stringify(json).slice(0, 300)}`);

  return {
    predicted: a.choice,
    probabilities: a.probabilities,
    confidence: a.confidence,
    inputTokens: json.usage?.input_tokens,
    outputTokens: json.usage?.output_tokens,
    costUsd: json.usage?.cost ?? 0, // local models (Ollama) cost nothing
    latencyMs,
  };
}
