# THREATLENS ML Improvement Experiment Report

All experiments were conducted **strictly on the 85%/15% training/validation split** (`149,040` train / `26,301` validation).
The official untouched test set (`X_test.npy` / `y_test.npy`) was **never** loaded or used.

## 1. Validation Comparison at Default Threshold (0.50)

| Experiment | Group | Best Iter | LogLoss | ROC-AUC | Accuracy | Precision | Recall | F1 | FPR | FNR | sttl+ct_state_ttl Gain % |
| --- | --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| `exp0_baseline` | Baseline | 497 | 0.0886 | 0.9941 | 95.95% | 96.30% | 97.80% | 97.05% | 8.01% | 2.20% | 72.65% |
| `exp1_reg_d4_c05_a05_l2` | Regularization | 1198 | 0.0954 | 0.9931 | 95.63% | 96.09% | 97.55% | 96.81% | 8.45% | 2.45% | 55.69% |
| `exp2_reg_d4_c06_a10_l5` | Regularization | 1199 | 0.0959 | 0.9930 | 95.65% | 96.07% | 97.60% | 96.83% | 8.51% | 2.40% | 52.23% |
| `exp3_reg_d5_c05_a05_l2` | Regularization | 1199 | 0.0918 | 0.9936 | 95.88% | 96.28% | 97.72% | 96.99% | 8.05% | 2.28% | 56.64% |
| `exp4_reg_d5_c06_a10_l5` | Regularization | 1198 | 0.0927 | 0.9935 | 95.75% | 96.11% | 97.70% | 96.90% | 8.42% | 2.30% | 57.15% |
| `exp5_reg_d5_c05_a10_l5` | Regularization | 1199 | 0.0929 | 0.9935 | 95.80% | 96.16% | 97.73% | 96.94% | 8.32% | 2.27% | 53.42% |
| `exp6_weight_065_d5` | Class Weighting | 1199 | 0.0944 | 0.9935 | 95.65% | 97.08% | 96.51% | 96.79% | 6.19% | 3.49% | 52.63% |
| `exp7_weight_050_d5` | Class Weighting | 1196 | 0.0981 | 0.9935 | 95.29% | 97.55% | 95.48% | 96.50% | 5.11% | 4.52% | 49.48% |
| `exp8_weight_065_d4` | Class Weighting | 1199 | 0.0987 | 0.9929 | 95.34% | 97.04% | 96.08% | 96.56% | 6.24% | 3.92% | 52.70% |

## 2. Best Threshold Trade-offs (Swept 0.30 – 0.85 on Validation)

For each model, the table below shows the threshold achieving the highest F1 score and the lowest threshold keeping `FPR <= 4.0%` while maximizing Recall:

| Experiment | Best-F1 Thresh | Best F1 | Recall @ Best-F1 | FPR @ Best-F1 | Low-FPR Thresh (<=4%) | Recall @ Low-FPR | FPR @ Low-FPR | FNR @ Low-FPR |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| `exp0_baseline` | 0.55 | 97.07% | 97.28% | 6.71% | 0.70 | 94.90% | 3.82% | 5.10% |
| `exp1_reg_d4_c05_a05_l2` | 0.55 | 96.83% | 97.01% | 7.14% | 0.75 | 92.74% | 3.13% | 7.26% |
| `exp2_reg_d4_c06_a10_l5` | 0.50 | 96.83% | 97.60% | 8.51% | 0.75 | 92.74% | 3.19% | 7.26% |
| `exp3_reg_d5_c05_a05_l2` | 0.55 | 97.00% | 97.21% | 6.87% | 0.75 | 93.29% | 2.96% | 6.71% |
| `exp4_reg_d5_c06_a10_l5` | 0.55 | 96.92% | 97.18% | 7.17% | 0.75 | 93.32% | 3.06% | 6.68% |
| `exp5_reg_d5_c05_a10_l5` | 0.50 | 96.94% | 97.73% | 8.32% | 0.75 | 93.16% | 3.10% | 6.84% |
| `exp6_weight_065_d5` | 0.40 | 96.95% | 97.79% | 8.38% | 0.65 | 93.62% | 3.44% | 6.38% |
| `exp7_weight_050_d5` | 0.40 | 96.91% | 97.10% | 7.04% | 0.60 | 93.49% | 3.25% | 6.51% |
| `exp8_weight_065_d4` | 0.40 | 96.77% | 97.58% | 8.71% | 0.65 | 93.06% | 3.45% | 6.94% |

## 3. Feature Importance Concentration (Gain)

| Experiment | Active Split Features | `sttl` Gain % | `ct_state_ttl` Gain % | Combined Top-2 % | Top 3 Gain Features |
| --- | ---: | ---: | ---: | ---: | --- |
| `exp0_baseline` | 62 | 48.00% | 24.64% | 72.65% | `sttl` (2419.33), `ct_state_ttl` (1241.96), `dttl` (205.77) |
| `exp1_reg_d4_c05_a05_l2` | 61 | 38.09% | 17.59% | 55.69% | `sttl` (2624.37), `ct_state_ttl` (1212.08), `dttl` (638.95) |
| `exp2_reg_d4_c06_a10_l5` | 56 | 37.21% | 15.01% | 52.23% | `sttl` (2609.14), `ct_state_ttl` (1052.61), `state_REQ` (591.18) |
| `exp3_reg_d5_c05_a05_l2` | 60 | 38.31% | 18.33% | 56.64% | `sttl` (2408.54), `ct_state_ttl` (1152.64), `dttl` (669.19) |
| `exp4_reg_d5_c06_a10_l5` | 57 | 41.97% | 15.18% | 57.15% | `sttl` (2506.78), `ct_state_ttl` (907.0), `dttl` (422.83) |
| `exp5_reg_d5_c05_a10_l5` | 58 | 36.47% | 16.95% | 53.42% | `sttl` (2278.72), `ct_state_ttl` (1059.3), `dttl` (656.36) |
| `exp6_weight_065_d5` | 59 | 36.16% | 16.46% | 52.63% | `sttl` (1903.29), `ct_state_ttl` (866.42), `dttl` (437.37) |
| `exp7_weight_050_d5` | 59 | 34.57% | 14.91% | 49.48% | `sttl` (1654.39), `ct_state_ttl` (713.43), `dttl` (383.07) |
| `exp8_weight_065_d4` | 61 | 36.38% | 16.32% | 52.70% | `sttl` (1987.78), `ct_state_ttl` (891.53), `dttl` (450.13) |
