# Studio Flow – benchmark report (split: dev)

Routing customer messages for a yoga studio into one of six intents. 50 messages, 4 models. Criteria `60f2c7e31c4b`, generated 2026-12-14.

![Leaderboard](leaderboard-dev.svg)

> [!WARNING]
> Some runs are not comparable with the rest:
> - **gpt-4o-mini**: prompt changed since this run. Re-run: `npm run bench -- --project studio-flow --model gpt-4o-mini --split dev --fresh`

## Summary

| Model | Run | Strict (95 % CI) | Lenient | Clear | Ambiguous strict / lenient | Macro-F1 | Missed escalations | Auto @ 99 % | p50 / p95 ms | $ per 1,000 | ECE | AUROC |
|---|---|---|---|---|---|---|---|---|---|---|---|---|
| jev-1.13 | current | **90.0 %** (78.6–95.7) | 98.0 % | 97.2 % | 71.4 / 100.0 % | 0.899 | 1/10 | 74.0 % (t = 0.97) | 174 / 233 | 0.0296 | 0.053 | 0.947 |
| kev-0.8b-local | current | **90.0 %** (78.6–95.7) | 96.0 % | 97.2 % | 71.4 / 92.9 % | 0.907 | 2/10 | 64.0 % (t = 0.56) | 535 / 569 | 0.0000 | 0.342 | 0.920 |
| kev-4b | current | **88.0 %** (76.2–94.4) | 96.0 % | 97.2 % | 64.3 / 92.9 % | 0.888 | 2/10 | 84.0 % (t = 0.53) | 612 / 723 | 0.0162 | 0.149 | 0.970 |
| gpt-4o-mini | stale | **84.0 %** (71.5–91.7) | 94.0 % | 91.7 % | 64.3 / 100.0 % | 0.826 | 1/10 | – | 714 / 1023 | 0.0391 | – | – |

### How to read this

- **Strict**: the prediction equals the expected label. The 95 % CI (Wilson) shows how much the number could move by chance; when two intervals overlap, the difference is not established.
- **Lenient**: the prediction is one of the acceptable labels. Differs from strict only for ambiguous messages.
- **Clear / Ambiguous**: strict accuracy on messages with one obvious label vs. messages that mix two needs.
- **Missed escalations**: Messages that needed a human but were routed elsewhere. The most costly kind of error.
- **Auto @ 99 %**: the largest share of messages a model can handle on its own while staying at least 99 % correct, by only accepting answers above a confidence threshold t. Only for models that return probabilities.
- **ECE** (expected calibration error): average gap between stated confidence and actual accuracy (0 = perfectly calibrated).
- **AUROC**: how well the confidence separates right from wrong answers (0.5 = coin flip, 1.0 = perfect). High AUROC means a threshold catches the errors.

## Head-to-head (McNemar test)

Compares two models message by message. Only messages where exactly one of them is right count. If both were equally good, these would split 50/50. With 6 comparisons, a difference counts as established at p < 0.0083 (Bonferroni).

| Model A | Model B | Compared | Only A right | Only B right | p-value | Verdict |
|---|---|---|---|---|---|---|
| jev-1.13 | kev-0.8b-local | 50 | 3 | 3 | 1.0000 | no established difference |
| jev-1.13 | kev-4b | 50 | 3 | 2 | 1.0000 | no established difference |
| jev-1.13 | gpt-4o-mini (stale) | 50 | 3 | 0 | 0.2500 | no established difference |
| kev-0.8b-local | kev-4b | 50 | 2 | 1 | 1.0000 | no established difference |
| kev-0.8b-local | gpt-4o-mini (stale) | 50 | 6 | 3 | 0.5078 | no established difference |
| kev-4b | gpt-4o-mini (stale) | 50 | 5 | 3 | 0.7266 | no established difference |

## Details per model

### jev-1.13

Run current · 50 messages · 0 errors · 0 invalid answers · started 2026-12-13 · criteria `60f2c7e31c4b` · prompt `8b204340b63a` · total cost $0.0015

| Threshold | Handled automatically | Accuracy on those |
|---|---|---|
| 0.30 | 50/50 (100.0 %) | 90.0 % |
| 0.35 | 50/50 (100.0 %) | 90.0 % |
| 0.40 | 49/50 (98.0 %) | 91.8 % |
| 0.45 | 49/50 (98.0 %) | 91.8 % |
| 0.50 | 49/50 (98.0 %) | 91.8 % |
| 0.55 | 49/50 (98.0 %) | 91.8 % |
| 0.60 | 49/50 (98.0 %) | 91.8 % |
| 0.65 | 48/50 (96.0 %) | 93.8 % |
| 0.70 | 45/50 (90.0 %) | 95.6 % |
| 0.75 | 44/50 (88.0 %) | 95.5 % |
| 0.80 | 44/50 (88.0 %) | 95.5 % |
| 0.85 | 43/50 (86.0 %) | 95.3 % |
| 0.90 | 42/50 (84.0 %) | 97.6 % |
| 0.95 | 39/50 (78.0 %) | 97.4 % |

**Confusion matrix** (row = expected, column = predicted)

| | book_class | cancel_booking | reschedule | membership_question | discount_code | escalate_to_human | invalid |
|---|---|---|---|---|---|---|---|
| **book_class** | **9** | · | · | 1 | · | · | · |
| **cancel_booking** | · | **8** | · | · | · | · | · |
| **reschedule** | · | · | **7** | · | · | · | · |
| **membership_question** | · | · | · | **5** | 1 | 2 | · |
| **discount_code** | · | · | · | · | **7** | · | · |
| **escalate_to_human** | · | 1 | · | · | · | **9** | · |

### kev-0.8b-local

Run current · 50 messages · 0 errors · 0 invalid answers · started 2026-12-13 · criteria `60f2c7e31c4b` · prompt `8b204340b63a` · total cost $0.0000

| Threshold | Handled automatically | Accuracy on those |
|---|---|---|
| 0.30 | 49/50 (98.0 %) | 89.8 % |
| 0.35 | 47/50 (94.0 %) | 93.6 % |
| 0.40 | 46/50 (92.0 %) | 95.7 % |
| 0.45 | 41/50 (82.0 %) | 97.6 % |
| 0.50 | 35/50 (70.0 %) | 97.1 % |
| 0.55 | 33/50 (66.0 %) | 97.0 % |
| 0.60 | 22/50 (44.0 %) | 100.0 % |
| 0.65 | 19/50 (38.0 %) | 100.0 % |
| 0.70 | 13/50 (26.0 %) | 100.0 % |
| 0.75 | 10/50 (20.0 %) | 100.0 % |
| 0.80 | 7/50 (14.0 %) | 100.0 % |
| 0.85 | 2/50 (4.0 %) | 100.0 % |
| 0.90 | 1/50 (2.0 %) | 100.0 % |
| 0.95 | 0/50 (0.0 %) | – |

**Confusion matrix** (row = expected, column = predicted)

| | book_class | cancel_booking | reschedule | membership_question | discount_code | escalate_to_human | invalid |
|---|---|---|---|---|---|---|---|
| **book_class** | **9** | · | · | · | · | 1 | · |
| **cancel_booking** | · | **7** | 1 | · | · | · | · |
| **reschedule** | · | · | **7** | · | · | · | · |
| **membership_question** | · | · | · | **7** | · | 1 | · |
| **discount_code** | · | · | · | · | **7** | · | · |
| **escalate_to_human** | 1 | 1 | · | · | · | **8** | · |

### kev-4b

Run current · 50 messages · 0 errors · 0 invalid answers · started 2026-12-13 · criteria `60f2c7e31c4b` · prompt `8b204340b63a` · total cost $0.0008

| Threshold | Handled automatically | Accuracy on those |
|---|---|---|
| 0.30 | 50/50 (100.0 %) | 88.0 % |
| 0.35 | 50/50 (100.0 %) | 88.0 % |
| 0.40 | 48/50 (96.0 %) | 89.6 % |
| 0.45 | 46/50 (92.0 %) | 93.5 % |
| 0.50 | 43/50 (86.0 %) | 97.7 % |
| 0.55 | 40/50 (80.0 %) | 100.0 % |
| 0.60 | 38/50 (76.0 %) | 100.0 % |
| 0.65 | 37/50 (74.0 %) | 100.0 % |
| 0.70 | 36/50 (72.0 %) | 100.0 % |
| 0.75 | 33/50 (66.0 %) | 100.0 % |
| 0.80 | 30/50 (60.0 %) | 100.0 % |
| 0.85 | 27/50 (54.0 %) | 100.0 % |
| 0.90 | 19/50 (38.0 %) | 100.0 % |
| 0.95 | 10/50 (20.0 %) | 100.0 % |

**Confusion matrix** (row = expected, column = predicted)

| | book_class | cancel_booking | reschedule | membership_question | discount_code | escalate_to_human | invalid |
|---|---|---|---|---|---|---|---|
| **book_class** | **8** | · | · | 1 | · | 1 | · |
| **cancel_booking** | · | **8** | · | · | · | · | · |
| **reschedule** | · | · | **6** | 1 | · | · | · |
| **membership_question** | · | · | · | **7** | · | 1 | · |
| **discount_code** | · | · | · | · | **7** | · | · |
| **escalate_to_human** | 1 | 1 | · | · | · | **8** | · |

### gpt-4o-mini

Run stale (prompt changed since this run) · 50 messages · 0 errors · 0 invalid answers · started 2026-12-13 · criteria `60f2c7e31c4b` · prompt `c9fce84fb191` · total cost $0.0020

Returns no probabilities, so there is no threshold analysis.

**Confusion matrix** (row = expected, column = predicted)

| | book_class | cancel_booking | reschedule | membership_question | discount_code | escalate_to_human | invalid |
|---|---|---|---|---|---|---|---|
| **book_class** | **8** | · | 1 | 1 | · | · | · |
| **cancel_booking** | · | **8** | · | · | · | · | · |
| **reschedule** | · | · | **7** | · | · | · | · |
| **membership_question** | · | · | · | **3** | 2 | 3 | · |
| **discount_code** | · | · | · | · | **7** | · | · |
| **escalate_to_human** | · | 1 | · | · | · | **9** | · |
