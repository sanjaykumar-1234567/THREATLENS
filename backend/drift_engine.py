"""
THREATLENS 3.0 - Dataset Drift & Model Reliability Monitor Engine

Compares incoming UNSW-NB15 traffic records against the actual training
baseline (backend/processed/X_train.npy) using NumPy only:
- Population Stability Index (PSI) with quantile binning and safe Laplace smoothing.
- Two-sample Kolmogorov-Smirnov (KS) statistic with asymptotic p-value.
- Categorical distribution PSI and frequency comparison for proto, service, state.

Note: Drift metrics indicate distribution shift requiring investigation; they
never automatically declare the production model unreliable.
"""

import json
import math
from pathlib import Path
from typing import Any

import numpy as np


PROJECT_ROOT = Path(__file__).resolve().parent.parent
X_TRAIN_PATH = PROJECT_ROOT / "backend" / "processed" / "X_train.npy"
METADATA_PATH = PROJECT_ROOT / "backend" / "processed" / "feature_metadata.json"

DEFAULT_PSI_MODERATE = 0.10
DEFAULT_PSI_SIGNIFICANT = 0.25
DEFAULT_KS_THRESHOLD = 0.15
MIN_RECOMMENDED_SAMPLES = 20
KS_REF_SUBSAMPLE = 20000
SMOOTH_EPS = 1e-6


def compute_ks_2samp(ref_sorted: np.ndarray, cur_vals: np.ndarray) -> tuple[float, float]:
    """
    Compute two-sample Kolmogorov-Smirnov statistic D and asymptotic p-value
    using pure NumPy (no SciPy/scikit-learn dependency).
    """
    n1 = len(ref_sorted)
    n2 = len(cur_vals)
    if n1 == 0 or n2 == 0:
        return 0.0, 1.0

    cur_sorted = np.sort(cur_vals)
    combined = np.concatenate([ref_sorted, cur_sorted])

    cdf1 = np.searchsorted(ref_sorted, combined, side="right") / n1
    cdf2 = np.searchsorted(cur_sorted, combined, side="right") / n2
    d_stat = float(np.max(np.abs(cdf1 - cdf2)))

    n_eff = (n1 * n2) / (n1 + n2)
    sqrt_n = math.sqrt(n_eff)
    lam = (sqrt_n + 0.12 + 0.11 / max(sqrt_n, 1e-9)) * d_stat

    if lam <= 0.0:
        return round(d_stat, 6), 1.0

    # Asymptotic Kolmogorov distribution survival function
    p_val = 0.0
    for k in range(1, 15):
        term = math.exp(-2.0 * (k**2) * (lam**2))
        p_val += (2.0 if k % 2 == 1 else -2.0) * term
    p_val = max(0.0, min(1.0, p_val))
    return round(d_stat, 6), round(p_val, 6)


class DatasetDriftEngine:
    """Computes numerical and categorical drift against the UNSW-NB15 training set."""

    def __init__(self) -> None:
        self.ready: bool = False
        self.error: str | None = None
        self.baseline_samples: int = 0
        self.numerical_features: list[str] = []
        self.categorical_features: list[str] = []
        self.num_baselines: dict[str, dict[str, Any]] = {}
        self.cat_baselines: dict[str, dict[str, float]] = {}

    def fit_from_training_baseline(self) -> None:
        """
        Precompute quantile bin edges, training histograms, KS reference samples,
        and categorical proportions from backend/processed/X_train.npy.
        """
        try:
            if not METADATA_PATH.exists():
                raise FileNotFoundError(f"Missing feature metadata: {METADATA_PATH}")
            if not X_TRAIN_PATH.exists():
                raise FileNotFoundError(f"Missing training matrix: {X_TRAIN_PATH}")

            metadata = json.loads(METADATA_PATH.read_text(encoding="utf-8"))
            num_cols: list[str] = metadata["numerical_features"]
            cat_cols: list[str] = metadata["categorical_features"]
            encoded_cols: list[str] = metadata["encoded_feature_columns"]
            cat_categories: dict[str, list[str]] = metadata["categorical_categories"]

            X_full = np.load(X_TRAIN_PATH, mmap_mode="r")
            n_rows = int(X_full.shape[0])
            n_num = len(num_cols)

            X_num = np.asarray(X_full[:, :n_num], dtype=np.float64)
            if not np.all(np.isfinite(X_num)):
                X_num = np.nan_to_num(X_num, nan=0.0, posinf=0.0, neginf=0.0)

            stride = max(1, n_rows // KS_REF_SUBSAMPLE)
            num_baselines: dict[str, dict[str, Any]] = {}

            for idx, col in enumerate(num_cols):
                col_vals = X_num[:, idx]
                quantiles = np.quantile(col_vals, np.linspace(0.0, 1.0, 11))
                unique_edges = np.unique(quantiles)

                if len(unique_edges) < 2:
                    num_baselines[col] = {
                        "is_constant": True,
                        "edges": [],
                        "bin_labels": [],
                        "ref_probs": [],
                        "ref_mean": float(np.mean(col_vals)),
                        "ref_median": float(np.median(col_vals)),
                        "ref_std": 0.0,
                        "ks_ref_sorted": np.sort(col_vals[::stride]),
                    }
                    continue

                # Extend outer edges to (-inf, +inf) so unseen extreme values bin safely
                bin_edges = np.concatenate(([-np.inf], unique_edges[1:-1], [np.inf]))
                counts, _ = np.histogram(col_vals, bins=bin_edges)
                probs = np.clip(counts / n_rows, SMOOTH_EPS, None)
                probs = probs / np.sum(probs)

                bin_labels = []
                for b in range(len(bin_edges) - 1):
                    lo = unique_edges[0] if b == 0 else bin_edges[b]
                    hi = unique_edges[-1] if b == len(bin_edges) - 2 else bin_edges[b + 1]
                    bin_labels.append(f"{lo:.3g} – {hi:.3g}")

                num_baselines[col] = {
                    "is_constant": False,
                    "edges": bin_edges,
                    "bin_labels": bin_labels,
                    "ref_probs": probs,
                    "ref_mean": float(np.mean(col_vals)),
                    "ref_median": float(np.median(col_vals)),
                    "ref_std": float(np.std(col_vals)),
                    "ks_ref_sorted": np.sort(col_vals[::stride]),
                }

            # Compute categorical baselines directly from one-hot encoded columns
            col_index_map = {name: i for i, name in enumerate(encoded_cols)}
            cat_baselines: dict[str, dict[str, float]] = {}
            for cat_col in cat_cols:
                freqs: dict[str, float] = {}
                for cat_val in cat_categories.get(cat_col, []):
                    enc_name = f"{cat_col}_{cat_val}"
                    if enc_name in col_index_map:
                        col_idx = col_index_map[enc_name]
                        count = float(np.sum(X_full[:, col_idx]))
                        freqs[cat_val] = count / n_rows
                cat_baselines[cat_col] = freqs

            self.numerical_features = num_cols
            self.categorical_features = cat_cols
            self.baseline_samples = n_rows
            self.num_baselines = num_baselines
            self.cat_baselines = cat_baselines
            self.ready = True
            self.error = None
        except Exception as exc:  # noqa: BLE001
            self.ready = False
            self.error = str(exc)

    def get_info(self) -> dict[str, Any]:
        """Return drift methodology, default thresholds, and baseline details."""
        return {
            "ready": self.ready,
            "error": self.error,
            "baseline_dataset": "UNSW-NB15 training set (backend/processed/X_train.npy)",
            "baseline_samples": self.baseline_samples,
            "numerical_feature_count": len(self.numerical_features),
            "categorical_feature_count": len(self.categorical_features),
            "default_thresholds": {
                "psi_moderate": DEFAULT_PSI_MODERATE,
                "psi_significant": DEFAULT_PSI_SIGNIFICANT,
                "ks_threshold": DEFAULT_KS_THRESHOLD,
            },
            "methods": {
                "psi": "Population Stability Index over 10 training-quantile bins with Laplace smoothing (eps=1e-6).",
                "ks": "Two-sample Kolmogorov-Smirnov D-statistic comparing incoming ECDF against strided training ECDF.",
                "categorical_psi": "PSI over training category vocabularies with unseen categories grouped into __unseen__.",
            },
            "interpretation_note": (
                "Drift indicates input distribution shift relative to training data. "
                "High PSI or KS values warrant investigation but do not alone prove model failure."
            ),
        }

    def analyze_drift(
        self,
        records: list[dict[str, Any]],
        psi_moderate: float = DEFAULT_PSI_MODERATE,
        psi_significant: float = DEFAULT_PSI_SIGNIFICANT,
        ks_threshold: float = DEFAULT_KS_THRESHOLD,
    ) -> dict[str, Any]:
        """Compute numerical and categorical drift for incoming validated records."""
        if not self.ready:
            raise RuntimeError(self.error or "Drift engine baseline is not loaded.")

        n_cur = len(records)
        insufficient_samples = n_cur < MIN_RECOMMENDED_SAMPLES

        numerical_results: list[dict[str, Any]] = []
        severity_counts = {"Stable": 0, "Moderate Drift": 0, "Significant Drift": 0}

        for col in self.numerical_features:
            base = self.num_baselines[col]
            vals = np.array([float(r[col]) for r in records], dtype=np.float64)
            vals = vals[np.isfinite(vals)]

            if len(vals) == 0:
                numerical_results.append(
                    {
                        "feature": col,
                        "psi": 0.0,
                        "ks_statistic": 0.0,
                        "ks_p_value": 1.0,
                        "severity": "Stable",
                        "is_constant_baseline": base["is_constant"],
                        "ref_mean": round(base["ref_mean"], 4),
                        "ref_median": round(base["ref_median"], 4),
                        "cur_mean": 0.0,
                        "cur_median": 0.0,
                        "bins": [],
                    }
                )
                severity_counts["Stable"] += 1
                continue

            cur_mean = float(np.mean(vals))
            cur_median = float(np.median(vals))
            ks_stat, ks_p = compute_ks_2samp(base["ks_ref_sorted"], vals)

            if base["is_constant"]:
                psi = 0.0
                bins_data = []
            else:
                cur_counts, _ = np.histogram(vals, bins=base["edges"])
                cur_probs = np.clip(cur_counts / len(vals), SMOOTH_EPS, None)
                cur_probs = cur_probs / np.sum(cur_probs)
                ref_probs = base["ref_probs"]

                psi = float(np.sum((cur_probs - ref_probs) * np.log(cur_probs / ref_probs)))
                bins_data = [
                    {
                        "bin": label,
                        "train_pct": round(float(ref_probs[i]) * 100.0, 2),
                        "incoming_pct": round(float(cur_probs[i]) * 100.0, 2),
                    }
                    for i, label in enumerate(base["bin_labels"])
                ]

            if psi >= psi_significant:
                severity = "Significant Drift"
            elif psi >= psi_moderate:
                severity = "Moderate Drift"
            else:
                severity = "Stable"

            severity_counts[severity] += 1
            numerical_results.append(
                {
                    "feature": col,
                    "psi": round(psi, 6),
                    "ks_statistic": ks_stat,
                    "ks_p_value": ks_p,
                    "ks_alert": ks_stat >= ks_threshold,
                    "severity": severity,
                    "is_constant_baseline": base["is_constant"],
                    "ref_mean": round(base["ref_mean"], 4),
                    "ref_median": round(base["ref_median"], 4),
                    "cur_mean": round(cur_mean, 4),
                    "cur_median": round(cur_median, 4),
                    "bins": bins_data,
                }
            )

        numerical_results.sort(key=lambda item: item["psi"], reverse=True)

        # Categorical drift for proto, service, state
        categorical_results: list[dict[str, Any]] = []
        for cat_col in self.categorical_features:
            ref_freqs = self.cat_baselines.get(cat_col, {})
            cur_counts: dict[str, int] = {}
            unseen_count = 0

            for r in records:
                val = str(r[cat_col]).strip()
                if val in ref_freqs:
                    cur_counts[val] = cur_counts.get(val, 0) + 1
                else:
                    unseen_count += 1

            all_cats = list(ref_freqs.keys()) + (["__unseen__"] if unseen_count > 0 else [])
            if not all_cats:
                categorical_results.append(
                    {"feature": cat_col, "psi": 0.0, "severity": "Stable", "unseen_count": 0, "categories": []}
                )
                continue

            ref_vec = np.array(
                [ref_freqs.get(c, 0.0) for c in all_cats], dtype=np.float64
            )
            cur_vec = np.array(
                [
                    (unseen_count if c == "__unseen__" else cur_counts.get(c, 0)) / max(n_cur, 1)
                    for c in all_cats
                ],
                dtype=np.float64,
            )

            ref_smooth = np.clip(ref_vec, SMOOTH_EPS, None)
            ref_smooth /= np.sum(ref_smooth)
            cur_smooth = np.clip(cur_vec, SMOOTH_EPS, None)
            cur_smooth /= np.sum(cur_smooth)

            cat_psi = float(np.sum((cur_smooth - ref_smooth) * np.log(cur_smooth / ref_smooth)))
            if cat_psi >= psi_significant:
                cat_sev = "Significant Drift"
            elif cat_psi >= psi_moderate:
                cat_sev = "Moderate Drift"
            else:
                cat_sev = "Stable"

            cat_breakdown = sorted(
                [
                    {
                        "category": c,
                        "train_pct": round(float(ref_freqs.get(c, 0.0)) * 100.0, 2),
                        "incoming_pct": round(
                            ((unseen_count if c == "__unseen__" else cur_counts.get(c, 0)) / max(n_cur, 1)) * 100.0,
                            2,
                        ),
                    }
                    for c in all_cats
                ],
                key=lambda x: max(x["train_pct"], x["incoming_pct"]),
                reverse=True,
            )[:12]

            categorical_results.append(
                {
                    "feature": cat_col,
                    "psi": round(cat_psi, 6),
                    "severity": cat_sev,
                    "unseen_count": unseen_count,
                    "categories": cat_breakdown,
                }
            )

        mean_psi = float(np.mean([f["psi"] for f in numerical_results])) if numerical_results else 0.0
        max_psi = float(max([f["psi"] for f in numerical_results], default=0.0))

        if insufficient_samples:
            warning_level = "Low Sample Size"
            advisory = (
                f"Only {n_cur} record(s) provided (< {MIN_RECOMMENDED_SAMPLES}). "
                "Distribution drift metrics have low statistical confidence."
            )
        elif severity_counts["Significant Drift"] > 0:
            warning_level = "Investigation Recommended"
            advisory = (
                f"{severity_counts['Significant Drift']} numerical feature(s) exceed "
                f"PSI >= {psi_significant:.2f}. Review shifted features; drift alone "
                "does not prove model failure."
            )
        elif severity_counts["Moderate Drift"] > 0:
            warning_level = "Watch"
            advisory = (
                f"{severity_counts['Moderate Drift']} numerical feature(s) show "
                f"moderate drift (PSI >= {psi_moderate:.2f})."
            )
        else:
            warning_level = "Nominal"
            advisory = "Incoming feature distributions align closely with the UNSW-NB15 training baseline."

        return {
            "summary": {
                "incoming_samples": n_cur,
                "baseline_samples": self.baseline_samples,
                "insufficient_samples": insufficient_samples,
                "mean_numerical_psi": round(mean_psi, 6),
                "max_numerical_psi": round(max_psi, 6),
                "severity_counts": severity_counts,
                "warning_level": warning_level,
                "advisory": advisory,
                "thresholds": {
                    "psi_moderate": psi_moderate,
                    "psi_significant": psi_significant,
                    "ks_threshold": ks_threshold,
                },
            },
            "numerical_drift": numerical_results,
            "categorical_drift": categorical_results,
        }
