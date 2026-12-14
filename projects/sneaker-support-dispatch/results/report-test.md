# Sneaker Support Dispatch – benchmark report (split: test)

Classifies incoming customer service messages for an online sneaker retailer to route them to automated workflows or human specialists. 301 messages, 4 models. Criteria `77f70f01cf16`, generated 2026-12-14.

![Leaderboard](leaderboard-test.svg)

## Summary

| Model | Run | Strict (95 % CI) | Lenient | Clear | Ambiguous strict / lenient | Macro-F1 | Missed escalations | Auto @ 99 % | p50 / p95 ms | $ per 1,000 | ECE | AUROC |
|---|---|---|---|---|---|---|---|---|---|---|---|---|
| gpt-4o-mini | current | **99.7 %** (98.1–99.9) | 99.7 % | 99.6 % | 100.0 / 100.0 % | 0.996 | 0/92 | – | 723 / 1134 | 0.0790 | – | – |
| jev-1.13 | current | **98.7 %** (96.6–99.5) | 98.7 % | 98.4 % | 100.0 / 100.0 % | 0.985 | 0/92 | 99.0 % (t = 0.58) | 176 / 267 | 0.0328 | 0.007 | 0.987 |
| kev-4b | current | **98.0 %** (95.7–99.1) | 98.7 % | 98.4 % | 96.0 / 100.0 % | 0.978 | 2/92 | 96.3 % (t = 0.46) | 522 / 784 | 0.0190 | 0.120 | 0.983 |
| kev-0.8b-local | current | **87.7 %** (83.5–90.9) | 88.4 % | 86.1 % | 96.0 / 100.0 % | 0.863 | 2/92 | 60.5 % (t = 0.51) | 594 / 659 | 0.0000 | 0.326 | 0.923 |

### How to read this

- **Strict**: the prediction equals the expected label. The 95 % CI (Wilson) shows how much the number could move by chance; when two intervals overlap, the difference is not established.
- **Lenient**: the prediction is one of the acceptable labels. Differs from strict only for ambiguous messages.
- **Clear / Ambiguous**: strict accuracy on messages with one obvious label vs. messages that mix two needs.
- **Missed escalations**: Routing damaged goods or billing errors to automated queues frustrates customers, risks payment chargebacks, and violates return inspection policies.
- **Auto @ 99 %**: the largest share of messages a model can handle on its own while staying at least 99 % correct, by only accepting answers above a confidence threshold t. Only for models that return probabilities.
- **ECE** (expected calibration error): average gap between stated confidence and actual accuracy (0 = perfectly calibrated).
- **AUROC**: how well the confidence separates right from wrong answers (0.5 = coin flip, 1.0 = perfect). High AUROC means a threshold catches the errors.

## Head-to-head (McNemar test)

Compares two models message by message. Only messages where exactly one of them is right count. If both were equally good, these would split 50/50. With 6 comparisons, a difference counts as established at p < 0.0083 (Bonferroni).

| Model A | Model B | Compared | Only A right | Only B right | p-value | Verdict |
|---|---|---|---|---|---|---|
| gpt-4o-mini | jev-1.13 | 301 | 3 | 0 | 0.2500 | no established difference |
| gpt-4o-mini | kev-4b | 301 | 5 | 0 | 0.0625 | no established difference |
| gpt-4o-mini | kev-0.8b-local | 301 | 36 | 0 | < 0.0001 | **gpt-4o-mini is better** |
| jev-1.13 | kev-4b | 301 | 4 | 2 | 0.6875 | no established difference |
| jev-1.13 | kev-0.8b-local | 301 | 34 | 1 | < 0.0001 | **jev-1.13 is better** |
| kev-4b | kev-0.8b-local | 301 | 33 | 2 | < 0.0001 | **kev-4b is better** |

## Details per model

### gpt-4o-mini

Run current · 301 messages · 0 errors · 0 invalid answers · started 2026-12-14 · criteria `77f70f01cf16` · prompt `6883601afc81` · total cost $0.0238

Returns no probabilities, so there is no threshold analysis.

**Confusion matrix** (row = expected, column = predicted)

| | support_escalation | order_status | delivery_issues | returns_and_exchanges | sizing_and_fit | promo_and_discounts | invalid |
|---|---|---|---|---|---|---|---|
| **support_escalation** | **92** | · | · | · | · | · | · |
| **order_status** | · | **42** | · | · | · | · | · |
| **delivery_issues** | · | · | **42** | · | · | · | · |
| **returns_and_exchanges** | · | · | · | **40** | · | · | · |
| **sizing_and_fit** | · | 1 | · | · | **42** | · | · |
| **promo_and_discounts** | · | · | · | · | · | **42** | · |

### jev-1.13

Run current · 301 messages · 0 errors · 0 invalid answers · started 2026-12-14 · criteria `77f70f01cf16` · prompt `41604ed46659` · total cost $0.0099

| Threshold | Handled automatically | Accuracy on those |
|---|---|---|
| 0.30 | 301/301 (100.0 %) | 98.7 % |
| 0.35 | 301/301 (100.0 %) | 98.7 % |
| 0.40 | 301/301 (100.0 %) | 98.7 % |
| 0.45 | 301/301 (100.0 %) | 98.7 % |
| 0.50 | 301/301 (100.0 %) | 98.7 % |
| 0.55 | 299/301 (99.3 %) | 99.0 % |
| 0.60 | 298/301 (99.0 %) | 99.3 % |
| 0.65 | 296/301 (98.3 %) | 99.7 % |
| 0.70 | 295/301 (98.0 %) | 99.7 % |
| 0.75 | 294/301 (97.7 %) | 99.7 % |
| 0.80 | 293/301 (97.3 %) | 99.7 % |
| 0.85 | 291/301 (96.7 %) | 99.7 % |
| 0.90 | 289/301 (96.0 %) | 99.7 % |
| 0.95 | 287/301 (95.3 %) | 99.7 % |

**Confusion matrix** (row = expected, column = predicted)

| | support_escalation | order_status | delivery_issues | returns_and_exchanges | sizing_and_fit | promo_and_discounts | invalid |
|---|---|---|---|---|---|---|---|
| **support_escalation** | **92** | · | · | · | · | · | · |
| **order_status** | 1 | **41** | · | · | · | · | · |
| **delivery_issues** | · | · | **42** | · | · | · | · |
| **returns_and_exchanges** | · | · | · | **40** | · | · | · |
| **sizing_and_fit** | · | 2 | · | · | **41** | · | · |
| **promo_and_discounts** | · | · | 1 | · | · | **41** | · |

### kev-4b

Run current · 301 messages · 0 errors · 0 invalid answers · started 2026-12-14 · criteria `77f70f01cf16` · prompt `41604ed46659` · total cost $0.0057

| Threshold | Handled automatically | Accuracy on those |
|---|---|---|
| 0.30 | 301/301 (100.0 %) | 98.0 % |
| 0.35 | 298/301 (99.0 %) | 98.3 % |
| 0.40 | 295/301 (98.0 %) | 98.6 % |
| 0.45 | 291/301 (96.7 %) | 99.0 % |
| 0.50 | 287/301 (95.3 %) | 100.0 % |
| 0.55 | 281/301 (93.4 %) | 100.0 % |
| 0.60 | 275/301 (91.4 %) | 100.0 % |
| 0.65 | 270/301 (89.7 %) | 100.0 % |
| 0.70 | 265/301 (88.0 %) | 100.0 % |
| 0.75 | 261/301 (86.7 %) | 100.0 % |
| 0.80 | 248/301 (82.4 %) | 100.0 % |
| 0.85 | 211/301 (70.1 %) | 100.0 % |
| 0.90 | 164/301 (54.5 %) | 100.0 % |
| 0.95 | 72/301 (23.9 %) | 100.0 % |

**Confusion matrix** (row = expected, column = predicted)

| | support_escalation | order_status | delivery_issues | returns_and_exchanges | sizing_and_fit | promo_and_discounts | invalid |
|---|---|---|---|---|---|---|---|
| **support_escalation** | **90** | · | 1 | 1 | · | · | · |
| **order_status** | · | **42** | · | · | · | · | · |
| **delivery_issues** | · | · | **42** | · | · | · | · |
| **returns_and_exchanges** | · | · | · | **40** | · | · | · |
| **sizing_and_fit** | · | 1 | · | · | **42** | · | · |
| **promo_and_discounts** | · | 1 | 1 | · | 1 | **39** | · |

### kev-0.8b-local

Run current · 301 messages · 0 errors · 0 invalid answers · started 2026-12-14 · criteria `77f70f01cf16` · prompt `41604ed46659` · total cost $0.0000

| Threshold | Handled automatically | Accuracy on those |
|---|---|---|
| 0.30 | 282/301 (93.7 %) | 91.5 % |
| 0.35 | 263/301 (87.4 %) | 94.7 % |
| 0.40 | 233/301 (77.4 %) | 97.4 % |
| 0.45 | 213/301 (70.8 %) | 98.1 % |
| 0.50 | 186/301 (61.8 %) | 97.8 % |
| 0.55 | 159/301 (52.8 %) | 100.0 % |
| 0.60 | 126/301 (41.9 %) | 100.0 % |
| 0.65 | 95/301 (31.6 %) | 100.0 % |
| 0.70 | 61/301 (20.3 %) | 100.0 % |
| 0.75 | 27/301 (9.0 %) | 100.0 % |
| 0.80 | 12/301 (4.0 %) | 100.0 % |
| 0.85 | 2/301 (0.7 %) | 100.0 % |
| 0.90 | 0/301 (0.0 %) | – |
| 0.95 | 0/301 (0.0 %) | – |

**Confusion matrix** (row = expected, column = predicted)

| | support_escalation | order_status | delivery_issues | returns_and_exchanges | sizing_and_fit | promo_and_discounts | invalid |
|---|---|---|---|---|---|---|---|
| **support_escalation** | **90** | · | · | 1 | 1 | · | · |
| **order_status** | · | **42** | · | · | · | · | · |
| **delivery_issues** | 2 | 7 | **33** | · | · | · | · |
| **returns_and_exchanges** | 2 | 1 | · | **30** | 7 | · | · |
| **sizing_and_fit** | 1 | 3 | 1 | · | **38** | · | · |
| **promo_and_discounts** | 3 | 8 | · | · | · | **31** | · |
