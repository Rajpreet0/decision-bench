# Studio Flow – benchmark report (split: test)

Routing customer messages for a yoga studio into one of six intents. 200 messages, 4 models. Criteria `60f2c7e31c4b`, generated 2026-12-14.

![Leaderboard](leaderboard-test.svg)

> [!WARNING]
> Some runs are not comparable with the rest:
> - **gpt-4o-mini**: prompt changed since this run. Re-run: `npm run bench -- --project studio-flow --model gpt-4o-mini --split test --fresh`

## Summary

| Model | Run | Strict (95 % CI) | Lenient | Clear | Ambiguous strict / lenient | Macro-F1 | Missed escalations | Auto @ 99 % | p50 / p95 ms | $ per 1,000 | ECE | AUROC |
|---|---|---|---|---|---|---|---|---|---|---|---|---|
| jev-1.13 | current | **94.5 %** (90.4–96.9) | 97.5 % | 97.0 % | 81.3 / 100.0 % | 0.947 | 2/40 | 88.0 % (t = 0.87) | 174 / 228 | 0.0296 | 0.020 | 0.957 |
| kev-4b | current | **92.5 %** (88.0–95.4) | 97.0 % | 97.0 % | 68.8 / 96.9 % | 0.927 | 6/40 | 57.5 % (t = 0.85) | 613 / 1016 | 0.0162 | 0.117 | 0.860 |
| gpt-4o-mini | stale | **92.0 %** (87.4–95.0) | 95.0 % | 95.8 % | 71.9 / 90.6 % | 0.922 | 5/40 | – | 718 / 1023 | 0.0389 | – | – |
| kev-0.8b-local | current | **85.0 %** (79.4–89.3) | 90.5 % | 92.3 % | 46.9 / 81.3 % | 0.851 | 12/40 | 42.0 % (t = 0.60) | 514 / 566 | 0.0000 | 0.278 | 0.835 |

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
| jev-1.13 | kev-4b | 200 | 9 | 5 | 0.4240 | no established difference |
| jev-1.13 | gpt-4o-mini (stale) | 200 | 11 | 6 | 0.3323 | no established difference |
| jev-1.13 | kev-0.8b-local | 200 | 24 | 5 | 0.0005 | **jev-1.13 is better** |
| kev-4b | gpt-4o-mini (stale) | 200 | 10 | 9 | 1.0000 | no established difference |
| kev-4b | kev-0.8b-local | 200 | 19 | 4 | 0.0026 | **kev-4b is better** |
| gpt-4o-mini (stale) | kev-0.8b-local | 200 | 24 | 10 | 0.0243 | no established difference |

## Details per model

### jev-1.13

Run current · 200 messages · 0 errors · 0 invalid answers · started 2026-12-13 · criteria `60f2c7e31c4b` · prompt `8b204340b63a` · total cost $0.0059

| Threshold | Handled automatically | Accuracy on those |
|---|---|---|
| 0.30 | 200/200 (100.0 %) | 94.5 % |
| 0.35 | 200/200 (100.0 %) | 94.5 % |
| 0.40 | 199/200 (99.5 %) | 94.5 % |
| 0.45 | 199/200 (99.5 %) | 94.5 % |
| 0.50 | 198/200 (99.0 %) | 94.4 % |
| 0.55 | 193/200 (96.5 %) | 95.9 % |
| 0.60 | 192/200 (96.0 %) | 96.4 % |
| 0.65 | 189/200 (94.5 %) | 97.4 % |
| 0.70 | 187/200 (93.5 %) | 97.3 % |
| 0.75 | 182/200 (91.0 %) | 98.4 % |
| 0.80 | 182/200 (91.0 %) | 98.4 % |
| 0.85 | 179/200 (89.5 %) | 98.9 % |
| 0.90 | 174/200 (87.0 %) | 99.4 % |
| 0.95 | 166/200 (83.0 %) | 100.0 % |

**Confusion matrix** (row = expected, column = predicted)

| | book_class | cancel_booking | reschedule | membership_question | discount_code | escalate_to_human | invalid |
|---|---|---|---|---|---|---|---|
| **book_class** | **30** | · | · | · | 1 | 1 | · |
| **cancel_booking** | · | **28** | · | 1 | · | 1 | · |
| **reschedule** | · | · | **30** | · | · | · | · |
| **membership_question** | · | · | 1 | **32** | 2 | 1 | · |
| **discount_code** | · | · | · | · | **31** | 1 | · |
| **escalate_to_human** | · | · | 1 | 1 | · | **38** | · |

### kev-4b

Run current · 200 messages · 0 errors · 0 invalid answers · started 2026-12-13 · criteria `60f2c7e31c4b` · prompt `8b204340b63a` · total cost $0.0032

| Threshold | Handled automatically | Accuracy on those |
|---|---|---|
| 0.30 | 200/200 (100.0 %) | 92.5 % |
| 0.35 | 199/200 (99.5 %) | 92.5 % |
| 0.40 | 194/200 (97.0 %) | 93.8 % |
| 0.45 | 190/200 (95.0 %) | 94.2 % |
| 0.50 | 187/200 (93.5 %) | 94.7 % |
| 0.55 | 179/200 (89.5 %) | 95.5 % |
| 0.60 | 166/200 (83.0 %) | 96.4 % |
| 0.65 | 159/200 (79.5 %) | 97.5 % |
| 0.70 | 147/200 (73.5 %) | 98.0 % |
| 0.75 | 143/200 (71.5 %) | 97.9 % |
| 0.80 | 131/200 (65.5 %) | 97.7 % |
| 0.85 | 115/200 (57.5 %) | 99.1 % |
| 0.90 | 87/200 (43.5 %) | 100.0 % |
| 0.95 | 38/200 (19.0 %) | 100.0 % |

**Confusion matrix** (row = expected, column = predicted)

| | book_class | cancel_booking | reschedule | membership_question | discount_code | escalate_to_human | invalid |
|---|---|---|---|---|---|---|---|
| **book_class** | **31** | · | · | · | 1 | · | · |
| **cancel_booking** | · | **28** | · | 1 | · | 1 | · |
| **reschedule** | · | · | **30** | · | · | · | · |
| **membership_question** | · | · | · | **33** | 2 | 1 | · |
| **discount_code** | · | · | · | 3 | **29** | · | · |
| **escalate_to_human** | · | 3 | 2 | 1 | · | **34** | · |

### gpt-4o-mini

Run stale (prompt changed since this run) · 200 messages · 0 errors · 0 invalid answers · started 2026-12-13 · criteria `60f2c7e31c4b` · prompt `c9fce84fb191` · total cost $0.0078

Returns no probabilities, so there is no threshold analysis.

**Confusion matrix** (row = expected, column = predicted)

| | book_class | cancel_booking | reschedule | membership_question | discount_code | escalate_to_human | invalid |
|---|---|---|---|---|---|---|---|
| **book_class** | **30** | 1 | · | · | 1 | · | · |
| **cancel_booking** | · | **30** | · | · | · | · | · |
| **reschedule** | · | · | **30** | · | · | · | · |
| **membership_question** | 2 | · | · | **27** | 6 | 1 | · |
| **discount_code** | · | · | · | · | **32** | · | · |
| **escalate_to_human** | 4 | 1 | · | · | · | **35** | · |

### kev-0.8b-local

Run current · 200 messages · 0 errors · 0 invalid answers · started 2026-12-13 · criteria `60f2c7e31c4b` · prompt `8b204340b63a` · total cost $0.0000

| Threshold | Handled automatically | Accuracy on those |
|---|---|---|
| 0.30 | 194/200 (97.0 %) | 86.1 % |
| 0.35 | 182/200 (91.0 %) | 86.8 % |
| 0.40 | 160/200 (80.0 %) | 92.5 % |
| 0.45 | 149/200 (74.5 %) | 93.3 % |
| 0.50 | 134/200 (67.0 %) | 96.3 % |
| 0.55 | 107/200 (53.5 %) | 97.2 % |
| 0.60 | 84/200 (42.0 %) | 100.0 % |
| 0.65 | 65/200 (32.5 %) | 100.0 % |
| 0.70 | 46/200 (23.0 %) | 100.0 % |
| 0.75 | 34/200 (17.0 %) | 100.0 % |
| 0.80 | 23/200 (11.5 %) | 100.0 % |
| 0.85 | 10/200 (5.0 %) | 100.0 % |
| 0.90 | 1/200 (0.5 %) | 100.0 % |
| 0.95 | 0/200 (0.0 %) | – |

**Confusion matrix** (row = expected, column = predicted)

| | book_class | cancel_booking | reschedule | membership_question | discount_code | escalate_to_human | invalid |
|---|---|---|---|---|---|---|---|
| **book_class** | **31** | · | · | · | 1 | · | · |
| **cancel_booking** | 2 | **26** | 2 | · | · | · | · |
| **reschedule** | 1 | · | **29** | · | · | · | · |
| **membership_question** | 2 | 3 | 1 | **28** | 1 | 1 | · |
| **discount_code** | 1 | · | · | 2 | **28** | 1 | · |
| **escalate_to_human** | · | 7 | 2 | 2 | 1 | **28** | · |
