"""
THREATLENS - ML Data Preparation Pipeline (Step 4)

This script prepares the UNSW-NB15 training and testing datasets for binary
intrusion detection (Normal = 0, Attack = 1) using Pandas and NumPy only.

Key guarantees:
- Fits all categorical encodings on the training dataset only (no data leakage).
- Excludes 'id', 'label', and 'attack_cat' from input features.
- Aligns testing features to training features and handles unseen categories.
- Validates data types, missing values, and infinite values without hiding issues.
- Saves processed NumPy arrays and JSON feature metadata to backend/processed/.
"""

import json
from pathlib import Path
import sys
import numpy as np
import pandas as pd


# ---------------------------------------------------------------------------
# Project paths (always resolved relative to the project root)
# ---------------------------------------------------------------------------
PROJECT_ROOT = Path(__file__).resolve().parent.parent
TRAINING_CSV = PROJECT_ROOT / "dataset" / "UNSW_NB15_training-set.csv"
TESTING_CSV = PROJECT_ROOT / "dataset" / "UNSW_NB15_testing-set.csv"
PROCESSED_DIR = PROJECT_ROOT / "backend" / "processed"

# Column definitions for UNSW-NB15 binary classification
TARGET_COLUMN = "label"
EXCLUDED_COLUMNS = ["id", "label", "attack_cat"]
CATEGORICAL_COLUMNS = ["proto", "service", "state"]


def load_dataset(file_path: Path, dataset_name: str) -> pd.DataFrame:
    """
    Load a CSV dataset into a Pandas DataFrame with clear error handling.
    The original CSV files are only read, never modified.
    """
    if not file_path.exists():
        raise FileNotFoundError(
            f"Missing {dataset_name} CSV file at expected path: {file_path}"
        )

    try:
        return pd.read_csv(file_path)
    except pd.errors.EmptyDataError as exc:
        raise ValueError(f"The {dataset_name} CSV file is empty: {file_path}") from exc
    except pd.errors.ParserError as exc:
        raise ValueError(
            f"Could not parse {dataset_name} CSV file: {file_path}"
        ) from exc


def validate_columns(train_df: pd.DataFrame, test_df: pd.DataFrame) -> None:
    """
    Ensure both datasets contain all required columns and share the same
    raw input feature schema.
    """
    required_columns = set(EXCLUDED_COLUMNS + CATEGORICAL_COLUMNS)

    missing_in_train = sorted(required_columns - set(train_df.columns))
    if missing_in_train:
        raise ValueError(
            f"Training dataset is missing required columns: {missing_in_train}"
        )

    missing_in_test = sorted(required_columns - set(test_df.columns))
    if missing_in_test:
        raise ValueError(
            f"Testing dataset is missing required columns: {missing_in_test}"
        )

    # Confirm both datasets have the exact same raw input feature columns
    train_features = sorted(c for c in train_df.columns if c not in EXCLUDED_COLUMNS)
    test_features = sorted(c for c in test_df.columns if c not in EXCLUDED_COLUMNS)
    if train_features != test_features:
        only_train = sorted(set(train_features) - set(test_features))
        only_test = sorted(set(test_features) - set(train_features))
        raise ValueError(
            "Input feature mismatch between training and testing datasets. "
            f"Only in train: {only_train}; Only in test: {only_test}"
        )


def split_features_and_target(
    df: pd.DataFrame, dataset_name: str
) -> tuple[pd.DataFrame, pd.Series]:
    """
    Separate input features (X) and binary target labels (y), ensuring
    'id', 'label', and 'attack_cat' are excluded from X.
    """
    y = df[TARGET_COLUMN].copy()

    # Validate target values are binary (0 and 1) and have no missing values
    if y.isna().any():
        raise ValueError(
            f"Target column '{TARGET_COLUMN}' in {dataset_name} contains missing values."
        )
    y = y.astype(np.int64)
    unique_targets = set(y.unique().tolist())
    if not unique_targets.issubset({0, 1}):
        raise ValueError(
            f"Target column '{TARGET_COLUMN}' in {dataset_name} has unexpected "
            f"values: {sorted(unique_targets)} (expected only 0 and 1)."
        )

    # Drop id, label, and attack_cat from input features
    X = df.drop(columns=EXCLUDED_COLUMNS).copy()

    # Double-check that no excluded column leaked into X
    leaked = [col for col in EXCLUDED_COLUMNS if col in X.columns]
    if leaked:
        raise RuntimeError(f"Excluded columns leaked into {dataset_name} X: {leaked}")

    return X, y


def ensure_numerical_features(
    X_train: pd.DataFrame, X_test: pd.DataFrame, numerical_cols: list[str]
) -> tuple[pd.DataFrame, pd.DataFrame]:
    """
    Verify and convert all numerical feature columns to numeric dtype (float32).
    Raises a clear error if non-numeric values are encountered.
    """
    X_train = X_train.copy()
    X_test = X_test.copy()

    for col in numerical_cols:
        try:
            X_train[col] = pd.to_numeric(X_train[col], errors="raise").astype(np.float32)
        except (ValueError, TypeError) as exc:
            raise ValueError(
                f"Numerical feature '{col}' in training data contains non-numeric values."
            ) from exc

        try:
            X_test[col] = pd.to_numeric(X_test[col], errors="raise").astype(np.float32)
        except (ValueError, TypeError) as exc:
            raise ValueError(
                f"Numerical feature '{col}' in testing data contains non-numeric values."
            ) from exc

    return X_train, X_test


def encode_categorical_features(
    X_train: pd.DataFrame,
    X_test: pd.DataFrame,
    categorical_cols: list[str],
) -> tuple[pd.DataFrame, pd.DataFrame, dict[str, list[str]], dict[str, list[str]]]:
    """
    Fit one-hot encoding on the training set only, then transform and align
    the testing set to the exact training feature columns.

    Unseen categories in the testing set are mapped to all-zero dummy columns
    (never crashing and never leaking test categories into the encoder).
    """
    X_train = X_train.copy()
    X_test = X_test.copy()

    learned_categories: dict[str, list[str]] = {}
    unseen_test_categories: dict[str, list[str]] = {}

    for col in categorical_cols:
        # Check for missing values before converting to string
        if X_train[col].isna().any() or X_test[col].isna().any():
            raise ValueError(
                f"Categorical column '{col}' contains missing values."
            )

        train_vals = X_train[col].astype(str)
        test_vals = X_test[col].astype(str)

        # Fit categories strictly on training data
        categories = sorted(train_vals.unique().tolist())
        learned_categories[col] = categories

        # Record any unseen categories in test data for reporting
        unseen = sorted(set(test_vals.unique()) - set(categories))
        unseen_test_categories[col] = unseen

        # Convert both train and test using the training-only category list.
        # Mask unseen test values to NaN first so pd.Categorical does not warn,
        # and get_dummies encodes unseen values as all-zero dummy columns.
        X_train[col] = pd.Categorical(train_vals, categories=categories)
        known_test_vals = test_vals.where(test_vals.isin(categories))
        X_test[col] = pd.Categorical(known_test_vals, categories=categories)

    # One-hot encode using float32 so all output columns remain numeric
    X_train_encoded = pd.get_dummies(
        X_train, columns=categorical_cols, dtype=np.float32
    )
    X_test_encoded = pd.get_dummies(
        X_test, columns=categorical_cols, dtype=np.float32
    )

    # Align testing columns to match the exact order and set of training columns
    X_test_encoded = X_test_encoded.reindex(
        columns=X_train_encoded.columns, fill_value=np.float32(0.0)
    )

    return X_train_encoded, X_test_encoded, learned_categories, unseen_test_categories


def validate_processed_features(df: pd.DataFrame, dataset_name: str) -> None:
    """
    Validate that processed features are 100% numeric and contain no missing
    (NaN) or infinite (inf / -inf) values. Reports exact columns if found.
    """
    non_numeric = [
        col for col in df.columns if not pd.api.types.is_numeric_dtype(df[col])
    ]
    if non_numeric:
        raise ValueError(
            f"{dataset_name} contains non-numeric columns after encoding: {non_numeric}"
        )

    # Check for missing values per column
    na_counts = df.isna().sum()
    cols_with_na = na_counts[na_counts > 0]
    if not cols_with_na.empty:
        raise ValueError(
            f"{dataset_name} contains missing values in columns:\n"
            f"{cols_with_na.to_string()}"
        )

    # Check for infinite values per column
    values = df.to_numpy(dtype=np.float64)
    inf_mask = np.isinf(values)
    if inf_mask.any():
        inf_per_col = pd.Series(inf_mask.sum(axis=0), index=df.columns)
        cols_with_inf = inf_per_col[inf_per_col > 0]
        raise ValueError(
            f"{dataset_name} contains infinite values in columns:\n"
            f"{cols_with_inf.to_string()}"
        )


def format_target_distribution(y: pd.Series) -> str:
    """
    Return a readable summary of binary target class counts and percentages.
    """
    counts = y.value_counts().sort_index()
    total = len(y)
    parts = []
    for label_val, count in counts.items():
        pct = (count / total) * 100
        name = "Normal (0)" if label_val == 0 else "Attack (1)"
        parts.append(f"{name}: {count:,} ({pct:.2f}%)")
    return " | ".join(parts)


def main() -> int:
    """
    Run the end-to-end data preparation pipeline and save processed artifacts.
    """
    print("=" * 72)
    print("THREATLENS - ML Data Preparation Pipeline")
    print("=" * 72)

    try:
        # 1. Load original CSV files
        print("Loading training and testing CSV files...")
        train_df = load_dataset(TRAINING_CSV, "training")
        test_df = load_dataset(TESTING_CSV, "testing")

        # 2. Validate required columns
        validate_columns(train_df, test_df)

        # 3 & 4. Separate X and y while excluding id, label, and attack_cat
        X_train, y_train = split_features_and_target(train_df, "training")
        X_test, y_test = split_features_and_target(test_df, "testing")

        # Identify the 39 numerical columns (all remaining non-categorical features)
        numerical_cols = [
            col for col in X_train.columns if col not in CATEGORICAL_COLUMNS
        ]

        # 8. Ensure numerical features remain numeric
        X_train, X_test = ensure_numerical_features(X_train, X_test, numerical_cols)

        # 5, 6 & 7. Fit one-hot encoding on training data only and align test set
        (
            X_train_encoded,
            X_test_encoded,
            learned_categories,
            unseen_test_categories,
        ) = encode_categorical_features(X_train, X_test, CATEGORICAL_COLUMNS)

        # 9. Validate no missing or infinite values in processed features
        validate_processed_features(X_train_encoded, "Processed X_train")
        validate_processed_features(X_test_encoded, "Processed X_test")

        # 10, 11 & 12. Save processed arrays, target labels, and JSON metadata
        PROCESSED_DIR.mkdir(parents=True, exist_ok=True)

        X_train_arr = X_train_encoded.to_numpy(dtype=np.float32)
        X_test_arr = X_test_encoded.to_numpy(dtype=np.float32)
        y_train_arr = y_train.to_numpy(dtype=np.int64)
        y_test_arr = y_test.to_numpy(dtype=np.int64)

        np.save(PROCESSED_DIR / "X_train.npy", X_train_arr)
        np.save(PROCESSED_DIR / "X_test.npy", X_test_arr)
        np.save(PROCESSED_DIR / "y_train.npy", y_train_arr)
        np.save(PROCESSED_DIR / "y_test.npy", y_test_arr)

        feature_columns = X_train_encoded.columns.tolist()
        metadata = {
            "target_column": TARGET_COLUMN,
            "excluded_columns": EXCLUDED_COLUMNS,
            "numerical_features": numerical_cols,
            "categorical_features": CATEGORICAL_COLUMNS,
            "categorical_categories": learned_categories,
            "encoded_feature_columns": feature_columns,
            "n_numerical_features": len(numerical_cols),
            "n_categorical_features": len(CATEGORICAL_COLUMNS),
            "n_total_encoded_features": len(feature_columns),
            "feature_dtype": "float32",
            "target_dtype": "int64",
            "train_shape": list(X_train_arr.shape),
            "test_shape": list(X_test_arr.shape),
        }

        metadata_path = PROCESSED_DIR / "feature_metadata.json"
        metadata_path.write_text(json.dumps(metadata, indent=2), encoding="utf-8")

    except (FileNotFoundError, ValueError, RuntimeError, OSError) as err:
        print(f"\n[ERROR] Data preparation failed: {err}", file=sys.stderr)
        return 1

    # 13. Print final dimensions, target distributions, categorical counts, status
    print("\n--- Preprocessing Summary ---")
    print(f"X_train shape: {X_train_arr.shape} (dtype: {X_train_arr.dtype})")
    print(f"y_train shape: {y_train_arr.shape} (dtype: {y_train_arr.dtype})")
    print(f"X_test shape:  {X_test_arr.shape} (dtype: {X_test_arr.dtype})")
    print(f"y_test shape:  {y_test_arr.shape} (dtype: {y_test_arr.dtype})")

    print("\n--- Target Distributions ---")
    print(f"Training: {format_target_distribution(y_train)}")
    print(f"Testing:  {format_target_distribution(y_test)}")

    print("\n--- Categorical Feature Counts (Fitted on Training Set Only) ---")
    for col in CATEGORICAL_COLUMNS:
        train_cat_count = len(learned_categories[col])
        unseen_count = len(unseen_test_categories[col])
        print(
            f"  - {col}: {train_cat_count} training categories "
            f"({unseen_count} unseen categories in test set)"
        )
        if unseen_count > 0:
            print(f"      Unseen '{col}' values: {unseen_test_categories[col]}")

    print("\n--- Feature Counts ---")
    print(f"Numerical features:     {len(numerical_cols)}")
    print(f"Categorical features:   {len(CATEGORICAL_COLUMNS)}")
    print(f"Total encoded features: {len(feature_columns)}")

    print("\n--- Saved Artifacts ---")
    print(f"  - {PROCESSED_DIR / 'X_train.npy'}")
    print(f"  - {PROCESSED_DIR / 'X_test.npy'}")
    print(f"  - {PROCESSED_DIR / 'y_train.npy'}")
    print(f"  - {PROCESSED_DIR / 'y_test.npy'}")
    print(f"  - {metadata_path}")

    print("\nStatus: SUCCESS - Data preparation completed with 0 missing/inf values.")
    return 0


if __name__ == "__main__":
    sys.exit(main())
