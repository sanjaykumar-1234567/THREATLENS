"""
THREATLENS - Dataset Inspection Script

This script inspects the UNSW-NB15 training and testing CSV datasets using Pandas.
It prints summary statistics, column details, class distributions, and feature
groupings to the console and saves the complete report to docs/dataset_report.txt.

Note: This script is read-only with respect to the CSV files and does not train
any machine learning models.
"""

from pathlib import Path
import sys
import pandas as pd


# ---------------------------------------------------------------------------
# 1. Resolve paths relative to the project root (not the current working dir)
# ---------------------------------------------------------------------------
# __file__ is <project_root>/backend/inspect_dataset.py
# .parent is <project_root>/backend
# .parent.parent is <project_root>
PROJECT_ROOT = Path(__file__).resolve().parent.parent

TRAINING_CSV = PROJECT_ROOT / "dataset" / "UNSW_NB15_training-set.csv"
TESTING_CSV = PROJECT_ROOT / "dataset" / "UNSW_NB15_testing-set.csv"
REPORT_PATH = PROJECT_ROOT / "docs" / "dataset_report.txt"

# Columns that must be excluded from input features for binary classification
EXCLUDED_COLUMNS = ["id", "label", "attack_cat"]


def load_csv(file_path: Path, dataset_name: str) -> pd.DataFrame:
    """
    Load a CSV file into a Pandas DataFrame with error handling for missing
    or unreadable files.
    """
    if not file_path.exists():
        raise FileNotFoundError(
            f"Missing {dataset_name} file at expected location: {file_path}"
        )

    try:
        # Read the CSV without modifying the original file
        return pd.read_csv(file_path)
    except pd.errors.EmptyDataError as exc:
        raise ValueError(f"The {dataset_name} file is empty: {file_path}") from exc
    except pd.errors.ParserError as exc:
        raise ValueError(
            f"Failed to parse {dataset_name} CSV file: {file_path}"
        ) from exc


def format_distribution(series: pd.Series) -> str:
    """
    Format value counts and percentages for a categorical or label column.
    """
    counts = series.value_counts(dropna=False)
    percentages = series.value_counts(normalize=True, dropna=False) * 100
    summary_df = pd.DataFrame(
        {
            "count": counts,
            "percentage (%)": percentages.round(2),
        }
    )
    return summary_df.to_string()


def inspect_dataframe(df: pd.DataFrame, dataset_name: str, report_lines: list[str]) -> None:
    """
    Run all inspection checks on a single DataFrame and append formatted
    results to report_lines.
    """
    def add_line(text: str = "") -> None:
        print(text)
        report_lines.append(text)

    separator = "=" * 80
    sub_separator = "-" * 80

    add_line(separator)
    add_line(f"DATASET INSPECTION: {dataset_name}")
    add_line(separator)

    # 2. Print the shape (rows and columns)
    rows, cols = df.shape
    add_line("\n[1] Dataset Shape")
    add_line(sub_separator)
    add_line(f"Rows: {rows:,}")
    add_line(f"Columns: {cols}")

    # 3. Print all column names
    add_line("\n[2] Column Names")
    add_line(sub_separator)
    for idx, col in enumerate(df.columns, start=1):
        add_line(f"  {idx:>2}. {col}")

    # 4. Display the first 5 records (without column truncation)
    add_line("\n[3] First 5 Records")
    add_line(sub_separator)
    add_line(df.head(5).to_string())

    # 5. Display data types of all columns
    add_line("\n[4] Column Data Types")
    add_line(sub_separator)
    add_line(df.dtypes.to_string())

    # 6. Count missing values per column
    add_line("\n[5] Missing Values Per Column")
    add_line(sub_separator)
    missing_counts = df.isnull().sum()
    total_missing = int(missing_counts.sum())
    add_line(missing_counts.to_string())
    add_line(f"\nTotal missing values across dataset: {total_missing:,}")

    # 7. Count duplicate records
    add_line("\n[6] Duplicate Records")
    add_line(sub_separator)
    duplicate_count = int(df.duplicated().sum())
    add_line(f"Duplicate rows count: {duplicate_count:,}")

    # 8. Show the distribution of the 'label' column
    add_line("\n[7] Distribution of 'label' Column")
    add_line(sub_separator)
    if "label" in df.columns:
        add_line(format_distribution(df["label"]))
    else:
        add_line("Column 'label' not found in this dataset.")

    # 9. Show the distribution of the 'attack_cat' column
    add_line("\n[8] Distribution of 'attack_cat' Column")
    add_line(sub_separator)
    if "attack_cat" in df.columns:
        add_line(format_distribution(df["attack_cat"]))
    else:
        add_line("Column 'attack_cat' not found in this dataset.")

    # 10. Separate numerical and categorical feature names
    add_line("\n[9] Numerical vs. Categorical Columns")
    add_line(sub_separator)
    numerical_cols = df.select_dtypes(include=["number"]).columns.tolist()
    categorical_cols = df.select_dtypes(exclude=["number"]).columns.tolist()

    add_line(f"Numerical columns ({len(numerical_cols)}):")
    add_line(f"  {numerical_cols}")
    add_line(f"\nCategorical columns ({len(categorical_cols)}):")
    add_line(f"  {categorical_cols}")

    # 11. Identify columns to exclude from training (binary classification)
    add_line("\n[10] Columns Excluded from Binary Classification Training")
    add_line(sub_separator)
    present_excluded = [col for col in EXCLUDED_COLUMNS if col in df.columns]
    missing_excluded = [col for col in EXCLUDED_COLUMNS if col not in df.columns]

    exclusion_reasons = {
        "id": "Unique row identifier; provides no generalizable signal and risks memorization.",
        "label": "Binary target column (0 = Normal, 1 = Attack); must not be used as an input feature.",
        "attack_cat": "Multi-class attack category label; would cause target leakage in binary classification.",
    }

    for col in present_excluded:
        add_line(f"  - {col}: {exclusion_reasons[col]}")
    if missing_excluded:
        add_line(f"  (Not present in this dataset: {missing_excluded})")

    # Also list the resulting model input features after exclusion
    feature_numerical = [c for c in numerical_cols if c not in EXCLUDED_COLUMNS]
    feature_categorical = [c for c in categorical_cols if c not in EXCLUDED_COLUMNS]
    add_line(
        f"\nRemaining input features for training "
        f"({len(feature_numerical) + len(feature_categorical)} total):"
    )
    add_line(f"  - Numerical features ({len(feature_numerical)}): {feature_numerical}")
    add_line(f"  - Categorical features ({len(feature_categorical)}): {feature_categorical}")
    add_line("")


def main() -> int:
    """
    Main entry point: load datasets, inspect them, and write the report.
    """
    # Ensure Pandas displays all columns when converting DataFrames to strings
    pd.set_option("display.max_columns", None)
    pd.set_option("display.width", 1000)

    report_lines: list[str] = []

    try:
        train_df = load_csv(TRAINING_CSV, "training set")
        test_df = load_csv(TESTING_CSV, "testing set")
    except (FileNotFoundError, ValueError, OSError) as err:
        print(f"Error: {err}", file=sys.stderr)
        return 1

    header = [
        "THREATLENS - UNSW-NB15 DATASET INSPECTION REPORT",
        f"Project Root: {PROJECT_ROOT}",
        f"Training CSV: {TRAINING_CSV.relative_to(PROJECT_ROOT)}",
        f"Testing CSV:  {TESTING_CSV.relative_to(PROJECT_ROOT)}",
        "",
    ]
    for line in header:
        print(line)
        report_lines.append(line)

    inspect_dataframe(train_df, "UNSW-NB15 Training Set", report_lines)
    inspect_dataframe(test_df, "UNSW-NB15 Testing Set", report_lines)

    # 12. Save the complete inspection report to docs/dataset_report.txt
    try:
        REPORT_PATH.parent.mkdir(parents=True, exist_ok=True)
        REPORT_PATH.write_text("\n".join(report_lines), encoding="utf-8")
        print(f"Inspection report saved successfully to: {REPORT_PATH}")
    except OSError as err:
        print(f"Error saving report to {REPORT_PATH}: {err}", file=sys.stderr)
        return 1

    return 0


if __name__ == "__main__":
    sys.exit(main())
