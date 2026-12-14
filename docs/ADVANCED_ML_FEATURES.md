# THREATLENS 3.0 — Advanced ML Features Documentation

## 1. Dataset Drift & Model Reliability Monitor (`backend/drift_engine.py`)
- **Numerical PSI:** Uses 10 quantile bins computed from `backend/processed/X_train.npy` (`175,341` rows) with Laplace smoothing ($\epsilon = 10^{-6}$):
  $$\text{PSI} = \sum_{b=1}^{B} (\text{cur}_b - \text{ref}_b)\ln\!\left(\frac{\text{cur}_b}{\text{ref}_b}\right)$$
  Constant baseline features (`len(unique_edges) < 2`) safely return `PSI = 0.0`.
- **Two-Sample KS Test:** Pure NumPy ECDF supremum $D = \sup_x |F_{\text{ref}}(x) - F_{\text{cur}}(x)|$ against a strided `20,000`-row training sample with asymptotic Kolmogorov p-value.
- **Categorical PSI:** Compares `proto`, `service`, `state` proportions against training one-hot frequencies, grouping unseen categories into `__unseen__`.
- **Limitations:** Samples `< 20` are flagged as low statistical confidence. Drift warnings prompt investigation and never automatically declare the model unreliable.

## 2. Explainable AI Threat Investigator (`backend/explainability_engine.py`)
- **Algorithm:** Native XGBoost path-dependent contributions (`booster.predict(dmatrix, pred_contribs=True)`), not external `shap`.
- **Exact Additivity & Feature Mapping:** Sums one-hot contributions for `proto_*`, `service_*`, and `state_*` back to their original feature names (`proto`, `service`, `state`), verifying $|\sum c_j + \text{bias} - \text{raw\_margin}| < 10^{-3}$.
- **Limitations:** Contributions are in **log-odds margin** units, not additive probability percentages.

## 3. Attack Pattern Correlation (`backend/pattern_engine.py`)
- **Algorithm:** Deterministic NumPy K-Means++ (`seed=42`) on `log1p` median/IQR-scaled flow features (clipped to `[-5, 5]`) plus weighted categorical indicators (`proto`, `service`, `state`).
- **Limitations:** Clusters reflect behavioral flow similarity only; UNSW-NB15 does not contain IP addresses, attacker identities, or external campaign attribution.

## 4. Adaptive Composite Risk Scoring (`backend/risk_engine.py`)
- **Formula:**
  $$\text{Risk}_{0\text{--}100} = 100 \cdot (w_{\text{xgb}} \cdot p_{\text{xgb}} + w_{\text{anom}} \cdot s_{\text{anom}}) + w_{\text{traffic}} \cdot I_{\text{traffic}}$$
  with non-negative weights normalized to sum to `1.0` (defaults: `0.55`, `0.30`, `0.15`).
- **Limitations:** Composite risk is a triage prioritization index, not a calibrated probability. `xgb` and `anomaly` signals can correlate on strong `sttl`/`ct_state_ttl` outliers.
