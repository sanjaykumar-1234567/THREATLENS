# THREATLENS — Final Read-Only Model Evaluation Report

**Final Evaluation Dataset:** Official untouched UNSW-NB15 test set (`backend/processed/X_test.npy`, `y_test.npy`, `n = 82,332` records: `37,000` Normal, `45,332` Attack).  
This dataset was **never** used for hyperparameter tuning, feature selection, or threshold selection. Both models were evaluated using `booster.predict(dtest)` (matching live FastAPI inference in `backend/main.py`).

---

## 1. Official Test-Set Comparison (Candidate vs. Baseline)

| Metric | Baseline (`xgboost_intrusion_model.json` @ `0.50`) | Candidate (`exp6_weight_065_d5.json` @ `0.55`) | Absolute Change (Candidate − Baseline) |
| --- | ---: | ---: | ---: |
| **Accuracy** | `87.12%` (`0.871217`) | **`90.04%`** (`0.900391`) | **`+2.92 pp`** |
| **Precision** | `82.08%` (`0.820775`) | **`86.72%`** (`0.867234`) | **`+4.65 pp`** |
| **Recall (TPR)** | `98.01%` (`0.980124`) | `96.72%` (`0.967153`) | `-1.30 pp` |
| **F1-Score** | `89.34%` (`0.893400`) | **`91.45%`** (`0.914472`) | **`+2.11 pp`** |
| **ROC-AUC** | `0.9823` (`0.982288`) | **`0.9836`** (`0.983612`) | **`+0.13 pp`** (`+0.001324`) |
| **False Positive Rate (FPR)** | `26.22%` (`0.262216`) | **`18.14%`** (`0.181405`) | **`-8.08 pp`** |
| **False Negative Rate (FNR)** | `1.99%` (`0.019876`) | `3.28%` (`0.032847`) | `+1.30 pp` |

---

## 2. Official Test-Set Confusion Matrices (`n = 82,332`)

### Baseline (`xgboost_intrusion_model.json` @ `0.50`)
| | Predicted Normal | Predicted Attack |
| --- | ---: | ---: |
| **Actual Normal (`37,000`)** | **TN:** `27,298` (`73.78%`) | **FP:** `9,702` (`26.22%`) |
| **Actual Attack (`45,332`)** | **FN:** `901` (`1.99%`) | **TP:** `44,431` (`98.01%`) |

### Candidate (`exp6_weight_065_d5.json` @ `0.55`)
| | Predicted Normal | Predicted Attack |
| --- | ---: | ---: |
| **Actual Normal (`37,000`)** | **TN:** `30,288` (`81.86%`) | **FP:** `6,712` (`18.14%`) |
| **Actual Attack (`45,332`)** | **FN:** `1,489` (`3.28%`) | **TP:** `43,843` (`96.72%`) |

- **False Positives Change:** `9,702` → `6,712` (**`2,990` fewer false alarms**, a **30.82% relative reduction** in false positives).
- **False Negatives Change:** `901` → `1,489` (**`+588` missed attacks**, raising FNR from `1.99%` to `3.28%`).

---

## 3. Validation Split Context (`n = 26,301`, Used for Selection)

For context, these are the validation metrics from `backend/experiments/experiment_results.json` that led to selecting `exp6_weight_065_d5 @ 0.55`:

| Metric | `exp0_baseline @ 0.50` (Val) | `exp6_weight_065_d5 @ 0.55` (Val) |
| --- | ---: | ---: |
| **Accuracy** | `95.95%` | `95.25%` |
| **Precision** | `96.30%` | `97.44%` |
| **Recall** | `97.80%` | `95.54%` |
| **F1-Score** | `97.05%` | `96.48%` |
| **ROC-AUC** | `0.9941` | `0.9935` |
| **FPR** | `8.01%` | `5.36%` |
| **FNR** | `2.20%` | `4.46%` |
| **`sttl + ct_state_ttl` Gain Share** | `72.65%` | `52.63%` |

Because `exp6_weight_065_d5` reduced over-reliance on `sttl` and `ct_state_ttl` (`72.65%` → `52.63%`) and adjusted for the Attack-heavy training prior (`scale_pos_weight = 0.65`), its ranking generalization (`ROC-AUC`) and precision/FPR held up significantly better under the Normal-traffic covariate shift on the official test set.

---

## 4. Recommendation & Limitations

- **Promotion Status:** **PROMOTED TO PRODUCTION** (`v2.0.0-exp6_weight_065_d5`)
  - Production model: `backend/models/xgboost_intrusion_model.json`
  - Production threshold: `0.55` (applied uniformly in `backend/main.py` for `/api/predict` and `/api/predict-batch`)
  - Baseline backups preserved at:
    - `backend/models/backups/xgboost_intrusion_model_baseline.json`
    - `backend/models/backups/model_metrics_baseline.json`
  - Official test-set gains: Accuracy `+2.92 pp` (`90.04%`), Precision `+4.65 pp` (`86.72%`), F1 `+2.11 pp` (`91.45%`), ROC-AUC `+0.0013` (`0.9836`), and **2,990 fewer false positives** (`FPR: 26.22% → 18.14%`), with `Recall = 96.72%` (`FNR = 3.28%`, `+588` missed attacks).
- **Limitations to Note:**
  - **Missed Attacks Trade-off:** `FNR` rises by `+1.30 pp` (`901` → `1,489` missed attacks out of `45,332`). If your SOC policy requires `FNR < 2.5%` over alert reduction, the baseline can be restored from `backend/models/backups/`.
  - **Residual Test FPR (`18.14%`):** Even with regularization and prior weighting, Normal traffic in `UNSW_NB15_testing-set.csv` exhibits substantial covariate shift on `sttl`, `ct_state_ttl`, `dttl`, and `rate`, leaving an `18.14%` FPR.
