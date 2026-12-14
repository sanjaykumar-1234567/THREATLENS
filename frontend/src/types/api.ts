export type RiskLevel = 'Low' | 'Medium' | 'High' | 'Critical'
export type PredictionLabel = 'Normal' | 'Attack'
export type ConnectionStatus = 'checking' | 'connected' | 'disconnected'

export interface HealthResponse {
  status: 'ok' | 'degraded'
  model_loaded: boolean
  model_name?: string
  feature_count?: number
  xgboost_version?: string
  error?: string | null
}

export interface ConfusionMatrix {
  TN: number
  FP: number
  FN: number
  TP: number
}

export interface EvaluationMetrics {
  accuracy: number
  precision: number
  recall: number
  f1_score: number
  roc_auc: number
  confusion_matrix: ConfusionMatrix
  threshold: number
  test_samples: number
}

export interface TrainingConfig {
  params: {
    objective: string
    eval_metric: string
    eta: number
    max_depth: number
    subsample: number
    colsample_bytree: number
    min_child_weight: number
    seed: number
    tree_method: string
  }
  num_boost_round: number
  early_stopping_rounds: number
  validation_fraction: number
  best_iteration: number | null
  trees_used: number
  train_samples: number
  validation_samples: number
}

export interface ModelInfoResponse {
  model_name: string
  model_type: string | null
  xgboost_version: string | null
  feature_count: number | null
  numerical_feature_count: number | null
  categorical_feature_count: number | null
  categorical_features: string[] | null
  training_config: TrainingConfig | null
  evaluation_metrics: EvaluationMetrics | null
}

export type TrafficFeatureRecord = Record<string, number | string>

export interface PredictResponse {
  prediction: PredictionLabel
  attack_probability: number
  risk_level: RiskLevel
  model_name: string
}

export interface BatchPredictRequest {
  records: TrafficFeatureRecord[]
}

export interface BatchPredictResponse {
  total_records: number
  normal_count: number
  attack_count: number
  risk_summary: Record<RiskLevel, number>
  model_name: string
  predictions: PredictResponse[]
}

export type ImportanceType = 'gain' | 'weight' | 'cover'

export interface FeatureImportanceItem {
  feature: string
  score: number
}

export interface FeatureImportanceResponse {
  model_name: string
  importance_type: ImportanceType
  total_model_features: number
  active_split_features: number
  top_n: number
  features: FeatureImportanceItem[]
}

export type AnomalySeverity = 'Low' | 'Moderate' | 'High' | 'Critical'
export type AnomalyClassification = 'Normal' | 'Anomalous'

export interface AnomalyFeatureContributor {
  feature: string
  value: number
  baseline_median: number
  robust_z: number
}

export interface AnomalyRecordResult {
  anomaly_score: number
  classification: AnomalyClassification
  severity: AnomalySeverity
  top_contributors: AnomalyFeatureContributor[]
}

export interface AnomalyInfoResponse {
  engine_name: string
  method: string
  ready: boolean
  error: string | null
  baseline_dataset: string
  baseline_samples: number
  numerical_feature_count: number
  default_threshold: number
  scoring_formula: string
  parameters: {
    z_cap: number
    top_k_features: number
    score_scale: number
  }
  limitations: string[]
}

export interface AnomalyAnalyzeResponse {
  threshold: number
  summary: {
    total_records: number
    normal_count: number
    anomalous_count: number
    anomaly_percentage: number
    mean_score: number
    max_score: number
    severity_summary: Record<AnomalySeverity, number>
    top_contributing_features: Array<{
      feature: string
      cumulative_z: number
    }>
  }
  results: AnomalyRecordResult[]
}

// ---------------------------------------------------------------------------
// THREATLENS 3.0: Drift, Explainability, Pattern Correlation, Adaptive Risk
// ---------------------------------------------------------------------------
export type DriftSeverity = 'Stable' | 'Moderate Drift' | 'Significant Drift'

export interface DriftBinComparison {
  bin: string
  train_pct: number
  incoming_pct: number
}

export interface NumericalDriftFeature {
  feature: string
  psi: number
  ks_statistic: number
  ks_p_value: number
  ks_alert?: boolean
  severity: DriftSeverity
  is_constant_baseline: boolean
  ref_mean: number
  ref_median: number
  cur_mean: number
  cur_median: number
  bins: DriftBinComparison[]
}

export interface CategoricalDriftFeature {
  feature: string
  psi: number
  severity: DriftSeverity
  unseen_count: number
  categories: Array<{
    category: string
    train_pct: number
    incoming_pct: number
  }>
}

export interface DriftInfoResponse {
  ready: boolean
  error: string | null
  baseline_dataset: string
  baseline_samples: number
  numerical_feature_count: number
  categorical_feature_count: number
  default_thresholds: {
    psi_moderate: number
    psi_significant: number
    ks_threshold: number
  }
  methods: Record<string, string>
  interpretation_note: string
}

export interface DriftAnalyzeResponse {
  summary: {
    incoming_samples: number
    baseline_samples: number
    insufficient_samples: boolean
    mean_numerical_psi: number
    max_numerical_psi: number
    severity_counts: Record<DriftSeverity, number>
    warning_level: string
    advisory: string
    thresholds: {
      psi_moderate: number
      psi_significant: number
      ks_threshold: number
    }
  }
  numerical_drift: NumericalDriftFeature[]
  categorical_drift: CategoricalDriftFeature[]
}

export interface FeatureContributionItem {
  feature: string
  feature_value: number | string | null
  contribution: number
  abs_contribution: number
  direction: 'Attack (+)' | 'Normal (-)'
}

export interface GlobalExplainResponse {
  model_name: string
  model_version: string
  method: string
  sample_size: number
  mean_bias_margin: number
  features: Array<{
    feature: string
    mean_abs_contribution: number
    mean_contribution: number
  }>
}

export interface LocalExplainResponse {
  method: string
  note: string
  prediction: PredictionLabel
  attack_probability: number
  classification_threshold: number
  bias_margin: number
  raw_margin: number
  sigmoid_from_margin: number
  additivity_check: {
    sum_contributions_plus_bias: number
    raw_margin: number
    abs_difference: number
    verified: boolean
  }
  top_contributions: FeatureContributionItem[]
  top_positive_contributions: FeatureContributionItem[]
  top_negative_contributions: FeatureContributionItem[]
  all_contributions: FeatureContributionItem[]
}

export interface PatternCluster {
  cluster_id: number
  label: string
  record_count: number
  avg_attack_probability: number
  avg_anomaly_score: number
  priority_score: number
  dominant_proto: string
  dominant_service: string
  dominant_state: string
  proto_breakdown: Array<{ name: string; count: number; percentage: number }>
  service_breakdown: Array<{ name: string; count: number; percentage: number }>
  state_breakdown: Array<{ name: string; count: number; percentage: number }>
  centroid_medians: {
    dur: number
    sbytes: number
    rate: number
    sttl: number
  }
  ground_truth_attack_ratio: number | null
  grouping_reason: string
  record_indices: number[]
}

export interface PatternLink {
  source_cluster: number
  target_cluster: number
  similarity: number
}

export interface PatternCorrelateResponse {
  method: string
  disclaimer: string
  total_records: number
  clustered_records: number
  cluster_count: number
  suspicious_only: boolean
  note?: string
  clusters: PatternCluster[]
  links: PatternLink[]
  assignments: Array<{
    record_index: number
    cluster_id: number
    cluster_label: string
  }>
}

export interface RiskScoredRecord {
  record_index: number
  composite_risk_score: number
  risk_tier: RiskLevel
  raw_xgb_probability: number
  xgb_prediction: PredictionLabel
  raw_anomaly_score: number
  anomaly_classification: AnomalyClassification
  components: {
    xgb_score_0_100: number
    anomaly_score_0_100: number
    traffic_indicator_0_100: number
    weighted_xgb: number
    weighted_anomaly: number
    weighted_traffic: number
  }
  traffic_triggers: string[]
}

export interface RiskScoreResponse {
  formula: string
  disclaimer: string
  normalized_weights: {
    xgb: number
    anomaly: number
    traffic: number
  }
  summary: {
    total_records: number
    mean_risk_score: number
    tier_counts: Record<RiskLevel, number>
  }
  results: RiskScoredRecord[]
}
