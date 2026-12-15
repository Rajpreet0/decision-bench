# Decision Bench

Decision Bench compares language models on a text classification task, such as routing customer messages to the right team. Besides accuracy it measures confidence intervals, calibration, latency, cost, and how many messages a model can handle on its own at a given accuracy target.

It runs locally as a small web app. You can replay the included benchmark (3,004 customer messages, four models) without an API key, run models yourself with your own OpenRouter key, or create a benchmark for your own use case.

![Replay of four models classifying 3,004 messages](docs/race.gif)

## Quick start

Requires Node.js 22 or newer.

```bash
npm install
npm start          # http://localhost:3210
```

- **Race → Start replay** plays back the saved results of the included benchmark, using each model's measured latency. No API key needed.
- **API key** (top right) stores your OpenRouter key in `.env` on your computer. It is needed to run models live and to create new benchmarks.
- **New benchmark** creates a benchmark for your own use case. A 120-message benchmark costs a few cents.

## Features

**Race.** All models classify the same messages. In replay mode the progress follows the latencies recorded in the original run; in live mode the models are called now, in parallel. Wrong answers are listed as they happen.

**Results.**

![Results page](docs/results.png)

- A short summary of the best model, which says when the difference to the next model is within the margin of error.
- A savings estimate: for a given monthly volume and cost per human answer, how much each model could handle on its own while staying above the accuracy target.
- A leaderboard with strict and lenient accuracy, 95 % confidence intervals, misses of the critical category, latency, cost, calibration error (ECE) and AUROC.
- Charts for accuracy, speed, accuracy against automation rate, and calibration.
- A confusion matrix; clicking a cell lists the messages behind it. Any message can be opened in the playground.
- The leaderboard can be downloaded as an SVG.

**New benchmark.**

![New benchmark](docs/new-benchmark.png)

1. Describe the messages you want to classify.
2. A model drafts categories, descriptions, labeling rules and a critical category. You can edit all of it; it is exactly what the compared models will see.
3. A generator model writes test messages (different personas, typos, indirect requests, messages that mix two requests). A second model labels them without seeing the intended label.
4. You decide every case where the two disagree, using the keyboard.
5. The compared models run on the resulting dataset.

The generator and the judge should not be among the compared models, and ideally come from different providers.

**Playground.** Classify a single message with every model and compare the answers, the probabilities and the effect of a confidence threshold.

**Models.** Any OpenRouter model can be added from the app (stored in `models.json`).

## What is measured

| Question | Metric |
|---|---|
| How often is the model right? | Strict accuracy with a 95 % confidence interval (Wilson) |
| Is the difference between two models real? | McNemar test on the messages where exactly one of the two is right, Bonferroni-corrected for the number of pairs (in the report) |
| Does it miss the costly cases? | Misses of the critical category, e.g. messages that needed a human |
| Does a stated confidence of 90 % mean 90 % correct? | Calibration diagram and ECE |
| Does the confidence separate right from wrong answers? | AUROC |
| How much can be automated? | Auto @ 99 %: the largest share of messages handled at ≥ 99 % accuracy, using a confidence threshold |
| What does it cost? | p50 / p95 latency, $ per 1,000 messages |

The threshold-based metrics only apply to models that return a probability per category.

## Included benchmark: Studio Flow

![Leaderboard on 3,004 messages](projects/studio-flow/results/leaderboard-large.svg)

Customer messages to a yoga studio, each with one of six labels: `book_class`, `cancel_booking`, `reschedule`, `membership_question`, `discount_code`, `escalate_to_human`. Messages that contain two requests are labeled with the [labeling rules](projects/studio-flow/criteria.json); the second request is stored as an acceptable alternative, which gives a strict and a lenient score. Full results: [report-large.md](projects/studio-flow/results/report-large.md).

| Split | Messages | Source | Purpose |
|---|---:|---|---|
| `dev` | 50 | hand-written | developing the criteria and prompts |
| `test` | 200 | hand-written | held out; criteria were frozen before it was run |
| `large` | 3,004 | generated, labeled twice, reviewed | narrow confidence intervals |
| `demo` | 10 | hand-written, German | playground examples |

The large set was built with the same pipeline as the app: a generator model outside the comparison, an independent judge (agreement on 99.5 % of 3,018 raw messages), a manual decision on every disagreement, a random audit of agreed labels (2 of 45 corrected, about 4 %), and duplicate removal. Given this label noise, differences of a fraction of a percent between the best models are not meaningful.

## Method

- **Same input for every model**: instructions, labeling rules and all categories with their descriptions. Chat models run at temperature 0.
- **Model types**: `chat` models (any chat-completions model) return a label as JSON. `systemone` models (`POST /v1/systemone`, via OpenRouter or a local Ollama) return a probability for every category.
- **Latency** is measured per message after a warm-up call and includes the network round trip; it depends on the connection, the provider's routing and, for local models, the hardware. **Cost** comes from the provider's usage data.
- **Reproducibility**: each run stores hashes of the criteria, the prompt and the dataset. If one of them changes, the run is marked as stale in the app, the reports and `npm run check`, and is not resumed. Raw predictions are committed, so all numbers can be recomputed.
- **Frozen results**: `"frozen": true` in `benchmark.json` protects published results. Saved runs cannot be deleted or run again; new models can still be added. Studio Flow is frozen.

## Security

- The API key is kept in `.env` (ignored by git) and never sent to the browser.
- The server listens on `127.0.0.1` only. It rejects requests with a foreign `Host` or `Origin` header and accepts writes only as JSON, so other websites cannot trigger paid requests.

## Command line

All features are also available from the terminal. Use `--project <folder>` for benchmarks other than Studio Flow.

| Command | Description |
|---|---|
| `npm start` | Start the app on http://localhost:3210 |
| `npm run check` | Validate projects, datasets, models, API keys and result freshness |
| `npm run try -- "<message>"` | Classify one message with every model |
| `npm run bench -- --model <name\|all> --split <split>` | Run a benchmark; resumes where it stopped, `--fresh` starts over |
| `npm run report` | Write `report-<split>.md`, `leaderboard-<split>.svg` and CSV files |
| `npm run gen:generate`, `gen:label`, `gen:review`, `gen:build` | Dataset pipeline, step by step |
| `npm run typecheck`, `npm run format` | TypeScript check, Prettier formatting |

## Project files

```
projects/<name>/
  benchmark.json     name, dataset files, critical category, examples, generator settings
  criteria.json      categories, instructions and labeling rules (what the models see)
  data/*.json        labeled messages
  generated/         dataset pipeline: generated messages, judge labels, review decisions, statistics
  results/           raw predictions (.jsonl), run metadata, reports
models.json          compared models, shared by all projects
```

A labeled message:

```json
{
  "id": "bk-01",
  "message": "Can I book a spot in tomorrow's 7am vinyasa class?",
  "expected": "book_class",
  "acceptable": ["book_class"],
  "ambiguous": false,
  "split": "dev",
  "note": ""
}
```

For a message with two valid readings, list both labels in `acceptable` and set `ambiguous` to `true`. Hand-written and generated data can be combined; every file must be listed in `benchmark.json`.

To support another API, add a function `(project, model, message) → Prediction` in [`src/adapters/`](src/adapters), register it in [`src/classify.ts`](src/classify.ts) including what goes into its prompt hash, and add its name to [`src/types.ts`](src/types.ts).

## Source overview

```
src/server.ts        HTTP server: API, live runs and dataset jobs (server-sent events)
src/bench.ts         runs one model on one split
src/metrics.ts       metric calculations, shared by the app and the reports
src/runs.ts          reads results and checks whether runs are complete and current
src/gen/pipeline.ts  dataset pipeline: draft, generate, label, review, build
src/adapters/        one file per API type
web/                 the app (plain JavaScript modules, no build step)
```

## License

ISC
