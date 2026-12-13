# Studio Flow Benchmark – split: large

Generated: 2026-12-13T23:02:41.881Z

## Summary

| Model | n | Strict (95 % CI) | Lenient | Clear cases | Ambiguous strict / lenient | Macro-F1 | Missed escalations | p50 / p95 ms | $ per 1,000 | ECE | AUROC |
|---|---|---|---|---|---|---|---|---|---|---|---|
| jev-1.13 | 3004 | 98.1 % (97.5–98.5) | 98.7 % | 98.6 % | 95.6 / 99.2 % | 0.981 | 3/527 | 170 / 224 | 0.0304 | 0.012 | 0.934 |
| kev-4b | 3004 | 94.7 % (93.8–95.5) | 97.9 % | 97.8 % | 79.3 / 98.6 % | 0.947 | 19/527 | 523 / 707 | 0.0170 | 0.111 | 0.914 |
| gpt-4o-mini | 3004 | 91.6 % (90.6–92.6) | 94.8 % | 94.1 % | 79.1 / 98.0 % | 0.913 | 11/527 | 715 / 922 | 0.0416 | – | – |
| kev-0.8b-local | 3004 | 84.3 % (82.9–85.5) | 89.2 % | 87.9 % | 65.7 / 95.6 % | 0.841 | 42/527 | 525 / 639 | 0.0000 | 0.244 | 0.850 |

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
| book_class | 461 | 30 | 7 | 1 | 11 | 6 | 0 |
| cancel_booking | 0 | 489 | 3 | 0 | 1 | 2 | 0 |
| reschedule | 1 | 17 | 481 | 0 | 0 | 0 | 0 |
| membership_question | 20 | 16 | 5 | 326 | 87 | 16 | 1 |
| discount_code | 2 | 8 | 0 | 3 | 480 | 2 | 1 |
| escalate_to_human | 1 | 2 | 1 | 6 | 0 | 516 | 1 |

### jev-1.13

| Threshold | Auto-handled | Accuracy on auto-handled |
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
| book_class | 505 | 0 | 1 | 1 | 1 | 8 | 0 |
| cancel_booking | 1 | 477 | 8 | 1 | 1 | 7 | 0 |
| reschedule | 3 | 0 | 495 | 0 | 0 | 1 | 0 |
| membership_question | 1 | 1 | 1 | 460 | 3 | 5 | 0 |
| discount_code | 0 | 1 | 3 | 3 | 486 | 3 | 0 |
| escalate_to_human | 1 | 0 | 0 | 2 | 0 | 524 | 0 |

### kev-0.8b-local

| Threshold | Auto-handled | Accuracy on auto-handled |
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
| book_class | 450 | 2 | 31 | 5 | 3 | 25 | 0 |
| cancel_booking | 55 | 350 | 46 | 2 | 8 | 34 | 0 |
| reschedule | 33 | 1 | 464 | 1 | 0 | 0 | 0 |
| membership_question | 15 | 65 | 19 | 335 | 5 | 32 | 0 |
| discount_code | 8 | 0 | 10 | 5 | 447 | 26 | 0 |
| escalate_to_human | 7 | 6 | 15 | 7 | 7 | 485 | 0 |

### kev-4b

| Threshold | Auto-handled | Accuracy on auto-handled |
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
| book_class | 480 | 7 | 11 | 5 | 5 | 8 | 0 |
| cancel_booking | 5 | 460 | 24 | 2 | 2 | 2 | 0 |
| reschedule | 4 | 5 | 487 | 1 | 0 | 2 | 0 |
| membership_question | 5 | 18 | 11 | 430 | 0 | 7 | 0 |
| discount_code | 0 | 0 | 8 | 6 | 480 | 2 | 0 |
| escalate_to_human | 1 | 9 | 2 | 5 | 2 | 508 | 0 |
