# Studio Flow – benchmark report (split: large)

Routing customer messages for a yoga studio into one of six intents. 3,004 messages, 4 models. Criteria `60f2c7e31c4b`, generated 2026-12-14.

![Leaderboard](leaderboard-large.svg)

## Summary

| Model | Run | Strict (95 % CI) | Lenient | Clear | Ambiguous strict / lenient | Macro-F1 | Missed escalations | Auto @ 99 % | p50 / p95 ms | $ per 1,000 | ECE | AUROC |
|---|---|---|---|---|---|---|---|---|---|---|---|---|
| jev-1.13 | current | **98.1 %** (97.5–98.5) | 98.7 % | 98.6 % | 95.6 / 99.2 % | 0.981 | 3/527 | 96.9 % (t = 0.70) | 170 / 224 | 0.0304 | 0.012 | 0.934 |
| gpt-4o-mini | current | **96.9 %** (96.2–97.5) | 99.2 % | 99.1 % | 85.9 / 99.8 % | 0.969 | 5/527 | – | 679 / 921 | 0.0707 | – | – |
| kev-4b | current | **94.7 %** (93.8–95.5) | 97.9 % | 97.8 % | 79.3 / 98.6 % | 0.947 | 19/527 | 81.5 % (t = 0.71) | 523 / 707 | 0.0170 | 0.111 | 0.914 |
| kev-0.8b-local | current | **84.3 %** (82.9–85.5) | 89.2 % | 87.9 % | 65.7 / 95.6 % | 0.841 | 42/527 | 26.8 % (t = 0.73) | 525 / 639 | 0.0000 | 0.244 | 0.850 |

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
| jev-1.13 | gpt-4o-mini | 3004 | 67 | 31 | 0.0004 | **jev-1.13 is better** |
| jev-1.13 | kev-4b | 3004 | 128 | 26 | < 0.0001 | **jev-1.13 is better** |
| jev-1.13 | kev-0.8b-local | 3004 | 429 | 13 | < 0.0001 | **jev-1.13 is better** |
| gpt-4o-mini | kev-4b | 3004 | 119 | 53 | < 0.0001 | **gpt-4o-mini is better** |
| gpt-4o-mini | kev-0.8b-local | 3004 | 422 | 42 | < 0.0001 | **gpt-4o-mini is better** |
| kev-4b | kev-0.8b-local | 3004 | 350 | 36 | < 0.0001 | **kev-4b is better** |

## Details per model

### jev-1.13

Run current · 3004 messages · 0 errors · 0 invalid answers · started 2026-12-13 · criteria `60f2c7e31c4b` · prompt `8b204340b63a` · total cost $0.0914

| Threshold | Handled automatically | Accuracy on those |
|---|---|---|
| 0.30 | 3004/3004 (100.0 %) | 98.1 % |
| 0.35 | 3002/3004 (99.9 %) | 98.1 % |
| 0.40 | 3001/3004 (99.9 %) | 98.1 % |
| 0.45 | 3000/3004 (99.9 %) | 98.2 % |
| 0.50 | 2996/3004 (99.7 %) | 98.2 % |
| 0.55 | 2979/3004 (99.2 %) | 98.4 % |
| 0.60 | 2962/3004 (98.6 %) | 98.4 % |
| 0.65 | 2940/3004 (97.9 %) | 98.8 % |
| 0.70 | 2912/3004 (96.9 %) | 99.0 % |
| 0.75 | 2883/3004 (96.0 %) | 99.2 % |
| 0.80 | 2853/3004 (95.0 %) | 99.4 % |
| 0.85 | 2812/3004 (93.6 %) | 99.5 % |
| 0.90 | 2748/3004 (91.5 %) | 99.6 % |
| 0.95 | 2616/3004 (87.1 %) | 99.7 % |

**Confusion matrix** (row = expected, column = predicted)

| | book_class | cancel_booking | reschedule | membership_question | discount_code | escalate_to_human | invalid |
|---|---|---|---|---|---|---|---|
| **book_class** | **505** | · | 1 | 1 | 1 | 8 | · |
| **cancel_booking** | 1 | **477** | 8 | 1 | 1 | 7 | · |
| **reschedule** | 3 | · | **495** | · | · | 1 | · |
| **membership_question** | 1 | 1 | 1 | **460** | 3 | 5 | · |
| **discount_code** | · | 1 | 3 | 3 | **486** | 3 | · |
| **escalate_to_human** | 1 | · | · | 2 | · | **524** | · |

### gpt-4o-mini

Run current · 3004 messages · 0 errors · 0 invalid answers · started 2026-12-13 · criteria `60f2c7e31c4b` · prompt `f85f5704dbd0` · total cost $0.2125

Returns no probabilities, so there is no threshold analysis.

**Confusion matrix** (row = expected, column = predicted)

| | book_class | cancel_booking | reschedule | membership_question | discount_code | escalate_to_human | invalid |
|---|---|---|---|---|---|---|---|
| **book_class** | **489** | 17 | 3 | 1 | 1 | 5 | · |
| **cancel_booking** | · | **485** | 4 | · | 1 | 5 | · |
| **reschedule** | · | 3 | **496** | · | · | · | · |
| **membership_question** | 2 | 17 | 4 | **445** | 1 | 2 | · |
| **discount_code** | 1 | 16 | · | 4 | **474** | 1 | · |
| **escalate_to_human** | · | 1 | · | 4 | · | **522** | · |

### kev-4b

Run current · 3004 messages · 0 errors · 0 invalid answers · started 2026-12-13 · criteria `60f2c7e31c4b` · prompt `8b204340b63a` · total cost $0.0511

| Threshold | Handled automatically | Accuracy on those |
|---|---|---|
| 0.30 | 2987/3004 (99.4 %) | 95.0 % |
| 0.35 | 2960/3004 (98.5 %) | 95.4 % |
| 0.40 | 2915/3004 (97.0 %) | 96.0 % |
| 0.45 | 2869/3004 (95.5 %) | 96.5 % |
| 0.50 | 2818/3004 (93.8 %) | 97.2 % |
| 0.55 | 2746/3004 (91.4 %) | 97.6 % |
| 0.60 | 2665/3004 (88.7 %) | 98.2 % |
| 0.65 | 2589/3004 (86.2 %) | 98.5 % |
| 0.70 | 2477/3004 (82.5 %) | 98.9 % |
| 0.75 | 2337/3004 (77.8 %) | 99.2 % |
| 0.80 | 2170/3004 (72.2 %) | 99.5 % |
| 0.85 | 1922/3004 (64.0 %) | 99.6 % |
| 0.90 | 1527/3004 (50.8 %) | 99.7 % |
| 0.95 | 763/3004 (25.4 %) | 99.7 % |

**Confusion matrix** (row = expected, column = predicted)

| | book_class | cancel_booking | reschedule | membership_question | discount_code | escalate_to_human | invalid |
|---|---|---|---|---|---|---|---|
| **book_class** | **480** | 7 | 11 | 5 | 5 | 8 | · |
| **cancel_booking** | 5 | **460** | 24 | 2 | 2 | 2 | · |
| **reschedule** | 4 | 5 | **487** | 1 | · | 2 | · |
| **membership_question** | 5 | 18 | 11 | **430** | · | 7 | · |
| **discount_code** | · | · | 8 | 6 | **480** | 2 | · |
| **escalate_to_human** | 1 | 9 | 2 | 5 | 2 | **508** | · |

### kev-0.8b-local

Run current · 3004 messages · 0 errors · 0 invalid answers · started 2026-12-13 · criteria `60f2c7e31c4b` · prompt `8b204340b63a` · total cost $0.0000

| Threshold | Handled automatically | Accuracy on those |
|---|---|---|
| 0.30 | 2895/3004 (96.4 %) | 86.2 % |
| 0.35 | 2743/3004 (91.3 %) | 88.2 % |
| 0.40 | 2534/3004 (84.4 %) | 90.9 % |
| 0.45 | 2308/3004 (76.8 %) | 93.2 % |
| 0.50 | 2070/3004 (68.9 %) | 94.8 % |
| 0.55 | 1821/3004 (60.6 %) | 95.8 % |
| 0.60 | 1535/3004 (51.1 %) | 97.0 % |
| 0.65 | 1255/3004 (41.8 %) | 98.1 % |
| 0.70 | 975/3004 (32.5 %) | 98.9 % |
| 0.75 | 686/3004 (22.8 %) | 99.7 % |
| 0.80 | 436/3004 (14.5 %) | 99.8 % |
| 0.85 | 173/3004 (5.8 %) | 100.0 % |
| 0.90 | 35/3004 (1.2 %) | 100.0 % |
| 0.95 | 0/3004 (0.0 %) | – |

**Confusion matrix** (row = expected, column = predicted)

| | book_class | cancel_booking | reschedule | membership_question | discount_code | escalate_to_human | invalid |
|---|---|---|---|---|---|---|---|
| **book_class** | **450** | 2 | 31 | 5 | 3 | 25 | · |
| **cancel_booking** | 55 | **350** | 46 | 2 | 8 | 34 | · |
| **reschedule** | 33 | 1 | **464** | 1 | · | · | · |
| **membership_question** | 15 | 65 | 19 | **335** | 5 | 32 | · |
| **discount_code** | 8 | · | 10 | 5 | **447** | 26 | · |
| **escalate_to_human** | 7 | 6 | 15 | 7 | 7 | **485** | · |
