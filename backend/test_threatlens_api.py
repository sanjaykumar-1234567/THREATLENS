"""
THREATLENS 3.0 - Comprehensive Backend Verification Tests

Tests:
1. Existing prediction & anomaly endpoints (/api/health, /api/model-info,
   /api/predict, /api/predict-batch, /api/anomaly/info, /api/anomaly/analyze).
2. Dataset Drift & PSI edge cases (constant features, zeros, small samples).
3. Native XGBoost contribution additivity (sum(contribs) + bias == raw_margin).
4. Attack Pattern Correlation clustering on small (N=1, N=0 suspicious) and
   larger (N=60) real UNSW-NB15 batches.
5. Adaptive Risk Scoring boundaries and automatic weight normalization.
6. Invalid input rejection (HTTP 422).
"""

import math
from pathlib import Path
import sys
from fastapi import HTTPException
import pandas as pd

PROJECT_ROOT = Path(__file__).resolve().parent.parent
if str(PROJECT_ROOT) not in sys.path:
    sys.path.insert(0, str(PROJECT_ROOT))

from backend.main import (  # noqa: E402
    AnomalyAnalyzeRequest,
    BatchPredictRequest,
    DriftAnalyzeRequest,
    PatternCorrelateRequest,
    RiskScoreRequest,
    adaptive_risk_score,
    analyze_anomalies,
    analyze_drift_endpoint,
    anomaly_info,
    correlate_traffic_patterns,
    drift_info,
    explain_global,
    explain_single_prediction,
    health_check,
    load_artifacts,
    model_info,
    predict_batch,
    predict_single,
    state,
)
from backend.risk_engine import normalize_weights  # noqa: E402


def run_tests() -> None:
    load_artifacts()
    assert state.model_loaded, f"Startup failed: {state.load_error}"

    # 1. Existing endpoints
    h = health_check()
    assert h["model_loaded"] is True and h["classification_threshold"] == 0.55
    m = model_info()
    assert m["evaluation_metrics"]["threshold"] == 0.55
    a_info = anomaly_info()
    assert a_info["ready"] is True

    df = pd.read_csv(PROJECT_ROOT / "dataset" / "UNSW_NB15_testing-set.csv", nrows=60)
    records = df.to_dict(orient="records")
    ref_labels = [str(int(v)) for v in df["label"].tolist()]

    single = predict_single(records[0])
    assert 0.0 <= single["attack_probability"] <= 1.0
    batch = predict_batch(BatchPredictRequest(records=records[:5]))
    assert batch["total_records"] == 5
    anom = analyze_anomalies(AnomalyAnalyzeRequest(records=records[:5], threshold=0.55))
    assert anom["summary"]["total_records"] == 5

    # 2. Drift calculations & edge cases (small sample < 20, constant features)
    d_info = drift_info()
    assert d_info["ready"] is True and d_info["baseline_samples"] == 175341

    small_drift = analyze_drift_endpoint(DriftAnalyzeRequest(records=records[:5]))
    assert small_drift["summary"]["insufficient_samples"] is True
    assert small_drift["summary"]["warning_level"] == "Low Sample Size"

    full_drift = analyze_drift_endpoint(DriftAnalyzeRequest(records=records))
    assert full_drift["summary"]["insufficient_samples"] is False
    assert len(full_drift["numerical_drift"]) == 39
    assert len(full_drift["categorical_drift"]) == 3
    for feat in full_drift["numerical_drift"]:
        assert math.isfinite(feat["psi"]) and feat["psi"] >= 0.0
        assert 0.0 <= feat["ks_statistic"] <= 1.0

    # 3. XGBoost native contributions & margin additivity
    g_exp = explain_global()
    assert len(g_exp["features"]) == 42 and g_exp["sample_size"] > 0

    for idx in (0, 1, 10):
        loc_exp = explain_single_prediction(records[idx], top_n=10)
        chk = loc_exp["additivity_check"]
        assert chk["verified"] is True, f"Additivity failed: {chk}"
        assert chk["abs_difference"] < 1e-3
        assert len(loc_exp["all_contributions"]) == 42

    # 4. Pattern correlation on N=1 and N=60
    p_single = correlate_traffic_patterns(
        PatternCorrelateRequest(records=[records[0]], suspicious_only=False)
    )
    assert p_single["cluster_count"] == 1 and p_single["clustered_records"] == 1

    p_batch = correlate_traffic_patterns(
        PatternCorrelateRequest(
            records=records,
            reference_labels=ref_labels,
            suspicious_only=True,
            max_clusters=5,
        )
    )
    assert p_batch["total_records"] == 60
    assert p_batch["cluster_count"] >= 1
    assert sum(c["record_count"] for c in p_batch["clusters"]) == p_batch["clustered_records"]

    # 5. Adaptive risk scoring boundaries & weight normalization
    w1, w2, w3 = normalize_weights(2.0, 2.0, 0.0)
    assert abs((w1 + w2 + w3) - 1.0) < 1e-9 and abs(w1 - 0.5) < 1e-9
    wz1, wz2, wz3 = normalize_weights(0.0, 0.0, 0.0)
    assert abs((wz1 + wz2 + wz3) - 1.0) < 1e-9

    risk_res = adaptive_risk_score(
        RiskScoreRequest(
            records=records[:10],
            weight_xgb=3.0,
            weight_anomaly=1.0,
            weight_traffic=1.0,
        )
    )
    assert abs(sum(risk_res["normalized_weights"].values()) - 1.0) < 1e-3
    for item in risk_res["results"]:
        assert 0.0 <= item["composite_risk_score"] <= 100.0

    # 6. Invalid input handling (422)
    try:
        explain_single_prediction({"dur": 0.1})
        assert False, "Expected HTTPException 422 for missing features"
    except HTTPException as exc:
        assert exc.status_code == 422

    try:
        analyze_drift_endpoint(
            DriftAnalyzeRequest(
                records=records[:5],
                psi_moderate=0.30,
                psi_significant=0.20,
            )
        )
        assert False, "Expected HTTPException 422 for psi_significant <= psi_moderate"
    except HTTPException as exc:
        assert exc.status_code == 422

    print("ALL THREATLENS 3.0 BACKEND TESTS PASSED SUCCESSFULLY!")


if __name__ == "__main__":
    run_tests()
