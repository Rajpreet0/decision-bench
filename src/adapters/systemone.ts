import { criteria, endpoint, instructions } from "../config.js";
import { HttpError, type ModelConfig, type Prediction } from "../types.js";

export async function classifySystemOne(m: ModelConfig, message: string): Promise<Prediction> {
    const { url, headers } = endpoint(m);
    const body = {
        model: m.model,
        state: message,
        questions: {
            [criteria.question]: {type: criteria.type, instructions, criteria: criteria.criteria}
        }
    }

    const t0 = performance.now();
    const res = await fetch(`${url}/v1/systemone`, {
        method: "POST",
        headers: {"Content-Type": "application/json", ...headers},
        body: JSON.stringify(body),
    });

    if (!res.ok) throw new HttpError(res.status, await res.text());
    
    const json: any = await res.json();
    const latencyMs = performance.now() - t0;       // measured till the complete Answer is there

    const a = json.answers?.[criteria.question];
    if (!a?.choice) throw new Error(`Unerwartete Antwort: ${JSON.stringify(json).slice(0, 300)}`);

    return {
        predicted: a.choice,
        probabilities: a.probabilities,
        confidence: a.confidence,
        inputTokens: json.usage?.input_tokens,
        outputTokens: json.usage?.output_tokens,
        costUsd: json.usage?.cost ?? 0,              // Ollama dosen't have any costs
        latencyMs,
    };
}