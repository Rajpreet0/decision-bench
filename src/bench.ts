// Runs one model over one split and streams every result as an event (used by the CLI and the live race)
import { appendFileSync, existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { classify, promptHash } from "./classify.js";
import type { Rec } from "./metrics.js";
import { datasetHash, loadSplit, type Project } from "./project.js";
import { HttpError, type ModelConfig, type Prediction } from "./types.js";

export type BenchEvent =
  | {
      type: "start";
      model: string;
      split: string;
      total: number;
      done: number;
      criteriaHash: string;
      promptHash: string;
    }
  | { type: "result"; model: string; index: number; total: number; record: Rec; message: string }
  | { type: "finish"; model: string; done: number; total: number; stopped: boolean }
  | { type: "error"; model: string; error: string };

export const resultFiles = (p: Project, model: string, split: string) => ({
  out: p.file(`results/${model}-${split}.jsonl`),
  meta: p.file(`results/${model}-${split}.meta.json`),
});

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

async function withRetry(fn: () => Promise<Prediction>, signal?: AbortSignal) {
  for (let attempt = 1; ; attempt++) {
    try {
      return { p: await fn(), attempts: attempt };
    } catch (e) {
      const retryable = (e instanceof HttpError && (e.status === 429 || e.status >= 500)) || e instanceof TypeError; // TypeError = network error
      if (!retryable || attempt === 4 || signal?.aborted) throw e;
      await sleep(1000 * 2 ** (attempt - 1)); // 1 s, 2 s, 4 s
    }
  }
}

export async function runModel(
  p: Project,
  m: ModelConfig,
  split: string,
  opts: { fresh?: boolean; signal?: AbortSignal; onEvent?: (e: BenchEvent) => void } = {},
) {
  const emit = opts.onEvent ?? (() => {});
  const rows = loadSplit(p, split);
  if (!rows.length) throw new Error(`No messages with split "${split}" in ${p.slug}`);
  const dh = datasetHash(rows);
  const ph = promptHash(p, m);
  const { out, meta: metaPath } = resultFiles(p, m.name, split);
  mkdirSync(p.file("results"), { recursive: true });

  if (opts.fresh && p.bench.frozen && existsSync(out)) {
    throw new Error(
      `${m.name}: the results of ${p.bench.name} are frozen. Remove "frozen" from ${p.file("benchmark.json")} to run again.`,
    );
  }
  if (opts.fresh) {
    rmSync(out, { force: true });
    rmSync(metaPath, { force: true });
  }

  // Never resume on top of results that were produced with other criteria, another prompt or other data
  const prev = existsSync(out) && existsSync(metaPath) ? JSON.parse(readFileSync(metaPath, "utf8")) : null;
  if (prev) {
    const changed = [
      prev.criteriaHash && prev.criteriaHash !== p.criteriaHash && "criteria",
      prev.promptHash && prev.promptHash !== ph && "prompt",
      prev.datasetHash && prev.datasetHash !== dh && "dataset",
    ].filter(Boolean);
    if (changed.length)
      throw new Error(
        `${m.name}: earlier results used a different ${changed.join(" + ")}. ${p.bench.frozen ? "They are frozen and stay as they are." : "Start fresh to run again."}`,
      );
  }

  // Resume: skip ids that are already in the results file
  const done = new Set<string>();
  if (existsSync(out)) {
    for (const line of readFileSync(out, "utf8").split("\n")) if (line.trim()) done.add(JSON.parse(line).id);
  }

  // Already complete: nothing to run, no API call
  if (done.size >= rows.length && rows.every((r) => done.has(r.id))) {
    emit({
      type: "start",
      model: m.name,
      split,
      total: rows.length,
      done: done.size,
      criteriaHash: p.criteriaHash,
      promptHash: ph,
    });
    emit({ type: "finish", model: m.name, done: done.size, total: rows.length, stopped: false });
    return;
  }

  // When resuming rows from an older run that did not record a fingerprint, leave it unknown instead of guessing
  const resuming = done.size > 0;
  const meta = {
    model: m,
    split,
    rows: rows.length,
    criteriaHash: resuming && !prev ? null : p.criteriaHash,
    promptHash: resuming && !prev?.promptHash ? null : ph,
    datasetHash: resuming && !prev?.datasetHash ? null : dh,
    date: (resuming && prev?.date) || new Date().toISOString(),
    node: process.version,
  };
  writeFileSync(metaPath, JSON.stringify(meta, null, 2));

  // Warm-up: loads the model, not measured
  try {
    await classify(p, m, rows[0]!.message, opts.signal);
  } catch (e) {
    throw new Error(`Warm-up failed for ${m.name}: ${(e as Error).message}`);
  }

  emit({
    type: "start",
    model: m.name,
    split,
    total: rows.length,
    done: done.size,
    criteriaHash: p.criteriaHash,
    promptHash: ph,
  });

  let index = 0;
  let count = done.size;
  for (const r of rows) {
    index++;
    if (done.has(r.id)) continue;
    if (opts.signal?.aborted) break;

    let record: Rec & Record<string, unknown>;
    try {
      const { p: pred, attempts } = await withRetry(() => classify(p, m, r.message, opts.signal), opts.signal);
      record = {
        id: r.id,
        model: m.name,
        predicted: pred.predicted,
        expected: r.expected,
        acceptable: r.acceptable,
        ambiguous: r.ambiguous,
        correctStrict: pred.predicted === r.expected,
        correctLenient: r.acceptable.includes(pred.predicted),
        probabilities: pred.probabilities ?? null,
        confidence: pred.confidence ?? null,
        latencyMs: Math.round(pred.latencyMs),
        inputTokens: pred.inputTokens ?? null,
        outputTokens: pred.outputTokens ?? null,
        costUsd: pred.costUsd,
        attempts,
        error: null,
        ...(pred.raw === undefined ? {} : { raw: pred.raw }),
      };
    } catch (e) {
      if (opts.signal?.aborted) break; // stopped by the user: do not record a fake error
      record = {
        id: r.id,
        model: m.name,
        predicted: null,
        expected: r.expected,
        acceptable: r.acceptable,
        ambiguous: r.ambiguous,
        correctStrict: false,
        correctLenient: false,
        probabilities: null,
        error: (e as Error).message,
      };
    }

    appendFileSync(out, JSON.stringify(record) + "\n");
    count++;
    emit({ type: "result", model: m.name, index, total: rows.length, record, message: r.message });
  }

  const stopped = count < rows.length;
  writeFileSync(metaPath, JSON.stringify(stopped ? meta : { ...meta, finishedAt: new Date().toISOString() }, null, 2));
  emit({ type: "finish", model: m.name, done: count, total: rows.length, stopped });
}
