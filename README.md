# THREATLENS — AI-Powered Network Intrusion Detection & Threat Intelligence Platform

THREATLENS is an offline/batch network intrusion detection, statistical anomaly analysis, and ML explainability platform built on the **UNSW-NB15** dataset.

> **Scope Note:** THREATLENS analyzes uploaded UNSW-NB15 CSV traffic records and user-constructed flow payloads. It does not perform live network packet capture.

## Tech Stack
- **Backend:** Python 3.12 (`.venv312`), FastAPI, Native XGBoost (`xgboost.train`, `Booster`, `DMatrix`), NumPy, Pandas
- **Frontend:** React 19, TypeScript, Vite, Tailwind CSS v4, React Router, Recharts, Lucide React

## Production Model (`v2.0.0-exp6_weight_065_d5`)
Evaluated on the untouched official UNSW-NB15 test set (`n = 82,332`, threshold `0.55`):
- **Accuracy:** `90.04%` (`+2.92 pp` vs baseline)
- **Precision:** `86.72%` (`+4.65 pp` vs baseline)
- **Recall:** `96.72%` (`-1.30 pp` vs baseline)
- **F1-Score:** `91.45%` (`+2.11 pp` vs baseline)
- **ROC-AUC:** `0.9836`
- **FPR:** `18.14%` (`6,712` false positives, down from `9,702`)

## Platform Modules
1. **Command Center** (`/`) — Live backend status, saved test-set evaluation metrics, and 2×2 confusion matrix.
2. **Traffic Explorer** (`/traffic-explorer`) — Client-side CSV upload/validation (42 features), chunked batch inference, filtering, sorting, row inspector, and CSV export.
3. **Threat Detection** (`/threat-detection`) — 42-feature structured form and JSON mode with native XGBoost local explanations.
4. **Threat Analytics** (`/threat-analytics`) — Interactive Recharts distributions (`attack_cat`, `proto`, `service`, `state`, risk tiers), post-prediction confusion matrix, and Pearson correlation heatmap.
5. **ML Model Lab** (`/model-lab`) — Model configuration, feature importance (`gain`/`weight`/`cover`), ROC curve, and interactive threshold analysis.
6. **Anomaly Detection** (`/anomaly-detection`) — Unsupervised Robust Log-MAD statistical anomaly engine (`175,341` training baseline).
7. **Simulation Lab** (`/simulation-lab`) — Dual-engine 42-feature flow simulator with illustrative presets and local threshold adjustment.
8. **Drift Monitor** (`/drift-monitor`) — Numerical PSI, Kolmogorov-Smirnov (KS) tests, and categorical drift vs. training baseline.
9. **Explainable AI** (`/explainability`) — Global and local native XGBoost contributions (`pred_contribs=True`) with margin additivity verification.
10. **Pattern Correlation** (`/pattern-correlation`) — Pure NumPy K-Means++ behavioral clustering and cluster similarity graph.
11. **Adaptive Risk** (`/adaptive-risk`) — Configurable 0–100 composite risk prioritization across XGBoost, Anomaly, and Traffic indicators.
12. **Reports & Settings** (`/reports-settings`) — CSV, JSON, and printable HTML/PDF reports, API URL settings, and live system health checks.

## Running Locally

### 1. Start FastAPI Backend
From `c:\Users\projects\THREATLENS`:
```powershell
.\.venv312\Scripts\uvicorn.exe backend.main:app --reload --host 127.0.0.1 --port 8000
```

### 2. Start React Frontend
From `c:\Users\projects\THREATLENS\frontend`:
```powershell
npm install
npm run dev
```

### 3. Run Verification Tests
- Backend suite: `.\.venv312\Scripts\python.exe backend\test_threatlens_api.py`
- Frontend checks: `cd frontend; npm run build; npm run lint`
