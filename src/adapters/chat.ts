import { criteria, endpoint, instructions } from "../config.js";
import { HttpError, type ModelConfig, type Prediction } from "../types.js";

const labels = Object.keys(criteria.criteria);

const systemPrompt = `${instructions}

Categories:
${labels.map((l) => `- ${l}: ${criteria.criteria[1]}`).join("\n")}

Reply with JSON only, no explanation: {"label": "<one of: ${labels.join(", ")}>"}`;

export async function classifyChat(m: ModelConfig, message: string): Promise<Prediction> {
    const { url, headers } = endpoint(m);
    const body = {
        model: m.model,
        temperature: 0,
        max_tokens: 20,
        response_format: {type: "json_object"},
        messages: [
            {role: "system", content: systemPrompt},
            {role: "user", content: message},
        ]
    };

    const t0 = performance.now();
    const res = await fetch(`${url}/v1/chat/completions`, {
        method: "POST",
        headers: { "Content-Type": "application/json", ...headers },
        body: JSON.stringify(body),
    });

    if (!res.ok) throw new HttpError(res.status, await res.text());
    const json: any = await res.json();
    const latencyMs = performance.now() - t0;

    const content: string = json.choices?.[0]?.message?.content ?? "";
    let label = "invalid";
    try {
        const parsed = JSON.parse(content);
        if (labels.includes(parsed.label)) label = parsed.label;
    } catch {

    }

    return {
        predicted: label,
        inputTokens: json.usage?.prompt_tokens,
        outputTokens: json.usage?.completion_tokens,
        costUsd: json.usage?.cost ?? 0,
        latencyMs,
    };
}