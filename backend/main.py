"""
THREATLENS - FastAPI Backend for Network Intrusion Detection

Serves real-time and batch intrusion predictions using the trained native
XGBoost binary classifier (xgboost.Booster + xgboost.DMatrix) and the exact
preprocessing metadata produced by backend/prepare_data.py.
"""

from contextlib import asynccontextmanager
import json
import math
from pathlib import Path
from typing import Any, Literal

from fastapi import FastAPI, HTTPException, Query
from fastapi.middleware.cors import CORSMiddleware
import numpy as np
import pandas as pd
from pydantic import BaseModel, Field
import xgboost as xgb

from backend.anomaly_engine import (
    DEFAULT_ANOMALY_THRESHOLD,
    StatisticalAnomalyEngine,
)
from backend.drift_engine import (
    DEFAULT_KS_THRESHOLD,
    DEFAULT_PSI_MODERATE,
    DEFAULT_PSI_SIGNIFICANT,
    DatasetDriftEngine,
)
from backend.explainability_engine import ExplainabilityEngine
from backend.pattern_engine import correlate_patterns
from backend.risk_engine import (
    DEFAULT_WEIGHT_ANOMALY,
    DEFAULT_WEIGHT_TRAFFIC,
    DEFAULT_WEIGHT_XGB,
    score_batch_risk,
)


# ---------------------------------------------------------------------------
# Project paths (resolved relative to project root)
# ---------------------------------------------------------------------------
PROJECT_ROOT = Path(__file__).resolve().parent.parent
MODEL_PATH = PROJECT_ROOT / "backend" / "models" / "xgboost_intrusion_model.json"
METRICS_PATH = PROJECT_ROOT / "backend" / "models" / "model_metrics.json"
METADATA_PATH = PROJECT_ROOT / "backend" / "processed" / "feature_metadata.json"

MODEL_NAME = "XGBoost Binary Classifier (UNSW-NB15)"
MODEL_VERSION = "2.0.0-exp6_weight_065_d5"
CLASSIFICATION_THRESHOLD = 0.55


# ---------------------------------------------------------------------------
# Application state container (populated once at startup)
# ---------------------------------------------------------------------------
class AppState:
    booster: xgb.Booster | None = None
    metadata: dict[str, Any] | None = None
    metrics_report: dict[str, Any] | None = None
    model_loaded: bool = False
    load_error: str | None = None


state = AppState()
anomaly_engine = StatisticalAnomalyEngine()
drift_engine = DatasetDriftEngine()
explainability_engine = ExplainabilityEngine()


def load_artifacts() -> None:
    """
    Load the trained XGBoost Booster, feature metadata, and evaluation report
    once at application startup.
    """
    try:
        for path, label in [
            (MODEL_PATH, "trained XGBoost model"),
            (METADATA_PATH, "feature metadata"),
            (METRICS_PATH, "model metrics report"),
        ]:
            if not path.exists():
                raise FileNotFoundError(f"Missing {label} at: {path}")

        metadata = json.loads(METADATA_PATH.read_text(encoding="utf-8"))
        metrics_report = json.loads(METRICS_PATH.read_text(encoding="utf-8"))

        booster = xgb.Booster()
        booster.load_model(str(MODEL_PATH))

        expected_features = int(metadata["n_total_encoded_features"])
        encoded_cols = metadata["encoded_feature_columns"]
        if len(encoded_cols) != expected_features:
            raise ValueError(
                f"Metadata inconsistency: n_total_encoded_features={expected_features}, "
                f"but encoded_feature_columns has {len(encoded_cols)} items."
            )

        if booster.num_features() != expected_features:
            raise ValueError(
                f"Model feature count ({booster.num_features()}) does not match "
                f"feature_metadata.json ({expected_features})."
            )

        state.booster = booster
        state.metadata = metadata
        state.metrics_report = metrics_report
        state.model_loaded = True
        state.load_error = None

        anomaly_engine.fit_from_training_baseline()
        drift_engine.fit_from_training_baseline()
        explainability_engine.compute_global_summary(booster, metadata)
    except Exception as exc:  # noqa: BLE001 - capture startup failure cleanly
        state.booster = None
        state.metadata = None
        state.metrics_report = None
        state.model_loaded = False
        state.load_error = str(exc)


@asynccontextmanager
async def lifespan(_app: FastAPI):
    """Load ML artifacts when FastAPI starts."""
    load_artifacts()
    yield


# ---------------------------------------------------------------------------
# FastAPI app & CORS configuration
# ---------------------------------------------------------------------------
app = FastAPI(
    title="THREATLENS API",
    description=(
        "AI-powered Network Intrusion Detection API using a native XGBoost "
        "binary classifier trained on UNSW-NB15."
    ),
    version="1.0.0",
    lifespan=lifespan,
)

# Allow local React development servers (Vite & Create React App)
app.add_middleware(
    CORSMiddleware,
    allow_origins=[
        "http://localhost:5173",
        "http://127.0.0.1:5173",
        "http://localhost:3000",
        "http://127.0.0.1:3000",
    ],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)


# ---------------------------------------------------------------------------
# Request / Response Schemas
# ---------------------------------------------------------------------------
class BatchPredictRequest(BaseModel):
    records: list[dict[str, Any]] = Field(
        ...,
        min_length=1,
        description="List of raw UNSW-NB15 traffic feature objects.",
    )


class AnomalyAnalyzeRequest(BaseModel):
    records: list[dict[str, Any]] = Field(
        ...,
        min_length=1,
        description="List of raw UNSW-NB15 traffic feature objects.",
    )
    threshold: float = Field(
        default=DEFAULT_ANOMALY_THRESHOLD,
        ge=0.10,
        le=0.95,
        description="Anomaly score cutoff in [0.10, 0.95]. Lower = higher sensitivity.",
    )


class DriftAnalyzeRequest(BaseModel):
    records: list[dict[str, Any]] = Field(
        ...,
        min_length=1,
        description="List of raw UNSW-NB15 traffic feature objects.",
    )
    psi_moderate: float = Field(default=DEFAULT_PSI_MODERATE, gt=0.0, lt=2.0)
    psi_significant: float = Field(default=DEFAULT_PSI_SIGNIFICANT, gt=0.0, lt=5.0)
    ks_threshold: float = Field(default=DEFAULT_KS_THRESHOLD, gt=0.0, le=1.0)


class PatternCorrelateRequest(BaseModel):
    records: list[dict[str, Any]] = Field(..., min_length=1)
    reference_labels: list[str | None] | None = Field(default=None)
    suspicious_only: bool = Field(default=True)
    max_clusters: int = Field(default=6, ge=1, le=10)
    anomaly_threshold: float = Field(default=DEFAULT_ANOMALY_THRESHOLD, ge=0.10, le=0.95)


class RiskScoreRequest(BaseModel):
    records: list[dict[str, Any]] = Field(..., min_length=1)
    weight_xgb: float = Field(default=DEFAULT_WEIGHT_XGB, ge=0.0, le=10.0)
    weight_anomaly: float = Field(default=DEFAULT_WEIGHT_ANOMALY, ge=0.0, le=10.0)
    weight_traffic: float = Field(default=DEFAULT_WEIGHT_TRAFFIC, ge=0.0, le=10.0)
    anomaly_threshold: float = Field(default=DEFAULT_ANOMALY_THRESHOLD, ge=0.10, le=0.95)


# ---------------------------------------------------------------------------
# Preprocessing & Inference Helpers
# ---------------------------------------------------------------------------
def ensure_model_ready() -> tuple[xgb.Booster, dict[str, Any]]:
    """
    Ensure the model and metadata are loaded before handling inference requests.
    """
    if not state.model_loaded or state.booster is None or state.metadata is None:
        detail = state.load_error or "Model artifacts are not loaded."
        raise HTTPException(status_code=503, detail=f"Model unavailable: {detail}")
    return state.booster, state.metadata


def classify_risk_level(probability: float) -> str:
    """
    Map an attack probability [0.0, 1.0] to a human-readable risk level.
    """
    if probability >= 0.90:
        return "Critical"
    if probability >= 0.70:
        return "High"
    if probability >= 0.30:
        return "Medium"
    return "Low"


def validate_raw_records(
    records: list[dict[str, Any]], metadata: dict[str, Any]
) -> pd.DataFrame:
    """
    Validate raw UNSW-NB15 traffic records against the saved schema and
    return a clean DataFrame containing only the expected input features.
    """
    numerical_cols: list[str] = metadata["numerical_features"]
    categorical_cols: list[str] = metadata["categorical_features"]
    required_cols = numerical_cols + categorical_cols

    cleaned_rows: list[dict[str, Any]] = []

    for idx, record in enumerate(records):
        if not isinstance(record, dict):
            raise HTTPException(
                status_code=422,
                detail=f"Record at index {idx} must be a JSON object.",
            )

        missing = [col for col in required_cols if col not in record]
        if missing:
            raise HTTPException(
                status_code=422,
                detail=(
                    f"Record at index {idx} is missing required feature(s): {missing}"
                ),
            )

        cleaned: dict[str, Any] = {}

        # Validate numerical features (reject booleans, nulls, NaN, inf, strings)
        for col in numerical_cols:
            val = record[col]
            if isinstance(val, bool) or val is None:
                raise HTTPException(
                    status_code=422,
                    detail=(
                        f"Record at index {idx}: numerical feature '{col}' "
                        f"must be a finite number, got {type(val).__name__}."
                    ),
                )
            try:
                num_val = float(val)
            except (TypeError, ValueError) as exc:
                raise HTTPException(
                    status_code=422,
                    detail=(
                        f"Record at index {idx}: numerical feature '{col}' "
                        f"could not be converted to a number (got {val!r})."
                    ),
                ) from exc

            if not math.isfinite(num_val):
                raise HTTPException(
                    status_code=422,
                    detail=(
                        f"Record at index {idx}: numerical feature '{col}' "
                        f"must be finite (got {val!r})."
                    ),
                )
            cleaned[col] = np.float32(num_val)

        # Validate categorical features (must be non-empty strings)
        for col in categorical_cols:
            val = record[col]
            if not isinstance(val, str) or not val.strip():
                raise HTTPException(
                    status_code=422,
                    detail=(
                        f"Record at index {idx}: categorical feature '{col}' "
                        f"must be a non-empty string (got {val!r})."
                    ),
                )
            cleaned[col] = val.strip()

        cleaned_rows.append(cleaned)

    return pd.DataFrame(cleaned_rows)


def preprocess_for_inference(
    raw_df: pd.DataFrame, metadata: dict[str, Any]
) -> np.ndarray:
    """
    Apply the exact same preprocessing as backend/prepare_data.py:
    - Cast 39 numerical columns to float32.
    - One-hot encode proto, service, and state using training-only vocabularies.
    - Handle unseen categories safely by mapping them to all-zero dummies.
    - Reindex columns to the exact 194-feature order from feature_metadata.json.
    """
    numerical_cols: list[str] = metadata["numerical_features"]
    categorical_cols: list[str] = metadata["categorical_features"]
    learned_categories: dict[str, list[str]] = metadata["categorical_categories"]
    encoded_cols: list[str] = metadata["encoded_feature_columns"]

    df = raw_df.copy()

    for col in numerical_cols:
        df[col] = df[col].astype(np.float32)

    for col in categorical_cols:
        categories = learned_categories[col]
        vals = df[col].astype(str)
        # Mask unseen categories to NaN so pd.Categorical does not warn,
        # and pd.get_dummies produces all-zero columns for unseen values.
        known_vals = vals.where(vals.isin(categories))
        df[col] = pd.Categorical(known_vals, categories=categories)

    df_encoded = pd.get_dummies(df, columns=categorical_cols, dtype=np.float32)
    df_aligned = df_encoded.reindex(columns=encoded_cols, fill_value=np.float32(0.0))

    return df_aligned.to_numpy(dtype=np.float32)


def run_inference(
    records: list[dict[str, Any]], booster: xgb.Booster, metadata: dict[str, Any]
) -> list[dict[str, Any]]:
    """
    Validate, preprocess, build an XGBoost DMatrix, and return predictions.
    """
    raw_df = validate_raw_records(records, metadata)
    features_arr = preprocess_for_inference(raw_df, metadata)

    encoded_cols: list[str] = metadata["encoded_feature_columns"]
    dmatrix = xgb.DMatrix(features_arr, feature_names=encoded_cols)
    probabilities = booster.predict(dmatrix)

    results: list[dict[str, Any]] = []
    for prob_raw in probabilities:
        prob = float(prob_raw)
        prediction = "Attack" if prob >= CLASSIFICATION_THRESHOLD else "Normal"
        results.append(
            {
                "prediction": prediction,
                "attack_probability": round(prob, 6),
                "risk_level": classify_risk_level(prob),
                "model_name": MODEL_NAME,
            }
        )
    return results


# ---------------------------------------------------------------------------
# API Endpoints
# ---------------------------------------------------------------------------
@app.get("/")
def root() -> dict[str, Any]:
    """API overview endpoint."""
    return {
        "name": "THREATLENS API",
        "description": "Network Intrusion Detection and Threat Intelligence Platform",
        "version": "1.0.0",
        "model_loaded": state.model_loaded,
        "endpoints": {
            "health": "GET /api/health",
            "model_info": "GET /api/model-info",
            "feature_importance": "GET /api/feature-importance",
            "anomaly_info": "GET /api/anomaly/info",
            "anomaly_analyze": "POST /api/anomaly/analyze",
            "drift_info": "GET /api/drift/info",
            "drift_analyze": "POST /api/drift/analyze",
            "explain_global": "GET /api/explain/global",
            "explain_predict": "POST /api/explain/predict",
            "patterns_correlate": "POST /api/patterns/correlate",
            "risk_score": "POST /api/risk/score",
            "predict": "POST /api/predict",
            "predict_batch": "POST /api/predict-batch",
            "docs": "GET /docs",
        },
    }


@app.get("/api/health")
def health_check() -> dict[str, Any]:
    """Report service health and whether the XGBoost model is loaded."""
    if not state.model_loaded or state.booster is None or state.metadata is None:
        return {
            "status": "degraded",
            "model_loaded": False,
            "error": state.load_error,
        }

    return {
        "status": "ok",
        "model_loaded": True,
        "model_name": MODEL_NAME,
        "model_version": MODEL_VERSION,
        "classification_threshold": CLASSIFICATION_THRESHOLD,
        "feature_count": state.booster.num_features(),
        "xgboost_version": xgb.__version__,
    }


@app.get("/api/model-info")
def model_info() -> dict[str, Any]:
    """Return genuine saved evaluation metrics, configuration, and feature details."""
    ensure_model_ready()
    assert state.metrics_report is not None
    assert state.metadata is not None

    return {
        "model_name": MODEL_NAME,
        "model_version": MODEL_VERSION,
        "model_type": state.metrics_report.get("model_type"),
        "xgboost_version": state.metrics_report.get("xgboost_version"),
        "feature_count": state.metrics_report.get("feature_count"),
        "numerical_feature_count": state.metadata.get("n_numerical_features"),
        "categorical_feature_count": state.metadata.get("n_categorical_features"),
        "categorical_features": state.metadata.get("categorical_features"),
        "training_config": state.metrics_report.get("training_config"),
        "evaluation_metrics": state.metrics_report.get("evaluation_metrics"),
    }


@app.get("/api/feature-importance")
def feature_importance(
    importance_type: Literal["gain", "weight", "cover"] = "gain",
    top_n: int = Query(default=20, ge=1, le=194),
) -> dict[str, Any]:
    """
    Return genuine XGBoost feature importance scores from the loaded Booster
    without modifying or retraining the model.
    """
    booster, metadata = ensure_model_ready()
    raw_scores = booster.get_score(importance_type=importance_type)

    ranked = sorted(raw_scores.items(), key=lambda item: item[1], reverse=True)
    top_items = [
        {"feature": name, "score": round(float(score), 6)}
        for name, score in ranked[:top_n]
    ]

    return {
        "model_name": MODEL_NAME,
        "importance_type": importance_type,
        "total_model_features": int(metadata["n_total_encoded_features"]),
        "active_split_features": len(raw_scores),
        "top_n": top_n,
        "features": top_items,
    }


@app.post("/api/predict")
def predict_single(record: dict[str, Any]) -> dict[str, Any]:
    """
    Predict whether a single UNSW-NB15 traffic record is Normal or Attack.
    """
    booster, metadata = ensure_model_ready()
    results = run_inference([record], booster, metadata)
    return results[0]


@app.post("/api/predict-batch")
def predict_batch(payload: BatchPredictRequest) -> dict[str, Any]:
    """
    Predict multiple UNSW-NB15 traffic records and return individual
    predictions alongside summary counts.
    """
    booster, metadata = ensure_model_ready()
    predictions = run_inference(payload.records, booster, metadata)

    attack_count = sum(1 for item in predictions if item["prediction"] == "Attack")
    normal_count = len(predictions) - attack_count

    risk_counts = {"Low": 0, "Medium": 0, "High": 0, "Critical": 0}
    for item in predictions:
        risk_counts[item["risk_level"]] += 1

    return {
        "total_records": len(predictions),
        "normal_count": normal_count,
        "attack_count": attack_count,
        "risk_summary": risk_counts,
        "model_name": MODEL_NAME,
        "predictions": predictions,
    }


@app.get("/api/anomaly/info")
def anomaly_info() -> dict[str, Any]:
    """Return unsupervised statistical anomaly detection methodology and baseline info."""
    return anomaly_engine.get_info()


@app.post("/api/anomaly/analyze")
def analyze_anomalies(payload: AnomalyAnalyzeRequest) -> dict[str, Any]:
    """
    Run unsupervised statistical anomaly detection on a batch of UNSW-NB15
    traffic records (separate from the supervised XGBoost classifier).
    """
    _, metadata = ensure_model_ready()
    if not anomaly_engine.ready:
        raise HTTPException(
            status_code=503,
            detail=f"Anomaly engine unavailable: {anomaly_engine.error}",
        )

    # Validate required 42 input features and reject non-finite values;
    # id, label, and attack_cat are never passed to the anomaly engine.
    clean_df = validate_raw_records(payload.records, metadata)
    clean_records = clean_df.to_dict(orient="records")

    return anomaly_engine.analyze_batch(
        records=clean_records,
        threshold=payload.threshold,
    )


@app.get("/api/drift/info")
def drift_info() -> dict[str, Any]:
    """Return dataset drift methodology, baseline info, and default thresholds."""
    return drift_engine.get_info()


@app.post("/api/drift/analyze")
def analyze_drift_endpoint(payload: DriftAnalyzeRequest) -> dict[str, Any]:
    """Compare incoming traffic records against the UNSW-NB15 training baseline."""
    _, metadata = ensure_model_ready()
    if not drift_engine.ready:
        raise HTTPException(
            status_code=503,
            detail=f"Drift engine unavailable: {drift_engine.error}",
        )
    if payload.psi_significant <= payload.psi_moderate:
        raise HTTPException(
            status_code=422,
            detail="psi_significant must be greater than psi_moderate.",
        )

    clean_df = validate_raw_records(payload.records, metadata)
    clean_records = clean_df.to_dict(orient="records")
    return drift_engine.analyze_drift(
        records=clean_records,
        psi_moderate=payload.psi_moderate,
        psi_significant=payload.psi_significant,
        ks_threshold=payload.ks_threshold,
    )


@app.get("/api/explain/global")
def explain_global() -> dict[str, Any]:
    """Return global mean absolute feature contributions from native XGBoost."""
    ensure_model_ready()
    if not explainability_engine.ready:
        raise HTTPException(
            status_code=503,
            detail=f"Explainability engine unavailable: {explainability_engine.error}",
        )
    return {
        "model_name": MODEL_NAME,
        "model_version": MODEL_VERSION,
        "method": "Native XGBoost Feature Contributions (pred_contribs=True)",
        "sample_size": explainability_engine.global_sample_size,
        "mean_bias_margin": explainability_engine.global_bias,
        "features": explainability_engine.global_summary,
    }


@app.post("/api/explain/predict")
def explain_single_prediction(
    record: dict[str, Any],
    top_n: int = Query(default=12, ge=1, le=42),
) -> dict[str, Any]:
    """Return local native XGBoost feature contributions for a single record."""
    booster, metadata = ensure_model_ready()
    raw_df = validate_raw_records([record], metadata)
    features_arr = preprocess_for_inference(raw_df, metadata)
    clean_rec = raw_df.iloc[0].to_dict()
    return explainability_engine.explain_record(
        raw_record=clean_rec,
        encoded_array=features_arr,
        booster=booster,
        metadata=metadata,
        threshold=CLASSIFICATION_THRESHOLD,
        top_n=top_n,
    )


@app.post("/api/patterns/correlate")
def correlate_traffic_patterns(payload: PatternCorrelateRequest) -> dict[str, Any]:
    """Group traffic records into behavioral clusters using NumPy K-Means++."""
    booster, metadata = ensure_model_ready()
    if not anomaly_engine.ready:
        raise HTTPException(
            status_code=503,
            detail=f"Anomaly engine unavailable: {anomaly_engine.error}",
        )

    raw_df = validate_raw_records(payload.records, metadata)
    clean_records = raw_df.to_dict(orient="records")
    xgb_results = run_inference(payload.records, booster, metadata)
    anom_results = anomaly_engine.analyze_batch(
        records=clean_records,
        threshold=payload.anomaly_threshold,
    )["results"]

    return correlate_patterns(
        records=clean_records,
        xgb_probs=[r["attack_probability"] for r in xgb_results],
        xgb_preds=[r["prediction"] for r in xgb_results],
        anomaly_scores=[r["anomaly_score"] for r in anom_results],
        anomaly_classes=[r["classification"] for r in anom_results],
        reference_labels=payload.reference_labels,
        suspicious_only=payload.suspicious_only,
        max_clusters=payload.max_clusters,
    )


@app.post("/api/risk/score")
def adaptive_risk_score(payload: RiskScoreRequest) -> dict[str, Any]:
    """Compute transparent 0-100 adaptive composite risk scores for a batch."""
    booster, metadata = ensure_model_ready()
    if not anomaly_engine.ready:
        raise HTTPException(
            status_code=503,
            detail=f"Anomaly engine unavailable: {anomaly_engine.error}",
        )

    raw_df = validate_raw_records(payload.records, metadata)
    clean_records = raw_df.to_dict(orient="records")
    xgb_results = run_inference(payload.records, booster, metadata)
    anom_results = anomaly_engine.analyze_batch(
        records=clean_records,
        threshold=payload.anomaly_threshold,
    )["results"]

    return score_batch_risk(
        records=clean_records,
        xgb_probs=[r["attack_probability"] for r in xgb_results],
        xgb_preds=[r["prediction"] for r in xgb_results],
        anomaly_scores=[r["anomaly_score"] for r in anom_results],
        anomaly_classes=[r["classification"] for r in anom_results],
        weight_xgb=payload.weight_xgb,
        weight_anomaly=payload.weight_anomaly,
        weight_traffic=payload.weight_traffic,
    )
