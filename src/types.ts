// The task definition every model receives (data/criteria.json)
export type Criteria = {
  question: string;
  type: "choice";
  instructions: string;
  criteria: Record<string, string>;
  labeling_rules: string[];
};

// Everything about the benchmark that the models never see (benchmark.json)
export type Benchmark = {
  name: string;
  description: string;
  frozen?: boolean; // published results: saved runs cannot be deleted or run again
  datasets: string[];
  critical: { label: string; title: string; description: string } | null;
  examples: string[];
  generator: {
    context: string;
    language: string;
    primaryWins: [string, string][];
    detailsHeading: string;
    details: { name: string; count: number; values: string[] }[];
  };
};

export type ModelConfig = {
  name: string;
  adapter: "systemone" | "chat";
  baseUrl: "ollama" | "openrouter";
  model: string;
};

// One labeled message from a dataset file
export type Row = {
  id: string;
  message: string;
  expected: string;
  acceptable: string[];
  ambiguous: boolean;
  split: string;
  note: string;
};

export type Prediction = {
  predicted: string;
  probabilities?: Record<string, number>;
  confidence?: number;
  inputTokens?: number;
  outputTokens?: number;
  costUsd: number;
  latencyMs: number;
  raw?: string; // the model's raw answer, kept only when it could not be parsed
};

export class HttpError extends Error {
  constructor(
    public status: number,
    body: string,
  ) {
    super(`HTTP ${status}: ${body.slice(0, 300)}`);
  }
}
