import { useCallback, useState, type ReactNode } from 'react'
import { predictBatch } from '../services/api'
import type {
  AnomalyRecordResult,
  DriftAnalyzeResponse,
  PatternCorrelateResponse,
  RiskLevel,
  RiskScoreResponse,
} from '../types/api'
import type { BatchAnalysisSummary, ParsedTrafficRow } from '../types/traffic'
import { parseTrafficCsv } from '../utils/csvTraffic'
import {
  TrafficAnalysisContext,
  type SimulationHistoryEntry,
} from './useTrafficAnalysis'

export const BATCH_CHUNK_SIZE = 500

export function TrafficAnalysisProvider({
  children,
}: {
  children: ReactNode
}) {
  const [fileName, setFileName] = useState<string | null>(null)
  const [rows, setRows] = useState<ParsedTrafficRow[]>([])
  const [detectedRefCols, setDetectedRefCols] = useState<string[]>([])
  const [parseError, setParseError] = useState<string | null>(null)

  const [isAnalyzing, setIsAnalyzing] = useState<boolean>(false)
  const [analysisError, setAnalysisError] = useState<string | null>(null)
  const [progress, setProgress] = useState<{ done: number; total: number }>({
    done: 0,
    total: 0,
  })
  const [summary, setSummary] = useState<BatchAnalysisSummary | null>(null)

  const [anomalyResultsByRow, setAnomalyResultsByRow] = useState<
    Record<number, AnomalyRecordResult>
  >({})
  const [anomalyThresholdUsed, setAnomalyThresholdUsed] = useState<number>(0.55)
  const [simulationHistory, setSimulationHistory] = useState<
    SimulationHistoryEntry[]
  >([])
  const [driftReport, setDriftReport] = useState<DriftAnalyzeResponse | null>(
    null,
  )
  const [patternReport, setPatternReport] =
    useState<PatternCorrelateResponse | null>(null)
  const [riskReport, setRiskReport] = useState<RiskScoreResponse | null>(null)

  const uploadCsvFile = useCallback(async (file: File): Promise<boolean> => {
    setParseError(null)
    setAnalysisError(null)

    if (!file.name.toLowerCase().endsWith('.csv')) {
      setParseError(
        'Please upload a valid .csv file containing UNSW-NB15 traffic records.',
      )
      return false
    }

    try {
      const text = await file.text()
      const parsed = parseTrafficCsv(text)
      setFileName(file.name)
      setRows(parsed.rows)
      setDetectedRefCols(parsed.detectedReferenceColumns)
      setSummary(null)
      setProgress({ done: 0, total: 0 })
      setAnomalyResultsByRow({})
      setDriftReport(null)
      setPatternReport(null)
      setRiskReport(null)
      return true
    } catch (err) {
      setParseError(
        err instanceof Error ? err.message : 'Failed to parse CSV file.',
      )
      return false
    }
  }, [])

  const analyzeTraffic = useCallback(async () => {
    if (rows.length === 0 || isAnalyzing) return

    setIsAnalyzing(true)
    setAnalysisError(null)
    setProgress({ done: 0, total: rows.length })

    const updatedRows = [...rows]
    let normalCount = 0
    let attackCount = 0
    const riskSummary: Record<RiskLevel, number> = {
      Low: 0,
      Medium: 0,
      High: 0,
      Critical: 0,
    }
    let modelName = ''

    try {
      for (let start = 0; start < rows.length; start += BATCH_CHUNK_SIZE) {
        const end = Math.min(start + BATCH_CHUNK_SIZE, rows.length)
        const chunkPayload = rows.slice(start, end).map((r) => r.features)
        const response = await predictBatch(chunkPayload)

        if (response.predictions.length !== chunkPayload.length) {
          throw new Error(
            `Batch response count mismatch: sent ${chunkPayload.length}, received ${response.predictions.length}.`,
          )
        }

        response.predictions.forEach((pred, offset) => {
          updatedRows[start + offset] = {
            ...updatedRows[start + offset],
            predictionResult: pred,
          }
        })

        normalCount += response.normal_count
        attackCount += response.attack_count
        riskSummary.Low += response.risk_summary.Low
        riskSummary.Medium += response.risk_summary.Medium
        riskSummary.High += response.risk_summary.High
        riskSummary.Critical += response.risk_summary.Critical
        modelName = response.model_name

        setRows([...updatedRows])
        setProgress({ done: end, total: rows.length })
      }

      setSummary({
        totalAnalyzed: normalCount + attackCount,
        normalCount,
        attackCount,
        riskSummary,
        modelName,
      })
    } catch (err) {
      setAnalysisError(
        err instanceof Error ? err.message : 'Batch prediction request failed.',
      )
    } finally {
      setIsAnalyzing(false)
    }
  }, [rows, isAnalyzing])

  const clearDataset = useCallback(() => {
    setFileName(null)
    setRows([])
    setDetectedRefCols([])
    setParseError(null)
    setAnalysisError(null)
    setSummary(null)
    setProgress({ done: 0, total: 0 })
    setAnomalyResultsByRow({})
    setDriftReport(null)
    setPatternReport(null)
    setRiskReport(null)
  }, [])

  const setAnomalyScanResults = useCallback(
    (results: Record<number, AnomalyRecordResult>, thresholdUsed: number) => {
      setAnomalyResultsByRow(results)
      setAnomalyThresholdUsed(thresholdUsed)
    },
    [],
  )

  const addSimulationEntry = useCallback((entry: SimulationHistoryEntry) => {
    setSimulationHistory((prev) => [entry, ...prev])
  }, [])

  const clearSimulationHistory = useCallback(() => {
    setSimulationHistory([])
  }, [])

  return (
    <TrafficAnalysisContext.Provider
      value={{
        fileName,
        rows,
        detectedRefCols,
        parseError,
        isAnalyzing,
        analysisError,
        progress,
        summary,
        uploadCsvFile,
        analyzeTraffic,
        clearDataset,
        anomalyResultsByRow,
        anomalyThresholdUsed,
        setAnomalyScanResults,
        simulationHistory,
        addSimulationEntry,
        clearSimulationHistory,
        driftReport,
        setDriftReport,
        patternReport,
        setPatternReport,
        riskReport,
        setRiskReport,
      }}
    >
      {children}
    </TrafficAnalysisContext.Provider>
  )
}
