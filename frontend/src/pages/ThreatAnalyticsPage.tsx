import {
  Activity,
  AlertTriangle,
  BarChart3,
  Cpu,
  FileSpreadsheet,
  FilterX,
  Grid,
  Loader2,
  PieChart as PieChartIcon,
  Play,
  ShieldAlert,
  ShieldCheck,
  Upload,
} from 'lucide-react'
import { useMemo, useRef, useState, type ChangeEvent } from 'react'
import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  Legend,
  Pie,
  PieChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts'
import { CorrelationHeatmap } from '../components/analytics/CorrelationHeatmap'
import { EmptyStatePanel } from '../components/ui/EmptyStatePanel'
import { MetricCard } from '../components/ui/MetricCard'
import { useBackend } from '../context/useBackend'
import { useTrafficAnalysis } from '../context/useTrafficAnalysis'
import type { PredictionLabel, RiskLevel } from '../types/api'
import {
  computeAttackCategoryDistribution,
  computeBatchConfusionMatrix,
  computeFeatureDistribution,
  computeGroundTruthBinarySplit,
  computePearsonCorrelationMatrix,
  computePredictionBinarySplit,
  computeRiskDistribution,
} from '../utils/analyticsComputations'

const TOOLTIP_STYLE = {
  backgroundColor: '#070b1a',
  borderColor: 'rgba(34, 211, 238, 0.35)',
  borderRadius: '12px',
  color: '#e2e8f0',
  fontSize: '12px',
}

const RISK_COLORS: Record<RiskLevel, string> = {
  Low: '#34d399',
  Medium: '#fbbf24',
  High: '#fb923c',
  Critical: '#f43f5e',
}

const BINARY_COLORS: Record<string, string> = {
  Normal: '#34d399',
  'Normal (0)': '#34d399',
  Attack: '#f43f5e',
  'Attack (1)': '#f43f5e',
}

export function ThreatAnalyticsPage() {
  const { connectionStatus, modelInfo, modelInfoLoading, modelInfoError } =
    useBackend()
  const {
    fileName,
    rows,
    detectedRefCols,
    parseError,
    isAnalyzing,
    analysisError,
    progress,
    uploadCsvFile,
    analyzeTraffic,
  } = useTrafficAnalysis()

  const fileInputRef = useRef<HTMLInputElement | null>(null)

  // Interactive analytics filters
  const [protoFilter, setProtoFilter] = useState<string>('all')
  const [serviceFilter, setServiceFilter] = useState<string>('all')
  const [stateFilter, setStateFilter] = useState<string>('all')
  const [predictionFilter, setPredictionFilter] = useState<
    'all' | PredictionLabel
  >('all')
  const [riskFilter, setRiskFilter] = useState<'all' | RiskLevel>('all')

  const onFileChange = (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0]
    if (file) {
      void uploadCsvFile(file).then((ok) => {
        if (ok) {
          setProtoFilter('all')
          setServiceFilter('all')
          setStateFilter('all')
          setPredictionFilter('all')
          setRiskFilter('all')
        }
      })
    }
    e.target.value = ''
  }

  // Dynamic filter dropdown options from uploaded rows
  const protoOptions = useMemo(
    () =>
      Array.from(new Set(rows.map((r) => String(r.features.proto)))).sort(),
    [rows],
  )
  const serviceOptions = useMemo(
    () =>
      Array.from(new Set(rows.map((r) => String(r.features.service)))).sort(),
    [rows],
  )
  const stateOptions = useMemo(
    () =>
      Array.from(new Set(rows.map((r) => String(r.features.state)))).sort(),
    [rows],
  )

  const hasAnyPredictions = useMemo(
    () => rows.some((r) => r.predictionResult !== undefined),
    [rows],
  )

  const filteredRows = useMemo(
    () =>
      rows.filter((row) => {
        if (protoFilter !== 'all' && String(row.features.proto) !== protoFilter) {
          return false
        }
        if (
          serviceFilter !== 'all' &&
          String(row.features.service) !== serviceFilter
        ) {
          return false
        }
        if (stateFilter !== 'all' && String(row.features.state) !== stateFilter) {
          return false
        }
        if (
          predictionFilter !== 'all' &&
          row.predictionResult?.prediction !== predictionFilter
        ) {
          return false
        }
        if (
          riskFilter !== 'all' &&
          row.predictionResult?.risk_level !== riskFilter
        ) {
          return false
        }
        return true
      }),
    [
      rows,
      protoFilter,
      serviceFilter,
      stateFilter,
      predictionFilter,
      riskFilter,
    ],
  )

  // Genuine computations on filteredRows
  const predictionSplit = useMemo(
    () => computePredictionBinarySplit(filteredRows),
    [filteredRows],
  )
  const groundTruthSplit = useMemo(
    () => computeGroundTruthBinarySplit(filteredRows),
    [filteredRows],
  )
  const attackCatDist = useMemo(
    () => computeAttackCategoryDistribution(filteredRows),
    [filteredRows],
  )
  const protoDist = useMemo(
    () => computeFeatureDistribution(filteredRows, 'proto', 10),
    [filteredRows],
  )
  const serviceDist = useMemo(
    () => computeFeatureDistribution(filteredRows, 'service', 10),
    [filteredRows],
  )
  const stateDist = useMemo(
    () => computeFeatureDistribution(filteredRows, 'state', 10),
    [filteredRows],
  )
  const riskDist = useMemo(
    () => computeRiskDistribution(filteredRows),
    [filteredRows],
  )
  const batchConfusion = useMemo(
    () => computeBatchConfusionMatrix(filteredRows),
    [filteredRows],
  )
  const correlationData = useMemo(
    () => computePearsonCorrelationMatrix(filteredRows),
    [filteredRows],
  )

  const analyzedInFilterCount = useMemo(
    () => filteredRows.filter((r) => r.predictionResult !== undefined).length,
    [filteredRows],
  )
  const attackInFilterCount = useMemo(
    () =>
      filteredRows.filter((r) => r.predictionResult?.prediction === 'Attack')
        .length,
    [filteredRows],
  )

  const resetFilters = () => {
    setProtoFilter('all')
    setServiceFilter('all')
    setStateFilter('all')
    setPredictionFilter('all')
    setRiskFilter('all')
  }

  const progressPct =
    progress.total > 0 ? Math.round((progress.done / progress.total) * 100) : 0

  const savedMetrics = modelInfo?.evaluation_metrics ?? null

  return (
    <div className="space-y-6">
      {/* Dataset Upload / Reanalysis Workflow Header */}
      <section className="neon-panel rounded-2xl p-6">
        <div className="flex flex-col justify-between gap-4 lg:flex-row lg:items-center">
          <div>
            <h2 className="text-lg font-semibold text-slate-100">
              Threat Analytics &amp; Model Evaluation
            </h2>
            <p className="mt-1 text-xs text-slate-400">
              Visualizes genuine distributions from uploaded UNSW-NB15 CSV
              records and real XGBoost predictions. Dataset reference labels (
              <code className="text-violet-300">label</code>,{' '}
              <code className="text-violet-300">attack_cat</code>) are strictly
              separated from model inputs and used only for post-prediction
              evaluation.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2.5">
            <input
              ref={fileInputRef}
              type="file"
              accept=".csv,text/csv"
              onChange={onFileChange}
              className="hidden"
            />
            <button
              type="button"
              onClick={() => fileInputRef.current?.click()}
              disabled={isAnalyzing}
              className="inline-flex items-center gap-2 rounded-xl border border-violet-400/35 bg-violet-500/15 px-3.5 py-2 text-xs font-medium text-violet-200 hover:bg-violet-500/25 disabled:opacity-45"
            >
              <Upload className="h-4 w-4" />
              {fileName ? 'Upload New CSV' : 'Upload CSV'}
            </button>

            <button
              type="button"
              onClick={() => void analyzeTraffic()}
              disabled={
                rows.length === 0 ||
                isAnalyzing ||
                connectionStatus !== 'connected'
              }
              className="inline-flex items-center gap-2 rounded-xl border border-cyan-400/40 bg-gradient-to-r from-cyan-500/20 to-sky-500/20 px-4 py-2 text-xs font-semibold text-cyan-100 shadow-[0_0_18px_-6px_rgba(34,211,238,0.5)] hover:border-cyan-300 disabled:cursor-not-allowed disabled:opacity-45"
            >
              {isAnalyzing ? (
                <Loader2 className="h-4 w-4 animate-spin" />
              ) : (
                <Play className="h-4 w-4" />
              )}
              {isAnalyzing
                ? 'Analyzing...'
                : hasAnyPredictions
                  ? 'Reanalyze Batch'
                  : 'Analyze Traffic'}
            </button>
          </div>
        </div>

        {fileName && (
          <div className="mt-4 flex flex-wrap items-center gap-2 text-xs text-slate-300">
            <span className="rounded-lg border border-cyan-500/25 bg-cyan-500/10 px-2.5 py-1 font-medium text-cyan-200">
              Dataset: {fileName}
            </span>
            <span className="rounded-lg border border-slate-700 bg-slate-900 px-2.5 py-1">
              {rows.length.toLocaleString()} records loaded
            </span>
            {detectedRefCols.length > 0 && (
              <span className="rounded-lg border border-violet-500/25 bg-violet-500/10 px-2.5 py-1 text-violet-200">
                Reference columns: {detectedRefCols.join(', ')}
              </span>
            )}
          </div>
        )}

        {isAnalyzing && progress.total > 0 && (
          <div className="mt-4 rounded-xl border border-cyan-500/25 bg-slate-950/70 p-3">
            <div className="flex items-center justify-between text-xs text-cyan-200">
              <span>Running POST /api/predict-batch...</span>
              <span className="font-mono">
                {progress.done.toLocaleString()} / {progress.total.toLocaleString()} (
                {progressPct}%)
              </span>
            </div>
            <div className="mt-2 h-2 overflow-hidden rounded-full bg-slate-800">
              <div
                className="h-full rounded-full bg-gradient-to-r from-cyan-400 to-violet-400 transition-all duration-200"
                style={{ width: `${progressPct}%` }}
              />
            </div>
          </div>
        )}

        {(parseError || analysisError) && (
          <div className="mt-4 flex items-start gap-2.5 rounded-xl border border-rose-500/35 bg-rose-950/35 px-4 py-3 text-xs text-rose-200">
            <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-rose-300" />
            <span>{parseError || analysisError}</span>
          </div>
        )}
      </section>

      {/* Dataset & Saved Model Summary Cards */}
      <section aria-label="Analytics Summary" className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <MetricCard
          title="Filtered Dataset Rows"
          value={rows.length > 0 ? filteredRows.length.toLocaleString() : '—'}
          statusText={
            rows.length > 0
              ? `${rows.length.toLocaleString()} total in CSV`
              : 'Upload a CSV to inspect'
          }
          icon={Activity}
          accent="cyan"
        />
        <MetricCard
          title="Predicted Attacks"
          value={
            analyzedInFilterCount > 0
              ? attackInFilterCount.toLocaleString()
              : '—'
          }
          statusText={
            analyzedInFilterCount > 0
              ? `${((attackInFilterCount / analyzedInFilterCount) * 100).toFixed(2)}% of ${analyzedInFilterCount.toLocaleString()} analyzed`
              : 'Run Analyze Traffic first'
          }
          icon={ShieldAlert}
          accent="violet"
        />
        <MetricCard
          title="Batch Accuracy (vs Label)"
          value={
            batchConfusion
              ? `${(batchConfusion.accuracy * 100).toFixed(2)}%`
              : '—'
          }
          statusText={
            batchConfusion
              ? `Evaluated on ${batchConfusion.evaluatedCount.toLocaleString()} labeled rows`
              : 'Requires ground-truth label + predictions'
          }
          icon={ShieldCheck}
          accent="emerald"
        />
        <MetricCard
          title="Saved Test ROC-AUC"
          value={savedMetrics ? savedMetrics.roc_auc.toFixed(4) : '—'}
          statusText={
            modelInfoLoading
              ? 'Loading /api/model-info...'
              : modelInfoError
                ? 'Backend disconnected'
                : savedMetrics
                  ? `Test Accuracy ${(savedMetrics.accuracy * 100).toFixed(2)}%`
                  : 'Connect backend'
          }
          icon={Cpu}
          accent="blue"
        />
      </section>

      {/* Interactive Filters (shown when dataset is loaded) */}
      {rows.length > 0 && (
        <section className="neon-panel rounded-2xl p-4">
          <div className="flex flex-wrap items-center justify-between gap-2 pb-3">
            <span className="text-xs font-semibold tracking-wider text-slate-300 uppercase">
              Interactive Analytics Filters
            </span>
            <button
              type="button"
              onClick={resetFilters}
              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-700 bg-slate-900 px-2.5 py-1 text-xs text-slate-300 hover:border-cyan-400/40 hover:text-cyan-200"
            >
              <FilterX className="h-3.5 w-3.5" />
              Reset Filters
            </button>
          </div>

          <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2 lg:grid-cols-5">
            <select
              aria-label="Filter analytics by protocol"
              value={protoFilter}
              onChange={(e) => setProtoFilter(e.target.value)}
              className="rounded-xl border border-slate-800 bg-slate-950/75 px-3 py-1.5 text-xs text-slate-200 focus:border-cyan-400/60 focus:outline-none"
            >
              <option value="all">All Protocols ({protoOptions.length})</option>
              {protoOptions.map((opt) => (
                <option key={opt} value={opt}>
                  proto: {opt}
                </option>
              ))}
            </select>

            <select
              aria-label="Filter analytics by service"
              value={serviceFilter}
              onChange={(e) => setServiceFilter(e.target.value)}
              className="rounded-xl border border-slate-800 bg-slate-950/75 px-3 py-1.5 text-xs text-slate-200 focus:border-cyan-400/60 focus:outline-none"
            >
              <option value="all">All Services ({serviceOptions.length})</option>
              {serviceOptions.map((opt) => (
                <option key={opt} value={opt}>
                  service: {opt}
                </option>
              ))}
            </select>

            <select
              aria-label="Filter analytics by state"
              value={stateFilter}
              onChange={(e) => setStateFilter(e.target.value)}
              className="rounded-xl border border-slate-800 bg-slate-950/75 px-3 py-1.5 text-xs text-slate-200 focus:border-cyan-400/60 focus:outline-none"
            >
              <option value="all">All States ({stateOptions.length})</option>
              {stateOptions.map((opt) => (
                <option key={opt} value={opt}>
                  state: {opt}
                </option>
              ))}
            </select>

            <select
              aria-label="Filter analytics by prediction"
              disabled={!hasAnyPredictions}
              value={predictionFilter}
              onChange={(e) =>
                setPredictionFilter(e.target.value as 'all' | PredictionLabel)
              }
              className="rounded-xl border border-slate-800 bg-slate-950/75 px-3 py-1.5 text-xs text-slate-200 focus:border-cyan-400/60 focus:outline-none disabled:opacity-45"
            >
              <option value="all">Prediction: All</option>
              <option value="Normal">Normal</option>
              <option value="Attack">Attack</option>
            </select>

            <select
              aria-label="Filter analytics by risk level"
              disabled={!hasAnyPredictions}
              value={riskFilter}
              onChange={(e) =>
                setRiskFilter(e.target.value as 'all' | RiskLevel)
              }
              className="rounded-xl border border-slate-800 bg-slate-950/75 px-3 py-1.5 text-xs text-slate-200 focus:border-cyan-400/60 focus:outline-none disabled:opacity-45"
            >
              <option value="all">Risk: All</option>
              <option value="Low">Low</option>
              <option value="Medium">Medium</option>
              <option value="High">High</option>
              <option value="Critical">Critical</option>
            </select>
          </div>
        </section>
      )}

      {/* Main Analytics Content */}
      {rows.length === 0 ? (
        <EmptyStatePanel
          title="Dataset Analytics Workspace"
          subtitle="No CSV dataset loaded"
          emptyTitle="Upload a UNSW-NB15 CSV to Generate Analytics"
          emptyDescription="Upload a CSV here or in Traffic Explorer to compute genuine protocol, service, state, attack category, risk-level, confusion matrix, and feature correlation charts."
          icon={FileSpreadsheet}
          heightClass="min-h-[260px]"
          badgeText="Awaiting CSV"
        />
      ) : (
        <>
          {/* Row 1: Normal vs Attack (Predictions vs Ground Truth) + Risk Level Distribution */}
          <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
            <section className="neon-panel rounded-2xl p-5">
              <div className="border-b border-slate-800/80 pb-3">
                <h3 className="text-base font-semibold text-slate-100">
                  Normal vs. Attack Distribution
                </h3>
                <p className="mt-0.5 text-xs text-slate-400">
                  Model predictions (left) compared alongside dataset ground
                  truth (right, when label column is present)
                </p>
              </div>

              <div className="mt-4 grid grid-cols-1 gap-4 sm:grid-cols-2">
                {/* Model Predictions Donut */}
                <div className="rounded-xl border border-slate-800/80 bg-slate-950/50 p-3">
                  <p className="text-center text-xs font-semibold text-cyan-300">
                    Model Predictions
                  </p>
                  {predictionSplit.length > 0 ? (
                    <div className="h-56">
                      <ResponsiveContainer width="100%" height="100%">
                        <PieChart>
                          <Pie
                            data={predictionSplit}
                            dataKey="count"
                            nameKey="name"
                            innerRadius={45}
                            outerRadius={72}
                            paddingAngle={3}
                          >
                            {predictionSplit.map((entry) => (
                              <Cell
                                key={entry.name}
                                fill={BINARY_COLORS[entry.name] ?? '#38bdf8'}
                              />
                            ))}
                          </Pie>
                          <Tooltip contentStyle={TOOLTIP_STYLE} />
                          <Legend wrapperStyle={{ fontSize: '11px' }} />
                        </PieChart>
                      </ResponsiveContainer>
                    </div>
                  ) : (
                    <div className="flex h-56 items-center justify-center text-center text-xs text-slate-500">
                      Run Analyze Traffic to view model predictions
                    </div>
                  )}
                </div>

                {/* Dataset Ground Truth Donut */}
                <div className="rounded-xl border border-slate-800/80 bg-slate-950/50 p-3">
                  <p className="text-center text-xs font-semibold text-violet-300">
                    Dataset Ground Truth (label)
                  </p>
                  {groundTruthSplit.length > 0 ? (
                    <div className="h-56">
                      <ResponsiveContainer width="100%" height="100%">
                        <PieChart>
                          <Pie
                            data={groundTruthSplit}
                            dataKey="count"
                            nameKey="name"
                            innerRadius={45}
                            outerRadius={72}
                            paddingAngle={3}
                          >
                            {groundTruthSplit.map((entry) => (
                              <Cell
                                key={entry.name}
                                fill={BINARY_COLORS[entry.name] ?? '#a78bfa'}
                              />
                            ))}
                          </Pie>
                          <Tooltip contentStyle={TOOLTIP_STYLE} />
                          <Legend wrapperStyle={{ fontSize: '11px' }} />
                        </PieChart>
                      </ResponsiveContainer>
                    </div>
                  ) : (
                    <div className="flex h-56 items-center justify-center text-center text-xs text-slate-500">
                      No ground-truth label column in this CSV
                    </div>
                  )}
                </div>
              </div>
            </section>

            {/* Risk-Level Distribution */}
            {riskDist.length > 0 ? (
              <section className="neon-panel rounded-2xl p-5">
                <div className="border-b border-slate-800/80 pb-3">
                  <h3 className="text-base font-semibold text-slate-100">
                    Risk-Level Distribution
                  </h3>
                  <p className="mt-0.5 text-xs text-slate-400">
                    Derived strictly from actual XGBoost attack probabilities
                  </p>
                </div>

                <div className="mt-4 h-64">
                  <ResponsiveContainer width="100%" height="100%">
                    <BarChart data={riskDist}>
                      <CartesianGrid strokeDasharray="3 3" stroke="#1e293b" />
                      <XAxis
                        dataKey="level"
                        stroke="#94a3b8"
                        tick={{ fontSize: 12 }}
                      />
                      <YAxis stroke="#94a3b8" tick={{ fontSize: 12 }} />
                      <Tooltip contentStyle={TOOLTIP_STYLE} />
                      <Bar dataKey="count" name="Records" radius={[6, 6, 0, 0]}>
                        {riskDist.map((entry) => (
                          <Cell
                            key={entry.level}
                            fill={RISK_COLORS[entry.level]}
                          />
                        ))}
                      </Bar>
                    </BarChart>
                  </ResponsiveContainer>
                </div>
              </section>
            ) : (
              <EmptyStatePanel
                title="Risk-Level Distribution"
                subtitle="Low, Medium, High, and Critical counts"
                emptyTitle="No Predictions Available"
                emptyDescription="Click Analyze Traffic to generate real risk-level distributions from POST /api/predict-batch."
                icon={PieChartIcon}
                badgeText="Pending Analysis"
              />
            )}
          </div>

          {/* Row 2: Attack Category Distribution (attack_cat) + Protocol Distribution */}
          <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
            {attackCatDist.length > 0 ? (
              <section className="neon-panel rounded-2xl p-5">
                <div className="border-b border-slate-800/80 pb-3">
                  <h3 className="text-base font-semibold text-slate-100">
                    Attack Category Distribution (Reference)
                  </h3>
                  <p className="mt-0.5 text-xs text-slate-400">
                    Actual <code className="text-violet-300">attack_cat</code>{' '}
                    labels from the uploaded CSV (never sent to model)
                  </p>
                </div>

                <div className="mt-4 h-72">
                  <ResponsiveContainer width="100%" height="100%">
                    <BarChart data={attackCatDist} layout="vertical">
                      <CartesianGrid strokeDasharray="3 3" stroke="#1e293b" />
                      <XAxis type="number" stroke="#94a3b8" tick={{ fontSize: 11 }} />
                      <YAxis
                        type="category"
                        dataKey="name"
                        width={110}
                        stroke="#94a3b8"
                        tick={{ fontSize: 11 }}
                      />
                      <Tooltip contentStyle={TOOLTIP_STYLE} />
                      <Legend wrapperStyle={{ fontSize: '11px' }} />
                      {hasAnyPredictions ? (
                        <>
                          <Bar
                            dataKey="normal"
                            stackId="a"
                            name="Pred: Normal"
                            fill="#34d399"
                          />
                          <Bar
                            dataKey="attack"
                            stackId="a"
                            name="Pred: Attack"
                            fill="#f43f5e"
                          />
                          <Bar
                            dataKey="pending"
                            stackId="a"
                            name="Unanalyzed"
                            fill="#64748b"
                          />
                        </>
                      ) : (
                        <Bar
                          dataKey="total"
                          name="Records"
                          fill="#a78bfa"
                          radius={[0, 6, 6, 0]}
                        />
                      )}
                    </BarChart>
                  </ResponsiveContainer>
                </div>
              </section>
            ) : (
              <EmptyStatePanel
                title="Attack Category Distribution"
                subtitle="Dataset reference attack_cat breakdown"
                emptyTitle="No attack_cat Column in CSV"
                emptyDescription="Include the UNSW-NB15 attack_cat reference column in your CSV to inspect category-level distributions."
                icon={BarChart3}
                badgeText="Reference Unavailable"
              />
            )}

            {/* Protocol Distribution */}
            <section className="neon-panel rounded-2xl p-5">
              <div className="border-b border-slate-800/80 pb-3">
                <h3 className="text-base font-semibold text-slate-100">
                  Protocol Distribution (proto)
                </h3>
                <p className="mt-0.5 text-xs text-slate-400">
                  Top protocols in the filtered dataset
                </p>
              </div>

              <div className="mt-4 h-72">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart data={protoDist}>
                    <CartesianGrid strokeDasharray="3 3" stroke="#1e293b" />
                    <XAxis dataKey="name" stroke="#94a3b8" tick={{ fontSize: 11 }} />
                    <YAxis stroke="#94a3b8" tick={{ fontSize: 11 }} />
                    <Tooltip contentStyle={TOOLTIP_STYLE} />
                    <Legend wrapperStyle={{ fontSize: '11px' }} />
                    {hasAnyPredictions ? (
                      <>
                        <Bar
                          dataKey="normal"
                          stackId="p"
                          name="Pred: Normal"
                          fill="#34d399"
                        />
                        <Bar
                          dataKey="attack"
                          stackId="p"
                          name="Pred: Attack"
                          fill="#f43f5e"
                        />
                        <Bar
                          dataKey="pending"
                          stackId="p"
                          name="Unanalyzed"
                          fill="#64748b"
                        />
                      </>
                    ) : (
                      <Bar
                        dataKey="total"
                        name="Records"
                        fill="#22d3ee"
                        radius={[6, 6, 0, 0]}
                      />
                    )}
                  </BarChart>
                </ResponsiveContainer>
              </div>
            </section>
          </div>

          {/* Row 3: Service Distribution + Connection State Distribution */}
          <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
            <section className="neon-panel rounded-2xl p-5">
              <div className="border-b border-slate-800/80 pb-3">
                <h3 className="text-base font-semibold text-slate-100">
                  Service Distribution (service)
                </h3>
                <p className="mt-0.5 text-xs text-slate-400">
                  Application services observed in filtered flows
                </p>
              </div>
              <div className="mt-4 h-64">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart data={serviceDist}>
                    <CartesianGrid strokeDasharray="3 3" stroke="#1e293b" />
                    <XAxis dataKey="name" stroke="#94a3b8" tick={{ fontSize: 11 }} />
                    <YAxis stroke="#94a3b8" tick={{ fontSize: 11 }} />
                    <Tooltip contentStyle={TOOLTIP_STYLE} />
                    <Legend wrapperStyle={{ fontSize: '11px' }} />
                    {hasAnyPredictions ? (
                      <>
                        <Bar
                          dataKey="normal"
                          stackId="s"
                          name="Pred: Normal"
                          fill="#34d399"
                        />
                        <Bar
                          dataKey="attack"
                          stackId="s"
                          name="Pred: Attack"
                          fill="#f43f5e"
                        />
                        <Bar
                          dataKey="pending"
                          stackId="s"
                          name="Unanalyzed"
                          fill="#64748b"
                        />
                      </>
                    ) : (
                      <Bar
                        dataKey="total"
                        name="Records"
                        fill="#38bdf8"
                        radius={[6, 6, 0, 0]}
                      />
                    )}
                  </BarChart>
                </ResponsiveContainer>
              </div>
            </section>

            <section className="neon-panel rounded-2xl p-5">
              <div className="border-b border-slate-800/80 pb-3">
                <h3 className="text-base font-semibold text-slate-100">
                  Connection State Distribution (state)
                </h3>
                <p className="mt-0.5 text-xs text-slate-400">
                  TCP/flow state flags across filtered records
                </p>
              </div>
              <div className="mt-4 h-64">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart data={stateDist}>
                    <CartesianGrid strokeDasharray="3 3" stroke="#1e293b" />
                    <XAxis dataKey="name" stroke="#94a3b8" tick={{ fontSize: 11 }} />
                    <YAxis stroke="#94a3b8" tick={{ fontSize: 11 }} />
                    <Tooltip contentStyle={TOOLTIP_STYLE} />
                    <Legend wrapperStyle={{ fontSize: '11px' }} />
                    {hasAnyPredictions ? (
                      <>
                        <Bar
                          dataKey="normal"
                          stackId="st"
                          name="Pred: Normal"
                          fill="#34d399"
                        />
                        <Bar
                          dataKey="attack"
                          stackId="st"
                          name="Pred: Attack"
                          fill="#f43f5e"
                        />
                        <Bar
                          dataKey="pending"
                          stackId="st"
                          name="Unanalyzed"
                          fill="#64748b"
                        />
                      </>
                    ) : (
                      <Bar
                        dataKey="total"
                        name="Records"
                        fill="#818cf8"
                        radius={[6, 6, 0, 0]}
                      />
                    )}
                  </BarChart>
                </ResponsiveContainer>
              </div>
            </section>
          </div>

          {/* Row 4: Batch Confusion Matrix (Predictions vs Ground Truth) + Model Performance Metrics */}
          <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
            {batchConfusion ? (
              <section className="neon-panel rounded-2xl p-5">
                <div className="border-b border-slate-800/80 pb-3">
                  <h3 className="text-base font-semibold text-slate-100">
                    Uploaded Batch Confusion Matrix
                  </h3>
                  <p className="mt-0.5 text-xs text-slate-400">
                    Post-prediction comparison against CSV ground-truth{' '}
                    <code className="text-violet-300">label</code> (
                    {batchConfusion.evaluatedCount.toLocaleString()} records)
                  </p>
                </div>

                <div className="mt-4 grid grid-cols-2 gap-3">
                  <div className="rounded-xl border border-emerald-500/25 bg-emerald-500/10 p-3.5">
                    <p className="text-[11px] font-medium text-emerald-300 uppercase">
                      True Negative (TN)
                    </p>
                    <p className="mt-1 text-2xl font-semibold text-slate-100">
                      {batchConfusion.TN.toLocaleString()}
                    </p>
                  </div>
                  <div className="rounded-xl border border-amber-500/25 bg-amber-500/10 p-3.5">
                    <p className="text-[11px] font-medium text-amber-300 uppercase">
                      False Positive (FP)
                    </p>
                    <p className="mt-1 text-2xl font-semibold text-slate-100">
                      {batchConfusion.FP.toLocaleString()}
                    </p>
                  </div>
                  <div className="rounded-xl border border-rose-500/25 bg-rose-500/10 p-3.5">
                    <p className="text-[11px] font-medium text-rose-300 uppercase">
                      False Negative (FN)
                    </p>
                    <p className="mt-1 text-2xl font-semibold text-slate-100">
                      {batchConfusion.FN.toLocaleString()}
                    </p>
                  </div>
                  <div className="rounded-xl border border-cyan-500/25 bg-cyan-500/10 p-3.5">
                    <p className="text-[11px] font-medium text-cyan-300 uppercase">
                      True Positive (TP)
                    </p>
                    <p className="mt-1 text-2xl font-semibold text-slate-100">
                      {batchConfusion.TP.toLocaleString()}
                    </p>
                  </div>
                </div>

                <div className="mt-4 grid grid-cols-4 gap-2 text-center text-xs">
                  <div className="rounded-xl border border-slate-800 bg-slate-950/60 p-2.5">
                    <p className="text-[10px] text-slate-400">Accuracy</p>
                    <p className="mt-0.5 font-mono font-semibold text-emerald-300">
                      {(batchConfusion.accuracy * 100).toFixed(2)}%
                    </p>
                  </div>
                  <div className="rounded-xl border border-slate-800 bg-slate-950/60 p-2.5">
                    <p className="text-[10px] text-slate-400">Precision</p>
                    <p className="mt-0.5 font-mono font-semibold text-cyan-300">
                      {(batchConfusion.precision * 100).toFixed(2)}%
                    </p>
                  </div>
                  <div className="rounded-xl border border-slate-800 bg-slate-950/60 p-2.5">
                    <p className="text-[10px] text-slate-400">Recall</p>
                    <p className="mt-0.5 font-mono font-semibold text-sky-300">
                      {(batchConfusion.recall * 100).toFixed(2)}%
                    </p>
                  </div>
                  <div className="rounded-xl border border-slate-800 bg-slate-950/60 p-2.5">
                    <p className="text-[10px] text-slate-400">F1-Score</p>
                    <p className="mt-0.5 font-mono font-semibold text-violet-300">
                      {(batchConfusion.f1Score * 100).toFixed(2)}%
                    </p>
                  </div>
                </div>
              </section>
            ) : (
              <EmptyStatePanel
                title="Uploaded Batch Confusion Matrix"
                subtitle="Predictions vs. ground-truth label"
                emptyTitle="Batch Confusion Matrix Unavailable"
                emptyDescription="Requires both model predictions (Analyze Traffic) and the binary ground-truth label column (0/1) in the uploaded CSV."
                icon={BarChart3}
                badgeText="Requires Label + Predictions"
              />
            )}

            {/* Saved Model Performance Metrics (/api/model-info) */}
            {savedMetrics ? (
              <section className="neon-panel rounded-2xl p-5">
                <div className="border-b border-slate-800/80 pb-3">
                  <h3 className="text-base font-semibold text-slate-100">
                    Saved Model Benchmark Metrics
                  </h3>
                  <p className="mt-0.5 text-xs text-slate-400">
                    From <code className="text-cyan-300">GET /api/model-info</code>{' '}
                    ({savedMetrics.test_samples.toLocaleString()} UNSW-NB15 test
                    records)
                  </p>
                </div>

                <div className="mt-4 h-64">
                  <ResponsiveContainer width="100%" height="100%">
                    <BarChart
                      data={[
                        {
                          metric: 'Accuracy',
                          score: Number((savedMetrics.accuracy * 100).toFixed(2)),
                        },
                        {
                          metric: 'Precision',
                          score: Number((savedMetrics.precision * 100).toFixed(2)),
                        },
                        {
                          metric: 'Recall',
                          score: Number((savedMetrics.recall * 100).toFixed(2)),
                        },
                        {
                          metric: 'F1-Score',
                          score: Number((savedMetrics.f1_score * 100).toFixed(2)),
                        },
                        {
                          metric: 'ROC-AUC',
                          score: Number((savedMetrics.roc_auc * 100).toFixed(2)),
                        },
                      ]}
                    >
                      <CartesianGrid strokeDasharray="3 3" stroke="#1e293b" />
                      <XAxis
                        dataKey="metric"
                        stroke="#94a3b8"
                        tick={{ fontSize: 11 }}
                      />
                      <YAxis
                        domain={[0, 100]}
                        stroke="#94a3b8"
                        tick={{ fontSize: 11 }}
                        unit="%"
                      />
                      <Tooltip
                        contentStyle={TOOLTIP_STYLE}
                        formatter={(value) => [`${value}%`, 'Score']}
                      />
                      <Bar
                        dataKey="score"
                        name="Score (%)"
                        fill="#22d3ee"
                        radius={[6, 6, 0, 0]}
                      />
                    </BarChart>
                  </ResponsiveContainer>
                </div>
              </section>
            ) : (
              <EmptyStatePanel
                title="Saved Model Benchmark Metrics"
                subtitle="From GET /api/model-info"
                emptyTitle="Model Metrics Unavailable"
                emptyDescription="Connect the FastAPI backend to inspect saved XGBoost evaluation metrics."
                icon={Cpu}
                badgeText="Backend Offline"
              />
            )}
          </div>

          {/* Row 5: Genuine Feature Correlation Heatmap */}
          <section className="neon-panel rounded-2xl p-5">
            <div className="flex flex-wrap items-start justify-between gap-3 border-b border-slate-800/80 pb-3">
              <div>
                <h3 className="text-base font-semibold text-slate-100">
                  Numerical Feature Correlation Heatmap
                </h3>
                <p className="mt-0.5 text-xs text-slate-400">
                  Calculated directly from the uploaded traffic records using
                  Pearson correlation
                </p>
              </div>
              <span className="inline-flex items-center gap-1.5 rounded-full border border-cyan-400/25 bg-cyan-500/10 px-2.5 py-1 text-[11px] font-medium text-cyan-300">
                <Grid className="h-3 w-3" />
                Live Calculation
              </span>
            </div>

            <div className="mt-4">
              {correlationData ? (
                <CorrelationHeatmap data={correlationData} />
              ) : (
                <p className="py-8 text-center text-xs text-slate-400">
                  At least 2 filtered records are required to compute feature
                  correlations.
                </p>
              )}
            </div>
          </section>
        </>
      )}
    </div>
  )
}
