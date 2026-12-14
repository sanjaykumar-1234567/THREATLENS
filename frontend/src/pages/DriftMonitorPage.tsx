import {
  Activity,
  AlertTriangle,
  BarChart3,
  Loader2,
  Play,
  SlidersHorizontal,
  TrendingUp,
  Upload,
} from 'lucide-react'
import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ChangeEvent,
} from 'react'
import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  Legend,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts'
import { EmptyStatePanel } from '../components/ui/EmptyStatePanel'
import { MetricCard } from '../components/ui/MetricCard'
import { useBackend } from '../context/useBackend'
import { useTrafficAnalysis } from '../context/useTrafficAnalysis'
import { analyzeDrift, fetchDriftInfo } from '../services/api'
import type { DriftInfoResponse, DriftSeverity } from '../types/api'

const TOOLTIP_STYLE = {
  backgroundColor: '#070b1a',
  borderColor: 'rgba(34, 211, 238, 0.35)',
  borderRadius: '12px',
  color: '#e2e8f0',
  fontSize: '12px',
}

const SEVERITY_COLORS: Record<DriftSeverity, string> = {
  Stable: '#34d399',
  'Moderate Drift': '#fbbf24',
  'Significant Drift': '#f43f5e',
}

const SEVERITY_CELL_BG: Record<DriftSeverity, string> = {
  Stable: 'border-emerald-500/30 bg-emerald-500/10 text-emerald-200',
  'Moderate Drift': 'border-amber-500/35 bg-amber-500/15 text-amber-200',
  'Significant Drift': 'border-rose-500/40 bg-rose-500/15 text-rose-200',
}

export function DriftMonitorPage() {
  const { connectionStatus } = useBackend()
  const {
    fileName,
    rows,
    parseError,
    uploadCsvFile,
    driftReport,
    setDriftReport,
  } = useTrafficAnalysis()
  const fileInputRef = useRef<HTMLInputElement | null>(null)

  const [driftInfo, setDriftInfo] = useState<DriftInfoResponse | null>(null)
  const [psiModerate, setPsiModerate] = useState<number>(0.1)
  const [psiSignificant, setPsiSignificant] = useState<number>(0.25)
  const [ksThreshold, setKsThreshold] = useState<number>(0.15)

  const [isAnalyzing, setIsAnalyzing] = useState<boolean>(false)
  const [error, setError] = useState<string | null>(null)
  const [selectedFeature, setSelectedFeature] = useState<string>('')
  const [severityFilter, setSeverityFilter] = useState<'all' | DriftSeverity>(
    'all',
  )
  const [selectedCat, setSelectedCat] = useState<'proto' | 'service' | 'state'>(
    'proto',
  )

  useEffect(() => {
    if (connectionStatus !== 'connected') return
    let cancelled = false
    async function loadInfo() {
      try {
        const info = await fetchDriftInfo()
        if (!cancelled) setDriftInfo(info)
      } catch {
        // Handled by connection banner
      }
    }
    void loadInfo()
    return () => {
      cancelled = true
    }
  }, [connectionStatus])

  const runDriftAnalysis = useCallback(async () => {
    if (rows.length === 0 || isAnalyzing) return
    setIsAnalyzing(true)
    setError(null)
    try {
      const payload = rows.map((r) => r.features)
      const res = await analyzeDrift(payload, {
        psi_moderate: psiModerate,
        psi_significant: psiSignificant,
        ks_threshold: ksThreshold,
      })
      setDriftReport(res)
      if (res.numerical_drift.length > 0) {
        setSelectedFeature(res.numerical_drift[0].feature)
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Drift analysis failed.')
    } finally {
      setIsAnalyzing(false)
    }
  }, [rows, isAnalyzing, psiModerate, psiSignificant, ksThreshold, setDriftReport])

  const onFileChange = (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0]
    if (file) {
      void uploadCsvFile(file)
    }
    e.target.value = ''
  }

  const filteredNumerical = useMemo(() => {
    if (!driftReport) return []
    if (severityFilter === 'all') return driftReport.numerical_drift
    return driftReport.numerical_drift.filter(
      (f) => f.severity === severityFilter,
    )
  }, [driftReport, severityFilter])

  const activeNumFeature = useMemo(() => {
    if (!driftReport) return null
    return (
      driftReport.numerical_drift.find((f) => f.feature === selectedFeature) ??
      driftReport.numerical_drift[0] ??
      null
    )
  }, [driftReport, selectedFeature])

  const activeCatFeature = useMemo(() => {
    if (!driftReport) return null
    return (
      driftReport.categorical_drift.find((c) => c.feature === selectedCat) ??
      driftReport.categorical_drift[0] ??
      null
    )
  }, [driftReport, selectedCat])

  return (
    <div className="space-y-6">
      {/* Header & Controls */}
      <section className="neon-panel rounded-2xl p-6">
        <div className="flex flex-col justify-between gap-4 lg:flex-row lg:items-center">
          <div>
            <div className="inline-flex items-center gap-2 rounded-full border border-cyan-400/30 bg-cyan-500/10 px-3 py-1 text-[11px] font-semibold tracking-wider text-cyan-300 uppercase">
              <TrendingUp className="h-3.5 w-3.5" />
              Dataset Drift &amp; Reliability Monitor
            </div>
            <h2 className="mt-2.5 text-lg font-semibold text-slate-100">
              PSI &amp; Kolmogorov-Smirnov Distribution Comparison
            </h2>
            <p className="mt-1 text-xs text-slate-400">
              Compares incoming CSV distributions against the actual{' '}
              {driftInfo
                ? driftInfo.baseline_samples.toLocaleString()
                : '175,341'}{' '}
              UNSW-NB15 training records. Drift warnings prompt investigation
              and never alone declare the model unreliable.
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
              className="inline-flex items-center gap-2 rounded-xl border border-violet-400/35 bg-violet-500/15 px-3.5 py-2 text-xs font-medium text-violet-200 hover:bg-violet-500/25"
            >
              <Upload className="h-4 w-4" />
              {fileName ? 'Upload New CSV' : 'Upload CSV'}
            </button>

            <button
              type="button"
              onClick={() => void runDriftAnalysis()}
              disabled={
                rows.length === 0 ||
                isAnalyzing ||
                connectionStatus !== 'connected'
              }
              className="inline-flex items-center gap-2 rounded-xl border border-cyan-400/40 bg-gradient-to-r from-cyan-500/20 to-sky-500/20 px-4 py-2 text-xs font-semibold text-cyan-100 hover:border-cyan-300 disabled:cursor-not-allowed disabled:opacity-45"
            >
              {isAnalyzing ? (
                <Loader2 className="h-4 w-4 animate-spin" />
              ) : (
                <Play className="h-4 w-4" />
              )}
              {isAnalyzing ? 'Computing Drift...' : 'Run Drift Analysis'}
            </button>
          </div>
        </div>

        {/* Configurable Thresholds */}
        <div className="mt-5 grid grid-cols-1 gap-3 rounded-xl border border-slate-800 bg-slate-950/65 p-4 sm:grid-cols-3">
          <div>
            <label
              htmlFor="psi-mod"
              className="flex items-center gap-1.5 text-[11px] font-medium text-slate-300"
            >
              <SlidersHorizontal className="h-3.5 w-3.5 text-amber-300" />
              PSI Moderate Threshold
            </label>
            <input
              id="psi-mod"
              type="number"
              step="0.05"
              min="0.05"
              max="1.0"
              value={psiModerate}
              onChange={(e) => setPsiModerate(Number(e.target.value))}
              className="mt-1 w-full rounded-lg border border-slate-800 bg-slate-900 px-3 py-1.5 font-mono text-xs text-slate-100"
            />
          </div>
          <div>
            <label
              htmlFor="psi-sig"
              className="flex items-center gap-1.5 text-[11px] font-medium text-slate-300"
            >
              <SlidersHorizontal className="h-3.5 w-3.5 text-rose-300" />
              PSI Significant Threshold
            </label>
            <input
              id="psi-sig"
              type="number"
              step="0.05"
              min="0.10"
              max="2.0"
              value={psiSignificant}
              onChange={(e) => setPsiSignificant(Number(e.target.value))}
              className="mt-1 w-full rounded-lg border border-slate-800 bg-slate-900 px-3 py-1.5 font-mono text-xs text-slate-100"
            />
          </div>
          <div>
            <label
              htmlFor="ks-thresh"
              className="flex items-center gap-1.5 text-[11px] font-medium text-slate-300"
            >
              <SlidersHorizontal className="h-3.5 w-3.5 text-cyan-300" />
              KS Statistic Alert Cutoff
            </label>
            <input
              id="ks-thresh"
              type="number"
              step="0.05"
              min="0.05"
              max="0.95"
              value={ksThreshold}
              onChange={(e) => setKsThreshold(Number(e.target.value))}
              className="mt-1 w-full rounded-lg border border-slate-800 bg-slate-900 px-3 py-1.5 font-mono text-xs text-slate-100"
            />
          </div>
        </div>

        {(parseError || error) && (
          <div className="mt-4 flex items-start gap-2.5 rounded-xl border border-rose-500/35 bg-rose-950/35 px-4 py-3 text-xs text-rose-200">
            <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-rose-300" />
            <span>{parseError || error}</span>
          </div>
        )}
      </section>

      {!driftReport ? (
        <EmptyStatePanel
          title="Drift Monitor Workspace"
          subtitle="Awaiting distribution comparison"
          emptyTitle={
            rows.length > 0
              ? `Ready to Analyze ${rows.length.toLocaleString()} Records`
              : 'No CSV Dataset Loaded'
          }
          emptyDescription="Upload a UNSW-NB15 CSV (or reuse the Traffic Explorer dataset) and click Run Drift Analysis."
          icon={TrendingUp}
          badgeText={rows.length > 0 ? 'Ready' : 'Awaiting CSV'}
        />
      ) : (
        <>
          {/* Advisory Banner */}
          <div className="neon-panel flex flex-wrap items-center justify-between gap-3 rounded-2xl px-5 py-4 text-xs">
            <div>
              <p className="font-semibold text-cyan-200">
                Drift Status: {driftReport.summary.warning_level}
              </p>
              <p className="mt-0.5 text-slate-300">
                {driftReport.summary.advisory}
              </p>
            </div>
            <span className="rounded-full border border-slate-700 bg-slate-900 px-3 py-1 font-mono text-[11px] text-slate-300">
              {driftReport.summary.incoming_samples.toLocaleString()} incoming vs{' '}
              {driftReport.summary.baseline_samples.toLocaleString()} baseline
            </span>
          </div>

          {/* KPI Cards */}
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
            <MetricCard
              title="Mean Numerical PSI"
              value={driftReport.summary.mean_numerical_psi.toFixed(4)}
              statusText={`Max PSI: ${driftReport.summary.max_numerical_psi.toFixed(4)}`}
              icon={Activity}
              accent="cyan"
            />
            <MetricCard
              title="Stable Features"
              value={String(driftReport.summary.severity_counts.Stable)}
              statusText={`PSI < ${driftReport.summary.thresholds.psi_moderate}`}
              icon={BarChart3}
              accent="emerald"
            />
            <MetricCard
              title="Moderate Drift"
              value={String(
                driftReport.summary.severity_counts['Moderate Drift'],
              )}
              statusText={`PSI >= ${driftReport.summary.thresholds.psi_moderate}`}
              icon={AlertTriangle}
              accent="blue"
            />
            <MetricCard
              title="Significant Drift"
              value={String(
                driftReport.summary.severity_counts['Significant Drift'],
              )}
              statusText={`PSI >= ${driftReport.summary.thresholds.psi_significant}`}
              icon={TrendingUp}
              accent="violet"
            />
          </div>

          {/* PSI Ranking & Severity Distribution */}
          <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
            <section className="neon-panel rounded-2xl p-5">
              <h3 className="text-base font-semibold text-slate-100">
                Top Drifted Numerical Features (PSI Ranking)
              </h3>
              <div className="mt-4 h-72">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart
                    data={driftReport.numerical_drift.slice(0, 12)}
                    layout="vertical"
                    margin={{ left: 12, right: 16 }}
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
                    <Bar dataKey="psi" name="PSI" radius={[0, 6, 6, 0]}>
                      {driftReport.numerical_drift.slice(0, 12).map((item) => (
                        <Cell
                          key={item.feature}
                          fill={SEVERITY_COLORS[item.severity]}
                        />
                      ))}
                    </Bar>
                  </BarChart>
                </ResponsiveContainer>
              </div>
            </section>

            <section className="neon-panel rounded-2xl p-5">
              <h3 className="text-base font-semibold text-slate-100">
                Drift Severity Distribution (39 Numerical Features)
              </h3>
              <div className="mt-4 h-72">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart
                    data={(
                      [
                        'Stable',
                        'Moderate Drift',
                        'Significant Drift',
                      ] as DriftSeverity[]
                    ).map((sev) => ({
                      severity: sev,
                      count: driftReport.summary.severity_counts[sev],
                    }))}
                  >
                    <CartesianGrid strokeDasharray="3 3" stroke="#1e293b" />
                    <XAxis
                      dataKey="severity"
                      stroke="#94a3b8"
                      tick={{ fontSize: 11 }}
                    />
                    <YAxis stroke="#94a3b8" tick={{ fontSize: 11 }} />
                    <Tooltip contentStyle={TOOLTIP_STYLE} />
                    <Bar dataKey="count" name="Features" radius={[6, 6, 0, 0]}>
                      {(
                        [
                          'Stable',
                          'Moderate Drift',
                          'Significant Drift',
                        ] as DriftSeverity[]
                      ).map((sev) => (
                        <Cell key={sev} fill={SEVERITY_COLORS[sev]} />
                      ))}
                    </Bar>
                  </BarChart>
                </ResponsiveContainer>
              </div>
            </section>
          </div>

          {/* Feature Drift Heatmap */}
          <section className="neon-panel rounded-2xl p-5">
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-800/80 pb-3">
              <div>
                <h3 className="text-base font-semibold text-slate-100">
                  Feature Drift Heatmap (Click to Inspect Bins)
                </h3>
                <p className="text-xs text-slate-400">
                  Showing {filteredNumerical.length} of 39 numerical features
                </p>
              </div>

              <select
                aria-label="Filter drift heatmap by severity"
                value={severityFilter}
                onChange={(e) =>
                  setSeverityFilter(e.target.value as 'all' | DriftSeverity)
                }
                className="rounded-lg border border-slate-800 bg-slate-950 px-2.5 py-1 text-xs text-slate-200"
              >
                <option value="all">All Severities</option>
                <option value="Significant Drift">Significant Drift</option>
                <option value="Moderate Drift">Moderate Drift</option>
                <option value="Stable">Stable</option>
              </select>
            </div>

            <div className="mt-4 grid grid-cols-2 gap-2 sm:grid-cols-4 lg:grid-cols-6">
              {filteredNumerical.map((f) => (
                <button
                  key={f.feature}
                  type="button"
                  onClick={() => setSelectedFeature(f.feature)}
                  className={`rounded-xl border p-2.5 text-left transition-all ${
                    SEVERITY_CELL_BG[f.severity]
                  } ${
                    activeNumFeature?.feature === f.feature
                      ? 'ring-2 ring-cyan-300'
                      : ''
                  }`}
                >
                  <p className="truncate font-mono text-[11px] font-semibold">
                    {f.feature}
                  </p>
                  <p className="mt-1 font-mono text-xs">
                    PSI {f.psi.toFixed(3)}
                  </p>
                  <p className="text-[10px] opacity-80">
                    KS {f.ks_statistic.toFixed(3)}
                  </p>
                </button>
              ))}
            </div>
          </section>

          {/* Feature-Level Comparison: Numerical Bins + Categorical Frequencies */}
          <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
            {activeNumFeature && (
              <section className="neon-panel rounded-2xl p-5">
                <div className="flex items-center justify-between border-b border-slate-800/80 pb-3">
                  <div>
                    <h3 className="text-base font-semibold text-slate-100">
                      Training vs. Incoming: {activeNumFeature.feature}
                    </h3>
                    <p className="text-xs text-slate-400">
                      Train median {activeNumFeature.ref_median} vs Incoming{' '}
                      {activeNumFeature.cur_median} · KS p=
                      {activeNumFeature.ks_p_value}
                    </p>
                  </div>
                </div>
                <div className="mt-4 h-64">
                  <ResponsiveContainer width="100%" height="100%">
                    <BarChart data={activeNumFeature.bins}>
                      <CartesianGrid strokeDasharray="3 3" stroke="#1e293b" />
                      <XAxis
                        dataKey="bin"
                        stroke="#94a3b8"
                        tick={{ fontSize: 9 }}
                      />
                      <YAxis
                        stroke="#94a3b8"
                        tick={{ fontSize: 11 }}
                        unit="%"
                      />
                      <Tooltip contentStyle={TOOLTIP_STYLE} />
                      <Legend wrapperStyle={{ fontSize: '11px' }} />
                      <Bar
                        dataKey="train_pct"
                        name="Training %"
                        fill="#64748b"
                      />
                      <Bar
                        dataKey="incoming_pct"
                        name="Incoming %"
                        fill="#22d3ee"
                      />
                    </BarChart>
                  </ResponsiveContainer>
                </div>
              </section>
            )}

            {activeCatFeature && (
              <section className="neon-panel rounded-2xl p-5">
                <div className="flex items-center justify-between border-b border-slate-800/80 pb-3">
                  <div>
                    <h3 className="text-base font-semibold text-slate-100">
                      Categorical Drift: {activeCatFeature.feature} (PSI{' '}
                      {activeCatFeature.psi.toFixed(3)})
                    </h3>
                    <p className="text-xs text-slate-400">
                      Unseen categories in batch:{' '}
                      {activeCatFeature.unseen_count}
                    </p>
                  </div>

                  <select
                    aria-label="Select categorical feature"
                    value={selectedCat}
                    onChange={(e) =>
                      setSelectedCat(
                        e.target.value as 'proto' | 'service' | 'state',
                      )
                    }
                    className="rounded-lg border border-slate-800 bg-slate-950 px-2.5 py-1 text-xs text-slate-200"
                  >
                    <option value="proto">proto</option>
                    <option value="service">service</option>
                    <option value="state">state</option>
                  </select>
                </div>
                <div className="mt-4 h-64">
                  <ResponsiveContainer width="100%" height="100%">
                    <BarChart data={activeCatFeature.categories}>
                      <CartesianGrid strokeDasharray="3 3" stroke="#1e293b" />
                      <XAxis
                        dataKey="category"
                        stroke="#94a3b8"
                        tick={{ fontSize: 10 }}
                      />
                      <YAxis
                        stroke="#94a3b8"
                        tick={{ fontSize: 11 }}
                        unit="%"
                      />
                      <Tooltip contentStyle={TOOLTIP_STYLE} />
                      <Legend wrapperStyle={{ fontSize: '11px' }} />
                      <Bar
                        dataKey="train_pct"
                        name="Training %"
                        fill="#64748b"
                      />
                      <Bar
                        dataKey="incoming_pct"
                        name="Incoming %"
                        fill="#a78bfa"
                      />
                    </BarChart>
                  </ResponsiveContainer>
                </div>
              </section>
            )}
          </div>
        </>
      )}
    </div>
  )
}
