export type Criteria = {
    question: string;
    type: "choice";
    instructions: string;
    criteria: Record<string, string>;
    labeling_rules: string[];
};

export type ModelConfig = {
    name: string;
    adapter: "systemone" | "chat";
    baseUrl: "ollama" | "openrouter";
    model: string
};

export type Prediction = {
    predicted: string;
    probabilities?: Record<string, number>;
    confidence?: number;
    inputTokens?: number;
    outputTokens?: number;
    costUsd: number;
    latencyMs: number;
};

export class HttpError extends Error {
    constructor(public status: number, body: string) {
        super(`HTTP ${status}: ${body.slice(0, 300)}`)
    }
}