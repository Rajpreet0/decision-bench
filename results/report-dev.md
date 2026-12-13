# Studio Flow Benchmark – split: dev

Generated: 2026-12-13T18:55:10.468Z

## Summary

| Model | n | Strict | Lenient | Clear cases | Ambiguous strict / lenient | Macro-F1 | p50 / p95 ms | $ per 1,000 | ECE |
|---|---|---|---|---|---|---|---|---|---|
| gpt-4o-mini | 50 | 84.0 % | 94.0 % | 91.7 % | 64.3 / 100.0 % | 0.826 | 714 / 1023 | 0.0391 | – |
| jev-1.13 | 50 | 90.0 % | 98.0 % | 97.2 % | 71.4 / 100.0 % | 0.899 | 174 / 233 | 0.0296 | 0.053 |
| kev-0.8b-local | 50 | 90.0 % | 96.0 % | 97.2 % | 71.4 / 92.9 % | 0.907 | 535 / 569 | 0.0000 | 0.342 |
| kev-4b | 50 | 88.0 % | 96.0 % | 97.2 % | 64.3 / 92.9 % | 0.888 | 612 / 723 | 0.0162 | 0.149 |

ECE = Expected Calibration Error: how far a model's stated confidence is from its actual accuracy, on average (0 = perfectly calibrated).

## Details per model

### gpt-4o-mini

No probabilities → no threshold analysis.

**Confusion matrix** (row = expected, column = predicted)

| | book_class | cancel_booking | reschedule | membership_question | discount_code | escalate_to_human | invalid |
|---|---|---|---|---|---|---|---|
| book_class | 8 | 0 | 1 | 1 | 0 | 0 | 0 |
| cancel_booking | 0 | 8 | 0 | 0 | 0 | 0 | 0 |
| reschedule | 0 | 0 | 7 | 0 | 0 | 0 | 0 |
| membership_question | 0 | 0 | 0 | 3 | 2 | 3 | 0 |
| discount_code | 0 | 0 | 0 | 0 | 7 | 0 | 0 |
| escalate_to_human | 0 | 1 | 0 | 0 | 0 | 9 | 0 |

### jev-1.13

| Threshold | Auto-handled | Accuracy on auto-handled |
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
| 0.95 | 38/50 (76.0 %) | 97.4 % |

**Confusion matrix** (row = expected, column = predicted)

| | book_class | cancel_booking | reschedule | membership_question | discount_code | escalate_to_human | invalid |
|---|---|---|---|---|---|---|---|
| book_class | 9 | 0 | 0 | 1 | 0 | 0 | 0 |
| cancel_booking | 0 | 8 | 0 | 0 | 0 | 0 | 0 |
| reschedule | 0 | 0 | 7 | 0 | 0 | 0 | 0 |
| membership_question | 0 | 0 | 0 | 5 | 1 | 2 | 0 |
| discount_code | 0 | 0 | 0 | 0 | 7 | 0 | 0 |
| escalate_to_human | 0 | 1 | 0 | 0 | 0 | 9 | 0 |

### kev-0.8b-local

| Threshold | Auto-handled | Accuracy on auto-handled |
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
| book_class | 9 | 0 | 0 | 0 | 0 | 1 | 0 |
| cancel_booking | 0 | 7 | 1 | 0 | 0 | 0 | 0 |
| reschedule | 0 | 0 | 7 | 0 | 0 | 0 | 0 |
| membership_question | 0 | 0 | 0 | 7 | 0 | 1 | 0 |
| discount_code | 0 | 0 | 0 | 0 | 7 | 0 | 0 |
| escalate_to_human | 1 | 1 | 0 | 0 | 0 | 8 | 0 |

### kev-4b

| Threshold | Auto-handled | Accuracy on auto-handled |
|---|---|---|
| 0.30 | 50/50 (100.0 %) | 88.0 % |
| 0.35 | 50/50 (100.0 %) | 88.0 % |
| 0.40 | 48/50 (96.0 %) | 89.6 % |
| 0.45 | 46/50 (92.0 %) | 93.5 % |
| 0.50 | 43/50 (86.0 %) | 97.7 % |
| 0.55 | 40/50 (80.0 %) | 100.0 % |
| 0.60 | 38/50 (76.0 %) | 100.0 % |
| 0.65 | 37/50 (74.0 %) | 100.0 % |
| 0.70 | 35/50 (70.0 %) | 100.0 % |
| 0.75 | 33/50 (66.0 %) | 100.0 % |
| 0.80 | 30/50 (60.0 %) | 100.0 % |
| 0.85 | 27/50 (54.0 %) | 100.0 % |
| 0.90 | 19/50 (38.0 %) | 100.0 % |
| 0.95 | 10/50 (20.0 %) | 100.0 % |

**Confusion matrix** (row = expected, column = predicted)

| | book_class | cancel_booking | reschedule | membership_question | discount_code | escalate_to_human | invalid |
|---|---|---|---|---|---|---|---|
| book_class | 8 | 0 | 0 | 1 | 0 | 1 | 0 |
| cancel_booking | 0 | 8 | 0 | 0 | 0 | 0 | 0 |
| reschedule | 0 | 0 | 6 | 1 | 0 | 0 | 0 |
| membership_question | 0 | 0 | 0 | 7 | 0 | 1 | 0 |
| discount_code | 0 | 0 | 0 | 0 | 7 | 0 | 0 |
| escalate_to_human | 1 | 1 | 0 | 0 | 0 | 8 | 0 |
