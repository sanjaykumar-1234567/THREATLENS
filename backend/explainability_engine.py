"""
THREATLENS 3.0 - Explainable AI Threat Investigator (Native XGBoost Contributions)

Uses XGBoost's native TreeSHAP-style path-dependent feature contributions
(booster.predict(dmatrix, pred_contribs=True)) without external SHAP or
scikit-learn packages.

Key guarantees:
- Verifies that sum(feature_contributions) + bias == raw_margin for every record.
- Maps 194 encoded feature contributions back to the 42 original UNSW-NB15
  features by summing one-hot contributions for proto, service, and state
  (preserving exact additivity).
- Clearly distinguishes raw log-odds margin contributions from sigmoid
  probabilities.
"""

import json
import math
from pathlib import Path
from typing import Any

import numpy as np
import xgboost as xgb


PROJECT_ROOT = Path(__file__).resolve().parent.parent
X_TRAIN_PATH = PROJECT_ROOT / "backend" / "processed" / "X_train.npy"
METADATA_PATH = PROJECT_ROOT / "backend" / "processed" / "feature_metadata.json"

GLOBAL_SAMPLE_SIZE = 5000


def _sigmoid(x: float) -> float:
    if x >= 0:
        z = math.exp(-x)
        return 1.0 / (1.0 + z)
    z = math.exp(x)
    return z / (1.0 + z)


class ExplainabilityEngine:
    """Computes local and global native XGBoost feature contributions."""

    def __init__(self) -> None:
        self.ready: bool = False
        self.error: str | None = None
        self.global_summary: list[dict[str, Any]] = []
        self.global_sample_size: int = 0
        self.global_bias: float = 0.0

    def compute_global_summary(
        self, booster: xgb.Booster, metadata: dict[str, Any]
    ) -> None:
        """
        Compute mean absolute margin contribution per original 42 feature
        using a deterministic strided sample of X_train.npy.
        """
        try:
            if not X_TRAIN_PATH.exists():
                raise FileNotFoundError(f"Missing training matrix: {X_TRAIN_PATH}")

            encoded_cols: list[str] = metadata["encoded_feature_columns"]
            X_full = np.load(X_TRAIN_PATH, mmap_mode="r")
            stride = max(1, int(X_full.shape[0]) // GLOBAL_SAMPLE_SIZE)
            X_sub = np.asarray(X_full[::stride][:GLOBAL_SAMPLE_SIZE], dtype=np.float32)

            dmat = xgb.DMatrix(X_sub, feature_names=encoded_cols)
            contribs = booster.predict(dmat, pred_contribs=True)

            # Group 194 encoded contributions back to 42 original features
            group_map = self._build_feature_group_map(metadata)
            summary_items: list[dict[str, Any]] = []

            for orig_name, col_indices in group_map.items():
                grouped = np.sum(contribs[:, col_indices], axis=1)
                summary_items.append(
                    {
                        "feature": orig_name,
                        "mean_abs_contribution": round(float(np.mean(np.abs(grouped))), 6),
                        "mean_contribution": round(float(np.mean(grouped)), 6),
                    }
                )

            summary_items.sort(key=lambda x: x["mean_abs_contribution"], reverse=True)
            self.global_summary = summary_items
            self.global_sample_size = int(X_sub.shape[0])
            self.global_bias = round(float(np.mean(contribs[:, -1])), 6)
            self.ready = True
            self.error = None
        except Exception as exc:  # noqa: BLE001
            self.ready = False
            self.error = str(exc)

    @staticmethod
    def _build_feature_group_map(metadata: dict[str, Any]) -> dict[str, list[int]]:
        """Map each of the 42 original features to its encoded column indices."""
        encoded_cols: list[str] = metadata["encoded_feature_columns"]
        num_cols: list[str] = metadata["numerical_features"]
        cat_cols: list[str] = metadata["categorical_features"]
        col_to_idx = {name: i for i, name in enumerate(encoded_cols)}

        group_map: dict[str, list[int]] = {}
        for col in num_cols:
            group_map[col] = [col_to_idx[col]]

        for cat_col in cat_cols:
            prefix = f"{cat_col}_"
            group_map[cat_col] = [
                i for i, name in enumerate(encoded_cols) if name.startswith(prefix)
            ]
        return group_map

    def explain_record(
        self,
        raw_record: dict[str, Any],
        encoded_array: np.ndarray,
        booster: xgb.Booster,
        metadata: dict[str, Any],
        threshold: float,
        top_n: int = 12,
    ) -> dict[str, Any]:
        """
        Compute native XGBoost contributions for a single preprocessed record
        and verify additivity against the raw model margin.
        """
        encoded_cols: list[str] = metadata["encoded_feature_columns"]
        dmat = xgb.DMatrix(encoded_array, feature_names=encoded_cols)

        contribs = booster.predict(dmat, pred_contribs=True)[0]
        raw_margin = float(booster.predict(dmat, output_margin=True)[0])
        prob = float(booster.predict(dmat)[0])

        feature_contribs = contribs[:-1]
        bias = float(contribs[-1])
        contrib_sum = float(np.sum(feature_contribs) + bias)
        margin_diff = abs(contrib_sum - raw_margin)

        group_map = self._build_feature_group_map(metadata)
        grouped_items: list[dict[str, Any]] = []

        for orig_name, col_indices in group_map.items():
            val = float(np.sum(feature_contribs[col_indices]))
            grouped_items.append(
                {
                    "feature": orig_name,
                    "feature_value": raw_record.get(orig_name),
                    "contribution": round(val, 6),
                    "abs_contribution": round(abs(val), 6),
                    "direction": "Attack (+)" if val >= 0 else "Normal (-)",
                }
            )

        grouped_items.sort(key=lambda x: x["abs_contribution"], reverse=True)
        positives = [item for item in grouped_items if item["contribution"] > 0][:top_n]
        negatives = [item for item in grouped_items if item["contribution"] < 0][:top_n]

        return {
            "method": "Native XGBoost Feature Contributions (pred_contribs=True)",
            "note": (
                "Contributions are in raw log-odds margin units, not direct probability "
                "percentages. Summing all feature contributions plus the bias equals the "
                "raw model margin; sigmoid(raw_margin) equals the attack probability."
            ),
            "prediction": "Attack" if prob >= threshold else "Normal",
            "attack_probability": round(prob, 6),
            "classification_threshold": threshold,
            "bias_margin": round(bias, 6),
            "raw_margin": round(raw_margin, 6),
            "sigmoid_from_margin": round(_sigmoid(raw_margin), 6),
            "additivity_check": {
                "sum_contributions_plus_bias": round(contrib_sum, 6),
                "raw_margin": round(raw_margin, 6),
                "abs_difference": round(margin_diff, 8),
                "verified": margin_diff < 1e-3,
            },
            "top_contributions": grouped_items[:top_n],
            "top_positive_contributions": positives,
            "top_negative_contributions": negatives,
            "all_contributions": grouped_items,
        }
