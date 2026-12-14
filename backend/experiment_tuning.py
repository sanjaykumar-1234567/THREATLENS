"""
THREATLENS - Controlled Non-Destructive ML Tuning Experiments

Runs controlled regularization, class-weighting, and validation-threshold
experiments strictly on the training/validation split (X_tr / X_val).

Strict Guarantees:
- NEVER loads or evaluates on X_test.npy or y_test.npy.
- NEVER modifies backend/models/xgboost_intrusion_model.json or model_metrics.json.
- Saves all experimental models to backend/experiments/ and reports to docs/.
- Uses native XGBoost API (xgboost.train + DMatrix) and NumPy only.
"""

import json
from pathlib import Path
import sys
import time
import numpy as np
import xgboost as xgb

PROJECT_ROOT = Path(__file__).resolve().parent.parent
if str(PROJECT_ROOT) not in sys.path:
    sys.path.insert(0, str(PROJECT_ROOT))

from backend.train_model import (
    RANDOM_SEED,
    VALIDATION_FRACTION,
    compute_classification_metrics,
    split_train_validation,
)
PROCESSED_DIR = PROJECT_ROOT / "backend" / "processed"
EXPERIMENTS_DIR = PROJECT_ROOT / "backend" / "experiments"
DOCS_DIR = PROJECT_ROOT / "docs"

X_TRAIN_PATH = PROCESSED_DIR / "X_train.npy"
Y_TRAIN_PATH = PROCESSED_DIR / "y_train.npy"
METADATA_PATH = PROCESSED_DIR / "feature_metadata.json"

RESULTS_JSON_PATH = EXPERIMENTS_DIR / "experiment_results.json"
REPORT_MD_PATH = DOCS_DIR / "experiment_tuning_report.md"

THRESHOLDS = [round(0.30 + 0.05 * i, 2) for i in range(12)]  # 0.30 .. 0.85


def compute_logloss(y_true: np.ndarray, y_prob: np.ndarray) -> float:
    """Compute binary log-loss in NumPy with safe probability clipping."""
    eps = 1e-15
    p = np.clip(y_prob.astype(np.float64), eps, 1.0 - eps)
    loss = -np.mean(y_true * np.log(p) + (1 - y_true) * np.log(1.0 - p))
    return float(round(loss, 6))


def evaluate_at_threshold(
    y_true: np.ndarray, y_prob: np.ndarray, threshold: float
) -> dict:
    """Compute full metrics including FPR and FNR at a given threshold."""
    m = compute_classification_metrics(y_true, y_prob, threshold=threshold)
    cm = m["confusion_matrix"]
    tn, fp, fn, tp = cm["TN"], cm["FP"], cm["FN"], cm["TP"]
    fpr = round(fp / (tn + fp), 6) if (tn + fp) > 0 else 0.0
    fnr = round(fn / (tp + fn), 6) if (tp + fn) > 0 else 0.0
    return {
        "threshold": threshold,
        "accuracy": m["accuracy"],
        "precision": m["precision"],
        "recall": m["recall"],
        "f1_score": m["f1_score"],
        "roc_auc": m["roc_auc"],
        "fpr": fpr,
        "fnr": fnr,
        "confusion_matrix": cm,
    }


def extract_gain_concentration(booster: xgb.Booster) -> dict:
    """
    Inspect gain-based feature importance and measure dependency on
    sttl and ct_state_ttl.
    """
    scores = booster.get_score(importance_type="gain")
    total_gain = sum(scores.values())
    ranked = sorted(scores.items(), key=lambda item: item[1], reverse=True)

    sttl_gain = scores.get("sttl", 0.0)
    ct_state_ttl_gain = scores.get("ct_state_ttl", 0.0)
    top2_share = (
        ((sttl_gain + ct_state_ttl_gain) / total_gain) * 100.0
        if total_gain > 0
        else 0.0
    )

    return {
        "active_split_features": len(scores),
        "total_gain": round(float(total_gain), 2),
        "sttl_gain_pct": round((sttl_gain / total_gain) * 100.0, 2)
        if total_gain > 0
        else 0.0,
        "ct_state_ttl_gain_pct": round((ct_state_ttl_gain / total_gain) * 100.0, 2)
        if total_gain > 0
        else 0.0,
        "combined_sttl_ct_state_ttl_pct": round(top2_share, 2),
        "top_10_gain": [
            {"feature": name, "gain": round(float(val), 2)}
            for name, val in ranked[:10]
        ],
    }


def build_experiment_matrix() -> list[dict]:
    """Define controlled baseline, regularization, and class-weighting runs."""
    return [
        {
            "id": "exp0_baseline",
            "group": "Baseline",
            "description": "Original production hyperparameters (depth=6, eta=0.1, rounds=500, spw=1.0)",
            "num_boost_round": 500,
            "early_stopping_rounds": 25,
            "params": {
                "objective": "binary:logistic",
                "eval_metric": "logloss",
                "eta": 0.1,
                "max_depth": 6,
                "subsample": 0.8,
                "colsample_bytree": 0.8,
                "min_child_weight": 1,
                "reg_alpha": 0.0,
                "reg_lambda": 1.0,
                "scale_pos_weight": 1.0,
                "seed": RANDOM_SEED,
                "tree_method": "hist",
            },
        },
        {
            "id": "exp1_reg_d4_c05_a05_l2",
            "group": "Regularization",
            "description": "Shallow depth=4, colsample=0.5, min_child=3, alpha=0.5, lambda=2.0, eta=0.05",
            "num_boost_round": 1200,
            "early_stopping_rounds": 40,
            "params": {
                "objective": "binary:logistic",
                "eval_metric": "logloss",
                "eta": 0.05,
                "max_depth": 4,
                "subsample": 0.8,
                "colsample_bytree": 0.5,
                "min_child_weight": 3,
                "reg_alpha": 0.5,
                "reg_lambda": 2.0,
                "scale_pos_weight": 1.0,
                "seed": RANDOM_SEED,
                "tree_method": "hist",
            },
        },
        {
            "id": "exp2_reg_d4_c06_a10_l5",
            "group": "Regularization",
            "description": "Shallow depth=4, colsample=0.6, min_child=5, alpha=1.0, lambda=5.0, eta=0.05",
            "num_boost_round": 1200,
            "early_stopping_rounds": 40,
            "params": {
                "objective": "binary:logistic",
                "eval_metric": "logloss",
                "eta": 0.05,
                "max_depth": 4,
                "subsample": 0.8,
                "colsample_bytree": 0.6,
                "min_child_weight": 5,
                "reg_alpha": 1.0,
                "reg_lambda": 5.0,
                "scale_pos_weight": 1.0,
                "seed": RANDOM_SEED,
                "tree_method": "hist",
            },
        },
        {
            "id": "exp3_reg_d5_c05_a05_l2",
            "group": "Regularization",
            "description": "Medium depth=5, colsample=0.5, min_child=3, alpha=0.5, lambda=2.0, eta=0.05",
            "num_boost_round": 1200,
            "early_stopping_rounds": 40,
            "params": {
                "objective": "binary:logistic",
                "eval_metric": "logloss",
                "eta": 0.05,
                "max_depth": 5,
                "subsample": 0.8,
                "colsample_bytree": 0.5,
                "min_child_weight": 3,
                "reg_alpha": 0.5,
                "reg_lambda": 2.0,
                "scale_pos_weight": 1.0,
                "seed": RANDOM_SEED,
                "tree_method": "hist",
            },
        },
        {
            "id": "exp4_reg_d5_c06_a10_l5",
            "group": "Regularization",
            "description": "Medium depth=5, colsample=0.6, min_child=5, alpha=1.0, lambda=5.0, eta=0.05",
            "num_boost_round": 1200,
            "early_stopping_rounds": 40,
            "params": {
                "objective": "binary:logistic",
                "eval_metric": "logloss",
                "eta": 0.05,
                "max_depth": 5,
                "subsample": 0.8,
                "colsample_bytree": 0.6,
                "min_child_weight": 5,
                "reg_alpha": 1.0,
                "reg_lambda": 5.0,
                "scale_pos_weight": 1.0,
                "seed": RANDOM_SEED,
                "tree_method": "hist",
            },
        },
        {
            "id": "exp5_reg_d5_c05_a10_l5",
            "group": "Regularization",
            "description": "Medium depth=5, colsample=0.5, min_child=5, alpha=1.0, lambda=5.0, eta=0.05",
            "num_boost_round": 1200,
            "early_stopping_rounds": 40,
            "params": {
                "objective": "binary:logistic",
                "eval_metric": "logloss",
                "eta": 0.05,
                "max_depth": 5,
                "subsample": 0.8,
                "colsample_bytree": 0.5,
                "min_child_weight": 5,
                "reg_alpha": 1.0,
                "reg_lambda": 5.0,
                "scale_pos_weight": 1.0,
                "seed": RANDOM_SEED,
                "tree_method": "hist",
            },
        },
        {
            "id": "exp6_weight_065_d5",
            "group": "Class Weighting",
            "description": "Regularized depth=5 + scale_pos_weight=0.65 (moderate prior adjustment)",
            "num_boost_round": 1200,
            "early_stopping_rounds": 40,
            "params": {
                "objective": "binary:logistic",
                "eval_metric": "logloss",
                "eta": 0.05,
                "max_depth": 5,
                "subsample": 0.8,
                "colsample_bytree": 0.5,
                "min_child_weight": 5,
                "reg_alpha": 0.5,
                "reg_lambda": 2.0,
                "scale_pos_weight": 0.65,
                "seed": RANDOM_SEED,
                "tree_method": "hist",
            },
        },
        {
            "id": "exp7_weight_050_d5",
            "group": "Class Weighting",
            "description": "Regularized depth=5 + scale_pos_weight=0.50 (strong prior adjustment)",
            "num_boost_round": 1200,
            "early_stopping_rounds": 40,
            "params": {
                "objective": "binary:logistic",
                "eval_metric": "logloss",
                "eta": 0.05,
                "max_depth": 5,
                "subsample": 0.8,
                "colsample_bytree": 0.5,
                "min_child_weight": 5,
                "reg_alpha": 0.5,
                "reg_lambda": 2.0,
                "scale_pos_weight": 0.50,
                "seed": RANDOM_SEED,
                "tree_method": "hist",
            },
        },
        {
            "id": "exp8_weight_065_d4",
            "group": "Class Weighting",
            "description": "Regularized depth=4 + colsample=0.5 + scale_pos_weight=0.65",
            "num_boost_round": 1200,
            "early_stopping_rounds": 40,
            "params": {
                "objective": "binary:logistic",
                "eval_metric": "logloss",
                "eta": 0.05,
                "max_depth": 4,
                "subsample": 0.8,
                "colsample_bytree": 0.5,
                "min_child_weight": 3,
                "reg_alpha": 1.0,
                "reg_lambda": 5.0,
                "scale_pos_weight": 0.65,
                "seed": RANDOM_SEED,
                "tree_method": "hist",
            },
        },
    ]


def write_markdown_report(results: list[dict]) -> None:
    """Write a comprehensive Markdown comparison report to docs/."""
    lines = [
        "# THREATLENS ML Improvement Experiment Report",
        "",
        "All experiments were conducted **strictly on the 85%/15% training/validation split** (`149,040` train / `26,301` validation).",
        "The official untouched test set (`X_test.npy` / `y_test.npy`) was **never** loaded or used.",
        "",
        "## 1. Validation Comparison at Default Threshold (0.50)",
        "",
        "| Experiment | Group | Best Iter | LogLoss | ROC-AUC | Accuracy | Precision | Recall | F1 | FPR | FNR | sttl+ct_state_ttl Gain % |",
        "| --- | --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: |",
    ]

    for r in results:
        m = r["val_at_050"]
        g = r["feature_importance"]
        lines.append(
            f"| `{r['id']}` | {r['group']} | {r['best_iteration']} | "
            f"{r['val_logloss']:.4f} | {m['roc_auc']:.4f} | "
            f"{m['accuracy']*100:.2f}% | {m['precision']*100:.2f}% | "
            f"{m['recall']*100:.2f}% | {m['f1_score']*100:.2f}% | "
            f"{m['fpr']*100:.2f}% | {m['fnr']*100:.2f}% | "
            f"{g['combined_sttl_ct_state_ttl_pct']:.2f}% |"
        )

    lines.extend([
        "",
        "## 2. Best Threshold Trade-offs (Swept 0.30 – 0.85 on Validation)",
        "",
        "For each model, the table below shows the threshold achieving the highest F1 score and the lowest threshold keeping `FPR <= 4.0%` while maximizing Recall:",
        "",
        "| Experiment | Best-F1 Thresh | Best F1 | Recall @ Best-F1 | FPR @ Best-F1 | Low-FPR Thresh (<=4%) | Recall @ Low-FPR | FPR @ Low-FPR | FNR @ Low-FPR |",
        "| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: |",
    ])

    for r in results:
        sweep = r["threshold_sweep"]
        best_f1 = max(sweep, key=lambda x: x["f1_score"])
        low_fpr_candidates = [x for x in sweep if x["fpr"] <= 0.04]
        best_low_fpr = (
            max(low_fpr_candidates, key=lambda x: x["recall"])
            if low_fpr_candidates
            else min(sweep, key=lambda x: x["fpr"])
        )
        lines.append(
            f"| `{r['id']}` | {best_f1['threshold']:.2f} | {best_f1['f1_score']*100:.2f}% | "
            f"{best_f1['recall']*100:.2f}% | {best_f1['fpr']*100:.2f}% | "
            f"{best_low_fpr['threshold']:.2f} | {best_low_fpr['recall']*100:.2f}% | "
            f"{best_low_fpr['fpr']*100:.2f}% | {best_low_fpr['fnr']*100:.2f}% |"
        )

    lines.extend([
        "",
        "## 3. Feature Importance Concentration (Gain)",
        "",
        "| Experiment | Active Split Features | `sttl` Gain % | `ct_state_ttl` Gain % | Combined Top-2 % | Top 3 Gain Features |",
        "| --- | ---: | ---: | ---: | ---: | --- |",
    ])

    for r in results:
        g = r["feature_importance"]
        top3 = ", ".join(
            f"`{item['feature']}` ({item['gain']})"
            for item in g["top_10_gain"][:3]
        )
        lines.append(
            f"| `{r['id']}` | {g['active_split_features']} | "
            f"{g['sttl_gain_pct']:.2f}% | {g['ct_state_ttl_gain_pct']:.2f}% | "
            f"{g['combined_sttl_ct_state_ttl_pct']:.2f}% | {top3} |"
        )

    DOCS_DIR.mkdir(parents=True, exist_ok=True)
    REPORT_MD_PATH.write_text("\n".join(lines) + "\n", encoding="utf-8")


def main() -> int:
    print("=" * 76)
    print("THREATLENS - Controlled ML Improvement Experiments (Validation Only)")
    print("=" * 76)

    if not X_TRAIN_PATH.exists() or not Y_TRAIN_PATH.exists() or not METADATA_PATH.exists():
        print("Error: Prepared training files missing in backend/processed/.", file=sys.stderr)
        return 1

    X_train_full = np.load(X_TRAIN_PATH)
    y_train_full = np.load(Y_TRAIN_PATH)
    metadata = json.loads(METADATA_PATH.read_text(encoding="utf-8"))
    feature_names = metadata["encoded_feature_columns"]

    X_tr, X_val, y_tr, y_val = split_train_validation(
        X_train_full, y_train_full, VALIDATION_FRACTION, RANDOM_SEED
    )

    dtrain = xgb.DMatrix(X_tr, label=y_tr, feature_names=feature_names)
    dval = xgb.DMatrix(X_val, label=y_val, feature_names=feature_names)

    EXPERIMENTS_DIR.mkdir(parents=True, exist_ok=True)
    matrix = build_experiment_matrix()
    all_results: list[dict] = []

    for idx, exp in enumerate(matrix, start=1):
        t0 = time.time()
        print(f"\n[{idx}/{len(matrix)}] Running {exp['id']}: {exp['description']}")

        booster = xgb.train(
            params=exp["params"],
            dtrain=dtrain,
            num_boost_round=exp["num_boost_round"],
            evals=[(dtrain, "train"), (dval, "val")],
            early_stopping_rounds=exp["early_stopping_rounds"],
            verbose_eval=False,
        )

        best_iter = getattr(booster, "best_iteration", None)
        if best_iter is not None:
            val_prob = booster.predict(dval, iteration_range=(0, best_iter + 1))
        else:
            val_prob = booster.predict(dval)

        val_logloss = compute_logloss(y_val, val_prob)
        val_050 = evaluate_at_threshold(y_val, val_prob, threshold=0.50)
        sweep = [evaluate_at_threshold(y_val, val_prob, t) for t in THRESHOLDS]
        gain_info = extract_gain_concentration(booster)

        model_out_path = EXPERIMENTS_DIR / f"{exp['id']}.json"
        booster.save_model(str(model_out_path))

        elapsed = round(time.time() - t0, 2)
        print(
            f"  Done in {elapsed}s | best_iter={best_iter} | logloss={val_logloss:.4f} | "
            f"ROC-AUC={val_050['roc_auc']:.4f} | F1@0.50={val_050['f1_score']:.4f} | "
            f"FPR@0.50={val_050['fpr']:.4f} | FNR@0.50={val_050['fnr']:.4f} | "
            f"sttl+ct_state_ttl={gain_info['combined_sttl_ct_state_ttl_pct']:.1f}%"
        )

        all_results.append(
            {
                "id": exp["id"],
                "group": exp["group"],
                "description": exp["description"],
                "elapsed_seconds": elapsed,
                "best_iteration": best_iter,
                "params": exp["params"],
                "num_boost_round": exp["num_boost_round"],
                "early_stopping_rounds": exp["early_stopping_rounds"],
                "model_path": str(model_out_path.relative_to(PROJECT_ROOT)),
                "val_logloss": val_logloss,
                "val_at_050": val_050,
                "threshold_sweep": sweep,
                "feature_importance": gain_info,
            }
        )

    RESULTS_JSON_PATH.write_text(json.dumps(all_results, indent=2), encoding="utf-8")
    write_markdown_report(all_results)

    print("\nSaved JSON results to:", RESULTS_JSON_PATH)
    print("Saved Markdown report to:", REPORT_MD_PATH)
    return 0


if __name__ == "__main__":
    sys.exit(main())
