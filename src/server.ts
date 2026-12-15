// Local app server: dashboard, live race, dataset pipeline. Binds to 127.0.0.1 only and uses YOUR keys from .env.
import { createServer, type IncomingMessage, type ServerResponse } from "node:http";
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { loadModels, openRouterUrl, saveModels } from "./config.js";
import { classify } from "./classify.js";
import { runModel, type BenchEvent } from "./bench.js";
import { top } from "./metrics.js";
import { datasetSplits, listProjects, loadProject, loadSplit, type Project } from "./project.js";
import { listSplits, loadResults, loadRuns, rerunCommand, THRESHOLDS } from "./runs.js";
import { colorSlot, leaderboardSvg } from "./svg.js";
import {
  buildDataset,
  createProject,
  draftProject,
  generateMessages,
  genFiles,
  labelMessages,
  normalizeDraft,
  reviewQueue,
  saveDecision,
} from "./gen/pipeline.js";
import { readJsonl, type Meter } from "./gen/util.js";
import type { ModelConfig } from "./types.js";

const PORT = Number(process.env.PORT ?? 3210);
const HOST = "127.0.0.1"; // local only: this server spends your API credits
const ALLOWED_HOSTS = new Set([`localhost:${PORT}`, `127.0.0.1:${PORT}`]);
const WIZARD_DATASET = "data/dataset.json";
const WIZARD_SPLIT = "test";

// ---------------------------------------------------------------- helpers

class HttpErr extends Error {
  constructor(
    public status: number,
    msg: string,
  ) {
    super(msg);
  }
}

function send(res: ServerResponse, status: number, body: unknown, type = "application/json") {
  res.writeHead(status, { "Content-Type": type, "Cache-Control": "no-store", "X-Content-Type-Options": "nosniff" });
  res.end(typeof body === "string" || Buffer.isBuffer(body) ? body : JSON.stringify(body));
}

async function readBody(req: IncomingMessage): Promise<any> {
  let data = "";
  for await (const chunk of req) {
    data += chunk;
    if (data.length > 200_000) throw new HttpErr(413, "Request body too large");
  }
  try {
    return data ? JSON.parse(data) : {};
  } catch {
    throw new HttpErr(400, "Invalid JSON");
  }
}

const splitParam = (s: unknown) => {
  if (typeof s !== "string" || !/^[a-z0-9_]+$/.test(s)) throw new HttpErr(400, "invalid split");
  return s;
};
const projectParam = (s: unknown): Project => loadProject(typeof s === "string" && s ? s : undefined);
const modelsWithColor = () =>
  loadModels().map((m, i) => ({
    name: m.name,
    model: m.model,
    adapter: m.adapter,
    local: m.baseUrl === "ollama",
    color: colorSlot(m.name, i),
  }));

// ---------------------------------------------------------------- background jobs (one at a time) + live events

type Lane = {
  model: string;
  total: number;
  done: number;
  correct: number;
  lenient: number;
  missedCritical: number;
  costUsd: number;
  latencies: number[];
  finished: boolean;
  finishedAt?: number;
  error: string | null;
};
type Job = {
  id: number;
  kind: "race" | "pipeline";
  project: string;
  split?: string;
  running: boolean;
  startedAt: number;
  abort: AbortController;
  meter: Meter;
  lanes: Record<string, Lane>;
  log: Record<string, unknown>[];
};
let job: Job | null = null;
let jobSeq = 0;
const clients = new Set<ServerResponse>();

function broadcast(ev: Record<string, unknown>) {
  const line = `data: ${JSON.stringify({ ...ev, jobId: job?.id })}\n\n`;
  for (const c of clients) c.write(line);
}

function startJob(kind: Job["kind"], project: string, split?: string): Job {
  if (job?.running) throw new HttpErr(409, `A ${job.kind} is already running for ${job.project}. Stop it first.`);
  job = {
    id: ++jobSeq,
    kind,
    project,
    ...(split ? { split } : {}),
    running: true,
    startedAt: Date.now(),
    abort: new AbortController(),
    meter: { usd: 0 },
    lanes: {},
    log: [],
  };
  broadcast({ type: "job-start", kind, project, split, startedAt: job.startedAt });
  return job;
}

function finishJob(j: Job, extra: Record<string, unknown> = {}) {
  j.running = false;
  broadcast({
    type: "job-done",
    kind: j.kind,
    project: j.project,
    stopped: j.abort.signal.aborted,
    costUsd: j.meter.usd,
    ...extra,
  });
}

function snapshot() {
  return job
    ? {
        id: job.id,
        kind: job.kind,
        project: job.project,
        split: job.split,
        running: job.running,
        startedAt: job.startedAt,
        costUsd: job.meter.usd,
        lanes: job.lanes,
        log: job.log.slice(-40),
      }
    : null;
}

async function startRace(p: Project, split: string, names: string[], fresh: boolean) {
  const models = loadModels().filter((m) => names.includes(m.name));
  if (!models.length) throw new HttpErr(400, "Pick at least one model");
  const total = loadSplit(p, split).length;
  if (!total) throw new HttpErr(400, `No messages with split "${split}"`);
  const j = startJob("race", p.slug, split);
  for (const m of models) {
    j.lanes[m.name] = {
      model: m.name,
      total,
      done: 0,
      correct: 0,
      lenient: 0,
      missedCritical: 0,
      costUsd: 0,
      latencies: [],
      finished: false,
      error: null,
    };
  }
  const crit = p.bench.critical?.label;
  const onEvent = (e: BenchEvent) => {
    const lane = j.lanes[e.model]!;
    if (e.type === "start") {
      // Resumed run: count what is already on disk so the lane starts where it left off
      Object.assign(lane, {
        total: e.total,
        done: 0,
        correct: 0,
        lenient: 0,
        missedCritical: 0,
        costUsd: 0,
        latencies: [],
      });
      for (const r of loadRuns(p, split).get(e.model) ?? []) addToLane(lane, r, crit);
      broadcast({ type: "race-start", model: e.model, lane });
      return;
    } else if (e.type === "result") {
      addToLane(lane, e.record, crit);
      j.meter.usd += e.record.costUsd ?? 0;
      broadcast({
        type: "race-result",
        model: e.model,
        done: lane.done,
        total: lane.total,
        message: e.message,
        r: {
          id: e.record.id,
          predicted: e.record.predicted,
          expected: e.record.expected,
          correct: e.record.correctStrict,
          lenient: e.record.correctLenient,
          latencyMs: e.record.latencyMs ?? null,
          costUsd: e.record.costUsd ?? 0,
          confidence: top(e.record),
          error: e.record.error,
          missed: !!crit && e.record.expected === crit && e.record.predicted !== crit,
        },
      });
      return;
    } else if (e.type === "finish") {
      lane.finished = true;
      lane.finishedAt = Date.now();
    }
    broadcast({ type: "race-" + e.type, model: e.model, lane: { ...lane, latencies: undefined } });
  };
  const runs = models.map((m) =>
    runModel(p, m, split, { fresh, signal: j.abort.signal, onEvent }).catch((err) => {
      const lane = j.lanes[m.name]!;
      lane.error = (err as Error).message;
      lane.finished = true;
      broadcast({ type: "race-error", model: m.name, error: lane.error });
    }),
  );
  Promise.all(runs).then(() => finishJob(j));
}

function addToLane(
  lane: Lane,
  r: {
    correctStrict: boolean;
    correctLenient: boolean;
    expected: string;
    predicted: string | null;
    costUsd?: number;
    latencyMs?: number;
    error: string | null;
  },
  crit?: string,
) {
  lane.done++;
  if (r.correctStrict) lane.correct++;
  if (r.correctLenient) lane.lenient++;
  if (crit && r.expected === crit && r.predicted !== crit) lane.missedCritical++;
  lane.costUsd += r.costUsd ?? 0;
  if (!r.error && r.latencyMs !== undefined) lane.latencies.push(r.latencyMs);
}

async function startPipeline(p: Project, o: { size: number; generatorModel: string; judgeModel: string }) {
  const perLabel = Math.max(2, Math.round(o.size / (p.labels.length * 1.2)));
  const j = startJob("pipeline", p.slug);
  const progress = (step: string) => (e: Record<string, unknown>) => {
    const ev = { type: "pipeline", step, ...e, costUsd: j.meter.usd };
    j.log.push(ev);
    broadcast(ev);
  };
  (async () => {
    try {
      await generateMessages(p, {
        model: o.generatorModel,
        perLabel,
        ambiguous: 0.2,
        batch: Math.min(10, perLabel),
        concurrency: 4,
        seed: 42,
        split: WIZARD_SPLIT,
        meter: j.meter,
        signal: j.abort.signal,
        onProgress: progress("generate"),
      });
      if (!j.abort.signal.aborted) {
        await labelMessages(p, {
          model: o.judgeModel,
          batch: 20,
          concurrency: 4,
          meter: j.meter,
          signal: j.abort.signal,
          onProgress: progress("label"),
        });
      }
      const q = reviewQueue(p);
      finishJob(j, { review: q.items.length, labeled: q.labeled });
    } catch (e) {
      progress("error")({ message: (e as Error).message });
      finishJob(j, { error: (e as Error).message });
    }
  })();
}

// Where a wizard project stands, so the app can continue after a reload
function pipelineState(p: Project) {
  const files = genFiles(p);
  const raw = readJsonl(files.raw).length;
  const q = reviewQueue(p);
  const dataset = existsSync(p.file(WIZARD_DATASET)) ? loadSplit(p, WIZARD_SPLIT).length : 0;
  const stats = existsSync(files.stats) ? JSON.parse(readFileSync(files.stats, "utf8")) : null;
  return {
    raw,
    labeled: q.labeled,
    disputed: q.disputed,
    reviewLeft: q.items.length,
    dataset,
    stats,
    results: listSplits(p),
  };
}

// ---------------------------------------------------------------- OpenRouter model list (public, cached)

let orCache: { at: number; models: unknown[] } | null = null;
async function openRouterModels() {
  if (orCache && Date.now() - orCache.at < 10 * 60_000) return orCache.models;
  try {
    const res = await fetch(`${openRouterUrl()}/v1/models`, { signal: AbortSignal.timeout(8000) });
    const json: any = await res.json();
    const models = (json.data ?? []).map((m: any) => ({
      id: m.id,
      name: m.name ?? m.id,
      prompt: Number(m.pricing?.prompt ?? 0) * 1e6,
      completion: Number(m.pricing?.completion ?? 0) * 1e6, // $ per 1M tokens
      context: m.context_length ?? null,
    }));
    orCache = { at: Date.now(), models };
    return models;
  } catch {
    return orCache?.models ?? [];
  }
}

function saveKey(key: string) {
  const lines = existsSync(".env") ? readFileSync(".env", "utf8").split("\n") : [];
  const i = lines.findIndex((l) => /^\s*OPENROUTER_API_KEY\s*=/.test(l));
  if (i >= 0) lines[i] = `OPENROUTER_API_KEY=${key}`;
  else lines.unshift(`OPENROUTER_API_KEY=${key}`);
  writeFileSync(".env", lines.join("\n").replace(/\n*$/, "\n"), { mode: 0o600 });
  process.env.OPENROUTER_API_KEY = key;
}

// ---------------------------------------------------------------- routes

async function handle(req: IncomingMessage, res: ServerResponse) {
  // Only this machine, only this app: blocks DNS rebinding and requests from other websites
  if (!ALLOWED_HOSTS.has(req.headers.host ?? "")) return send(res, 403, { error: "Forbidden host" });
  if (req.method !== "GET") {
    if (!(req.headers["content-type"] ?? "").startsWith("application/json"))
      return send(res, 415, { error: "JSON only" });
    const origin = req.headers.origin;
    if (origin && !ALLOWED_HOSTS.has(origin.replace(/^https?:\/\//, "")))
      return send(res, 403, { error: "Forbidden origin" });
  }

  const url = new URL(req.url ?? "/", `http://${req.headers.host}`);
  const q = (k: string) => url.searchParams.get(k);
  const route = `${req.method} ${url.pathname}`;

  // Static app files
  if (route === "GET /") return send(res, 200, readFileSync("web/index.html"), "text/html; charset=utf-8");
  const asset = url.pathname.match(/^\/([a-z]+)\.(js|css)$/);
  if (req.method === "GET" && asset && existsSync(`web/${asset[1]}.${asset[2]}`)) {
    return send(
      res,
      200,
      readFileSync(`web/${asset[1]}.${asset[2]}`),
      asset[2] === "js" ? "text/javascript; charset=utf-8" : "text/css; charset=utf-8",
    );
  }

  // Live events (race + pipeline)
  if (route === "GET /api/stream") {
    res.writeHead(200, { "Content-Type": "text/event-stream", "Cache-Control": "no-store", Connection: "keep-alive" });
    res.write(`data: ${JSON.stringify({ type: "snapshot", job: snapshot() })}\n\n`);
    clients.add(res);
    const ping = setInterval(() => res.write(": ping\n\n"), 20_000);
    req.on("close", () => {
      clearInterval(ping);
      clients.delete(res);
    });
    return;
  }

  if (route === "GET /api/config") {
    const p = projectParam(q("project"));
    return send(res, 200, {
      project: p.slug,
      name: p.bench.name,
      description: p.bench.description,
      labels: p.labels,
      criteria: p.criteria.criteria,
      critical: p.bench.critical,
      frozen: !!p.bench.frozen,
      examples: p.bench.examples,
      splits: datasetSplits(p),
      resultSplits: listSplits(p),
      projects: listProjects(),
      models: modelsWithColor(),
      settings: { openrouterKey: !!process.env.OPENROUTER_API_KEY },
    });
  }

  if (route === "GET /api/results") {
    const p = projectParam(q("project"));
    const split = splitParam(q("split"));
    return send(
      res,
      200,
      loadResults(p, split, THRESHOLDS).map((r) => ({
        ...r,
        rerun: rerunCommand(p, r.model, split, r.status.state === "stale"),
        color: colorSlot(r.model, loadModels().length),
      })),
    );
  }

  // The README leaderboard image, rendered on the fly (share card)
  if (route === "GET /api/leaderboard.svg") {
    const p = projectParam(q("project"));
    const split = splitParam(q("split"));
    const target = Math.min(100, Math.max(50, Number(q("target")) || 99));
    const results = loadResults(p, split, THRESHOLDS);
    if (!results.length) throw new HttpErr(404, "No results for this split");
    const n = Math.max(...results.map((m) => m.status.total || m.n));
    return send(
      res,
      200,
      leaderboardSvg(results, {
        title: `${p.bench.name}: ${n.toLocaleString("en-US")} messages (split: ${split})`,
        subtitle: `Strict accuracy with 95 % confidence interval, median latency, cost, and the share handled automatically at ≥ ${target} % accuracy`,
        footer: `decision-bench · criteria ${p.criteriaHash} · ${new Date().toLocaleDateString("sv")}`,
        target,
      }),
      "image/svg+xml; charset=utf-8",
    );
  }

  // Every prediction of one model, joined with the message text (message explorer)
  if (route === "GET /api/messages") {
    const p = projectParam(q("project"));
    const split = splitParam(q("split"));
    const rows = loadRuns(p, split).get(q("model") ?? "");
    if (!rows) throw new HttpErr(404, `No results for ${q("model")} on ${split}`);
    const text = new Map(loadSplit(p, split).map((r) => [r.id, r.message]));
    return send(
      res,
      200,
      rows.map((r) => ({
        id: r.id,
        message: text.get(r.id) ?? null,
        expected: r.expected,
        acceptable: r.acceptable,
        predicted: r.predicted,
        ambiguous: r.ambiguous,
        correct: r.correctStrict,
        acceptableHit: r.correctLenient,
        confidence: top(r),
        probabilities: r.probabilities,
        error: r.error,
      })),
    );
  }

  // Compact data to replay a finished benchmark as a race, with the real latencies (free, no API calls)
  if (route === "GET /api/replay") {
    const p = projectParam(q("project"));
    const split = splitParam(q("split"));
    const rows = loadSplit(p, split);
    const index = new Map(rows.map((r, i) => [r.id, i]));
    const li = (l: string | null) => (l === null ? -1 : p.labels.indexOf(l));
    const results = loadResults(p, split, []);
    const lanes = [...loadRuns(p, split)].map(([model, recs]) => ({
      model,
      color: colorSlot(model, loadModels().length),
      status: results.find((r) => r.model === model)?.status.state ?? "unknown",
      // [message index, latency ms, strict 0/1, lenient 0/1, cost in micro-dollars, predicted label index, confidence 0-100]
      rows: recs.map((r) => [
        index.get(r.id) ?? -1,
        r.latencyMs ?? 0,
        r.correctStrict ? 1 : 0,
        r.correctLenient ? 1 : 0,
        Math.round((r.costUsd ?? 0) * 1e6),
        li(r.predicted),
        r.probabilities ? Math.round(100 * top(r)!) : -1,
      ]),
    }));
    return send(res, 200, {
      project: p.slug,
      split,
      total: rows.length,
      labels: p.labels,
      critical: p.bench.critical?.label ?? null,
      messages: rows.map((r) => r.message),
      expected: rows.map((r) => li(r.expected)),
      lanes,
    });
  }

  if (route === "POST /api/classify") {
    const body = await readBody(req);
    const p = projectParam(body.project);
    const m = loadModels().find((x) => x.name === body.model);
    if (!m) throw new HttpErr(400, `Unknown model "${body.model}"`);
    if (typeof body.message !== "string" || !body.message.trim() || body.message.length > 2000)
      throw new HttpErr(400, "message must be 1–2000 characters");
    return send(res, 200, { model: m.name, ...(await classify(p, m, body.message.trim())) });
  }

  // ---- race
  if (route === "POST /api/race/start") {
    const body = await readBody(req);
    await startRace(
      projectParam(body.project),
      splitParam(body.split),
      Array.isArray(body.models) ? body.models : [],
      !!body.fresh,
    );
    return send(res, 200, { ok: true });
  }
  if (route === "POST /api/jobs/stop") {
    job?.abort.abort();
    return send(res, 200, { ok: true });
  }

  // ---- new benchmark wizard
  if (route === "POST /api/draft") {
    const body = await readBody(req);
    if (typeof body.description !== "string" || body.description.trim().length < 10)
      throw new HttpErr(400, "Describe your use case in a sentence or two");
    const meter = { usd: 0 };
    const draft = await draftProject(body.description.slice(0, 4000), {
      model: String(body.model),
      language: String(body.language || "English"),
      meter,
    });
    return send(res, 200, { draft, costUsd: meter.usd });
  }
  if (route === "POST /api/projects") {
    const body = await readBody(req);
    const slug = createProject(normalizeDraft(body.draft, String(body.draft?.generator?.language ?? "English")));
    return send(res, 200, { slug });
  }
  if (route === "GET /api/pipeline/state") return send(res, 200, pipelineState(projectParam(q("project"))));
  if (route === "POST /api/pipeline/start") {
    const body = await readBody(req);
    const size = Math.max(12, Math.min(1000, Number(body.size) || 120));
    await startPipeline(projectParam(body.project), {
      size,
      generatorModel: String(body.generatorModel),
      judgeModel: String(body.judgeModel),
    });
    return send(res, 200, { ok: true });
  }
  if (route === "GET /api/review") {
    const r = reviewQueue(projectParam(q("project")));
    return send(res, 200, { ...r, items: r.items.slice(0, 200) });
  }
  if (route === "POST /api/review") {
    const body = await readBody(req);
    const p = projectParam(body.project);
    const item = reviewQueue(p).items.find((x) => x.id === body.id);
    if (!item) throw new HttpErr(404, "Already decided or unknown");
    if (!["keep", "relabel", "drop"].includes(body.action)) throw new HttpErr(400, "invalid action");
    if (body.action === "relabel" && !p.labels.includes(body.label)) throw new HttpErr(400, "invalid label");
    saveDecision(p, {
      id: item.id,
      kind: item.kind,
      action: body.action,
      ...(body.action === "relabel" ? { label: body.label } : {}),
    });
    return send(res, 200, { ok: true });
  }
  if (route === "POST /api/pipeline/build") {
    const body = await readBody(req);
    const p = projectParam(body.project);
    return send(res, 200, buildDataset(p, { out: WIZARD_DATASET, split: WIZARD_SPLIT }));
  }

  // ---- models
  if (route === "GET /api/models") return send(res, 200, modelsWithColor());
  if (route === "GET /api/openrouter/models") return send(res, 200, await openRouterModels());
  if (route === "POST /api/models") {
    const body = await readBody(req);
    const models = loadModels();
    const id = String(body.model ?? "").trim();
    if (!/^[\w.-]+\/[\w.:-]+$/.test(id)) throw new HttpErr(400, "Model id looks like provider/model-name");
    const name = String(body.name ?? id.split("/")[1])
      .trim()
      .replace(/[^A-Za-z0-9._-]+/g, "-")
      .slice(0, 48);
    if (!name || models.some((m) => m.name === name)) throw new HttpErr(400, `A model named "${name}" already exists`);
    const adapter: ModelConfig["adapter"] = body.adapter === "systemone" ? "systemone" : "chat";
    models.push({ name, adapter, baseUrl: "openrouter", model: id });
    saveModels(models);
    return send(res, 200, modelsWithColor());
  }
  if (route === "POST /api/models/remove") {
    const body = await readBody(req);
    saveModels(loadModels().filter((m) => m.name !== body.name));
    return send(res, 200, modelsWithColor());
  }

  // ---- settings
  if (route === "POST /api/settings/key") {
    const body = await readBody(req);
    const key = String(body.key ?? "").trim();
    if (!/^sk-[A-Za-z0-9_-]{20,200}$/.test(key))
      throw new HttpErr(400, "That does not look like an OpenRouter key (sk-or-…)");
    saveKey(key);
    return send(res, 200, { openrouterKey: true });
  }

  send(res, 404, { error: "Not found" });
}

createServer((req, res) => {
  handle(req, res).catch((e) => send(res, e instanceof HttpErr ? e.status : 500, { error: (e as Error).message }));
}).listen(PORT, HOST, () => console.log(`Decision Bench → http://localhost:${PORT}`));
