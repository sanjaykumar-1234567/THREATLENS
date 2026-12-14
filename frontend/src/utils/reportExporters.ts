import type { SimulationHistoryEntry } from '../context/useTrafficAnalysis'
import type {
  AnomalyInfoResponse,
  AnomalyRecordResult,
  AnomalySeverity,
  DriftAnalyzeResponse,
  FeatureImportanceResponse,
  ModelInfoResponse,
  PatternCorrelateResponse,
  RiskScoreResponse,
} from '../types/api'
import type { ParsedTrafficRow } from '../types/traffic'
import {
  computeAttackCategoryDistribution,
  computeBatchConfusionMatrix,
  computeFeatureDistribution,
} from './analyticsComputations'

export type ReportKind =
  | 'traffic'
  | 'anomaly'
  | 'model'
  | 'simulation'
  | 'drift'
  | 'pattern'
  | 'risk'

function escapeCsv(val: string | number | boolean | null | undefined): string {
  if (val === null || val === undefined) return ''
  const str = String(val)
  if (str.includes(',') || str.includes('"') || str.includes('\n')) {
    return `"${str.replace(/"/g, '""')}"`
  }
  return str
}

function escapeHtml(val: string | number | null | undefined): string {
  if (val === null || val === undefined) return ''
  return String(val)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
}

function downloadBlob(content: string, mimeType: string, filename: string): void {
  const blob = new Blob([content], { type: mimeType })
  const url = URL.createObjectURL(blob)
  const link = document.createElement('a')
  link.href = url
  link.download = filename
  document.body.appendChild(link)
  link.click()
  document.body.removeChild(link)
  URL.revokeObjectURL(url)
}

export function downloadJsonReport(data: unknown, filename: string): void {
  downloadBlob(
    JSON.stringify(data, null, 2),
    'application/json;charset=utf-8;',
    filename,
  )
}

export function downloadCsvReport(
  headers: string[],
  rows: Array<Array<string | number | boolean | null | undefined>>,
  filename: string,
): void {
  const lines = [
    headers.map(escapeCsv).join(','),
    ...rows.map((r) => r.map(escapeCsv).join(',')),
  ]
  downloadBlob(lines.join('\n'), 'text/csv;charset=utf-8;', filename)
}

export function openPrintableHtmlReport(
  title: string,
  subtitle: string,
  sectionsHtml: string,
  filename: string,
): void {
  const generatedAt = new Date().toLocaleString()
  const html = `<!doctype html>
<html lang="en">
<head>
  <meta charset="UTF-8" />
  <title>${escapeHtml(title)} — THREATLENS</title>
  <style>
    body { font-family: system-ui, -apple-system, Segoe UI, Roboto, sans-serif; color: #0f172a; margin: 32px; line-height: 1.5; }
    header { border-bottom: 2px solid #0284c7; padding-bottom: 12px; margin-bottom: 24px; }
    h1 { margin: 0; font-size: 22px; color: #0f172a; }
    .meta { font-size: 12px; color: #475569; margin-top: 4px; }
    h2 { font-size: 15px; margin-top: 24px; margin-bottom: 8px; color: #0369a1; border-bottom: 1px solid #e2e8f0; padding-bottom: 4px; }
    table { width: 100%; border-collapse: collapse; margin-top: 8px; font-size: 12px; }
    th, td { border: 1px solid #cbd5e1; padding: 6px 10px; text-align: left; }
    th { background: #f1f5f9; font-weight: 600; }
    .grid { display: grid; grid-template-columns: repeat(auto-fit, minmax(160px, 1fr)); gap: 10px; margin-top: 8px; }
    .card { border: 1px solid #cbd5e1; border-radius: 6px; padding: 10px; background: #f8fafc; }
    .card-label { font-size: 11px; color: #475569; text-transform: uppercase; }
    .card-value { font-size: 18px; font-weight: 700; margin-top: 4px; }
    .note { margin-top: 16px; padding: 10px; background: #fef3c7; border: 1px solid #fcd34d; border-radius: 6px; font-size: 12px; }
    @media print { body { margin: 16px; } }
  </style>
</head>
<body>
  <header>
    <h1>THREATLENS — ${escapeHtml(title)}</h1>
    <div class="meta">${escapeHtml(subtitle)} · Generated: ${escapeHtml(generatedAt)}</div>
  </header>
  ${sectionsHtml}
</body>
</html>`

  const win = window.open('', '_blank', 'noopener,noreferrer')
  if (win) {
    win.document.open()
    win.document.write(html)
    win.document.close()
    win.focus()
    window.setTimeout(() => win.print(), 250)
  } else {
    // Fallback if browser blocks popup windows
    downloadBlob(html, 'text/html;charset=utf-8;', filename)
  }
}

export function buildTrafficReportPayload(
  fileName: string | null,
  rows: ParsedTrafficRow[],
) {
  const analyzed = rows.filter((r) => r.predictionResult !== undefined)
  const normalCount = analyzed.filter(
    (r) => r.predictionResult?.prediction === 'Normal',
  ).length
  const attackCount = analyzed.length - normalCount
  const batchConfusion = computeBatchConfusionMatrix(rows)
  const attackCategories = computeAttackCategoryDistribution(rows)
  const protocols = computeFeatureDistribution(rows, 'proto', 15)

  return {
    report_type: 'Traffic Analysis Report (Uploaded Dataset Evaluation)',
    generated_at: new Date().toISOString(),
    dataset_file: fileName,
    total_uploaded_records: rows.length,
    total_analyzed_records: analyzed.length,
    predictions: {
      normal_count: normalCount,
      attack_count: attackCount,
    },
    ground_truth_evaluation: batchConfusion,
    attack_category_distribution: attackCategories,
    protocol_distribution: protocols,
  }
}

export function buildAnomalyReportPayload(
  fileName: string | null,
  rows: ParsedTrafficRow[],
  resultsByRow: Record<number, AnomalyRecordResult>,
  thresholdUsed: number,
  anomalyInfo: AnomalyInfoResponse | null,
) {
  const scored = rows
    .filter((r) => resultsByRow[r.rowNumber] !== undefined)
    .map((r) => ({ row: r, anomaly: resultsByRow[r.rowNumber] }))

  const anomalousCount = scored.filter(
    (s) => s.anomaly.classification === 'Anomalous',
  ).length
  const normalCount = scored.length - anomalousCount
  const anomalyPct =
    scored.length > 0 ? Number(((anomalousCount / scored.length) * 100).toFixed(2)) : 0

  const severitySummary: Record<AnomalySeverity, number> = {
    Low: 0,
    Moderate: 0,
    High: 0,
    Critical: 0,
  }
  const contribMap = new Map<string, number>()

  for (const { anomaly } of scored) {
    severitySummary[anomaly.severity] += 1
    if (anomaly.classification === 'Anomalous') {
      for (const c of anomaly.top_contributors) {
        contribMap.set(c.feature, (contribMap.get(c.feature) ?? 0) + c.robust_z)
      }
    }
  }

  const topContributingFeatures = Array.from(contribMap.entries())
    .map(([feature, cumulative_z]) => ({
      feature,
      cumulative_z: Number(cumulative_z.toFixed(3)),
    }))
    .sort((a, b) => b.cumulative_z - a.cumulative_z)
    .slice(0, 10)

  return {
    report_type: 'Unsupervised Statistical Anomaly Detection Report',
    generated_at: new Date().toISOString(),
    dataset_file: fileName,
    engine: anomalyInfo?.engine_name ?? 'Robust Log-MAD Statistical Anomaly Detector',
    threshold_used: thresholdUsed,
    total_scanned_records: scored.length,
    normal_records: normalCount,
    anomalous_records: anomalousCount,
    anomaly_percentage: anomalyPct,
    severity_distribution: severitySummary,
    top_contributing_features: topContributingFeatures,
    scored_records: scored.map(({ row, anomaly }) => ({
      row_number: row.rowNumber,
      proto: row.features.proto,
      service: row.features.service,
      state: row.features.state,
      anomaly_score: anomaly.anomaly_score,
      classification: anomaly.classification,
      severity: anomaly.severity,
      top_contributors: anomaly.top_contributors,
    })),
  }
}

export function buildModelReportPayload(
  modelInfo: ModelInfoResponse,
  importance: FeatureImportanceResponse | null,
) {
  const m = modelInfo.evaluation_metrics
  const fpCount = m ? m.confusion_matrix.FP.toLocaleString() : '—'
  const normalCount = m
    ? (m.confusion_matrix.TN + m.confusion_matrix.FP).toLocaleString()
    : '—'
  const threshStr = m ? m.threshold.toFixed(2) : '—'
  const precStr = m ? `${(m.precision * 100).toFixed(2)}%` : '—'
  const recStr = m ? `${(m.recall * 100).toFixed(2)}%` : '—'

  return {
    report_type: 'ML Model Evaluation Report (Saved UNSW-NB15 Test Benchmark)',
    generated_at: new Date().toISOString(),
    model_name: modelInfo.model_name,
    model_type: modelInfo.model_type,
    xgboost_version: modelInfo.xgboost_version,
    feature_count: modelInfo.feature_count,
    training_config: modelInfo.training_config,
    evaluation_metrics: modelInfo.evaluation_metrics,
    feature_importance: importance,
    limitations: [
      `Elevated False Positive count (${fpCount} FPs out of ${normalCount} normal test flows at threshold ${threshStr}).`,
      `Precision (${precStr}) vs Recall (${recStr}) trade-off favors catching attacks at the expense of extra false alerts.`,
      'Trained solely on UNSW-NB15; external network topologies require validation and threshold calibration.',
    ],
  }
}

export function buildSimulationReportPayload(history: SimulationHistoryEntry[]) {
  return {
    report_type: 'Simulation Lab Session Report (Dual-Engine Evaluation)',
    generated_at: new Date().toISOString(),
    note: 'XGBoost intrusion probability (supervised) and Anomaly score (unsupervised Log-MAD) measure distinct signals.',
    total_simulations: history.length,
    simulations: history.map((entry) => ({
      scenario_name: entry.scenarioName,
      timestamp: entry.timestamp,
      threshold_used: entry.thresholdUsed,
      xgboost_result: entry.xgbResult,
      anomaly_result: entry.anomalyResult,
      inputs: entry.record,
    })),
  }
}

export function buildDriftReportPayload(
  fileName: string | null,
  driftReport: DriftAnalyzeResponse,
) {
  return {
    report_type: 'Dataset Drift & Reliability Report',
    generated_at: new Date().toISOString(),
    dataset_file: fileName,
    summary: driftReport.summary,
    numerical_drift: driftReport.numerical_drift,
    categorical_drift: driftReport.categorical_drift,
    interpretation_note:
      'Drift indicates input distribution shift relative to the UNSW-NB15 training baseline and warrants investigation; it does not alone prove model failure.',
  }
}

export function buildPatternReportPayload(
  fileName: string | null,
  patternReport: PatternCorrelateResponse,
) {
  return {
    report_type: 'Attack Pattern Correlation Report',
    generated_at: new Date().toISOString(),
    dataset_file: fileName,
    disclaimer: patternReport.disclaimer,
    method: patternReport.method,
    total_records: patternReport.total_records,
    clustered_records: patternReport.clustered_records,
    cluster_count: patternReport.cluster_count,
    suspicious_only: patternReport.suspicious_only,
    clusters: patternReport.clusters,
    links: patternReport.links,
  }
}

export function buildRiskReportPayload(
  fileName: string | null,
  riskReport: RiskScoreResponse,
) {
  return {
    report_type: 'Adaptive Risk Scoring Report',
    generated_at: new Date().toISOString(),
    dataset_file: fileName,
    disclaimer: riskReport.disclaimer,
    formula: riskReport.formula,
    normalized_weights: riskReport.normalized_weights,
    summary: riskReport.summary,
    results: riskReport.results,
  }
}

export function escapeReportHtml(val: string | number | null | undefined): string {
  return escapeHtml(val)
}
