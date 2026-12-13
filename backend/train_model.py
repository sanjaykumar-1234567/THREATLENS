"""
THREATLENS - XGBoost Binary Intrusion Detection Training Script

Trains a native XGBoost binary classifier (xgboost.train + xgboost.DMatrix)
on the preprocessed UNSW-NB15 dataset without Scikit-learn.

Key guarantees:
- Uses a validation split carved from the training set for early stopping so
  the test set remains completely untouched during training.
- Computes genuine evaluation metrics (Accuracy, Precision, Recall, F1-score,
  Confusion Matrix, and ROC-AUC) using NumPy only.
- Verifies feature counts against backend/processed/feature_metadata.json.
- Saves the trained model and evaluation report to backend/models/.
"""

import json
from pathlib import Path
import sys
import numpy as np
import xgboost as xgb


# ---------------------------------------------------------------------------
# Project paths (resolved relative to project root)
# ---------------------------------------------------------------------------
PROJECT_ROOT = Path(__file__).resolve().parent.parent
PROCESSED_DIR = PROJECT_ROOT / "backend" / "processed"
MODELS_DIR = PROJECT_ROOT / "backend" / "models"

X_TRAIN_PATH = PROCESSED_DIR / "X_train.npy"
X_TEST_PATH = PROCESSED_DIR / "X_test.npy"
Y_TRAIN_PATH = PROCESSED_DIR / "y_train.npy"
Y_TEST_PATH = PROCESSED_DIR / "y_test.npy"
METADATA_PATH = PROCESSED_DIR / "feature_metadata.json"

MODEL_PATH = MODELS_DIR / "xgboost_intrusion_model.json"
METRICS_PATH = MODELS_DIR / "model_metrics.json"

# Reproducible random seed and training hyperparameters
RANDOM_SEED = 42
VALIDATION_FRACTION = 0.15
NUM_BOOST_ROUND = 500
EARLY_STOPPING_ROUNDS = 25
CLASSIFICATION_THRESHOLD = 0.5

XGB_PARAMS = {
    "objective": "binary:logistic",
    "eval_metric": "logloss",
    "eta": 0.1,
    "max_depth": 6,
    "subsample": 0.8,
    "colsample_bytree": 0.8,
    "min_child_weight": 1,
    "seed": RANDOM_SEED,
    "tree_method": "hist",
}


def load_processed_data() -> tuple[np.ndarray, np.ndarray, np.ndarray, np.ndarray, dict]:
    """
    Load preprocessed NumPy arrays and feature metadata in read-only mode.
    """
    required_files = [
        X_TRAIN_PATH,
        X_TEST_PATH,
        Y_TRAIN_PATH,
        Y_TEST_PATH,
        METADATA_PATH,
    ]
    for path in required_files:
        if not path.exists():
            raise FileNotFoundError(
                f"Required prepared file not found: {path}. "
                "Run backend/prepare_data.py first."
            )

    X_train = np.load(X_TRAIN_PATH)
    X_test = np.load(X_TEST_PATH)
    y_train = np.load(Y_TRAIN_PATH)
    y_test = np.load(Y_TEST_PATH)
    metadata = json.loads(METADATA_PATH.read_text(encoding="utf-8"))

    return X_train, X_test, y_train, y_test, metadata


def verify_feature_dimensions(
    X_train: np.ndarray, X_test: np.ndarray, metadata: dict
) -> int:
    """
    Verify that X_train and X_test feature counts match feature_metadata.json.
    """
    expected_features = int(metadata["n_total_encoded_features"])
    metadata_cols = len(metadata["encoded_feature_columns"])

    if expected_features != metadata_cols:
        raise ValueError(
            f"Metadata mismatch: n_total_encoded_features={expected_features} "
            f"but encoded_feature_columns has {metadata_cols} entries."
        )

    if X_train.shape[1] != expected_features or X_test.shape[1] != expected_features:
        raise ValueError(
            f"Feature count mismatch: expected {expected_features} from metadata, "
            f"got X_train={X_train.shape[1]}, X_test={X_test.shape[1]}."
        )

    return expected_features


def split_train_validation(
    X: np.ndarray, y: np.ndarray, val_fraction: float, seed: int
) -> tuple[np.ndarray, np.ndarray, np.ndarray, np.ndarray]:
    """
    Create a reproducible stratified train/validation split using NumPy only,
    keeping the test set completely untouched during training and early stopping.
    """
    rng = np.random.default_rng(seed)
    train_indices = []
    val_indices = []

    for cls in np.unique(y):
        cls_idx = np.where(y == cls)[0]
        rng.shuffle(cls_idx)
        n_val = max(1, int(len(cls_idx) * val_fraction))
        val_indices.append(cls_idx[:n_val])
        train_indices.append(cls_idx[n_val:])

    train_idx = np.concatenate(train_indices)
    val_idx = np.concatenate(val_indices)

    rng.shuffle(train_idx)
    rng.shuffle(val_idx)

    return X[train_idx], X[val_idx], y[train_idx], y[val_idx]


def safe_divide(numerator: float, denominator: float) -> float:
    """
    Safely divide two numbers, returning 0.0 if the denominator is zero.
    """
    if denominator == 0:
        return 0.0
    return float(numerator / denominator)


def compute_roc_auc(y_true: np.ndarray, y_scores: np.ndarray) -> float:
    """
    Compute exact ROC-AUC using the trapezoidal rule over sorted prediction
    probabilities (handles tied scores without Scikit-learn).
    """
    n_pos = int(np.sum(y_true == 1))
    n_neg = int(np.sum(y_true == 0))
    if n_pos == 0 or n_neg == 0:
        return 0.0

    # Sort scores descending
    desc_order = np.argsort(-y_scores, kind="mergesort")
    y_sorted = y_true[desc_order]
    scores_sorted = y_scores[desc_order]

    # Group tied scores by keeping the last index of each distinct threshold
    distinct_mask = np.r_[np.diff(scores_sorted) != 0, True]
    tps = np.cumsum(y_sorted == 1)[distinct_mask]
    fps = np.cumsum(y_sorted == 0)[distinct_mask]

    # Prepend (0, 0) for the ROC curve origin
    tpr = np.r_[0.0, tps / n_pos]
    fpr = np.r_[0.0, fps / n_neg]

    # Trapezoidal integration over (FPR, TPR)
    return float(np.sum((fpr[1:] - fpr[:-1]) * (tpr[1:] + tpr[:-1]) * 0.5))


def compute_classification_metrics(
    y_true: np.ndarray, y_prob: np.ndarray, threshold: float = 0.5
) -> dict:
    """
    Compute confusion matrix and binary classification metrics using NumPy.
    """
    y_pred = (y_prob >= threshold).astype(np.int64)

    tp = int(np.sum((y_true == 1) & (y_pred == 1)))
    tn = int(np.sum((y_true == 0) & (y_pred == 0)))
    fp = int(np.sum((y_true == 0) & (y_pred == 1)))
    fn = int(np.sum((y_true == 1) & (y_pred == 0)))

    total = tp + tn + fp + fn
    accuracy = safe_divide(tp + tn, total)
    precision = safe_divide(tp, tp + fp)
    recall = safe_divide(tp, tp + fn)
    f1_score = safe_divide(2 * precision * recall, precision + recall)
    roc_auc = compute_roc_auc(y_true, y_prob)

    return {
        "accuracy": round(accuracy, 6),
        "precision": round(precision, 6),
        "recall": round(recall, 6),
        "f1_score": round(f1_score, 6),
        "roc_auc": round(roc_auc, 6),
        "confusion_matrix": {
            "TN": tn,
            "FP": fp,
            "FN": fn,
            "TP": tp,
        },
        "threshold": threshold,
        "test_samples": int(total),
    }


def main() -> int:
    """
    Train the XGBoost model, evaluate on the untouched test set, and save
    the model and evaluation report.
    """
    print("=" * 72)
    print("THREATLENS - XGBoost Binary Intrusion Detection Training")
    print("=" * 72)

    try:
        X_train_full, X_test, y_train_full, y_test, metadata = load_processed_data()
        expected_features = verify_feature_dimensions(X_train_full, X_test, metadata)

        # Carve a stratified validation split from training data for early stopping
        X_tr, X_val, y_tr, y_val = split_train_validation(
            X_train_full, y_train_full, VALIDATION_FRACTION, RANDOM_SEED
        )

        print(f"Training samples:   {X_tr.shape[0]:,} (features: {X_tr.shape[1]})")
        print(f"Validation samples: {X_val.shape[0]:,} (for early stopping)")
        print(f"Test samples:       {X_test.shape[0]:,} (untouched evaluation set)")

        feature_names = metadata["encoded_feature_columns"]
        dtrain = xgb.DMatrix(X_tr, label=y_tr, feature_names=feature_names)
        dval = xgb.DMatrix(X_val, label=y_val, feature_names=feature_names)
        dtest = xgb.DMatrix(X_test, label=y_test, feature_names=feature_names)

        print("\nTraining native XGBoost model (xgboost.train)...")
        evals_result: dict = {}
        booster = xgb.train(
            params=XGB_PARAMS,
            dtrain=dtrain,
            num_boost_round=NUM_BOOST_ROUND,
            evals=[(dtrain, "train"), (dval, "val")],
            early_stopping_rounds=EARLY_STOPPING_ROUNDS,
            evals_result=evals_result,
            verbose_eval=50,
        )

        # Verify that the trained model's feature count matches prepared metadata
        model_num_features = booster.num_features()
        if model_num_features != expected_features:
            raise RuntimeError(
                f"Trained model feature count ({model_num_features}) does not match "
                f"prepared data metadata ({expected_features})."
            )

        best_iteration = getattr(booster, "best_iteration", None)
        if best_iteration is not None:
            y_prob = booster.predict(
                dtest, iteration_range=(0, best_iteration + 1)
            )
            trees_used = int(best_iteration + 1)
        else:
            y_prob = booster.predict(dtest)
            trees_used = int(NUM_BOOST_ROUND)

        metrics = compute_classification_metrics(
            y_test, y_prob, threshold=CLASSIFICATION_THRESHOLD
        )

        # Save trained model and evaluation report
        MODELS_DIR.mkdir(parents=True, exist_ok=True)
        booster.save_model(str(MODEL_PATH))

        report = {
            "model_type": "XGBoost Binary Classifier (native xgboost.train)",
            "xgboost_version": xgb.__version__,
            "model_path": str(MODEL_PATH.relative_to(PROJECT_ROOT)),
            "feature_count": model_num_features,
            "training_config": {
                "params": XGB_PARAMS,
                "num_boost_round": NUM_BOOST_ROUND,
                "early_stopping_rounds": EARLY_STOPPING_ROUNDS,
                "validation_fraction": VALIDATION_FRACTION,
                "best_iteration": best_iteration,
                "trees_used": trees_used,
                "train_samples": int(X_tr.shape[0]),
                "validation_samples": int(X_val.shape[0]),
            },
            "evaluation_metrics": metrics,
        }
        METRICS_PATH.write_text(json.dumps(report, indent=2), encoding="utf-8")

    except (FileNotFoundError, ValueError, RuntimeError, OSError) as err:
        print(f"\n[ERROR] Model training failed: {err}", file=sys.stderr)
        return 1

    # Print clear summary in terminal
    cm = metrics["confusion_matrix"]
    print("\n--- Evaluation Results (Untouched Test Set) ---")
    print(f"Accuracy:  {metrics['accuracy']:.6f} ({metrics['accuracy'] * 100:.2f}%)")
    print(f"Precision: {metrics['precision']:.6f}")
    print(f"Recall:    {metrics['recall']:.6f}")
    print(f"F1-score:  {metrics['f1_score']:.6f}")
    print(f"ROC-AUC:   {metrics['roc_auc']:.6f}")
    print("\nConfusion Matrix:")
    print(f"  TN (Normal predicted Normal): {cm['TN']:,}")
    print(f"  FP (Normal predicted Attack): {cm['FP']:,}")
    print(f"  FN (Attack predicted Normal): {cm['FN']:,}")
    print(f"  TP (Attack predicted Attack): {cm['TP']:,}")

    print("\n--- Model & Metadata Verification ---")
    print(f"Verified feature count: {model_num_features} (matches feature_metadata.json)")
    print(f"Best iteration:         {best_iteration} (trees used: {trees_used})")
    print(f"Saved model:            {MODEL_PATH}")
    print(f"Saved metrics report:   {METRICS_PATH}")

    print("\nStatus: SUCCESS - Training and evaluation completed.")
    return 0


if __name__ == "__main__":
    sys.exit(main())
