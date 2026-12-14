import {
  Activity,
  AlertTriangle,
  Cpu,
  Gauge,
  Info,
  Layers,
  Loader2,
  ShieldAlert,
  ShieldCheck,
  SlidersHorizontal,
  TrendingUp,
} from 'lucide-react'
import { useEffect, useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import {
  Area,
  AreaChart,
  Bar,
  BarChart,
  CartesianGrid,
  ReferenceLine,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts'
import { MetricCard } from '../components/ui/MetricCard'
import { useBackend } from '../context/useBackend'
import { useTrafficAnalysis } from '../context/useTrafficAnalysis'
import { fetchFeatureImportance } from '../services/api'
import type {
  FeatureImportanceResponse,
  ImportanceType,
} from '../types/api'
import {
  computeRocCurvePoints,
  computeThresholdMetrics,
} from '../utils/modelEvaluation'

const TOOLTIP_STYLE = {
  backgroundColor: '#070b1a',
  borderColor: 'rgba(34, 211, 238, 0.35)',
  borderRadius: '12px',
  color: '#e2e8f0',
  fontSize: '12px',
}

type ConfusionCellKey = 'TN' | 'FP' | 'FN' | 'TP'

const CONFUSION_EXPLANATIONS: Record<
  ConfusionCellKey,
  { title: string; detail: string }
> = {
  TN: {
    title: 'True Negative (Normal predicted Normal)',
    detail:
      'Benign network flows accurately cleared without triggering false security alerts.',
  },
  FP: {
    title: 'False Positive (Normal predicted Attack)',
    detail:
      'Benign traffic mistakenly flagged as an intrusion. High FP counts cause SOC alert fatigue and unnecessary blocking.',
  },
  FN: {
    title: 'False Negative (Attack predicted Normal)',
    detail:
      'Actual malicious traffic missed by the classifier. In intrusion detection, FNs represent undetected threats.',
  },
  TP: {
    title: 'True Positive (Attack predicted Attack)',
    detail:
      'Malicious traffic successfully detected and flagged by the XGBoost classifier.',
  },
}

const IMPORTANCE_DESCRIPTIONS: Record<ImportanceType, string> = {
  gain: 'Average loss reduction contributed by splits using this feature (best indicator of predictive impact).',
  weight: 'Number of times the feature is used to split data across all decision trees.',
  cover: 'Average number of samples affected by splits on this feature.',
}

export function ModelLabPage() {
  const {
    connectionStatus,
    modelInfo,
    modelInfoLoading,
    modelInfoError,
    retryConnection,
  } = useBackend()
  const { rows, fileName } = useTrafficAnalysis()

  // Feature importance state
  const [importanceType, setImportanceType] = useState<ImportanceType>('gain')
  const [topN, setTopN] = useState<number>(15)
  const [importanceData, setImportanceData] =
    useState<FeatureImportanceResponse | null>(null)
  const [importanceLoading, setImportanceLoading] = useState<boolean>(false)
  const [importanceError, setImportanceError] = useState<string | null>(null)

  // Interactive confusion matrix cell inspection
  const [selectedCmCell, setSelectedCmCell] =
    useState<ConfusionCellKey | null>('FP')

  // Interactive threshold analysis slider (applied only to uploaded labeled batch)
  const [threshold, setThreshold] = useState<number>(0.5)

  useEffect(() => {
    if (connectionStatus !== 'connected') {
      return
    }

    let cancelled = false

    async function loadImportance() {
      setImportanceLoading(true)
      setImportanceError(null)
      try {
        const res = await fetchFeatureImportance(importanceType, topN)
        if (!cancelled) {
          setImportanceData(res)
        }
      } catch (err) {
        if (!cancelled) {
          setImportanceData(null)
          setImportanceError(
            err instanceof Error
              ? err.message
              : 'Failed to load XGBoost feature importance.',
          )
        }
      } finally {
        if (!cancelled) {
          setImportanceLoading(false)
        }
      }
    }

    void loadImportance()

    return () => {
      cancelled = true
    }
  }, [connectionStatus, importanceType, topN])

  const evalMetrics = modelInfo?.evaluation_metrics ?? null
  const trainingConfig = modelInfo?.training_config ?? null
  const cm = evalMetrics?.confusion_matrix ?? null

  // Genuine ROC & threshold evaluation from uploaded labeled + analyzed CSV rows
  const rocResult = useMemo(() => computeRocCurvePoints(rows), [rows])
  const thresholdStats = useMemo(
    () => computeThresholdMetrics(rows, threshold),
    [rows, threshold],
  )

  const totalTestSamples = evalMetrics?.test_samples ?? 0
  const fpRate =
    cm && cm.TN + cm.FP > 0 ? (cm.FP / (cm.TN + cm.FP)) * 100 : null
  const fnRate =
    cm && cm.TP + cm.FN > 0 ? (cm.FN / (cm.TP + cm.FN)) * 100 : null

  const cmIntensity = (count: number) => {
    if (!cm) return 0.15
    const maxVal = Math.max(cm.TN, cm.FP, cm.FN, cm.TP, 1)
    return 0.12 + (count / maxVal) * 0.35
  }

  return (
    <div className="space-y-6">
      {/* 1. Model Overview */}
      <section className="neon-panel rounded-2xl p-6">
        <div className="flex flex-col justify-between gap-4 lg:flex-row lg:items-start">
          <div>
            <div className="inline-flex items-center gap-2 rounded-full border border-cyan-400/30 bg-cyan-500/10 px-3 py-1 text-[11px] font-semibold tracking-wider text-cyan-300 uppercase">
              <Cpu className="h-3.5 w-3.5" />
              ML Model Lab · Native XGBoost Evaluation
            </div>
            <h2 className="mt-3 text-xl font-semibold text-slate-100">
              {modelInfo?.model_name ?? 'XGBoost Binary Classifier (UNSW-NB15)'}
            </h2>
            <p className="mt-1 text-xs leading-relaxed text-slate-400">
              {modelInfo?.model_type ??
                'Native xgboost.train binary:logistic classifier'}{' '}
              evaluated on the untouched UNSW-NB15 testing split. All metrics
              below come directly from{' '}
              <code className="text-cyan-300">GET /api/model-info</code> and{' '}
              <code className="text-cyan-300">GET /api/feature-importance</code>.
            </p>
          </div>

          <div className="flex shrink-0 items-center gap-2.5 rounded-xl border border-slate-800 bg-slate-950/75 px-4 py-3 text-xs">
            <span
              className={`h-2 w-2 rounded-full ${
                connectionStatus === 'connected'
                  ? 'bg-emerald-400 shadow-[0_0_8px_rgba(52,211,153,0.9)]'
                  : connectionStatus === 'checking'
                    ? 'bg-cyan-400'
                    : 'bg-rose-400'
              }`}
            />
            <div>
              <p className="font-medium text-slate-200">
                Model Status:{' '}
                {connectionStatus === 'connected'
                  ? 'Loaded & Ready'
                  : connectionStatus === 'checking'
                    ? 'Checking...'
                    : 'Disconnected'}
              </p>
              <p className="text-[11px] text-slate-400">
                {modelInfo?.xgboost_version
                  ? `XGBoost v${modelInfo.xgboost_version}`
                  : 'Connect FastAPI backend'}
              </p>
            </div>
          </div>
        </div>

        {/* Training Configuration Grid */}
        {modelInfoLoading ? (
          <div className="mt-5 flex items-center gap-2 text-xs text-cyan-200">
            <Loader2 className="h-4 w-4 animate-spin" />
            <span>Loading saved model metadata...</span>
          </div>
        ) : modelInfoError || connectionStatus === 'disconnected' ? (
          <div className="mt-5 flex flex-wrap items-center justify-between gap-3 rounded-xl border border-rose-500/35 bg-rose-950/30 px-4 py-3 text-xs text-rose-200">
            <span>
              {modelInfoError ||
                'Backend is disconnected. Start FastAPI at http://127.0.0.1:8000 to inspect saved model artifacts.'}
            </span>
            <button
              type="button"
              onClick={() => void retryConnection()}
              className="rounded-lg border border-rose-400/40 bg-rose-500/20 px-3 py-1 font-medium hover:bg-rose-500/30"
            >
              Retry
            </button>
          </div>
        ) : (
          <div className="mt-5 grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-6">
            <div className="rounded-xl border border-slate-800 bg-slate-950/65 p-3">
              <p className="text-[10px] text-slate-400 uppercase">Dataset</p>
              <p className="mt-1 text-xs font-semibold text-slate-100">
                UNSW-NB15
              </p>
              <p className="mt-0.5 text-[10px] text-slate-500">
                {trainingConfig
                  ? `${trainingConfig.train_samples.toLocaleString()} train / ${trainingConfig.validation_samples.toLocaleString()} val`
                  : '—'}
              </p>
            </div>

            <div className="rounded-xl border border-slate-800 bg-slate-950/65 p-3">
              <p className="text-[10px] text-slate-400 uppercase">
                Encoded Features
              </p>
              <p className="mt-1 font-mono text-xs font-semibold text-cyan-200">
                {modelInfo?.feature_count ?? '—'}
              </p>
              <p className="mt-0.5 text-[10px] text-slate-500">
                {modelInfo?.numerical_feature_count ?? '—'} num +{' '}
                {modelInfo?.categorical_feature_count ?? '—'} cat
              </p>
            </div>

            <div className="rounded-xl border border-slate-800 bg-slate-950/65 p-3">
              <p className="text-[10px] text-slate-400 uppercase">Trees Used</p>
              <p className="mt-1 font-mono text-xs font-semibold text-slate-100">
                {trainingConfig?.trees_used ?? '—'} /{' '}
                {trainingConfig?.num_boost_round ?? '—'}
              </p>
              <p className="mt-0.5 text-[10px] text-slate-500">
                Best iter: {trainingConfig?.best_iteration ?? '—'}
              </p>
            </div>

            <div className="rounded-xl border border-slate-800 bg-slate-950/65 p-3">
              <p className="text-[10px] text-slate-400 uppercase">Objective</p>
              <p className="mt-1 font-mono text-xs font-semibold text-slate-100">
                {trainingConfig?.params.objective ?? '—'}
              </p>
              <p className="mt-0.5 text-[10px] text-slate-500">
                Eval: {trainingConfig?.params.eval_metric ?? '—'}
              </p>
            </div>

            <div className="rounded-xl border border-slate-800 bg-slate-950/65 p-3">
              <p className="text-[10px] text-slate-400 uppercase">
                Depth / ETA
              </p>
              <p className="mt-1 font-mono text-xs font-semibold text-slate-100">
                {trainingConfig?.params.max_depth ?? '—'} /{' '}
                {trainingConfig?.params.eta ?? '—'}
              </p>
              <p className="mt-0.5 text-[10px] text-slate-500">
                Early stop: {trainingConfig?.early_stopping_rounds ?? '—'}
              </p>
            </div>

            <div className="rounded-xl border border-slate-800 bg-slate-950/65 p-3">
              <p className="text-[10px] text-slate-400 uppercase">
                Sampling / Seed
              </p>
              <p className="mt-1 font-mono text-xs font-semibold text-slate-100">
                {trainingConfig?.params.subsample ?? '—'} /{' '}
                {trainingConfig?.params.seed ?? '—'}
              </p>
              <p className="mt-0.5 text-[10px] text-slate-500">
                Colsample: {trainingConfig?.params.colsample_bytree ?? '—'}
              </p>
            </div>
          </div>
        )}
      </section>

      {/* 2. Saved Test-Set Performance Metrics + Explanations */}
      <section aria-label="Saved Performance Metrics" className="space-y-4">
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-5">
          <MetricCard
            title="Accuracy"
            value={
              evalMetrics ? `${(evalMetrics.accuracy * 100).toFixed(2)}%` : '—'
            }
            statusText="Overall correct predictions (TP + TN) / Total"
            icon={ShieldCheck}
            accent="emerald"
          />
          <MetricCard
            title="Precision"
            value={
              evalMetrics
                ? `${(evalMetrics.precision * 100).toFixed(2)}%`
                : '—'
            }
            statusText="Of flagged attacks, how many are true attacks"
            icon={Gauge}
            accent="cyan"
          />
          <MetricCard
            title="Recall"
            value={
              evalMetrics ? `${(evalMetrics.recall * 100).toFixed(2)}%` : '—'
            }
            statusText="Of actual attacks, how many were caught"
            icon={ShieldAlert}
            accent="violet"
          />
          <MetricCard
            title="F1-Score"
            value={
              evalMetrics ? `${(evalMetrics.f1_score * 100).toFixed(2)}%` : '—'
            }
            statusText="Harmonic mean of Precision and Recall"
            icon={Activity}
            accent="blue"
          />
          <MetricCard
            title="ROC-AUC"
            value={evalMetrics ? evalMetrics.roc_auc.toFixed(4) : '—'}
            statusText="Threshold-independent ranking separability"
            icon={TrendingUp}
            accent="cyan"
          />
        </div>
      </section>

      {/* 3. Interactive Confusion Matrix Heatmap + 4. Feature Importance */}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
        {/* Confusion Matrix Heatmap */}
        <section className="neon-panel rounded-2xl p-5">
          <div className="border-b border-slate-800/80 pb-3">
            <h3 className="text-base font-semibold text-slate-100">
              Saved Benchmark Confusion Matrix (Threshold{' '}
              {evalMetrics ? evalMetrics.threshold.toFixed(2) : '—'})
            </h3>
            <p className="mt-0.5 text-xs text-slate-400">
              Untouched UNSW-NB15 test set ({totalTestSamples.toLocaleString()}{' '}
              records) · Click any cell to inspect its security meaning
            </p>
          </div>

          {cm ? (
            <div className="mt-4 space-y-4">
              <div className="grid grid-cols-3 gap-2 text-center text-xs">
                <div />
                <div className="py-1 font-semibold text-slate-300">
                  Predicted Normal
                </div>
                <div className="py-1 font-semibold text-slate-300">
                  Predicted Attack
                </div>

                <div className="flex items-center justify-end pr-2 font-semibold text-slate-300">
                  Actual Normal
                </div>
                <button
                  type="button"
                  onClick={() => setSelectedCmCell('TN')}
                  style={{
                    backgroundColor: `rgba(52, 211, 153, ${cmIntensity(cm.TN).toFixed(2)})`,
                  }}
                  className={`rounded-xl border p-4 text-left transition-all ${
                    selectedCmCell === 'TN'
                      ? 'border-emerald-300 ring-2 ring-emerald-400/30'
                      : 'border-emerald-500/30 hover:border-emerald-400/60'
                  }`}
                >
                  <p className="text-[10px] font-bold text-emerald-200 uppercase">
                    TN
                  </p>
                  <p className="mt-1 font-mono text-xl font-bold text-slate-100">
                    {cm.TN.toLocaleString()}
                  </p>
                  <p className="text-[11px] text-slate-200/80">
                    {((cm.TN / totalTestSamples) * 100).toFixed(2)}%
                  </p>
                </button>

                <button
                  type="button"
                  onClick={() => setSelectedCmCell('FP')}
                  style={{
                    backgroundColor: `rgba(251, 191, 36, ${cmIntensity(cm.FP).toFixed(2)})`,
                  }}
                  className={`rounded-xl border p-4 text-left transition-all ${
                    selectedCmCell === 'FP'
                      ? 'border-amber-300 ring-2 ring-amber-400/30'
                      : 'border-amber-500/30 hover:border-amber-400/60'
                  }`}
                >
                  <p className="text-[10px] font-bold text-amber-200 uppercase">
                    FP
                  </p>
                  <p className="mt-1 font-mono text-xl font-bold text-slate-100">
                    {cm.FP.toLocaleString()}
                  </p>
                  <p className="text-[11px] text-slate-200/80">
                    {((cm.FP / totalTestSamples) * 100).toFixed(2)}%
                  </p>
                </button>

                <div className="flex items-center justify-end pr-2 font-semibold text-slate-300">
                  Actual Attack
                </div>
                <button
                  type="button"
                  onClick={() => setSelectedCmCell('FN')}
                  style={{
                    backgroundColor: `rgba(244, 63, 94, ${cmIntensity(cm.FN).toFixed(2)})`,
                  }}
                  className={`rounded-xl border p-4 text-left transition-all ${
                    selectedCmCell === 'FN'
                      ? 'border-rose-300 ring-2 ring-rose-400/30'
                      : 'border-rose-500/30 hover:border-rose-400/60'
                  }`}
                >
                  <p className="text-[10px] font-bold text-rose-200 uppercase">
                    FN
                  </p>
                  <p className="mt-1 font-mono text-xl font-bold text-slate-100">
                    {cm.FN.toLocaleString()}
                  </p>
                  <p className="text-[11px] text-slate-200/80">
                    {((cm.FN / totalTestSamples) * 100).toFixed(2)}%
                  </p>
                </button>

                <button
                  type="button"
                  onClick={() => setSelectedCmCell('TP')}
                  style={{
                    backgroundColor: `rgba(34, 211, 238, ${cmIntensity(cm.TP).toFixed(2)})`,
                  }}
                  className={`rounded-xl border p-4 text-left transition-all ${
                    selectedCmCell === 'TP'
                      ? 'border-cyan-300 ring-2 ring-cyan-400/30'
                      : 'border-cyan-500/30 hover:border-cyan-400/60'
                  }`}
                >
                  <p className="text-[10px] font-bold text-cyan-200 uppercase">
                    TP
                  </p>
                  <p className="mt-1 font-mono text-xl font-bold text-slate-100">
                    {cm.TP.toLocaleString()}
                  </p>
                  <p className="text-[11px] text-slate-200/80">
                    {((cm.TP / totalTestSamples) * 100).toFixed(2)}%
                  </p>
                </button>
              </div>

              {selectedCmCell && (
                <div className="rounded-xl border border-slate-800 bg-slate-950/75 p-3.5 text-xs">
                  <p className="font-semibold text-cyan-200">
                    {CONFUSION_EXPLANATIONS[selectedCmCell].title}
                  </p>
                  <p className="mt-1 leading-relaxed text-slate-400">
                    {CONFUSION_EXPLANATIONS[selectedCmCell].detail}
                  </p>
                </div>
              )}
            </div>
          ) : (
            <div className="flex h-64 items-center justify-center text-xs text-slate-400">
              Connect to FastAPI to inspect saved confusion matrix counts.
            </div>
          )}
        </section>

        {/* Feature Importance */}
        <section className="neon-panel rounded-2xl p-5">
          <div className="flex flex-wrap items-start justify-between gap-3 border-b border-slate-800/80 pb-3">
            <div>
              <h3 className="text-base font-semibold text-slate-100">
                XGBoost Feature Importance
              </h3>
              <p className="mt-0.5 text-xs text-slate-400">
                {importanceData
                  ? `${importanceData.active_split_features} active split features out of ${importanceData.total_model_features}`
                  : 'Genuine split scores from xgboost_intrusion_model.json'}
              </p>
            </div>

            <div className="flex items-center gap-2">
              <select
                aria-label="Importance metric type"
                value={importanceType}
                onChange={(e) =>
                  setImportanceType(e.target.value as ImportanceType)
                }
                className="rounded-lg border border-slate-800 bg-slate-950 px-2.5 py-1 text-xs text-slate-200 focus:border-cyan-400/60 focus:outline-none"
              >
                <option value="gain">gain</option>
                <option value="weight">weight</option>
                <option value="cover">cover</option>
              </select>

              <select
                aria-label="Top N features"
                value={topN}
                onChange={(e) => setTopN(Number(e.target.value))}
                className="rounded-lg border border-slate-800 bg-slate-950 px-2.5 py-1 text-xs text-slate-200 focus:border-cyan-400/60 focus:outline-none"
              >
                <option value={10}>Top 10</option>
                <option value={15}>Top 15</option>
                <option value={20}>Top 20</option>
              </select>
            </div>
          </div>

          <p className="mt-2.5 text-[11px] text-slate-400">
            {IMPORTANCE_DESCRIPTIONS[importanceType]}
          </p>

          {importanceLoading ? (
            <div className="flex h-72 items-center justify-center gap-2 text-xs text-cyan-200">
              <Loader2 className="h-4 w-4 animate-spin" />
              <span>Loading feature importance...</span>
            </div>
          ) : importanceError || !importanceData ? (
            <div className="flex h-72 items-center justify-center text-center text-xs text-slate-400">
              {importanceError ||
                'Connect to FastAPI (/api/feature-importance) to view model feature importance.'}
            </div>
          ) : (
            <div className="mt-3 h-72">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart
                  data={importanceData.features}
                  layout="vertical"
                  margin={{ left: 10, right: 16 }}
                >
                  <CartesianGrid strokeDasharray="3 3" stroke="#1e293b" />
                  <XAxis type="number" stroke="#94a3b8" tick={{ fontSize: 11 }} />
                  <YAxis
                    type="category"
                    dataKey="feature"
                    width={115}
                    stroke="#94a3b8"
                    tick={{ fontSize: 11 }}
                  />
                  <Tooltip contentStyle={TOOLTIP_STYLE} />
                  <Bar
                    dataKey="score"
                    name={importanceType}
                    fill="#38bdf8"
                    radius={[0, 6, 6, 0]}
                  />
                </BarChart>
              </ResponsiveContainer>
            </div>
          )}
        </section>
      </div>

      {/* 5. ROC Curve & 6. Threshold Analysis */}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
        {/* ROC Curve */}
        <section className="neon-panel rounded-2xl p-5">
          <div className="flex flex-wrap items-start justify-between gap-2 border-b border-slate-800/80 pb-3">
            <div>
              <h3 className="text-base font-semibold text-slate-100">
                ROC Curve
              </h3>
              <p className="mt-0.5 text-xs text-slate-400">
                True Positive Rate vs. False Positive Rate across all thresholds
              </p>
            </div>

            {rocResult ? (
              <span className="rounded-full border border-cyan-400/30 bg-cyan-500/10 px-2.5 py-1 font-mono text-[11px] font-semibold text-cyan-200">
                Batch AUC: {rocResult.rocAuc.toFixed(4)}
              </span>
            ) : (
              <span className="rounded-full border border-violet-400/30 bg-violet-500/10 px-2.5 py-1 font-mono text-[11px] font-semibold text-violet-200">
                Saved Test AUC: {evalMetrics ? evalMetrics.roc_auc.toFixed(4) : '—'}
              </span>
            )}
          </div>

          {rocResult ? (
            <div className="mt-4 space-y-2">
              <p className="text-[11px] text-slate-400">
                Computed from {rocResult.sampleCount.toLocaleString()} analyzed
                labeled rows in{' '}
                <span className="text-cyan-300">{fileName ?? 'uploaded CSV'}</span>{' '}
                ({rocResult.positiveCount.toLocaleString()} Attack,{' '}
                {rocResult.negativeCount.toLocaleString()} Normal).
              </p>
              <div className="h-64">
                <ResponsiveContainer width="100%" height="100%">
                  <AreaChart data={rocResult.points}>
                    <CartesianGrid strokeDasharray="3 3" stroke="#1e293b" />
                    <XAxis
                      dataKey="fpr"
                      type="number"
                      domain={[0, 1]}
                      stroke="#94a3b8"
                      tick={{ fontSize: 11 }}
                      label={{
                        value: 'False Positive Rate',
                        position: 'insideBottom',
                        offset: -4,
                        fill: '#94a3b8',
                        fontSize: 11,
                      }}
                    />
                    <YAxis
                      domain={[0, 1]}
                      stroke="#94a3b8"
                      tick={{ fontSize: 11 }}
                    />
                    <Tooltip contentStyle={TOOLTIP_STYLE} />
                    <ReferenceLine
                      segment={[
                        { x: 0, y: 0 },
                        { x: 1, y: 1 },
                      ]}
                      stroke="#64748b"
                      strokeDasharray="4 4"
                    />
                    <Area
                      type="monotone"
                      dataKey="tpr"
                      name="TPR"
                      stroke="#22d3ee"
                      fill="rgba(34, 211, 238, 0.18)"
                      strokeWidth={2}
                    />
                  </AreaChart>
                </ResponsiveContainer>
              </div>
            </div>
          ) : (
            <div className="bg-cyber-grid mt-4 flex min-h-[250px] flex-col items-center justify-center rounded-xl border border-dashed border-cyan-500/20 bg-[#060a18]/70 px-6 py-8 text-center">
              <Layers className="h-7 w-7 text-violet-300" />
              <h4 className="mt-3 text-sm font-semibold text-slate-200">
                Per-Record ROC Curve Requires Labeled Batch Predictions
              </h4>
              <p className="mt-1.5 max-w-md text-xs leading-relaxed text-slate-400">
                The saved benchmark file (<code>model_metrics.json</code>)
                stores the exact test ROC-AUC (
                <strong className="text-cyan-300">
                  {evalMetrics ? evalMetrics.roc_auc.toFixed(6) : '—'}
                </strong>
                ), not individual row probabilities. To plot a genuine ROC
                curve, upload a labeled CSV and run{' '}
                <strong className="text-cyan-300">Analyze Traffic</strong> in{' '}
                <Link
                  to="/traffic-explorer"
                  className="underline decoration-cyan-400/60 hover:text-cyan-200"
                >
                  Traffic Explorer
                </Link>
                .
              </p>
            </div>
          )}
        </section>

        {/* Threshold Analysis */}
        <section className="neon-panel rounded-2xl p-5">
          <div className="flex flex-wrap items-start justify-between gap-2 border-b border-slate-800/80 pb-3">
            <div>
              <h3 className="text-base font-semibold text-slate-100">
                Interactive Threshold Analysis
              </h3>
              <p className="mt-0.5 text-xs text-slate-400">
                Adjust probability cutoff on analyzed labeled CSV records
                (separate from saved 0.50 test benchmark)
              </p>
            </div>
            <span className="inline-flex items-center gap-1.5 rounded-full border border-cyan-400/30 bg-cyan-500/10 px-2.5 py-1 font-mono text-xs font-semibold text-cyan-200">
              <SlidersHorizontal className="h-3.5 w-3.5" />
              {threshold.toFixed(2)}
            </span>
          </div>

          <div className="mt-4">
            <label
              htmlFor="threshold-slider"
              className="flex items-center justify-between text-xs text-slate-300"
            >
              <span>Attack Classification Threshold</span>
              <button
                type="button"
                onClick={() => setThreshold(0.5)}
                className="text-[11px] text-cyan-300 hover:underline"
              >
                Reset to 0.50
              </button>
            </label>
            <input
              id="threshold-slider"
              type="range"
              min={0.05}
              max={0.95}
              step={0.01}
              value={threshold}
              onChange={(e) => setThreshold(Number(e.target.value))}
              className="mt-2 w-full accent-cyan-400"
            />
            <div className="flex justify-between text-[10px] text-slate-500">
              <span>0.05 (Higher Recall)</span>
              <span>0.50 (Default)</span>
              <span>0.95 (Higher Precision)</span>
            </div>
          </div>

          {thresholdStats ? (
            <div className="mt-5 space-y-4">
              <p className="text-[11px] text-slate-400">
                Uploaded Batch Evaluation ({thresholdStats.evaluatedCount.toLocaleString()}{' '}
                labeled rows at threshold{' '}
                <strong className="text-cyan-200">
                  {threshold.toFixed(2)}
                </strong>
                ):
              </p>

              <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-4">
                <div className="rounded-xl border border-slate-800 bg-slate-950/70 p-3 text-center">
                  <p className="text-[10px] text-slate-400">Accuracy</p>
                  <p className="mt-1 font-mono text-sm font-semibold text-emerald-300">
                    {(thresholdStats.accuracy * 100).toFixed(2)}%
                  </p>
                </div>
                <div className="rounded-xl border border-slate-800 bg-slate-950/70 p-3 text-center">
                  <p className="text-[10px] text-slate-400">Precision</p>
                  <p className="mt-1 font-mono text-sm font-semibold text-cyan-300">
                    {(thresholdStats.precision * 100).toFixed(2)}%
                  </p>
                </div>
                <div className="rounded-xl border border-slate-800 bg-slate-950/70 p-3 text-center">
                  <p className="text-[10px] text-slate-400">Recall</p>
                  <p className="mt-1 font-mono text-sm font-semibold text-violet-300">
                    {(thresholdStats.recall * 100).toFixed(2)}%
                  </p>
                </div>
                <div className="rounded-xl border border-slate-800 bg-slate-950/70 p-3 text-center">
                  <p className="text-[10px] text-slate-400">F1-Score</p>
                  <p className="mt-1 font-mono text-sm font-semibold text-sky-300">
                    {(thresholdStats.f1Score * 100).toFixed(2)}%
                  </p>
                </div>
              </div>

              <div className="grid grid-cols-4 gap-2 text-center font-mono text-xs">
                <div className="rounded-lg border border-emerald-500/25 bg-emerald-500/10 py-2 text-emerald-200">
                  TN: {thresholdStats.TN.toLocaleString()}
                </div>
                <div className="rounded-lg border border-amber-500/25 bg-amber-500/10 py-2 text-amber-200">
                  FP: {thresholdStats.FP.toLocaleString()}
                </div>
                <div className="rounded-lg border border-rose-500/25 bg-rose-500/10 py-2 text-rose-200">
                  FN: {thresholdStats.FN.toLocaleString()}
                </div>
                <div className="rounded-lg border border-cyan-500/25 bg-cyan-500/10 py-2 text-cyan-200">
                  TP: {thresholdStats.TP.toLocaleString()}
                </div>
              </div>
            </div>
          ) : (
            <div className="mt-5 rounded-xl border border-dashed border-slate-700 bg-slate-950/50 p-5 text-center text-xs text-slate-400">
              Upload a CSV containing the <code className="text-violet-300">label</code>{' '}
              column and run{' '}
              <Link
                to="/traffic-explorer"
                className="text-cyan-300 underline decoration-cyan-400/60"
              >
                Analyze Traffic
              </Link>{' '}
              to interactively sweep thresholds on real predicted probabilities.
            </div>
          )}
        </section>
      </div>

      {/* 7. Model Limitations & Precision/Recall Trade-off */}
      <section className="rounded-2xl border border-amber-500/30 bg-amber-950/15 p-6">
        <div className="flex items-start gap-3">
          <AlertTriangle className="mt-0.5 h-5 w-5 shrink-0 text-amber-300" />
          <div className="space-y-2">
            <h3 className="text-base font-semibold text-amber-200">
              Model Limitations &amp; Precision/Recall Trade-off
            </h3>
            <ul className="space-y-1.5 text-xs leading-relaxed text-slate-300">
              <li className="flex items-start gap-2">
                <Info className="mt-0.5 h-3.5 w-3.5 shrink-0 text-amber-300" />
                <span>
                  <strong>Elevated False Positive Rate:</strong> On the untouched
                  UNSW-NB15 test set at threshold{' '}
                  {evalMetrics ? evalMetrics.threshold.toFixed(2) : '—'}, the
                  model produced{' '}
                  <strong className="text-amber-200">
                    {cm ? cm.FP.toLocaleString() : '—'}
                  </strong>{' '}
                  false positives out of{' '}
                  {cm ? (cm.TN + cm.FP).toLocaleString() : '—'} normal flows (
                  {fpRate !== null ? `${fpRate.toFixed(2)}%` : '—'} false
                  positive rate), which lowers Precision (
                  {evalMetrics
                    ? `${(evalMetrics.precision * 100).toFixed(2)}%`
                    : '—'}
                  ).
                </span>
              </li>
              <li className="flex items-start gap-2">
                <Info className="mt-0.5 h-3.5 w-3.5 shrink-0 text-amber-300" />
                <span>
                  <strong>Precision vs. Recall Trade-off:</strong> The model
                  achieves high Recall (
                  {evalMetrics
                    ? `${(evalMetrics.recall * 100).toFixed(2)}%`
                    : '—'}
                  , missing {fnRate !== null ? `${fnRate.toFixed(2)}%` : '—'} of
                  attacks as False Negatives), making it aggressive at catching
                  threats at the cost of extra false alarms. Raising the
                  decision threshold above{' '}
                  {evalMetrics ? evalMetrics.threshold.toFixed(2) : '0.55'}{' '}
                  reduces False Positives but increases False Negatives.
                </span>
              </li>
              <li className="flex items-start gap-2">
                <Info className="mt-0.5 h-3.5 w-3.5 shrink-0 text-amber-300" />
                <span>
                  <strong>Scope &amp; Generalization:</strong> Only a single
                  XGBoost binary classifier trained on UNSW-NB15 is deployed.
                  Traffic from different network topologies, unseen protocols, or
                  novel attack families should be validated before production
                  enforcement.
                </span>
              </li>
            </ul>
          </div>
        </div>
      </section>
    </div>
  )
}
