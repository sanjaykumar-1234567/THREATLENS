"""
THREATLENS - Temporary Sample Record Exporter

Exports two genuine records from dataset/UNSW_NB15_testing-set.csv:
1. The first Normal traffic record (label = 0)
2. The first Attack traffic record (label = 1)

Each record is printed as valid JSON (excluding id, label, and attack_cat)
ready to paste into Swagger UI's POST /api/predict request body.
"""

import json
from pathlib import Path
import sys
import pandas as pd


# Resolve paths relative to project root
PROJECT_ROOT = Path(__file__).resolve().parent.parent
TESTING_CSV = PROJECT_ROOT / "dataset" / "UNSW_NB15_testing-set.csv"
EXCLUDED_COLUMNS = ["id", "label", "attack_cat"]


def to_python_scalar(value):
    """Convert Pandas/NumPy scalar values to native Python types for JSON."""
    if hasattr(value, "item"):
        return value.item()
    return value


def extract_sample(df: pd.DataFrame, target_label: int, title: str) -> None:
    """
    Find the first row matching target_label, print its ground-truth info
    separately, and print the 42-feature JSON payload for /api/predict.
    """
    matches = df[df["label"] == target_label]
    if matches.empty:
        raise ValueError(f"No records found with label = {target_label} in {TESTING_CSV}")

    row = matches.iloc[0]
    ground_truth_label = int(row["label"])
    ground_truth_cat = str(row["attack_cat"]) if "attack_cat" in row else "N/A"
    record_id = to_python_scalar(row["id"]) if "id" in row else "N/A"

    # Keep only the 42 input features (exclude id, label, attack_cat)
    feature_cols = [col for col in df.columns if col not in EXCLUDED_COLUMNS]
    payload = {col: to_python_scalar(row[col]) for col in feature_cols}

    print("=" * 72)
    print(f"SAMPLE RECORD: {title}")
    print("=" * 72)
    print(
        f"Ground Truth (DO NOT paste into request body): "
        f"label={ground_truth_label} ({'Normal' if ground_truth_label == 0 else 'Attack'}), "
        f"attack_cat='{ground_truth_cat}', original id={record_id}"
    )
    print(f"Total input features in JSON: {len(payload)}")
    print("\nCopy and paste the JSON below into Swagger UI -> POST /api/predict:\n")
    print(json.dumps(payload, indent=2))
    print()


def main() -> int:
    if not TESTING_CSV.exists():
        print(f"Error: Testing CSV not found at {TESTING_CSV}", file=sys.stderr)
        return 1

    try:
        df = pd.read_csv(TESTING_CSV)
        extract_sample(df, target_label=0, title="NORMAL TRAFFIC (label = 0)")
        extract_sample(df, target_label=1, title="ATTACK TRAFFIC (label = 1)")
    except (ValueError, KeyError, pd.errors.ParserError, OSError) as err:
        print(f"Error: {err}", file=sys.stderr)
        return 1

    return 0


if __name__ == "__main__":
    sys.exit(main())
