"""
THREATLENS 3.0 - Adaptive Composite Risk Scoring Engine

Combines three transparent signals onto a unified 0-100 prioritization scale:
1. XGBoost Attack Probability (0-100)
2. Statistical Anomaly Score (0-100)
3. Traffic Behavior Indicators (0-100, derived from one-way asymmetry,
   elevated sttl, ct_state_ttl, and repeated-service bursts)

Important:
- Weights are automatically normalized to sum to 1.0.
- The composite score is a triage/prioritization index, NOT a calibrated
  probability. Raw XGBoost probability and anomaly score remain separate.
- Acknowledges that XGBoost probability and statistical anomaly score may
  correlate on extreme sttl / ct_state_ttl flows.
"""

from typing import Any


DEFAULT_WEIGHT_XGB = 0.55
DEFAULT_WEIGHT_ANOMALY = 0.30
DEFAULT_WEIGHT_TRAFFIC = 0.15


def normalize_weights(
    w_xgb: float, w_anomaly: float, w_traffic: float
) -> tuple[float, float, float]:
    """Normalize non-negative weights so they sum strictly to 1.0."""
    wx = max(0.0, float(w_xgb))
    wa = max(0.0, float(w_anomaly))
    wt = max(0.0, float(w_traffic))
    total = wx + wa + wt
    if total <= 0.0:
        return DEFAULT_WEIGHT_XGB, DEFAULT_WEIGHT_ANOMALY, DEFAULT_WEIGHT_TRAFFIC
    return wx / total, wa / total, wt / total


def compute_traffic_indicator_score(record: dict[str, Any]) -> tuple[float, list[str]]:
    """
    Compute a 0-100 heuristic behavioral indicator score from raw flow attributes.
    """
    score = 0.0
    triggers: list[str] = []

    spkts = float(record.get("spkts", 0))
    dpkts = float(record.get("dpkts", 0))
    sttl = float(record.get("sttl", 0))
    ct_state_ttl = float(record.get("ct_state_ttl", 0))
    ct_srv_src = float(record.get("ct_srv_src", 0))

    if dpkts == 0 and spkts >= 2:
        score += 25.0
        triggers.append("One-way flow (dpkts=0)")

    if sttl >= 200:
        score += 25.0
        triggers.append(f"High sttl ({int(sttl)})")

    if ct_state_ttl >= 2:
        score += 25.0
        triggers.append(f"Elevated ct_state_ttl ({int(ct_state_ttl)})")

    if ct_srv_src >= 10:
        score += 25.0
        triggers.append(f"High service burst ct_srv_src ({int(ct_srv_src)})")

    return min(100.0, score), triggers


def classify_composite_tier(score: float) -> str:
    """Map 0-100 composite risk score to triage tier."""
    if score >= 85.0:
        return "Critical"
    if score >= 60.0:
        return "High"
    if score >= 30.0:
        return "Medium"
    return "Low"


def score_batch_risk(
    records: list[dict[str, Any]],
    xgb_probs: list[float],
    xgb_preds: list[str],
    anomaly_scores: list[float],
    anomaly_classes: list[str],
    weight_xgb: float = DEFAULT_WEIGHT_XGB,
    weight_anomaly: float = DEFAULT_WEIGHT_ANOMALY,
    weight_traffic: float = DEFAULT_WEIGHT_TRAFFIC,
) -> dict[str, Any]:
    """Compute composite adaptive risk scores and component breakdowns."""
    nw_xgb, nw_anom, nw_traf = normalize_weights(
        weight_xgb, weight_anomaly, weight_traffic
    )

    tier_counts = {"Low": 0, "Medium": 0, "High": 0, "Critical": 0}
    results: list[dict[str, Any]] = []
    score_sum = 0.0

    for idx, rec in enumerate(records):
        xgb_comp = max(0.0, min(100.0, float(xgb_probs[idx]) * 100.0))
        anom_comp = max(0.0, min(100.0, float(anomaly_scores[idx]) * 100.0))
        traf_comp, triggers = compute_traffic_indicator_score(rec)

        contrib_xgb = nw_xgb * xgb_comp
        contrib_anom = nw_anom * anom_comp
        contrib_traf = nw_traf * traf_comp

        composite = round(min(100.0, max(0.0, contrib_xgb + contrib_anom + contrib_traf)), 2)
        tier = classify_composite_tier(composite)
        tier_counts[tier] += 1
        score_sum += composite

        results.append(
            {
                "record_index": idx,
                "composite_risk_score": composite,
                "risk_tier": tier,
                "raw_xgb_probability": round(float(xgb_probs[idx]), 6),
                "xgb_prediction": xgb_preds[idx],
                "raw_anomaly_score": round(float(anomaly_scores[idx]), 6),
                "anomaly_classification": anomaly_classes[idx],
                "components": {
                    "xgb_score_0_100": round(xgb_comp, 2),
                    "anomaly_score_0_100": round(anom_comp, 2),
                    "traffic_indicator_0_100": round(traf_comp, 2),
                    "weighted_xgb": round(contrib_xgb, 2),
                    "weighted_anomaly": round(contrib_anom, 2),
                    "weighted_traffic": round(contrib_traf, 2),
                },
                "traffic_triggers": triggers,
            }
        )

    n = len(records)
    return {
        "formula": (
            "composite_risk = 100 * (w_xgb * xgb_prob + w_anom * anomaly_score) "
            "+ w_traffic * traffic_indicator_0_100"
        ),
        "disclaimer": (
            "Composite risk score (0-100) is a configurable triage index, not a calibrated "
            "probability. Note that XGBoost probability and statistical anomaly score may "
            "correlate on extreme sttl/ct_state_ttl flows."
        ),
        "normalized_weights": {
            "xgb": round(nw_xgb, 4),
            "anomaly": round(nw_anom, 4),
            "traffic": round(nw_traf, 4),
        },
        "summary": {
            "total_records": n,
            "mean_risk_score": round(score_sum / n, 2) if n else 0.0,
            "tier_counts": tier_counts,
        },
        "results": results,
    }
