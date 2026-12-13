import type { PredictResponse, RiskLevel, TrafficFeatureRecord } from './api'

export interface TrafficReferenceMetadata {
  id?: string
  label?: string
  attack_cat?: string
}

export interface ParsedTrafficRow {
  rowNumber: number
  /** Strictly the 42 model input features (never includes id, label, attack_cat) */
  features: TrafficFeatureRecord
  /** Optional reference columns preserved only for display/export */
  reference: TrafficReferenceMetadata
  /** Populated only after POST /api/predict-batch returns a real prediction */
  predictionResult?: PredictResponse
}

export interface BatchAnalysisSummary {
  totalAnalyzed: number
  normalCount: number
  attackCount: number
  riskSummary: Record<RiskLevel, number>
  modelName: string
}
