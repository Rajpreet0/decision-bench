import { endpoint } from "../config.js";
import type { Project } from "../project.js";
import { HttpError, type ModelConfig, type Prediction } from "../types.js";

// Same information a decision model gets: instructions, rules and every category with its description
export function chatSystemPrompt(p: Project) {
  return `${p.instructions}

Categories:
${p.labels.map((l) => `- ${l}: ${p.criteria.criteria[l]}`).join("\n")}

Reply with JSON only, no explanation: {"label": "<one of: ${p.labels.join(", ")}>"}`;
}

export const chatParams = { temperature: 0, max_tokens: 20, response_format: { type: "json_object" } } as const;

// Accepts the label in any letter case and with surrounding whitespace; anything else counts as invalid
function parseLabel(p: Project, content: string): string | null {
  try {
    const value = String(JSON.parse(content)?.label ?? "")
      .trim()
      .toLowerCase();
    return p.labels.find((l) => l.toLowerCase() === value) ?? null;
  } catch {
    return null;
  }
}

export async function classifyChat(
  p: Project,
  m: ModelConfig,
  message: string,
  signal?: AbortSignal,
): Promise<Prediction> {
  const { url, headers } = endpoint(m);
  const body = {
    model: m.model,
    ...chatParams,
    messages: [
      { role: "system", content: chatSystemPrompt(p) },
      { role: "user", content: message },
    ],
  };

  const t0 = performance.now();
  const res = await fetch(`${url}/v1/chat/completions`, {
    method: "POST",
    headers: { "Content-Type": "application/json", ...headers },
    body: JSON.stringify(body),
    ...(signal ? { signal } : {}),
  });

  if (!res.ok) throw new HttpError(res.status, await res.text());
  const json: any = await res.json();
  const latencyMs = performance.now() - t0;

  const content: string = json.choices?.[0]?.message?.content ?? "";
  const label = parseLabel(p, content);

  return {
    predicted: label ?? "invalid",
    ...(label ? {} : { raw: content.slice(0, 500) }),
    inputTokens: json.usage?.prompt_tokens,
    outputTokens: json.usage?.completion_tokens,
    costUsd: json.usage?.cost ?? 0,
    latencyMs,
  };
}
