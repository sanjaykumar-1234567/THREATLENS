"""
THREATLENS - Unsupervised Statistical Anomaly Detection Engine

Implements a robust, label-free statistical anomaly detector using NumPy and
Pandas only (no scikit-learn, no XGBoost probabilities, no ground-truth labels).

Methodology:
1. Applies a variance-stabilizing log transform t(x) = sign(x) * log1p(|x|) to
   handle heavy-tailed and zero-inflated UNSW-NB15 numerical traffic features.
2. Computes per-feature median and Median Absolute Deviation (MAD) from the
   unlabeled training feature matrix (backend/processed/X_train.npy).
   For zero-heavy features where MAD == 0, falls back to 1.2533 * MeanAD
   around the median so zero-inflated columns remain informative.
3. Scores each record via capped robust z-scores (capped at Z_MAX = 15.0) so a
   single extreme spike cannot distort the entire scoring system.
4. Aggregates the top-5 feature deviations using Root Mean Square (RMS) and
   maps to [0, 1) via score = 1 - exp(-rms_top5 / 3.5).
"""

import json
import math
from pathlib import Path
from typing import Any

import numpy as np


PROJECT_ROOT = Path(__file__).resolve().parent.parent
X_TRAIN_PATH = PROJECT_ROOT / "backend" / "processed" / "X_train.npy"
METADATA_PATH = PROJECT_ROOT / "backend" / "processed" / "feature_metadata.json"

Z_MAX = 15.0
TOP_K_FEATURES = 5
SCORE_SCALE = 3.5
DEFAULT_ANOMALY_THRESHOLD = 0.55


class StatisticalAnomalyEngine:
    """Unsupervised Median/MAD statistical anomaly detector."""

    def __init__(self) -> None:
        self.ready: bool = False
        self.error: str | None = None
        self.numerical_features: list[str] = []
        self.baseline_sample_count: int = 0
        self.raw_medians: np.ndarray = np.array([], dtype=np.float64)
        self.transformed_medians: np.ndarray = np.array([], dtype=np.float64)
        self.robust_scales: np.ndarray = np.array([], dtype=np.float64)

    def fit_from_training_baseline(self) -> None:
        """
        Build the unsupervised statistical baseline from the numerical columns
        of backend/processed/X_train.npy (never using y_train or attack_cat).
        """
        try:
            if not METADATA_PATH.exists():
                raise FileNotFoundError(f"Missing feature metadata: {METADATA_PATH}")
            if not X_TRAIN_PATH.exists():
                raise FileNotFoundError(f"Missing training matrix: {X_TRAIN_PATH}")

            metadata = json.loads(METADATA_PATH.read_text(encoding="utf-8"))
            num_cols: list[str] = metadata["numerical_features"]
            n_num = len(num_cols)

            X_full = np.load(X_TRAIN_PATH, mmap_mode="r")
            X_num = np.asarray(X_full[:, :n_num], dtype=np.float64)

            # Replace any unexpected non-finite values defensively
            if not np.all(np.isfinite(X_num)):
                X_num = np.nan_to_num(X_num, nan=0.0, posinf=0.0, neginf=0.0)

            raw_medians = np.median(X_num, axis=0)

            # Log-compress skewed / zero-heavy traffic features
            transformed = np.sign(X_num) * np.log1p(np.abs(X_num))
            trans_medians = np.median(transformed, axis=0)
            mad = np.median(np.abs(transformed - trans_medians), axis=0)

            # Consistent robust scale (1.4826 * MAD); fallback to MeanAD when MAD == 0
            scales = 1.4826 * mad
            zero_mad_mask = mad == 0
            if np.any(zero_mad_mask):
                mean_ad = np.mean(
                    np.abs(transformed[:, zero_mad_mask] - trans_medians[zero_mad_mask]),
                    axis=0,
                )
                scales[zero_mad_mask] = 1.2533 * mean_ad

            self.numerical_features = num_cols
            self.baseline_sample_count = int(X_num.shape[0])
            self.raw_medians = raw_medians
            self.transformed_medians = trans_medians
            self.robust_scales = scales
            self.ready = True
            self.error = None
        except Exception as exc:  # noqa: BLE001
            self.ready = False
            self.error = str(exc)

    def get_info(self) -> dict[str, Any]:
        """Return methodology, parameters, and known limitations."""
        return {
            "engine_name": "Robust Log-MAD Statistical Anomaly Detector",
            "method": "Unsupervised Median / MAD Modified Z-Score (top-5 RMS aggregation)",
            "ready": self.ready,
            "error": self.error,
            "baseline_dataset": "UNSW-NB15 training set (unlabeled numerical features only)",
            "baseline_samples": self.baseline_sample_count,
            "numerical_feature_count": len(self.numerical_features),
            "default_threshold": DEFAULT_ANOMALY_THRESHOLD,
            "scoring_formula": (
                "t(x) = sign(x) * log1p(|x|); "
                "z_j = min(|t(x_j) - med_j| / scale_j, 15.0); "
                "rms_top5 = sqrt(mean(top_5(z)^2)); "
                "score = 1 - exp(-rms_top5 / 3.5)"
            ),
            "parameters": {
                "z_cap": Z_MAX,
                "top_k_features": TOP_K_FEATURES,
                "score_scale": SCORE_SCALE,
            },
            "limitations": [
                "Evaluates numerical traffic features only; rare categorical combinations (proto/service/state) are not scored directly.",
                "Univariate per-feature deviations cannot detect subtle multi-feature correlations that individually stay near normal medians.",
                "Baseline is anchored to UNSW-NB15 training traffic; different enterprise network baselines would require recalibration.",
            ],
        }

    @staticmethod
    def classify_severity(score: float, threshold: float) -> str:
        """Map anomaly score relative to the active threshold to a severity tier."""
        if score < threshold * 0.75:
            return "Low"
        if score < threshold:
            return "Moderate"
        critical_cutoff = min(0.95, threshold + (1.0 - threshold) * 0.55)
        if score >= critical_cutoff:
            return "Critical"
        return "High"

    def analyze_batch(
        self,
        records: list[dict[str, Any]],
        threshold: float = DEFAULT_ANOMALY_THRESHOLD,
    ) -> dict[str, Any]:
        """
        Score a batch of raw UNSW-NB15 traffic records without using labels
        or XGBoost outputs.
        """
        if not self.ready:
            raise RuntimeError(self.error or "Anomaly engine baseline is not loaded.")

        n_records = len(records)
        n_features = len(self.numerical_features)
        matrix = np.zeros((n_records, n_features), dtype=np.float64)

        for row_idx, rec in enumerate(records):
            for col_idx, col in enumerate(self.numerical_features):
                val = rec[col]
                num_val = float(val)
                if not math.isfinite(num_val):
                    raise ValueError(
                        f"Record {row_idx}: feature '{col}' has non-finite value {val!r}."
                    )
                matrix[row_idx, col_idx] = num_val

        # Apply identical log1p compression and capped robust z-scoring
        transformed = np.sign(matrix) * np.log1p(np.abs(matrix))
        valid_scale = self.robust_scales > 0
        safe_scales = np.where(valid_scale, self.robust_scales, 1.0)

        z_scores = np.abs(transformed - self.transformed_medians) / safe_scales
        z_scores[:, ~valid_scale] = 0.0
        z_scores = np.minimum(z_scores, Z_MAX)

        # Aggregate top-K feature deviations per record
        k = min(TOP_K_FEATURES, n_features)
        top_k_indices = np.argpartition(z_scores, -k, axis=1)[:, -k:]

        results: list[dict[str, Any]] = []
        severity_counts = {"Low": 0, "Moderate": 0, "High": 0, "Critical": 0}
        global_feature_contrib: dict[str, float] = {}
        anomalous_count = 0
        score_sum = 0.0
        max_score = 0.0

        for i in range(n_records):
            # Sort the top-k indices descending by z-score
            row_top_idx = top_k_indices[i]
            row_top_idx = row_top_idx[np.argsort(-z_scores[i, row_top_idx])]
            top_z = z_scores[i, row_top_idx]

            rms_top_k = float(np.sqrt(np.mean(top_z**2)))
            score = float(1.0 - math.exp(-rms_top_k / SCORE_SCALE))
            score_rounded = round(score, 6)

            is_anomalous = score >= threshold
            classification = "Anomalous" if is_anomalous else "Normal"
            severity = self.classify_severity(score, threshold)

            if is_anomalous:
                anomalous_count += 1
            severity_counts[severity] += 1
            score_sum += score
            if score > max_score:
                max_score = score

            contributors = []
            for idx in row_top_idx:
                feat_name = self.numerical_features[int(idx)]
                feat_z = float(z_scores[i, int(idx)])
                if is_anomalous:
                    global_feature_contrib[feat_name] = (
                        global_feature_contrib.get(feat_name, 0.0) + feat_z
                    )
                contributors.append(
                    {
                        "feature": feat_name,
                        "value": float(matrix[i, int(idx)]),
                        "baseline_median": float(self.raw_medians[int(idx)]),
                        "robust_z": round(feat_z, 3),
                    }
                )

            results.append(
                {
                    "anomaly_score": score_rounded,
                    "classification": classification,
                    "severity": severity,
                    "top_contributors": contributors,
                }
            )

        normal_count = n_records - anomalous_count
        anomaly_pct = round((anomalous_count / n_records) * 100, 2) if n_records else 0.0
        mean_score = round(score_sum / n_records, 6) if n_records else 0.0

        # Rank features contributing most across anomalous records (or all if 0 anomalous)
        if not global_feature_contrib:
            mean_z_per_col = np.mean(z_scores, axis=0)
            for col_idx, feat_name in enumerate(self.numerical_features):
                global_feature_contrib[feat_name] = float(mean_z_per_col[col_idx])

        top_global = sorted(
            global_feature_contrib.items(), key=lambda item: item[1], reverse=True
        )[:10]

        return {
            "threshold": threshold,
            "summary": {
                "total_records": n_records,
                "normal_count": normal_count,
                "anomalous_count": anomalous_count,
                "anomaly_percentage": anomaly_pct,
                "mean_score": mean_score,
                "max_score": round(max_score, 6),
                "severity_summary": severity_counts,
                "top_contributing_features": [
                    {"feature": name, "cumulative_z": round(val, 3)}
                    for name, val in top_global
                ],
            },
            "results": results,
        }
