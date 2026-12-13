# Studio Flow Benchmark – split: test

Generated: 2026-12-13T19:31:14.746Z

## Summary

| Model | n | Strict (95 % CI) | Lenient | Clear cases | Ambiguous strict / lenient | Macro-F1 | Missed escalations | p50 / p95 ms | $ per 1,000 | ECE | AUROC |
|---|---|---|---|---|---|---|---|---|---|---|---|
| jev-1.13 | 200 | 94.5 % (90.4–96.9) | 97.5 % | 97.0 % | 81.3 / 100.0 % | 0.947 | 2/40 | 174 / 228 | 0.0296 | 0.020 | 0.957 |
| kev-4b | 200 | 92.5 % (88.0–95.4) | 97.0 % | 97.0 % | 68.8 / 96.9 % | 0.927 | 6/40 | 613 / 1016 | 0.0162 | 0.117 | 0.860 |
| gpt-4o-mini | 200 | 92.0 % (87.4–95.0) | 95.0 % | 95.8 % | 71.9 / 90.6 % | 0.922 | 5/40 | 718 / 1023 | 0.0389 | – | – |
| kev-0.8b-local | 200 | 85.0 % (79.4–89.3) | 90.5 % | 92.3 % | 46.9 / 81.3 % | 0.851 | 12/40 | 514 / 566 | 0.0000 | 0.278 | 0.835 |

- **Strict**: prediction equals the expected label. The 95 % CI (Wilson) shows how much the number could move by chance; overlapping intervals mean the difference is not established.
- **Lenient**: prediction is one of the acceptable labels (only differs for ambiguous cases).
- **Missed escalations**: messages that needed a human but were routed elsewhere. The most costly kind of error.
- **ECE** (Expected Calibration Error): how far stated confidence is from actual accuracy, on average (0 = perfectly calibrated).
- **AUROC**: how well the top probability separates correct from wrong answers (0.5 = random, 1.0 = perfect). High AUROC = a confidence threshold catches the errors.

## Details per model

### gpt-4o-mini

No probabilities → no threshold analysis.

**Confusion matrix** (row = expected, column = predicted)

| | book_class | cancel_booking | reschedule | membership_question | discount_code | escalate_to_human | invalid |
|---|---|---|---|---|---|---|---|
| book_class | 30 | 1 | 0 | 0 | 1 | 0 | 0 |
| cancel_booking | 0 | 30 | 0 | 0 | 0 | 0 | 0 |
| reschedule | 0 | 0 | 30 | 0 | 0 | 0 | 0 |
| membership_question | 2 | 0 | 0 | 27 | 6 | 1 | 0 |
| discount_code | 0 | 0 | 0 | 0 | 32 | 0 | 0 |
| escalate_to_human | 4 | 1 | 0 | 0 | 0 | 35 | 0 |

### jev-1.13

| Threshold | Auto-handled | Accuracy on auto-handled |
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
| book_class | 30 | 0 | 0 | 0 | 1 | 1 | 0 |
| cancel_booking | 0 | 28 | 0 | 1 | 0 | 1 | 0 |
| reschedule | 0 | 0 | 30 | 0 | 0 | 0 | 0 |
| membership_question | 0 | 0 | 1 | 32 | 2 | 1 | 0 |
| discount_code | 0 | 0 | 0 | 0 | 31 | 1 | 0 |
| escalate_to_human | 0 | 0 | 1 | 1 | 0 | 38 | 0 |

### kev-0.8b-local

| Threshold | Auto-handled | Accuracy on auto-handled |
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
| book_class | 31 | 0 | 0 | 0 | 1 | 0 | 0 |
| cancel_booking | 2 | 26 | 2 | 0 | 0 | 0 | 0 |
| reschedule | 1 | 0 | 29 | 0 | 0 | 0 | 0 |
| membership_question | 2 | 3 | 1 | 28 | 1 | 1 | 0 |
| discount_code | 1 | 0 | 0 | 2 | 28 | 1 | 0 |
| escalate_to_human | 0 | 7 | 2 | 2 | 1 | 28 | 0 |

### kev-4b

| Threshold | Auto-handled | Accuracy on auto-handled |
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
| book_class | 31 | 0 | 0 | 0 | 1 | 0 | 0 |
| cancel_booking | 0 | 28 | 0 | 1 | 0 | 1 | 0 |
| reschedule | 0 | 0 | 30 | 0 | 0 | 0 | 0 |
| membership_question | 0 | 0 | 0 | 33 | 2 | 1 | 0 |
| discount_code | 0 | 0 | 0 | 3 | 29 | 0 | 0 |
| escalate_to_human | 0 | 3 | 2 | 1 | 0 | 34 | 0 |
