# THREATLENS System Architecture

## 1. Data & ML Pipeline
- **Raw Dataset:** `dataset/UNSW_NB15_training-set.csv` (`175,341` rows) & `dataset/UNSW_NB15_testing-set.csv` (`82,332` rows).
- **Preprocessing (`backend/prepare_data.py`):** Excludes `id`, `label`, `attack_cat`; casts `39` numerical features to `float32`; fits one-hot vocabularies for `proto` (`133`), `service` (`13`), `state` (`9`) on training data only (`194` total features); saves arrays and `backend/processed/feature_metadata.json`.
- **Training & Promotion (`backend/train_model.py`, `backend/experiment_tuning.py`):** Native `xgboost.train` + `DMatrix` (no `scikit-learn`). Promoted production model `backend/models/xgboost_intrusion_model.json` (`v2.0.0-exp6_weight_065_d5`, threshold `0.55`). Baseline backups preserved in `backend/models/backups/`.

## 2. Backend Engines & FastAPI (`backend/main.py`)
All engines initialize once at startup via FastAPI `lifespan`:
- **XGBoost Booster:** `GET /api/health`, `GET /api/model-info`, `GET /api/feature-importance`, `POST /api/predict`, `POST /api/predict-batch`.
- **Statistical Anomaly Engine (`backend/anomaly_engine.py`):** `GET /api/anomaly/info`, `POST /api/anomaly/analyze`.
- **Dataset Drift Engine (`backend/drift_engine.py`):** `GET /api/drift/info`, `POST /api/drift/analyze`.
- **Explainability Engine (`backend/explainability_engine.py`):** `GET /api/explain/global`, `POST /api/explain/predict`.
- **Pattern Correlation (`backend/pattern_engine.py`):** `POST /api/patterns/correlate`.
- **Adaptive Risk Engine (`backend/risk_engine.py`):** `POST /api/risk/score`.

## 3. Frontend Architecture (`frontend/src/`)
- **State Contexts:** `BackendContext` (live health, `modelInfo`, retry) and `TrafficAnalysisContext` (shared CSV rows, batch predictions, anomaly scan results, simulation history, drift/pattern/risk reports).
- **Typed API Client:** `frontend/src/services/api.ts` with runtime `localStorage` base URL override (`http://127.0.0.1:8000` default).
- **UI Shell:** Responsive dark navy neon layout (`Sidebar`, `TopNav`, `DashboardLayout`) with Recharts visualizations and zero fabricated metrics.
