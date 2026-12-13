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
