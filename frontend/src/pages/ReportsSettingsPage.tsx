import {
  Activity,
  AlertTriangle,
  CheckCircle2,
  Cpu,
  Database,
  Download,
  FileBarChart2,
  FileCode2,
  FileSpreadsheet,
  FlaskConical,
  Gauge,
  GitBranch,
  HeartPulse,
  Info,
  Loader2,
  Printer,
  Radar,
  RefreshCw,
  RotateCcw,
  Server,
  Settings as SettingsIcon,
  Sliders,
  TrendingUp,
  Wifi,
  WifiOff,
} from 'lucide-react'
import { useCallback, useEffect, useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import { MetricCard } from '../components/ui/MetricCard'
import { useBackend } from '../context/useBackend'
import { useTrafficAnalysis } from '../context/useTrafficAnalysis'
import {
  fetchAnomalyInfo,
  fetchFeatureImportance,
  fetchRootInfo,
  getApiBaseUrl,
  resetApiBaseUrl,
  setApiBaseUrl,
  type RootInfoResponse,
} from '../services/api'
import type {
  AnomalyInfoResponse,
  FeatureImportanceResponse,
} from '../types/api'
import {
  buildAnomalyReportPayload,
  buildDriftReportPayload,
  buildModelReportPayload,
  buildPatternReportPayload,
  buildRiskReportPayload,
  buildSimulationReportPayload,
  buildTrafficReportPayload,
  downloadCsvReport,
  downloadJsonReport,
  escapeReportHtml,
  openPrintableHtmlReport,
  type ReportKind,
} from '../utils/reportExporters'

type MainTab = 'reports' | 'settings' | 'health'

export function ReportsSettingsPage() {
  const {
    connectionStatus,
    health,
    healthError,
    modelInfo,
    retryConnection,
  } = useBackend()
  const {
    fileName,
    rows,
    anomalyResultsByRow,
    anomalyThresholdUsed,
    simulationHistory,
    driftReport,
    patternReport,
    riskReport,
  } = useTrafficAnalysis()

  const [activeTab, setActiveTab] = useState<MainTab>('reports')
  const [selectedReport, setSelectedReport] = useState<ReportKind>('traffic')

  // Live backend metadata for Model Report, Settings, and System Health
  const [rootInfo, setRootInfo] = useState<RootInfoResponse | null>(null)
  const [anomalyInfo, setAnomalyInfo] = useState<AnomalyInfoResponse | null>(
    null,
  )
  const [featureImportance, setFeatureImportance] =
    useState<FeatureImportanceResponse | null>(null)
  const [systemLoading, setSystemLoading] = useState<boolean>(false)
  const [systemError, setSystemError] = useState<string | null>(null)

  // Settings: API Base URL editor
  const [apiUrlInput, setApiUrlInput] = useState<string>(() => getApiBaseUrl())
  const [apiUrlMessage, setApiUrlMessage] = useState<string | null>(null)

  const refreshSystemDiagnostics = useCallback(async () => {
    setSystemLoading(true)
    setSystemError(null)
    try {
      const [rootRes, anomRes, impRes] = await Promise.all([
        fetchRootInfo(),
        fetchAnomalyInfo(),
        fetchFeatureImportance('gain', 15),
      ])
      setRootInfo(rootRes)
      setAnomalyInfo(anomRes)
      setFeatureImportance(impRes)
    } catch (err) {
      setSystemError(
        err instanceof Error
          ? err.message
          : 'Failed to fetch backend diagnostics.',
      )
    } finally {
      setSystemLoading(false)
    }
  }, [])

  useEffect(() => {
    if (connectionStatus !== 'connected') return
    let cancelled = false

    async function loadDiagnostics() {
      setSystemLoading(true)
      setSystemError(null)
      try {
        const [rootRes, anomRes, impRes] = await Promise.all([
          fetchRootInfo(),
          fetchAnomalyInfo(),
          fetchFeatureImportance('gain', 15),
        ])
        if (!cancelled) {
          setRootInfo(rootRes)
          setAnomalyInfo(anomRes)
          setFeatureImportance(impRes)
        }
      } catch (err) {
        if (!cancelled) {
          setSystemError(
            err instanceof Error
              ? err.message
              : 'Failed to fetch backend diagnostics.',
          )
        }
      } finally {
        if (!cancelled) {
          setSystemLoading(false)
        }
      }
    }

    void loadDiagnostics()
    return () => {
      cancelled = true
    }
  }, [connectionStatus])

  // Real report payloads derived strictly from actual session & backend data
  const trafficPayload = useMemo(
    () => buildTrafficReportPayload(fileName, rows),
    [fileName, rows],
  )
  const anomalyPayload = useMemo(
    () =>
      buildAnomalyReportPayload(
        fileName,
        rows,
        anomalyResultsByRow,
        anomalyThresholdUsed,
        anomalyInfo,
      ),
    [fileName, rows, anomalyResultsByRow, anomalyThresholdUsed, anomalyInfo],
  )
  const modelPayload = useMemo(
    () => (modelInfo ? buildModelReportPayload(modelInfo, featureImportance) : null),
    [modelInfo, featureImportance],
  )
  const simulationPayload = useMemo(
    () => buildSimulationReportPayload(simulationHistory),
    [simulationHistory],
  )
  const driftPayload = useMemo(
    () => (driftReport ? buildDriftReportPayload(fileName, driftReport) : null),
    [fileName, driftReport],
  )
  const patternPayload = useMemo(
    () =>
      patternReport ? buildPatternReportPayload(fileName, patternReport) : null,
    [fileName, patternReport],
  )
  const riskPayload = useMemo(
    () => (riskReport ? buildRiskReportPayload(fileName, riskReport) : null),
    [fileName, riskReport],
  )

  const hasTrafficData = trafficPayload.total_analyzed_records > 0
  const hasAnomalyData = anomalyPayload.total_scanned_records > 0
  const hasModelData = modelPayload !== null && modelPayload.evaluation_metrics !== null
  const hasSimulationData = simulationPayload.total_simulations > 0
  const hasDriftData = driftPayload !== null && driftPayload.summary.incoming_samples > 0
  const hasPatternData = patternPayload !== null && patternPayload.total_records > 0
  const hasRiskData = riskPayload !== null && riskPayload.results.length > 0

  const isSelectedReportReady =
    (selectedReport === 'traffic' && hasTrafficData) ||
    (selectedReport === 'anomaly' && hasAnomalyData) ||
    (selectedReport === 'model' && hasModelData) ||
    (selectedReport === 'simulation' && hasSimulationData) ||
    (selectedReport === 'drift' && hasDriftData) ||
    (selectedReport === 'pattern' && hasPatternData) ||
    (selectedReport === 'risk' && hasRiskData)

  // Export handlers
  const handleExportJson = () => {
    if (selectedReport === 'traffic' && hasTrafficData) {
      downloadJsonReport(trafficPayload, 'threatlens_traffic_report.json')
    } else if (selectedReport === 'anomaly' && hasAnomalyData) {
      downloadJsonReport(anomalyPayload, 'threatlens_anomaly_report.json')
    } else if (selectedReport === 'model' && modelPayload) {
      downloadJsonReport(modelPayload, 'threatlens_model_report.json')
    } else if (selectedReport === 'simulation' && hasSimulationData) {
      downloadJsonReport(simulationPayload, 'threatlens_simulation_report.json')
    } else if (selectedReport === 'drift' && driftPayload) {
      downloadJsonReport(driftPayload, 'threatlens_drift_report.json')
    } else if (selectedReport === 'pattern' && patternPayload) {
      downloadJsonReport(patternPayload, 'threatlens_pattern_correlation_report.json')
    } else if (selectedReport === 'risk' && riskPayload) {
      downloadJsonReport(riskPayload, 'threatlens_adaptive_risk_report.json')
    }
  }

  const handleExportCsv = () => {
    if (selectedReport === 'traffic' && hasTrafficData) {
      const analyzed = rows.filter((r) => r.predictionResult !== undefined)
      downloadCsvReport(
        [
          'row_number',
          'proto',
          'service',
          'state',
          'dur',
          'spkts',
          'sbytes',
          'prediction',
          'attack_probability',
          'risk_level',
          'ref_label',
          'ref_attack_cat',
        ],
        analyzed.map((r) => [
          r.rowNumber,
          r.features.proto,
          r.features.service,
          r.features.state,
          r.features.dur,
          r.features.spkts,
          r.features.sbytes,
          r.predictionResult!.prediction,
          r.predictionResult!.attack_probability,
          r.predictionResult!.risk_level,
          r.reference.label ?? '',
          r.reference.attack_cat ?? '',
        ]),
        'threatlens_traffic_report.csv',
      )
    } else if (selectedReport === 'anomaly' && hasAnomalyData) {
      downloadCsvReport(
        [
          'row_number',
          'proto',
          'service',
          'state',
          'anomaly_score',
          'classification',
          'severity',
          'top_contributor',
        ],
        anomalyPayload.scored_records.map((rec) => [
          rec.row_number,
          rec.proto,
          rec.service,
          rec.state,
          rec.anomaly_score,
          rec.classification,
          rec.severity,
          rec.top_contributors[0]?.feature ?? '',
        ]),
        'threatlens_anomaly_report.csv',
      )
    } else if (selectedReport === 'model' && modelPayload?.evaluation_metrics) {
      const m = modelPayload.evaluation_metrics
      downloadCsvReport(
        ['metric', 'value'],
        [
          ['model_name', modelPayload.model_name],
          ['feature_count', modelPayload.feature_count],
          ['test_samples', m.test_samples],
          ['accuracy', m.accuracy],
          ['precision', m.precision],
          ['recall', m.recall],
          ['f1_score', m.f1_score],
          ['roc_auc', m.roc_auc],
          ['TN', m.confusion_matrix.TN],
          ['FP', m.confusion_matrix.FP],
          ['FN', m.confusion_matrix.FN],
          ['TP', m.confusion_matrix.TP],
        ],
        'threatlens_model_evaluation_report.csv',
      )
    } else if (selectedReport === 'simulation' && hasSimulationData) {
      downloadCsvReport(
        [
          'scenario_name',
          'timestamp',
          'xgb_prediction',
          'xgb_attack_probability',
          'xgb_risk_level',
          'anomaly_classification',
          'anomaly_score',
          'anomaly_severity',
          'anomaly_threshold',
        ],
        simulationHistory.map((s) => [
          s.scenarioName,
          s.timestamp,
          s.xgbResult.prediction,
          s.xgbResult.attack_probability,
          s.xgbResult.risk_level,
          s.anomalyResult.classification,
          s.anomalyResult.anomaly_score,
          s.anomalyResult.severity,
          s.thresholdUsed,
        ]),
        'threatlens_simulation_report.csv',
      )
    } else if (selectedReport === 'drift' && driftPayload) {
      downloadCsvReport(
        [
          'feature_type',
          'feature',
          'psi',
          'ks_statistic',
          'ks_p_value',
          'severity',
          'train_median',
          'incoming_median',
          'unseen_count',
        ],
        [
          ...driftPayload.numerical_drift.map((f) => [
            'numerical',
            f.feature,
            f.psi,
            f.ks_statistic,
            f.ks_p_value,
            f.severity,
            f.ref_median,
            f.cur_median,
            '',
          ]),
          ...driftPayload.categorical_drift.map((c) => [
            'categorical',
            c.feature,
            c.psi,
            '',
            '',
            c.severity,
            '',
            '',
            c.unseen_count,
          ]),
        ],
        'threatlens_drift_report.csv',
      )
    } else if (selectedReport === 'pattern' && patternPayload) {
      downloadCsvReport(
        [
          'cluster_id',
          'label',
          'record_count',
          'priority_score',
          'avg_attack_probability',
          'avg_anomaly_score',
          'dominant_proto',
          'dominant_service',
          'dominant_state',
          'ground_truth_attack_ratio',
          'grouping_reason',
        ],
        patternPayload.clusters.map((c) => [
          c.cluster_id,
          c.label,
          c.record_count,
          c.priority_score,
          c.avg_attack_probability,
          c.avg_anomaly_score,
          c.dominant_proto,
          c.dominant_service,
          c.dominant_state,
          c.ground_truth_attack_ratio ?? '',
          c.grouping_reason,
        ]),
        'threatlens_pattern_correlation_report.csv',
      )
    } else if (selectedReport === 'risk' && riskPayload) {
      downloadCsvReport(
        [
          'record_index',
          'composite_risk_score',
          'risk_tier',
          'raw_xgb_probability',
          'xgb_prediction',
          'raw_anomaly_score',
          'anomaly_classification',
          'weighted_xgb',
          'weighted_anomaly',
          'weighted_traffic',
          'traffic_triggers',
        ],
        riskPayload.results.map((r) => [
          r.record_index + 1,
          r.composite_risk_score,
          r.risk_tier,
          r.raw_xgb_probability,
          r.xgb_prediction,
          r.raw_anomaly_score,
          r.anomaly_classification,
          r.components.weighted_xgb,
          r.components.weighted_anomaly,
          r.components.weighted_traffic,
          r.traffic_triggers.join('; '),
        ]),
        'threatlens_adaptive_risk_report.csv',
      )
    }
  }

  const handlePrintHtml = () => {
    if (selectedReport === 'traffic' && hasTrafficData) {
      const cm = trafficPayload.ground_truth_evaluation
      const html = `
        <h2>Uploaded Dataset Summary</h2>
        <div class="grid">
          <div class="card"><div class="card-label">Dataset</div><div class="card-value">${escapeReportHtml(fileName ?? 'Uploaded CSV')}</div></div>
          <div class="card"><div class="card-label">Analyzed Records</div><div class="card-value">${trafficPayload.total_analyzed_records.toLocaleString()}</div></div>
          <div class="card"><div class="card-label">Predicted Normal</div><div class="card-value">${trafficPayload.predictions.normal_count.toLocaleString()}</div></div>
          <div class="card"><div class="card-label">Predicted Attack</div><div class="card-value">${trafficPayload.predictions.attack_count.toLocaleString()}</div></div>
        </div>
        ${
          cm
            ? `<h2>Post-Prediction Evaluation vs. Ground-Truth Label</h2>
               <table><tr><th>Accuracy</th><th>Precision</th><th>Recall</th><th>F1-Score</th><th>TN / FP / FN / TP</th></tr>
               <tr><td>${(cm.accuracy * 100).toFixed(2)}%</td><td>${(cm.precision * 100).toFixed(2)}%</td><td>${(cm.recall * 100).toFixed(2)}%</td><td>${(cm.f1Score * 100).toFixed(2)}%</td><td>${cm.TN} / ${cm.FP} / ${cm.FN} / ${cm.TP}</td></tr></table>`
            : '<div class="note">Ground-truth label column not present; confusion matrix omitted.</div>'
        }
        <h2>Top Protocols</h2>
        <table><tr><th>Protocol</th><th>Total</th><th>Normal</th><th>Attack</th></tr>
        ${trafficPayload.protocol_distribution.map((p) => `<tr><td>${escapeReportHtml(p.name)}</td><td>${p.total}</td><td>${p.normal}</td><td>${p.attack}</td></tr>`).join('')}
        </table>`
      openPrintableHtmlReport(
        'Traffic Analysis Report',
        'Uploaded UNSW-NB15 Dataset Evaluation (distinct from saved test benchmark)',
        html,
        'threatlens_traffic_report.html',
      )
    } else if (selectedReport === 'anomaly' && hasAnomalyData) {
      const html = `
        <h2>Unsupervised Anomaly Scan Summary</h2>
        <div class="grid">
          <div class="card"><div class="card-label">Scanned Records</div><div class="card-value">${anomalyPayload.total_scanned_records.toLocaleString()}</div></div>
          <div class="card"><div class="card-label">Normal</div><div class="card-value">${anomalyPayload.normal_records.toLocaleString()}</div></div>
          <div class="card"><div class="card-label">Anomalous</div><div class="card-value">${anomalyPayload.anomalous_records.toLocaleString()}</div></div>
          <div class="card"><div class="card-label">Anomaly % (Cutoff ${anomalyPayload.threshold_used.toFixed(2)})</div><div class="card-value">${anomalyPayload.anomaly_percentage}%</div></div>
        </div>
        <h2>Top Contributing Features</h2>
        <table><tr><th>Feature</th><th>Cumulative Robust Z</th></tr>
        ${anomalyPayload.top_contributing_features.map((f) => `<tr><td>${escapeReportHtml(f.feature)}</td><td>${f.cumulative_z}</td></tr>`).join('')}
        </table>`
      openPrintableHtmlReport(
        'Anomaly Detection Report',
        'Unsupervised Log-MAD Statistical Engine (independent of XGBoost)',
        html,
        'threatlens_anomaly_report.html',
      )
    } else if (selectedReport === 'model' && modelPayload?.evaluation_metrics) {
      const m = modelPayload.evaluation_metrics
      const html = `
        <h2>Saved UNSW-NB15 Test Benchmark (${m.test_samples.toLocaleString()} records)</h2>
        <div class="grid">
          <div class="card"><div class="card-label">Accuracy</div><div class="card-value">${(m.accuracy * 100).toFixed(2)}%</div></div>
          <div class="card"><div class="card-label">Precision</div><div class="card-value">${(m.precision * 100).toFixed(2)}%</div></div>
          <div class="card"><div class="card-label">Recall</div><div class="card-value">${(m.recall * 100).toFixed(2)}%</div></div>
          <div class="card"><div class="card-label">F1-Score</div><div class="card-value">${(m.f1_score * 100).toFixed(2)}%</div></div>
          <div class="card"><div class="card-label">ROC-AUC</div><div class="card-value">${m.roc_auc.toFixed(4)}</div></div>
        </div>
        <h2>Confusion Matrix (Threshold ${m.threshold})</h2>
        <table><tr><th>TN</th><th>FP</th><th>FN</th><th>TP</th></tr>
        <tr><td>${m.confusion_matrix.TN.toLocaleString()}</td><td>${m.confusion_matrix.FP.toLocaleString()}</td><td>${m.confusion_matrix.FN.toLocaleString()}</td><td>${m.confusion_matrix.TP.toLocaleString()}</td></tr></table>
        <h2>Model Limitations</h2>
        <ul>${modelPayload.limitations.map((l) => `<li>${escapeReportHtml(l)}</li>`).join('')}</ul>`
      openPrintableHtmlReport(
        'ML Model Evaluation Report',
        `${modelPayload.model_name} · Saved UNSW-NB15 Test Benchmark`,
        html,
        'threatlens_model_report.html',
      )
    } else if (selectedReport === 'simulation' && hasSimulationData) {
      const html = `
        <h2>Session Simulation History (${simulationHistory.length} runs)</h2>
        <div class="note">XGBoost intrusion probability and Statistical Anomaly score measure distinct signals and are not directly comparable.</div>
        <table><tr><th>Scenario</th><th>Time</th><th>XGBoost</th><th>Prob.</th><th>Anomaly</th><th>Score (Cutoff)</th></tr>
        ${simulationHistory
          .map(
            (s) =>
              `<tr><td>${escapeReportHtml(s.scenarioName)}</td><td>${escapeReportHtml(s.timestamp)}</td><td>${s.xgbResult.prediction}</td><td>${(s.xgbResult.attack_probability * 100).toFixed(2)}%</td><td>${s.anomalyResult.classification}</td><td>${s.anomalyResult.anomaly_score.toFixed(4)} (${s.thresholdUsed.toFixed(2)})</td></tr>`,
          )
          .join('')}
        </table>`
      openPrintableHtmlReport(
        'Simulation Lab Session Report',
        'Dual-Engine Synthetic Flow Evaluation',
        html,
        'threatlens_simulation_report.html',
      )
    } else if (selectedReport === 'drift' && driftPayload) {
      const s = driftPayload.summary
      const html = `
        <h2>Dataset Drift Summary</h2>
        <div class="grid">
          <div class="card"><div class="card-label">Dataset</div><div class="card-value">${escapeReportHtml(fileName ?? 'Uploaded CSV')}</div></div>
          <div class="card"><div class="card-label">Incoming / Baseline</div><div class="card-value">${s.incoming_samples.toLocaleString()} / ${s.baseline_samples.toLocaleString()}</div></div>
          <div class="card"><div class="card-label">Status</div><div class="card-value">${escapeReportHtml(s.warning_level)}</div></div>
          <div class="card"><div class="card-label">Mean / Max PSI</div><div class="card-value">${s.mean_numerical_psi.toFixed(4)} / ${s.max_numerical_psi.toFixed(4)}</div></div>
        </div>
        <div class="note">${escapeReportHtml(driftPayload.interpretation_note)} Thresholds: PSI moderate >= ${s.thresholds.psi_moderate}, significant >= ${s.thresholds.psi_significant}, KS >= ${s.thresholds.ks_threshold}.</div>
        <h2>Numerical Drift Ranking (Top 15)</h2>
        <table><tr><th>Feature</th><th>PSI</th><th>KS Stat</th><th>KS p-value</th><th>Severity</th><th>Train Med</th><th>Incoming Med</th></tr>
        ${driftPayload.numerical_drift.slice(0, 15).map((f) => `<tr><td>${escapeReportHtml(f.feature)}</td><td>${f.psi.toFixed(4)}</td><td>${f.ks_statistic.toFixed(4)}</td><td>${f.ks_p_value.toFixed(4)}</td><td>${escapeReportHtml(f.severity)}</td><td>${f.ref_median}</td><td>${f.cur_median}</td></tr>`).join('')}
        </table>
        <h2>Categorical Drift</h2>
        <table><tr><th>Feature</th><th>PSI</th><th>Severity</th><th>Unseen Count</th></tr>
        ${driftPayload.categorical_drift.map((c) => `<tr><td>${escapeReportHtml(c.feature)}</td><td>${c.psi.toFixed(4)}</td><td>${escapeReportHtml(c.severity)}</td><td>${c.unseen_count}</td></tr>`).join('')}
        </table>`
      openPrintableHtmlReport(
        'Dataset Drift & Reliability Report',
        `UNSW-NB15 Training Baseline Comparison (${escapeReportHtml(fileName ?? 'Uploaded CSV')})`,
        html,
        'threatlens_drift_report.html',
      )
    } else if (selectedReport === 'pattern' && patternPayload) {
      const html = `
        <h2>Pattern Correlation Summary</h2>
        <div class="grid">
          <div class="card"><div class="card-label">Dataset</div><div class="card-value">${escapeReportHtml(fileName ?? 'Uploaded CSV')}</div></div>
          <div class="card"><div class="card-label">Evaluated / Clustered</div><div class="card-value">${patternPayload.total_records.toLocaleString()} / ${patternPayload.clustered_records.toLocaleString()}</div></div>
          <div class="card"><div class="card-label">Clusters</div><div class="card-value">${patternPayload.cluster_count}</div></div>
        </div>
        <div class="note">${escapeReportHtml(patternPayload.disclaimer)}</div>
        <h2>Behavioral Clusters</h2>
        <table><tr><th>ID</th><th>Signature</th><th>Records</th><th>Priority</th><th>Avg XGB Prob</th><th>Avg Anomaly</th><th>Ref Attack Ratio</th></tr>
        ${patternPayload.clusters.map((c) => `<tr><td>C${c.cluster_id}</td><td>${escapeReportHtml(c.label)}</td><td>${c.record_count}</td><td>${c.priority_score}</td><td>${(c.avg_attack_probability * 100).toFixed(2)}%</td><td>${c.avg_anomaly_score.toFixed(4)}</td><td>${c.ground_truth_attack_ratio !== null ? `${(c.ground_truth_attack_ratio * 100).toFixed(1)}%` : 'N/A'}</td></tr>`).join('')}
        </table>`
      openPrintableHtmlReport(
        'Attack Pattern Correlation Report',
        `Behavioral Flow Clustering (${escapeReportHtml(fileName ?? 'Uploaded CSV')})`,
        html,
        'threatlens_pattern_correlation_report.html',
      )
    } else if (selectedReport === 'risk' && riskPayload) {
      const rs = riskPayload.summary
      const w = riskPayload.normalized_weights
      const html = `
        <h2>Adaptive Risk Scoring Summary</h2>
        <div class="grid">
          <div class="card"><div class="card-label">Dataset</div><div class="card-value">${escapeReportHtml(fileName ?? 'Uploaded CSV')}</div></div>
          <div class="card"><div class="card-label">Evaluated Records</div><div class="card-value">${rs.total_records.toLocaleString()}</div></div>
          <div class="card"><div class="card-label">Mean Risk Score</div><div class="card-value">${rs.mean_risk_score.toFixed(2)} / 100</div></div>
          <div class="card"><div class="card-label">Weights (XGB / Anom / Traf)</div><div class="card-value">${(w.xgb * 100).toFixed(0)}% / ${(w.anomaly * 100).toFixed(0)}% / ${(w.traffic * 100).toFixed(0)}%</div></div>
        </div>
        <div class="note">${escapeReportHtml(riskPayload.disclaimer)}</div>
        <h2>Top Risk-Ranked Records (Top 25)</h2>
        <table><tr><th>#</th><th>Score</th><th>Tier</th><th>XGB Prob</th><th>Anomaly</th><th>Triggers</th></tr>
        ${[...riskPayload.results].sort((a, b) => b.composite_risk_score - a.composite_risk_score).slice(0, 25).map((r) => `<tr><td>${r.record_index + 1}</td><td>${r.composite_risk_score.toFixed(2)}</td><td>${escapeReportHtml(r.risk_tier)}</td><td>${(r.raw_xgb_probability * 100).toFixed(2)}%</td><td>${r.raw_anomaly_score.toFixed(4)}</td><td>${escapeReportHtml(r.traffic_triggers.join(', ') || 'None')}</td></tr>`).join('')}
        </table>`
      openPrintableHtmlReport(
        'Adaptive Risk Scoring Report',
        `Triage Prioritization (${escapeReportHtml(fileName ?? 'Uploaded CSV')})`,
        html,
        'threatlens_adaptive_risk_report.html',
      )
    }
  }

  const handleSaveApiUrl = () => {
    const trimmed = apiUrlInput.trim()
    if (!trimmed.startsWith('http://') && !trimmed.startsWith('https://')) {
      setApiUrlMessage('API Base URL must start with http:// or https://')
      return
    }
    const saved = setApiBaseUrl(trimmed)
    setApiUrlInput(saved)
    setApiUrlMessage(`Saved API Base URL: ${saved}. Reconnecting...`)
    void retryConnection()
  }

  const handleResetApiUrl = () => {
    const resetVal = resetApiBaseUrl()
    setApiUrlInput(resetVal)
    setApiUrlMessage(`Reset to default: ${resetVal}. Reconnecting...`)
    void retryConnection()
  }

  return (
    <div className="space-y-6">
      {/* Top Tab Switcher */}
      <section className="neon-panel flex flex-col justify-between gap-4 rounded-2xl p-6 sm:flex-row sm:items-center">
        <div>
          <h2 className="text-lg font-semibold text-slate-100">
            Reports, Settings &amp; System Health
          </h2>
          <p className="mt-1 text-xs text-slate-400">
            Generate genuine CSV, JSON, and printable HTML/PDF reports from
            real session analyses, configure backend settings, and inspect live
            engine health.
          </p>
        </div>

        <div className="inline-flex rounded-xl border border-slate-800 bg-slate-950/80 p-1">
          {(
            [
              ['reports', 'Reports', FileBarChart2],
              ['settings', 'Settings', SettingsIcon],
              ['health', 'System Health', HeartPulse],
            ] as const
          ).map(([id, label, Icon]) => (
            <button
              key={id}
              type="button"
              onClick={() => setActiveTab(id)}
              className={`inline-flex items-center gap-1.5 rounded-lg px-3.5 py-1.5 text-xs font-medium transition-colors ${
                activeTab === id
                  ? 'bg-cyan-500/20 text-cyan-200 shadow-[0_0_12px_-4px_rgba(34,211,238,0.5)]'
                  : 'text-slate-400 hover:text-slate-200'
              }`}
            >
              <Icon className="h-3.5 w-3.5" />
              {label}
            </button>
          ))}
        </div>
      </section>

      {/* ===================================================================== */}
      {/* TAB 1: REPORTS DASHBOARD                                              */}
      {/* ===================================================================== */}
      {activeTab === 'reports' && (
        <div className="space-y-6">
          {/* Report Selector Cards */}
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
            {[
              {
                id: 'traffic' as ReportKind,
                title: 'Traffic Analysis Report',
                ready: hasTrafficData,
                countText: hasTrafficData
                  ? `${trafficPayload.total_analyzed_records.toLocaleString()} analyzed rows`
                  : 'No analyzed CSV yet',
                icon: FileSpreadsheet,
              },
              {
                id: 'anomaly' as ReportKind,
                title: 'Anomaly Detection Report',
                ready: hasAnomalyData,
                countText: hasAnomalyData
                  ? `${anomalyPayload.total_scanned_records.toLocaleString()} scanned rows`
                  : 'No anomaly scan yet',
                icon: Radar,
              },
              {
                id: 'model' as ReportKind,
                title: 'ML Model Evaluation Report',
                ready: hasModelData,
                countText: hasModelData
                  ? `${modelPayload!.evaluation_metrics!.test_samples.toLocaleString()} test benchmark`
                  : 'Backend disconnected',
                icon: Cpu,
              },
              {
                id: 'simulation' as ReportKind,
                title: 'Simulation Report',
                ready: hasSimulationData,
                countText: hasSimulationData
                  ? `${simulationHistory.length} session run(s)`
                  : 'No simulations yet',
                icon: FlaskConical,
              },
              {
                id: 'drift' as ReportKind,
                title: 'Dataset Drift & Reliability Report',
                ready: hasDriftData,
                countText: hasDriftData
                  ? `${driftPayload!.summary.incoming_samples.toLocaleString()} rows · ${driftPayload!.summary.warning_level}`
                  : 'No drift analysis yet',
                icon: TrendingUp,
              },
              {
                id: 'pattern' as ReportKind,
                title: 'Attack Pattern Correlation Report',
                ready: hasPatternData,
                countText: hasPatternData
                  ? `${patternPayload!.cluster_count} clusters (${patternPayload!.clustered_records.toLocaleString()} rows)`
                  : 'No clustering yet',
                icon: GitBranch,
              },
              {
                id: 'risk' as ReportKind,
                title: 'Adaptive Risk Scoring Report',
                ready: hasRiskData,
                countText: hasRiskData
                  ? `${riskPayload!.summary.total_records.toLocaleString()} rows · mean ${riskPayload!.summary.mean_risk_score.toFixed(1)}`
                  : 'No risk scoring yet',
                icon: Gauge,
              },
            ].map((card) => {
              const Icon = card.icon
              const isSelected = selectedReport === card.id
              return (
                <button
                  key={card.id}
                  type="button"
                  onClick={() => setSelectedReport(card.id)}
                  className={`neon-panel rounded-2xl p-4 text-left transition-all ${
                    isSelected
                      ? 'border-cyan-400/50 bg-cyan-500/10 shadow-[0_0_20px_-6px_rgba(34,211,238,0.45)]'
                      : 'hover:border-slate-600'
                  }`}
                >
                  <div className="flex items-center justify-between">
                    <Icon className="h-5 w-5 text-cyan-300" />
                    <span
                      className={`rounded-full border px-2 py-0.5 text-[10px] font-medium ${
                        card.ready
                          ? 'border-emerald-400/35 bg-emerald-500/15 text-emerald-300'
                          : 'border-slate-700 bg-slate-900 text-slate-400'
                      }`}
                    >
                      {card.ready ? 'Ready' : 'No Data'}
                    </span>
                  </div>
                  <p className="mt-3 text-sm font-semibold text-slate-100">
                    {card.title}
                  </p>
                  <p className="mt-0.5 text-xs text-slate-400">
                    {card.countText}
                  </p>
                </button>
              )
            })}
          </div>

          {/* Export Action Bar + Live Report Preview */}
          <section className="neon-panel rounded-2xl p-6">
            <div className="flex flex-col justify-between gap-4 border-b border-slate-800/80 pb-4 sm:flex-row sm:items-center">
              <div>
                <h3 className="text-base font-semibold text-slate-100">
                  {selectedReport === 'traffic' && 'Traffic Analysis Report'}
                  {selectedReport === 'anomaly' && 'Anomaly Detection Report'}
                  {selectedReport === 'model' && 'ML Model Evaluation Report'}
                  {selectedReport === 'simulation' && 'Simulation Lab Report'}
                  {selectedReport === 'drift' &&
                    'Dataset Drift & Reliability Report'}
                  {selectedReport === 'pattern' &&
                    'Attack Pattern Correlation Report'}
                  {selectedReport === 'risk' && 'Adaptive Risk Scoring Report'}
                </h3>
                <p className="mt-0.5 text-xs text-slate-400">
                  Exports contain genuine session or saved benchmark data only.
                </p>
              </div>

              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={handleExportCsv}
                  disabled={!isSelectedReportReady}
                  className="inline-flex items-center gap-1.5 rounded-xl border border-cyan-400/35 bg-cyan-500/15 px-3 py-2 text-xs font-medium text-cyan-200 hover:bg-cyan-500/25 disabled:cursor-not-allowed disabled:opacity-40"
                >
                  <Download className="h-3.5 w-3.5" />
                  Export CSV
                </button>
                <button
                  type="button"
                  onClick={handleExportJson}
                  disabled={!isSelectedReportReady}
                  className="inline-flex items-center gap-1.5 rounded-xl border border-violet-400/35 bg-violet-500/15 px-3 py-2 text-xs font-medium text-violet-200 hover:bg-violet-500/25 disabled:cursor-not-allowed disabled:opacity-40"
                >
                  <FileCode2 className="h-3.5 w-3.5" />
                  Export JSON
                </button>
                <button
                  type="button"
                  onClick={handlePrintHtml}
                  disabled={!isSelectedReportReady}
                  className="inline-flex items-center gap-1.5 rounded-xl border border-emerald-400/35 bg-emerald-500/15 px-3 py-2 text-xs font-medium text-emerald-200 hover:bg-emerald-500/25 disabled:cursor-not-allowed disabled:opacity-40"
                >
                  <Printer className="h-3.5 w-3.5" />
                  Printable HTML / PDF
                </button>
              </div>
            </div>

            {/* Report Preview Content */}
            <div className="mt-5">
              {selectedReport === 'traffic' &&
                (hasTrafficData ? (
                  <div className="space-y-4 text-xs">
                    <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
                      <div className="rounded-xl border border-slate-800 bg-slate-950/65 p-3">
                        <p className="text-slate-400">Dataset</p>
                        <p className="mt-1 truncate font-semibold text-slate-100">
                          {fileName ?? 'Uploaded CSV'}
                        </p>
                      </div>
                      <div className="rounded-xl border border-slate-800 bg-slate-950/65 p-3">
                        <p className="text-slate-400">Analyzed Records</p>
                        <p className="mt-1 font-mono text-base font-semibold text-cyan-200">
                          {trafficPayload.total_analyzed_records.toLocaleString()}
                        </p>
                      </div>
                      <div className="rounded-xl border border-slate-800 bg-slate-950/65 p-3">
                        <p className="text-slate-400">Predicted Normal</p>
                        <p className="mt-1 font-mono text-base font-semibold text-emerald-300">
                          {trafficPayload.predictions.normal_count.toLocaleString()}
                        </p>
                      </div>
                      <div className="rounded-xl border border-slate-800 bg-slate-950/65 p-3">
                        <p className="text-slate-400">Predicted Attack</p>
                        <p className="mt-1 font-mono text-base font-semibold text-rose-300">
                          {trafficPayload.predictions.attack_count.toLocaleString()}
                        </p>
                      </div>
                    </div>

                    {trafficPayload.ground_truth_evaluation && (
                      <div className="rounded-xl border border-slate-800 bg-slate-950/65 p-4">
                        <p className="font-semibold text-violet-300">
                          Uploaded Batch Evaluation vs. Ground-Truth Label
                        </p>
                        <p className="mt-1 font-mono text-slate-300">
                          Accuracy:{' '}
                          {(
                            trafficPayload.ground_truth_evaluation.accuracy *
                            100
                          ).toFixed(2)}
                          % · TN: {trafficPayload.ground_truth_evaluation.TN} ·
                          FP: {trafficPayload.ground_truth_evaluation.FP} · FN:{' '}
                          {trafficPayload.ground_truth_evaluation.FN} · TP:{' '}
                          {trafficPayload.ground_truth_evaluation.TP}
                        </p>
                      </div>
                    )}
                  </div>
                ) : (
                  <div className="rounded-xl border border-dashed border-slate-700 bg-slate-950/50 p-8 text-center text-xs text-slate-400">
                    No analyzed CSV dataset found in this session. Upload a CSV
                    and click <strong className="text-cyan-300">Analyze Traffic</strong>{' '}
                    in{' '}
                    <Link
                      to="/traffic-explorer"
                      className="text-cyan-300 underline"
                    >
                      Traffic Explorer
                    </Link>{' '}
                    first.
                  </div>
                ))}

              {selectedReport === 'anomaly' &&
                (hasAnomalyData ? (
                  <div className="space-y-4 text-xs">
                    <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
                      <div className="rounded-xl border border-slate-800 bg-slate-950/65 p-3">
                        <p className="text-slate-400">Scanned Records</p>
                        <p className="mt-1 font-mono text-base font-semibold text-cyan-200">
                          {anomalyPayload.total_scanned_records.toLocaleString()}
                        </p>
                      </div>
                      <div className="rounded-xl border border-slate-800 bg-slate-950/65 p-3">
                        <p className="text-slate-400">Anomalous</p>
                        <p className="mt-1 font-mono text-base font-semibold text-rose-300">
                          {anomalyPayload.anomalous_records.toLocaleString()} (
                          {anomalyPayload.anomaly_percentage}%)
                        </p>
                      </div>
                      <div className="rounded-xl border border-slate-800 bg-slate-950/65 p-3">
                        <p className="text-slate-400">Cutoff Threshold</p>
                        <p className="mt-1 font-mono text-base font-semibold text-violet-300">
                          {anomalyPayload.threshold_used.toFixed(2)}
                        </p>
                      </div>
                      <div className="rounded-xl border border-slate-800 bg-slate-950/65 p-3">
                        <p className="text-slate-400">Top Contributor</p>
                        <p className="mt-1 font-mono text-base font-semibold text-slate-100">
                          {anomalyPayload.top_contributing_features[0]
                            ?.feature ?? '—'}
                        </p>
                      </div>
                    </div>
                  </div>
                ) : (
                  <div className="rounded-xl border border-dashed border-slate-700 bg-slate-950/50 p-8 text-center text-xs text-slate-400">
                    No anomaly scan results in this session. Upload a CSV and
                    click <strong className="text-cyan-300">Run Anomaly Scan</strong>{' '}
                    in{' '}
                    <Link
                      to="/anomaly-detection"
                      className="text-cyan-300 underline"
                    >
                      Anomaly Detection
                    </Link>{' '}
                    first.
                  </div>
                ))}

              {selectedReport === 'model' &&
                (hasModelData ? (
                  <div className="space-y-4 text-xs">
                    <div className="grid grid-cols-2 gap-3 sm:grid-cols-5">
                      {[
                        [
                          'Accuracy',
                          `${(modelPayload!.evaluation_metrics!.accuracy * 100).toFixed(2)}%`,
                        ],
                        [
                          'Precision',
                          `${(modelPayload!.evaluation_metrics!.precision * 100).toFixed(2)}%`,
                        ],
                        [
                          'Recall',
                          `${(modelPayload!.evaluation_metrics!.recall * 100).toFixed(2)}%`,
                        ],
                        [
                          'F1-Score',
                          `${(modelPayload!.evaluation_metrics!.f1_score * 100).toFixed(2)}%`,
                        ],
                        [
                          'ROC-AUC',
                          modelPayload!.evaluation_metrics!.roc_auc.toFixed(4),
                        ],
                      ].map(([label, val]) => (
                        <div
                          key={label}
                          className="rounded-xl border border-slate-800 bg-slate-950/65 p-3"
                        >
                          <p className="text-slate-400">{label}</p>
                          <p className="mt-1 font-mono text-base font-semibold text-cyan-200">
                            {val}
                          </p>
                        </div>
                      ))}
                    </div>
                    <p className="text-slate-400">
                      Saved UNSW-NB15 test benchmark (
                      {modelPayload!.evaluation_metrics!.test_samples.toLocaleString()}{' '}
                      records) · Top gain feature:{' '}
                      <strong className="font-mono text-cyan-300">
                        {featureImportance?.features[0]?.feature ?? '—'}
                      </strong>
                    </p>
                  </div>
                ) : (
                  <div className="rounded-xl border border-dashed border-slate-700 bg-slate-950/50 p-8 text-center text-xs text-slate-400">
                    Connect the FastAPI backend to load saved model metrics and
                    feature importance.
                  </div>
                ))}

              {selectedReport === 'simulation' &&
                (hasSimulationData ? (
                  <div className="overflow-x-auto">
                    <table className="w-full text-left text-xs">
                      <thead>
                        <tr className="border-b border-slate-800 text-[11px] text-slate-400 uppercase">
                          <th className="py-2 pr-3">Scenario</th>
                          <th className="py-2 pr-3">Time</th>
                          <th className="py-2 pr-3">XGBoost</th>
                          <th className="py-2">Anomaly</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-800/60">
                        {simulationHistory.map((s) => (
                          <tr key={s.id}>
                            <td className="py-2 pr-3 font-medium text-slate-200">
                              {s.scenarioName}
                            </td>
                            <td className="py-2 pr-3 font-mono text-slate-400">
                              {s.timestamp}
                            </td>
                            <td className="py-2 pr-3 font-mono text-cyan-200">
                              {s.xgbResult.prediction} (
                              {(s.xgbResult.attack_probability * 100).toFixed(2)}
                              %)
                            </td>
                            <td className="py-2 font-mono text-violet-200">
                              {s.anomalyResult.classification} (
                              {s.anomalyResult.anomaly_score.toFixed(4)})
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                ) : (
                  <div className="rounded-xl border border-dashed border-slate-700 bg-slate-950/50 p-8 text-center text-xs text-slate-400">
                    No simulation runs recorded in this session. Run a scenario
                    in{' '}
                    <Link
                      to="/simulation-lab"
                      className="text-cyan-300 underline"
                    >
                      Simulation Lab
                    </Link>{' '}
                    first.
                  </div>
                ))}

              {selectedReport === 'drift' &&
                (hasDriftData && driftPayload ? (
                  <div className="space-y-4 text-xs">
                    <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
                      <div className="rounded-xl border border-slate-800 bg-slate-950/65 p-3">
                        <p className="text-slate-400">Status</p>
                        <p className="mt-1 font-semibold text-cyan-200">
                          {driftPayload.summary.warning_level}
                        </p>
                      </div>
                      <div className="rounded-xl border border-slate-800 bg-slate-950/65 p-3">
                        <p className="text-slate-400">Incoming / Baseline</p>
                        <p className="mt-1 font-mono text-slate-100">
                          {driftPayload.summary.incoming_samples.toLocaleString()}{' '}
                          /{' '}
                          {driftPayload.summary.baseline_samples.toLocaleString()}
                        </p>
                      </div>
                      <div className="rounded-xl border border-slate-800 bg-slate-950/65 p-3">
                        <p className="text-slate-400">Mean / Max PSI</p>
                        <p className="mt-1 font-mono text-violet-200">
                          {driftPayload.summary.mean_numerical_psi.toFixed(4)} /{' '}
                          {driftPayload.summary.max_numerical_psi.toFixed(4)}
                        </p>
                      </div>
                      <div className="rounded-xl border border-slate-800 bg-slate-950/65 p-3">
                        <p className="text-slate-400">
                          Stable / Mod / Sig Features
                        </p>
                        <p className="mt-1 font-mono text-slate-100">
                          {driftPayload.summary.severity_counts.Stable} /{' '}
                          {
                            driftPayload.summary.severity_counts[
                              'Moderate Drift'
                            ]
                          }{' '}
                          /{' '}
                          {
                            driftPayload.summary.severity_counts[
                              'Significant Drift'
                            ]
                          }
                        </p>
                      </div>
                    </div>
                    <p className="text-slate-400">
                      {driftPayload.summary.advisory} (Thresholds: PSI{' '}
                      {driftPayload.summary.thresholds.psi_moderate} /{' '}
                      {driftPayload.summary.thresholds.psi_significant}, KS{' '}
                      {driftPayload.summary.thresholds.ks_threshold})
                    </p>
                  </div>
                ) : (
                  <div className="rounded-xl border border-dashed border-slate-700 bg-slate-950/50 p-8 text-center text-xs text-slate-400">
                    No dataset drift analysis in this session. Upload a CSV and
                    click{' '}
                    <strong className="text-cyan-300">
                      Run Drift Analysis
                    </strong>{' '}
                    in{' '}
                    <Link
                      to="/drift-monitor"
                      className="text-cyan-300 underline"
                    >
                      Drift Monitor
                    </Link>{' '}
                    first.
                  </div>
                ))}

              {selectedReport === 'pattern' &&
                (hasPatternData && patternPayload ? (
                  <div className="space-y-4 text-xs">
                    <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
                      <div className="rounded-xl border border-slate-800 bg-slate-950/65 p-3">
                        <p className="text-slate-400">Evaluated / Clustered</p>
                        <p className="mt-1 font-mono text-base font-semibold text-cyan-200">
                          {patternPayload.total_records.toLocaleString()} /{' '}
                          {patternPayload.clustered_records.toLocaleString()}
                        </p>
                      </div>
                      <div className="rounded-xl border border-slate-800 bg-slate-950/65 p-3">
                        <p className="text-slate-400">Behavioral Clusters</p>
                        <p className="mt-1 font-mono text-base font-semibold text-violet-300">
                          {patternPayload.cluster_count}
                        </p>
                      </div>
                      <div className="rounded-xl border border-slate-800 bg-slate-950/65 p-3">
                        <p className="text-slate-400">Top Cluster</p>
                        <p className="mt-1 truncate font-mono text-slate-100">
                          {patternPayload.clusters[0]?.label ?? 'None'}
                        </p>
                      </div>
                    </div>
                    <p className="text-slate-400">
                      {patternPayload.disclaimer}
                    </p>
                  </div>
                ) : (
                  <div className="rounded-xl border border-dashed border-slate-700 bg-slate-950/50 p-8 text-center text-xs text-slate-400">
                    No pattern correlation results in this session. Upload a CSV
                    and click{' '}
                    <strong className="text-cyan-300">
                      Correlate Patterns
                    </strong>{' '}
                    in{' '}
                    <Link
                      to="/pattern-correlation"
                      className="text-cyan-300 underline"
                    >
                      Pattern Correlation
                    </Link>{' '}
                    first.
                  </div>
                ))}

              {selectedReport === 'risk' &&
                (hasRiskData && riskPayload ? (
                  <div className="space-y-4 text-xs">
                    <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
                      <div className="rounded-xl border border-slate-800 bg-slate-950/65 p-3">
                        <p className="text-slate-400">Evaluated Records</p>
                        <p className="mt-1 font-mono text-base font-semibold text-cyan-200">
                          {riskPayload.summary.total_records.toLocaleString()}
                        </p>
                      </div>
                      <div className="rounded-xl border border-slate-800 bg-slate-950/65 p-3">
                        <p className="text-slate-400">Mean Risk Score</p>
                        <p className="mt-1 font-mono text-base font-semibold text-violet-200">
                          {riskPayload.summary.mean_risk_score.toFixed(2)} / 100
                        </p>
                      </div>
                      <div className="rounded-xl border border-slate-800 bg-slate-950/65 p-3">
                        <p className="text-slate-400">High / Critical</p>
                        <p className="mt-1 font-mono text-base font-semibold text-rose-300">
                          {riskPayload.summary.tier_counts.High} /{' '}
                          {riskPayload.summary.tier_counts.Critical}
                        </p>
                      </div>
                      <div className="rounded-xl border border-slate-800 bg-slate-950/65 p-3">
                        <p className="text-slate-400">
                          Weights (XGB / Anom / Traf)
                        </p>
                        <p className="mt-1 font-mono text-slate-100">
                          {(riskPayload.normalized_weights.xgb * 100).toFixed(0)}
                          % /{' '}
                          {(
                            riskPayload.normalized_weights.anomaly * 100
                          ).toFixed(0)}
                          % /{' '}
                          {(
                            riskPayload.normalized_weights.traffic * 100
                          ).toFixed(0)}
                          %
                        </p>
                      </div>
                    </div>
                    <p className="text-slate-400">{riskPayload.disclaimer}</p>
                  </div>
                ) : (
                  <div className="rounded-xl border border-dashed border-slate-700 bg-slate-950/50 p-8 text-center text-xs text-slate-400">
                    No adaptive risk scoring results in this session. Upload a
                    CSV and click{' '}
                    <strong className="text-cyan-300">
                      Compute Risk Scores
                    </strong>{' '}
                    in{' '}
                    <Link
                      to="/adaptive-risk"
                      className="text-cyan-300 underline"
                    >
                      Adaptive Risk
                    </Link>{' '}
                    first.
                  </div>
                ))}
            </div>
          </section>
        </div>
      )}

      {/* ===================================================================== */}
      {/* TAB 2: SETTINGS                                                       */}
      {/* ===================================================================== */}
      {activeTab === 'settings' && (
        <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
          <section className="neon-panel rounded-2xl p-6 space-y-4">
            <div className="flex items-center gap-2 border-b border-slate-800/80 pb-3">
              <Server className="h-4 w-4 text-cyan-300" />
              <h3 className="text-base font-semibold text-slate-100">
                Backend API Configuration
              </h3>
            </div>

            <div>
              <label
                htmlFor="api-base-url"
                className="block text-xs font-medium text-slate-300"
              >
                FastAPI Base URL
              </label>
              <div className="mt-1.5 flex flex-wrap gap-2">
                <input
                  id="api-base-url"
                  type="url"
                  value={apiUrlInput}
                  onChange={(e) => setApiUrlInput(e.target.value)}
                  className="min-w-0 flex-1 rounded-xl border border-slate-800 bg-slate-950/75 px-3 py-2 font-mono text-xs text-slate-100 focus:border-cyan-400/60 focus:outline-none"
                />
                <button
                  type="button"
                  onClick={handleSaveApiUrl}
                  className="rounded-xl border border-cyan-400/40 bg-cyan-500/15 px-3.5 py-2 text-xs font-medium text-cyan-200 hover:bg-cyan-500/25"
                >
                  Save &amp; Reconnect
                </button>
                <button
                  type="button"
                  onClick={handleResetApiUrl}
                  className="inline-flex items-center gap-1 rounded-xl border border-slate-700 bg-slate-900 px-3 py-2 text-xs text-slate-300 hover:border-slate-500"
                >
                  <RotateCcw className="h-3.5 w-3.5" />
                  Default
                </button>
              </div>
              {apiUrlMessage && (
                <p className="mt-2 text-xs text-cyan-300">{apiUrlMessage}</p>
              )}
            </div>

            <div className="flex items-center justify-between rounded-xl border border-slate-800 bg-slate-950/65 px-4 py-3 text-xs">
              <div className="flex items-center gap-2">
                {connectionStatus === 'connected' ? (
                  <Wifi className="h-4 w-4 text-emerald-400" />
                ) : (
                  <WifiOff className="h-4 w-4 text-rose-400" />
                )}
                <span className="text-slate-200">
                  Connection Status: <strong>{connectionStatus}</strong>
                </span>
              </div>
              <button
                type="button"
                onClick={() => void retryConnection()}
                className="inline-flex items-center gap-1 rounded-lg border border-slate-700 bg-slate-900 px-2.5 py-1 text-slate-200 hover:border-cyan-400/40"
              >
                <RefreshCw className="h-3 w-3" />
                Retry
              </button>
            </div>

            <div className="rounded-xl border border-slate-800 bg-slate-950/65 p-4 text-xs space-y-1.5">
              <p className="font-semibold text-slate-200">
                Theme &amp; Application Info
              </p>
              <p className="text-slate-400">
                UI Theme: <strong className="text-cyan-300">Dark Navy Neon</strong>{' '}
                (single supported theme)
              </p>
              <p className="text-slate-400">
                Application Version: <strong>THREATLENS UI v1.0.0</strong> · API
                Version: <strong>{rootInfo?.version ?? '—'}</strong>
              </p>
            </div>
          </section>

          <section className="neon-panel rounded-2xl p-6 space-y-4">
            <div className="flex items-center gap-2 border-b border-slate-800/80 pb-3">
              <Sliders className="h-4 w-4 text-violet-300" />
              <h3 className="text-base font-semibold text-slate-100">
                Model, Anomaly &amp; Dataset Metadata
              </h3>
            </div>

            <div className="space-y-3 text-xs">
              <div className="rounded-xl border border-slate-800 bg-slate-950/65 p-3.5">
                <p className="font-semibold text-cyan-300">
                  XGBoost Intrusion Classifier
                </p>
                <p className="mt-1 text-slate-300">
                  {modelInfo?.model_name ?? 'Unavailable (backend offline)'}
                </p>
                <p className="mt-0.5 text-slate-400">
                  Features: {modelInfo?.feature_count ?? '—'} · Trees:{' '}
                  {modelInfo?.training_config?.trees_used ?? '—'} · XGBoost{' '}
                  {modelInfo?.xgboost_version ?? '—'}
                </p>
              </div>

              <div className="rounded-xl border border-slate-800 bg-slate-950/65 p-3.5">
                <p className="font-semibold text-violet-300">
                  Statistical Anomaly Engine
                </p>
                <p className="mt-1 text-slate-300">
                  {anomalyInfo?.engine_name ?? 'Unavailable (backend offline)'}
                </p>
                <p className="mt-0.5 text-slate-400">
                  Default Threshold:{' '}
                  {anomalyInfo?.default_threshold ?? '0.55'} · Baseline Samples:{' '}
                  {anomalyInfo?.baseline_samples.toLocaleString() ?? '—'}
                </p>
              </div>

              <div className="rounded-xl border border-slate-800 bg-slate-950/65 p-3.5">
                <p className="font-semibold text-slate-200">
                  UNSW-NB15 Dataset Schema
                </p>
                <p className="mt-1 text-slate-400">
                  42 raw input features (39 numerical + proto, service, state).
                  Reference columns (<code>id</code>, <code>label</code>,{' '}
                  <code>attack_cat</code>) are excluded from all model inputs.
                </p>
              </div>
            </div>
          </section>
        </div>
      )}

      {/* ===================================================================== */}
      {/* TAB 3: SYSTEM HEALTH                                                  */}
      {/* ===================================================================== */}
      {activeTab === 'health' && (
        <div className="space-y-6">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <p className="text-xs text-slate-400">
              Live status fetched from <code>GET /</code>,{' '}
              <code>GET /api/health</code>, <code>GET /api/model-info</code>,
              and <code>GET /api/anomaly/info</code>.
            </p>
            <button
              type="button"
              onClick={() => {
                void retryConnection()
                void refreshSystemDiagnostics()
              }}
              disabled={systemLoading}
              className="inline-flex items-center gap-1.5 rounded-xl border border-cyan-400/35 bg-cyan-500/15 px-3.5 py-2 text-xs font-medium text-cyan-200 hover:bg-cyan-500/25 disabled:opacity-50"
            >
              {systemLoading ? (
                <Loader2 className="h-3.5 w-3.5 animate-spin" />
              ) : (
                <RefreshCw className="h-3.5 w-3.5" />
              )}
              Refresh Health Checks
            </button>
          </div>

          {(healthError || systemError) && (
            <div className="flex items-start gap-2.5 rounded-2xl border border-rose-500/35 bg-rose-950/30 px-4 py-3 text-xs text-rose-200">
              <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-rose-300" />
              <span>{healthError || systemError}</span>
            </div>
          )}

          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
            <MetricCard
              title="Backend API"
              value={connectionStatus === 'connected' ? 'Healthy' : 'Offline'}
              statusText={getApiBaseUrl()}
              icon={Server}
              accent={connectionStatus === 'connected' ? 'emerald' : 'violet'}
            />
            <MetricCard
              title="XGBoost Booster"
              value={health?.model_loaded ? 'Loaded' : 'Unavailable'}
              statusText={
                health?.feature_count
                  ? `${health.feature_count} encoded features`
                  : 'Awaiting health check'
              }
              icon={Cpu}
              accent="cyan"
            />
            <MetricCard
              title="Anomaly Engine"
              value={anomalyInfo?.ready ? 'Ready' : 'Unavailable'}
              statusText={
                anomalyInfo
                  ? `${anomalyInfo.numerical_feature_count} numerical features`
                  : 'Awaiting /api/anomaly/info'
              }
              icon={Radar}
              accent="violet"
            />
            <MetricCard
              title="Training Baseline"
              value={
                anomalyInfo
                  ? anomalyInfo.baseline_samples.toLocaleString()
                  : '—'
              }
              statusText="UNSW-NB15 unlabeled rows"
              icon={Database}
              accent="blue"
            />
          </div>

          <section className="neon-panel rounded-2xl p-6">
            <div className="flex items-center gap-2 border-b border-slate-800/80 pb-3">
              <Activity className="h-4 w-4 text-cyan-300" />
              <h3 className="text-base font-semibold text-slate-100">
                Available FastAPI Endpoints
              </h3>
            </div>

            {rootInfo ? (
              <div className="mt-4 grid grid-cols-1 gap-2.5 sm:grid-cols-2">
                {Object.entries(rootInfo.endpoints).map(([name, route]) => (
                  <div
                    key={name}
                    className="flex items-center justify-between rounded-xl border border-slate-800 bg-slate-950/65 px-4 py-2.5 text-xs"
                  >
                    <span className="font-medium text-slate-300">{name}</span>
                    <div className="flex items-center gap-2">
                      <code className="font-mono text-cyan-300">{route}</code>
                      <CheckCircle2 className="h-3.5 w-3.5 text-emerald-400" />
                    </div>
                  </div>
                ))}
              </div>
            ) : (
              <div className="mt-4 flex items-center gap-2 text-xs text-slate-400">
                <Info className="h-4 w-4 text-slate-500" />
                <span>
                  Endpoint directory will appear once FastAPI is reachable.
                </span>
              </div>
            )}
          </section>
        </div>
      )}
    </div>
  )
}
