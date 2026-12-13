import {
  Activity,
  AlertTriangle,
  BarChart3,
  Clock,
  Cpu,
  LineChart,
  Loader2,
  PieChart,
  RefreshCw,
  ShieldCheck,
  Target,
} from 'lucide-react'
import { EmptyStatePanel } from '../components/ui/EmptyStatePanel'
import { MetricCard } from '../components/ui/MetricCard'
import { useBackend } from '../context/useBackend'

function formatPercent(value: number | undefined): string {
  if (value === undefined || Number.isNaN(value)) return '—'
  return `${(value * 100).toFixed(2)}%`
}

export function CommandCenterPage() {
  const {
    connectionStatus,
    healthError,
    modelInfo,
    modelInfoLoading,
    modelInfoError,
    retryConnection,
  } = useBackend()

  const evalMetrics = modelInfo?.evaluation_metrics ?? null
  const cm = evalMetrics?.confusion_matrix ?? null
  const trainingConfig = modelInfo?.training_config ?? null

  const isLoading = connectionStatus === 'checking' || modelInfoLoading
  const activeError =
    connectionStatus === 'disconnected' ? healthError : modelInfoError

  const totalSamples = evalMetrics?.test_samples ?? 0
  const cmCellPct = (count: number) =>
    totalSamples > 0 ? `${((count / totalSamples) * 100).toFixed(2)}%` : '—'

  return (
    <div className="space-y-6">
      {/* Overview Banner */}
      <section className="neon-panel relative overflow-hidden rounded-2xl p-6">
        <div className="pointer-events-none absolute -top-16 -right-16 h-48 w-48 rounded-full bg-cyan-500/15 blur-3xl" />
        <div className="pointer-events-none absolute -bottom-16 left-1/3 h-40 w-40 rounded-full bg-violet-500/15 blur-3xl" />

        <div className="relative flex flex-col justify-between gap-4 md:flex-row md:items-center">
          <div>
            <div className="inline-flex items-center gap-2 rounded-full border border-cyan-400/30 bg-cyan-500/10 px-3 py-1 text-[11px] font-semibold tracking-wider text-cyan-300 uppercase">
              <span className="h-1.5 w-1.5 rounded-full bg-cyan-300 shadow-[0_0_8px_rgba(34,211,238,0.9)]" />
              Command Center Overview
            </div>
            <h2 className="mt-3 text-xl font-semibold tracking-tight text-slate-100 sm:text-2xl">
              {modelInfo?.model_name ?? 'Network Intrusion & Threat Intelligence'}
            </h2>
            <p className="mt-1.5 max-w-2xl text-sm leading-relaxed text-slate-400">
              {modelInfo
                ? `${modelInfo.model_type ?? 'XGBoost Binary Classifier'} · ${modelInfo.feature_count ?? '—'} encoded features (${modelInfo.numerical_feature_count ?? '—'} numerical, ${modelInfo.categorical_feature_count ?? '—'} categorical) evaluated on ${evalMetrics ? evalMetrics.test_samples.toLocaleString() : '—'} UNSW-NB15 test records.`
                : 'Displays real evaluation metrics from the FastAPI /api/model-info endpoint once the backend is connected.'}
            </p>
          </div>

          <div className="flex shrink-0 items-center gap-3 rounded-xl border border-slate-800 bg-slate-950/70 px-4 py-3 text-xs">
            <div>
              <p className="font-medium text-slate-300">Backend Status</p>
              <p
                className={`mt-1 font-medium ${
                  connectionStatus === 'connected'
                    ? 'text-emerald-300'
                    : connectionStatus === 'checking'
                      ? 'text-cyan-300'
                      : 'text-rose-300'
                }`}
              >
                {connectionStatus === 'connected'
                  ? 'Connected (Live)'
                  : connectionStatus === 'checking'
                    ? 'Checking...'
                    : 'Disconnected'}
              </p>
            </div>

            {connectionStatus === 'disconnected' && (
              <button
                type="button"
                onClick={() => void retryConnection()}
                className="inline-flex items-center gap-1.5 rounded-lg border border-cyan-400/35 bg-cyan-500/10 px-3 py-1.5 text-xs font-medium text-cyan-200 hover:bg-cyan-500/20"
              >
                <RefreshCw className="h-3.5 w-3.5" />
                Retry
              </button>
            )}
          </div>
        </div>
      </section>

      {/* Connection / Loading / Error Banner */}
      {isLoading && (
        <div className="neon-panel flex items-center gap-3 rounded-2xl px-5 py-4 text-sm text-cyan-200">
          <Loader2 className="h-4 w-4 animate-spin text-cyan-300" />
          <span>Fetching live health status and model metrics from FastAPI...</span>
        </div>
      )}

      {!isLoading && activeError && (
        <div className="flex flex-col justify-between gap-3 rounded-2xl border border-rose-500/35 bg-rose-950/30 px-5 py-4 sm:flex-row sm:items-center">
          <div className="flex items-start gap-3">
            <AlertTriangle className="mt-0.5 h-5 w-5 shrink-0 text-rose-300" />
            <div>
              <p className="text-sm font-semibold text-rose-200">
                Unable to load live model metrics
              </p>
              <p className="mt-0.5 text-xs text-rose-300/90">{activeError}</p>
            </div>
          </div>
          <button
            type="button"
            onClick={() => void retryConnection()}
            className="inline-flex shrink-0 items-center gap-1.5 rounded-xl border border-rose-400/40 bg-rose-500/15 px-3.5 py-2 text-xs font-medium text-rose-100 hover:bg-rose-500/25"
          >
            <RefreshCw className="h-3.5 w-3.5" />
            Retry Connection
          </button>
        </div>
      )}

      {/* Metric Card Grid (Real values from /api/model-info, or "—" when unavailable) */}
      <section aria-label="Model Evaluation Metrics">
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
          <MetricCard
            title="Model Accuracy"
            value={evalMetrics ? formatPercent(evalMetrics.accuracy) : '—'}
            statusText={
              evalMetrics
                ? `Evaluated on ${evalMetrics.test_samples.toLocaleString()} test rows`
                : 'Awaiting /api/model-info'
            }
            icon={ShieldCheck}
            accent="emerald"
          />
          <MetricCard
            title="ROC-AUC Score"
            value={evalMetrics ? evalMetrics.roc_auc.toFixed(4) : '—'}
            statusText={
              evalMetrics
                ? `Threshold ${evalMetrics.threshold}`
                : 'Awaiting /api/model-info'
            }
            icon={Cpu}
            accent="cyan"
          />
          <MetricCard
            title="F1-Score"
            value={evalMetrics ? formatPercent(evalMetrics.f1_score) : '—'}
            statusText={
              evalMetrics
                ? `Precision ${formatPercent(evalMetrics.precision)} · Recall ${formatPercent(evalMetrics.recall)}`
                : 'Awaiting /api/model-info'
            }
            icon={Target}
            accent="violet"
          />
          <MetricCard
            title="Trees / Features"
            value={
              trainingConfig && modelInfo?.feature_count
                ? `${trainingConfig.trees_used} / ${modelInfo.feature_count}`
                : '—'
            }
            statusText={
              modelInfo?.xgboost_version
                ? `XGBoost v${modelInfo.xgboost_version}`
                : 'Awaiting /api/model-info'
            }
            icon={Activity}
            accent="blue"
          />
        </div>
      </section>

      {/* Confusion Matrix & Classification Profile */}
      <section
        aria-label="Confusion Matrix and Analytics"
        className="grid grid-cols-1 gap-6 lg:grid-cols-2"
      >
        {cm ? (
          <section className="neon-panel flex flex-col rounded-2xl p-5">
            <div className="flex flex-wrap items-start justify-between gap-3 border-b border-slate-800/80 pb-4">
              <div>
                <h3 className="text-base font-semibold text-slate-100">
                  Test Set Confusion Matrix
                </h3>
                <p className="mt-0.5 text-xs text-slate-400">
                  Genuine counts from UNSW-NB15 testing set ({totalSamples.toLocaleString()} records)
                </p>
              </div>
              <span className="inline-flex items-center gap-1.5 rounded-full border border-emerald-400/25 bg-emerald-500/10 px-2.5 py-1 text-[11px] font-medium text-emerald-300">
                <BarChart3 className="h-3 w-3" />
                Live Metrics
              </span>
            </div>

            <div className="mt-5 grid grid-cols-2 gap-3">
              <div className="rounded-xl border border-emerald-500/25 bg-emerald-500/10 p-4">
                <p className="text-[11px] font-medium tracking-wider text-emerald-300 uppercase">
                  True Negative (TN)
                </p>
                <p className="mt-2 text-2xl font-semibold text-slate-100">
                  {cm.TN.toLocaleString()}
                </p>
                <p className="mt-1 text-xs text-slate-400">
                  Normal predicted Normal ({cmCellPct(cm.TN)})
                </p>
              </div>

              <div className="rounded-xl border border-amber-500/25 bg-amber-500/10 p-4">
                <p className="text-[11px] font-medium tracking-wider text-amber-300 uppercase">
                  False Positive (FP)
                </p>
                <p className="mt-2 text-2xl font-semibold text-slate-100">
                  {cm.FP.toLocaleString()}
                </p>
                <p className="mt-1 text-xs text-slate-400">
                  Normal predicted Attack ({cmCellPct(cm.FP)})
                </p>
              </div>

              <div className="rounded-xl border border-rose-500/25 bg-rose-500/10 p-4">
                <p className="text-[11px] font-medium tracking-wider text-rose-300 uppercase">
                  False Negative (FN)
                </p>
                <p className="mt-2 text-2xl font-semibold text-slate-100">
                  {cm.FN.toLocaleString()}
                </p>
                <p className="mt-1 text-xs text-slate-400">
                  Attack predicted Normal ({cmCellPct(cm.FN)})
                </p>
              </div>

              <div className="rounded-xl border border-cyan-500/25 bg-cyan-500/10 p-4">
                <p className="text-[11px] font-medium tracking-wider text-cyan-300 uppercase">
                  True Positive (TP)
                </p>
                <p className="mt-2 text-2xl font-semibold text-slate-100">
                  {cm.TP.toLocaleString()}
                </p>
                <p className="mt-1 text-xs text-slate-400">
                  Attack predicted Attack ({cmCellPct(cm.TP)})
                </p>
              </div>
            </div>
          </section>
        ) : (
          <EmptyStatePanel
            title="Test Set Confusion Matrix"
            subtitle="Native XGBoost evaluation counts from UNSW-NB15"
            emptyTitle="Confusion Matrix Unavailable"
            emptyDescription="Connect to the FastAPI backend (/api/model-info) to view real TN, FP, FN, and TP counts."
            icon={BarChart3}
            badgeText="Awaiting Backend"
          />
        )}

        <EmptyStatePanel
          title="Traffic & Detection Timeline"
          subtitle="Real-time normal vs. attack classification stream"
          emptyTitle="No Live Traffic Stream Yet"
          emptyDescription="Time-series charts will populate once single-flow or batch predictions are submitted through the Traffic Analyzer."
          icon={LineChart}
          badgeText="No Live Traffic"
        />
      </section>

      {/* Recent Activity & Threat Distribution (Honest Empty States) */}
      <section
        aria-label="Activity and Threat Distribution"
        className="grid grid-cols-1 gap-6 lg:grid-cols-3"
      >
        <div className="lg:col-span-2">
          <EmptyStatePanel
            title="Recent Activity"
            subtitle="Latest single-flow and batch intrusion assessments"
            emptyTitle="No Recent Predictions"
            emptyDescription="Submitted traffic records and model verdicts will appear here once you run predictions in the Traffic Analyzer."
            icon={Clock}
            heightClass="min-h-[220px]"
            badgeText="Empty"
          />
        </div>

        <div>
          <EmptyStatePanel
            title="Threat Distribution"
            subtitle="Breakdown by risk level (Low, Medium, High, Critical)"
            emptyTitle="No Risk Breakdown Yet"
            emptyDescription="Risk-level proportions will be computed from real /api/predict and /api/predict-batch responses."
            icon={PieChart}
            heightClass="min-h-[220px]"
            badgeText="Empty"
          />
        </div>
      </section>
    </div>
  )
}
