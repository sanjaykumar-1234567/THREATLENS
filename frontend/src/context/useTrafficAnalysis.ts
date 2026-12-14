import { createContext, useContext } from 'react'
import type {
  AnomalyRecordResult,
  DriftAnalyzeResponse,
  PatternCorrelateResponse,
  PredictResponse,
  RiskScoreResponse,
  TrafficFeatureRecord,
} from '../types/api'
import type { BatchAnalysisSummary, ParsedTrafficRow } from '../types/traffic'

export interface SimulationHistoryEntry {
  id: string
  scenarioName: string
  timestamp: string
  values: Record<string, string>
  record: TrafficFeatureRecord
  xgbResult: PredictResponse
  anomalyResult: AnomalyRecordResult
  thresholdUsed: number
}

export interface TrafficAnalysisContextValue {
  fileName: string | null
  rows: ParsedTrafficRow[]
  detectedRefCols: string[]
  parseError: string | null
  isAnalyzing: boolean
  analysisError: string | null
  progress: { done: number; total: number }
  summary: BatchAnalysisSummary | null
  uploadCsvFile: (file: File) => Promise<boolean>
  analyzeTraffic: () => Promise<void>
  clearDataset: () => void
  anomalyResultsByRow: Record<number, AnomalyRecordResult>
  anomalyThresholdUsed: number
  setAnomalyScanResults: (
    results: Record<number, AnomalyRecordResult>,
    thresholdUsed: number,
  ) => void
  simulationHistory: SimulationHistoryEntry[]
  addSimulationEntry: (entry: SimulationHistoryEntry) => void
  clearSimulationHistory: () => void
  driftReport: DriftAnalyzeResponse | null
  setDriftReport: (report: DriftAnalyzeResponse | null) => void
  patternReport: PatternCorrelateResponse | null
  setPatternReport: (report: PatternCorrelateResponse | null) => void
  riskReport: RiskScoreResponse | null
  setRiskReport: (report: RiskScoreResponse | null) => void
}

export const TrafficAnalysisContext = createContext<
  TrafficAnalysisContextValue | undefined
>(undefined)

export function useTrafficAnalysis(): TrafficAnalysisContextValue {
  const ctx = useContext(TrafficAnalysisContext)
  if (!ctx) {
    throw new Error(
      'useTrafficAnalysis must be used within a TrafficAnalysisProvider',
    )
  }
  return ctx
}
