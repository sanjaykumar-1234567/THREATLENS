import {
  Activity,
  AlertOctagon,
  AlertTriangle,
  ArrowDownUp,
  ChevronLeft,
  ChevronRight,
  Eye,
  FilterX,
  Info,
  Loader2,
  Play,
  Radar,
  Search,
  ShieldCheck,
  SlidersHorizontal,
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
import {
  AnomalyInspectorModal,
  type AnalyzedAnomalyRow,
} from '../components/anomaly/AnomalyInspectorModal'
import { EmptyStatePanel } from '../components/ui/EmptyStatePanel'
import { MetricCard } from '../components/ui/MetricCard'
import { BATCH_CHUNK_SIZE } from '../context/TrafficAnalysisContext'
import { useBackend } from '../context/useBackend'
import { useTrafficAnalysis } from '../context/useTrafficAnalysis'
import { analyzeAnomalies, fetchAnomalyInfo } from '../services/api'
import type {
  AnomalyClassification,
  AnomalyInfoResponse,
  AnomalyRecordResult,
  AnomalySeverity,
} from '../types/api'

const TOOLTIP_STYLE = {
  backgroundColor: '#070b1a',
  borderColor: 'rgba(34, 211, 238, 0.35)',
  borderRadius: '12px',
  color: '#e2e8f0',
  fontSize: '12px',
}

const SEVERITY_COLORS: Record<AnomalySeverity, string> = {
  Low: '#34d399',
  Moderate: '#fbbf24',
  High: '#fb923c',
  Critical: '#f43f5e',
}

const SEVERITY_BADGE_CLASSES: Record<AnomalySeverity, string> = {
  Low: 'border-emerald-400/30 bg-emerald-500/15 text-emerald-300',
  Moderate: 'border-amber-400/30 bg-amber-500/15 text-amber-300',
  High: 'border-orange-400/30 bg-orange-500/15 text-orange-300',
  Critical: 'border-rose-400/40 bg-rose-500/15 text-rose-300',
}

const SEVERITY_ORDER: Record<AnomalySeverity, number> = {
  Low: 1,
  Moderate: 2,
  High: 3,
  Critical: 4,
}

type SortKey = 'rowNumber' | 'anomaly_score' | 'severity' | 'proto'
type SortDir = 'asc' | 'desc'

export function AnomalyDetectionPage() {
  const { connectionStatus } = useBackend()
  const {
    fileName,
    rows,
    parseError,
    uploadCsvFile,
    anomalyResultsByRow: resultsByRow,
    anomalyThresholdUsed: activeThreshold,
    setAnomalyScanResults,
  } = useTrafficAnalysis()
  const fileInputRef = useRef<HTMLInputElement | null>(null)

  const [anomalyInfo, setAnomalyInfo] = useState<AnomalyInfoResponse | null>(
    null,
  )
  const [threshold, setThreshold] = useState<number>(activeThreshold)

  const [isScanning, setIsScanning] = useState<boolean>(false)
  const [scanError, setScanError] = useState<string | null>(null)
  const [progress, setProgress] = useState<{ done: number; total: number }>({
    done: 0,
    total: 0,
  })

  // Interactive filters, search, sort, pagination
  const [searchQuery, setSearchQuery] = useState<string>('')
  const [severityFilter, setSeverityFilter] = useState<'all' | AnomalySeverity>(
    'all',
  )
  const [classificationFilter, setClassificationFilter] = useState<
    'all' | AnomalyClassification
  >('all')
  const [protoFilter, setProtoFilter] = useState<string>('all')
  const [sortKey, setSortKey] = useState<SortKey>('anomaly_score')
  const [sortDir, setSortDir] = useState<SortDir>('desc')
  const [page, setPage] = useState<number>(1)
  const [selectedItem, setSelectedItem] = useState<AnalyzedAnomalyRow | null>(
    null,
  )

  useEffect(() => {
    if (connectionStatus !== 'connected') return
    let cancelled = false

    async function loadInfo() {
      try {
        const info = await fetchAnomalyInfo()
        if (!cancelled) {
          setAnomalyInfo(info)
        }
      } catch {
        // Non-fatal; handled gracefully by UI
      }
    }

    void loadInfo()
    return () => {
      cancelled = true
    }
  }, [connectionStatus])

  const runAnomalyScan = useCallback(
    async (targetThreshold: number) => {
      if (rows.length === 0 || isScanning) return

      setIsScanning(true)
      setScanError(null)
      setProgress({ done: 0, total: rows.length })

      const collected: Record<number, AnomalyRecordResult> = {}

      try {
        for (let start = 0; start < rows.length; start += BATCH_CHUNK_SIZE) {
          const end = Math.min(start + BATCH_CHUNK_SIZE, rows.length)
          const chunkPayload = rows.slice(start, end).map((r) => r.features)
          const res = await analyzeAnomalies(chunkPayload, targetThreshold)

          res.results.forEach((item, offset) => {
            const row = rows[start + offset]
            collected[row.rowNumber] = item
          })

          setProgress({ done: end, total: rows.length })
        }

        setAnomalyScanResults(collected, targetThreshold)
        setPage(1)
      } catch (err) {
        setScanError(
          err instanceof Error ? err.message : 'Anomaly analysis failed.',
        )
      } finally {
        setIsScanning(false)
      }
    },
    [rows, isScanning, setAnomalyScanResults],
  )

  const onFileChange = (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0]
    if (file) {
      void uploadCsvFile(file).then((ok) => {
        if (ok) {
          setScanError(null)
          setProtoFilter('all')
          setSeverityFilter('all')
          setClassificationFilter('all')
          setSearchQuery('')
          setPage(1)
        }
      })
    }
    e.target.value = ''
  }

  const analyzedItems: AnalyzedAnomalyRow[] = useMemo(() => {
    const items: AnalyzedAnomalyRow[] = []
    for (const row of rows) {
      const anomaly = resultsByRow[row.rowNumber]
      if (anomaly) {
        items.push({ row, anomaly })
      }
    }
    return items
  }, [rows, resultsByRow])

  const hasResults = analyzedItems.length > 0

  // Summary KPIs
  const summaryStats = useMemo(() => {
    if (!hasResults) return null
    const total = analyzedItems.length
    let anomalous = 0
    const severityCounts: Record<AnomalySeverity, number> = {
      Low: 0,
      Moderate: 0,
      High: 0,
      Critical: 0,
    }
    const featureContribMap = new Map<string, number>()

    for (const { anomaly } of analyzedItems) {
      if (anomaly.classification === 'Anomalous') anomalous += 1
      severityCounts[anomaly.severity] += 1

      if (anomaly.classification === 'Anomalous') {
        for (const c of anomaly.top_contributors) {
          featureContribMap.set(
            c.feature,
            (featureContribMap.get(c.feature) ?? 0) + c.robust_z,
          )
        }
      }
    }

    if (anomalous === 0) {
      for (const { anomaly } of analyzedItems) {
        for (const c of anomaly.top_contributors) {
          featureContribMap.set(
            c.feature,
            (featureContribMap.get(c.feature) ?? 0) + c.robust_z,
          )
        }
      }
    }

    const normal = total - anomalous
    const anomalyPct = total > 0 ? (anomalous / total) * 100 : 0

    const topFeatures = Array.from(featureContribMap.entries())
      .map(([feature, cumulativeZ]) => ({
        feature,
        cumulativeZ: Number(cumulativeZ.toFixed(2)),
      }))
      .sort((a, b) => b.cumulativeZ - a.cumulativeZ)
      .slice(0, 10)

    return {
      total,
      normal,
      anomalous,
      anomalyPct,
      severityCounts,
      topFeatures,
    }
  }, [analyzedItems, hasResults])

  // Score histogram (10 bins: 0.0-0.1 ... 0.9-1.0)
  const scoreHistogram = useMemo(() => {
    if (!hasResults) return []
    const bins = Array.from({ length: 10 }, (_, idx) => ({
      range: `${(idx * 0.1).toFixed(1)}–${((idx + 1) * 0.1).toFixed(1)}`,
      count: 0,
    }))
    for (const { anomaly } of analyzedItems) {
      const idx = Math.min(9, Math.floor(anomaly.anomaly_score * 10))
      bins[idx].count += 1
    }
    return bins
  }, [analyzedItems, hasResults])

  // Protocol-wise anomaly distribution (top 10 protocols)
  const protocolAnomalyDist = useMemo(() => {
    if (!hasResults) return []
    const map = new Map<
      string,
      { proto: string; normal: number; anomalous: number; total: number }
    >()
    for (const { row, anomaly } of analyzedItems) {
      const proto = String(row.features.proto)
      const entry = map.get(proto) ?? {
        proto,
        normal: 0,
        anomalous: 0,
        total: 0,
      }
      entry.total += 1
      if (anomaly.classification === 'Anomalous') entry.anomalous += 1
      else entry.normal += 1
      map.set(proto, entry)
    }
    return Array.from(map.values())
      .sort((a, b) => b.total - a.total)
      .slice(0, 10)
  }, [analyzedItems, hasResults])

  const protoOptions = useMemo(
    () =>
      Array.from(new Set(rows.map((r) => String(r.features.proto)))).sort(),
    [rows],
  )

  const filteredAndSorted = useMemo(() => {
    const q = searchQuery.trim().toLowerCase()

    const filtered = analyzedItems.filter(({ row, anomaly }) => {
      if (severityFilter !== 'all' && anomaly.severity !== severityFilter) {
        return false
      }
      if (
        classificationFilter !== 'all' &&
        anomaly.classification !== classificationFilter
      ) {
        return false
      }
      if (protoFilter !== 'all' && String(row.features.proto) !== protoFilter) {
        return false
      }
      if (q) {
        const hay = [
          String(row.rowNumber),
          String(row.features.proto),
          String(row.features.service),
          String(row.features.state),
          anomaly.classification,
          anomaly.severity,
          ...anomaly.top_contributors.map((c) => c.feature),
        ]
          .join(' ')
          .toLowerCase()
        if (!hay.includes(q)) return false
      }
      return true
    })

    return [...filtered].sort((a, b) => {
      const dir = sortDir === 'asc' ? 1 : -1
      switch (sortKey) {
        case 'rowNumber':
          return (a.row.rowNumber - b.row.rowNumber) * dir
        case 'anomaly_score':
          return (a.anomaly.anomaly_score - b.anomaly.anomaly_score) * dir
        case 'severity':
          return (
            (SEVERITY_ORDER[a.anomaly.severity] -
              SEVERITY_ORDER[b.anomaly.severity]) *
            dir
          )
        case 'proto':
          return (
            String(a.row.features.proto).localeCompare(
              String(b.row.features.proto),
            ) * dir
          )
      }
    })
  }, [
    analyzedItems,
    severityFilter,
    classificationFilter,
    protoFilter,
    searchQuery,
    sortKey,
    sortDir,
  ])

  const pageSize = 25
  const totalPages = Math.max(1, Math.ceil(filteredAndSorted.length / pageSize))
  const currentPage = Math.min(page, totalPages)
  const paginated = useMemo(() => {
    const start = (currentPage - 1) * pageSize
    return filteredAndSorted.slice(start, start + pageSize)
  }, [filteredAndSorted, currentPage])

  const toggleSort = (key: SortKey) => {
    if (sortKey === key) {
      setSortDir((prev) => (prev === 'asc' ? 'desc' : 'asc'))
    } else {
      setSortKey(key)
      setSortDir(key === 'anomaly_score' ? 'desc' : 'asc')
    }
    setPage(1)
  }

  const progressPct =
    progress.total > 0 ? Math.round((progress.done / progress.total) * 100) : 0

  return (
    <div className="space-y-6">
      {/* Header, Upload, and Sensitivity Controls */}
      <section className="neon-panel rounded-2xl p-6">
        <div className="flex flex-col justify-between gap-4 lg:flex-row lg:items-center">
          <div>
            <div className="inline-flex items-center gap-2 rounded-full border border-violet-400/30 bg-violet-500/10 px-3 py-1 text-[11px] font-semibold tracking-wider text-violet-300 uppercase">
              <Radar className="h-3.5 w-3.5" />
              Unsupervised Statistical Anomaly Engine
            </div>
            <h2 className="mt-2.5 text-lg font-semibold text-slate-100">
              {anomalyInfo?.engine_name ??
                'Robust Log-MAD Statistical Anomaly Detector'}
            </h2>
            <p className="mt-1 text-xs text-slate-400">
              Detects statistical outliers against the unlabeled UNSW-NB15
              training baseline using{' '}
              <code className="text-cyan-300">POST /api/anomaly/analyze</code>.
              Completely independent of the supervised XGBoost classifier and
              never uses ground-truth labels.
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
              disabled={isScanning}
              className="inline-flex items-center gap-2 rounded-xl border border-violet-400/35 bg-violet-500/15 px-3.5 py-2 text-xs font-medium text-violet-200 hover:bg-violet-500/25 disabled:opacity-45"
            >
              <Upload className="h-4 w-4" />
              {fileName ? 'Upload New CSV' : 'Upload CSV'}
            </button>

            <button
              type="button"
              onClick={() => void runAnomalyScan(threshold)}
              disabled={
                rows.length === 0 ||
                isScanning ||
                connectionStatus !== 'connected'
              }
              className="inline-flex items-center gap-2 rounded-xl border border-cyan-400/40 bg-gradient-to-r from-cyan-500/20 to-sky-500/20 px-4 py-2 text-xs font-semibold text-cyan-100 shadow-[0_0_18px_-6px_rgba(34,211,238,0.5)] hover:border-cyan-300 disabled:cursor-not-allowed disabled:opacity-45"
            >
              {isScanning ? (
                <Loader2 className="h-4 w-4 animate-spin" />
              ) : (
                <Play className="h-4 w-4" />
              )}
              {isScanning
                ? 'Scoring...'
                : hasResults
                  ? 'Re-run Anomaly Scan'
                  : 'Run Anomaly Scan'}
            </button>
          </div>
        </div>

        {/* Sensitivity / Cutoff Control */}
        <div className="mt-5 rounded-xl border border-slate-800/90 bg-slate-950/65 p-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-2 text-xs font-medium text-slate-200">
              <SlidersHorizontal className="h-4 w-4 text-cyan-300" />
              <span>
                Anomaly Cutoff Threshold:{' '}
                <strong className="font-mono text-cyan-300">
                  {threshold.toFixed(2)}
                </strong>
              </span>
              {hasResults && activeThreshold !== threshold && (
                <span className="rounded-full border border-amber-400/35 bg-amber-500/10 px-2 py-0.5 text-[10px] text-amber-200">
                  Click Re-run to apply
                </span>
              )}
            </div>

            <div className="flex flex-wrap items-center gap-1.5 text-[11px]">
              {[
                { label: 'High Sensitivity (0.35)', val: 0.35 },
                { label: 'Balanced (0.55)', val: 0.55 },
                { label: 'Strict (0.75)', val: 0.75 },
              ].map((preset) => (
                <button
                  key={preset.val}
                  type="button"
                  disabled={isScanning}
                  onClick={() => {
                    setThreshold(preset.val)
                    if (rows.length > 0 && connectionStatus === 'connected') {
                      void runAnomalyScan(preset.val)
                    }
                  }}
                  className={`rounded-lg border px-2.5 py-1 transition-colors ${
                    Math.abs(threshold - preset.val) < 0.01
                      ? 'border-cyan-400/50 bg-cyan-500/20 text-cyan-200'
                      : 'border-slate-700 bg-slate-900 text-slate-300 hover:border-slate-500'
                  }`}
                >
                  {preset.label}
                </button>
              ))}
            </div>
          </div>

          <input
            aria-label="Anomaly sensitivity threshold"
            type="range"
            min={0.15}
            max={0.9}
            step={0.05}
            value={threshold}
            onChange={(e) => setThreshold(Number(e.target.value))}
            className="mt-3 w-full accent-cyan-400"
          />
          <div className="flex justify-between text-[10px] text-slate-500">
            <span>0.15 (More Sensitive · Flags Subtle Deviations)</span>
            <span>0.55 (Balanced Default)</span>
            <span>0.90 (Strict · Extreme Outliers Only)</span>
          </div>
        </div>

        {fileName && (
          <p className="mt-3 text-xs text-slate-400">
            Active dataset:{' '}
            <strong className="text-cyan-200">{fileName}</strong> (
            {rows.length.toLocaleString()} records ready)
          </p>
        )}

        {isScanning && progress.total > 0 && (
          <div className="mt-4 rounded-xl border border-cyan-500/25 bg-slate-950/70 p-3">
            <div className="flex items-center justify-between text-xs text-cyan-200">
              <span>Scoring via POST /api/anomaly/analyze...</span>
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

        {(parseError || scanError) && (
          <div className="mt-4 flex items-start gap-2.5 rounded-xl border border-rose-500/35 bg-rose-950/35 px-4 py-3 text-xs text-rose-200">
            <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-rose-300" />
            <span>{parseError || scanError}</span>
          </div>
        )}
      </section>

      {/* KPI Summary Cards */}
      <section
        aria-label="Anomaly Summary Metrics"
        className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4"
      >
        <MetricCard
          title="Records Analyzed"
          value={summaryStats ? summaryStats.total.toLocaleString() : '—'}
          statusText={
            summaryStats
              ? `Cutoff threshold: ${activeThreshold.toFixed(2)}`
              : 'Run Anomaly Scan'
          }
          icon={Activity}
          accent="cyan"
        />
        <MetricCard
          title="Normal Records"
          value={summaryStats ? summaryStats.normal.toLocaleString() : '—'}
          statusText={
            summaryStats
              ? `${(100 - summaryStats.anomalyPct).toFixed(2)}% within baseline`
              : 'Awaiting scan'
          }
          icon={ShieldCheck}
          accent="emerald"
        />
        <MetricCard
          title="Anomalous Records"
          value={summaryStats ? summaryStats.anomalous.toLocaleString() : '—'}
          statusText={
            summaryStats
              ? `Critical: ${summaryStats.severityCounts.Critical.toLocaleString()} · High: ${summaryStats.severityCounts.High.toLocaleString()}`
              : 'Awaiting scan'
          }
          icon={AlertOctagon}
          accent="violet"
        />
        <MetricCard
          title="Anomaly Percentage"
          value={summaryStats ? `${summaryStats.anomalyPct.toFixed(2)}%` : '—'}
          statusText={
            anomalyInfo
              ? `${anomalyInfo.numerical_feature_count} numerical features scored`
              : 'Unsupervised Log-MAD'
          }
          icon={Radar}
          accent="blue"
        />
      </section>

      {/* Main Content */}
      {!hasResults ? (
        <EmptyStatePanel
          title="Anomaly Detection Workspace"
          subtitle="Awaiting statistical scan"
          emptyTitle={
            rows.length > 0
              ? 'Ready to Run Unsupervised Anomaly Scan'
              : 'No Traffic Dataset Loaded'
          }
          emptyDescription={
            rows.length > 0
              ? `Click "Run Anomaly Scan" above to score all ${rows.length.toLocaleString()} records against the UNSW-NB15 training median/MAD baseline.`
              : 'Upload a UNSW-NB15 CSV file above (or reuse the dataset from Traffic Explorer) and click "Run Anomaly Scan".'
          }
          icon={Radar}
          heightClass="min-h-[240px]"
          badgeText={rows.length > 0 ? 'Ready' : 'Awaiting CSV'}
        />
      ) : (
        <>
          {/* Charts Row 1: Severity Distribution + Anomaly Score Distribution */}
          <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
            <section className="neon-panel rounded-2xl p-5">
              <div className="border-b border-slate-800/80 pb-3">
                <h3 className="text-base font-semibold text-slate-100">
                  Severity Distribution
                </h3>
                <p className="mt-0.5 text-xs text-slate-400">
                  Records grouped by anomaly severity relative to cutoff{' '}
                  {activeThreshold.toFixed(2)}
                </p>
              </div>
              <div className="mt-4 h-64">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart
                    data={(
                      ['Low', 'Moderate', 'High', 'Critical'] as AnomalySeverity[]
                    ).map((lvl) => ({
                      severity: lvl,
                      count: summaryStats!.severityCounts[lvl],
                    }))}
                  >
                    <CartesianGrid strokeDasharray="3 3" stroke="#1e293b" />
                    <XAxis
                      dataKey="severity"
                      stroke="#94a3b8"
                      tick={{ fontSize: 12 }}
                    />
                    <YAxis stroke="#94a3b8" tick={{ fontSize: 12 }} />
                    <Tooltip contentStyle={TOOLTIP_STYLE} />
                    <Bar dataKey="count" name="Records" radius={[6, 6, 0, 0]}>
                      {(
                        ['Low', 'Moderate', 'High', 'Critical'] as AnomalySeverity[]
                      ).map((lvl) => (
                        <Cell key={lvl} fill={SEVERITY_COLORS[lvl]} />
                      ))}
                    </Bar>
                  </BarChart>
                </ResponsiveContainer>
              </div>
            </section>

            <section className="neon-panel rounded-2xl p-5">
              <div className="border-b border-slate-800/80 pb-3">
                <h3 className="text-base font-semibold text-slate-100">
                  Anomaly Score Distribution
                </h3>
                <p className="mt-0.5 text-xs text-slate-400">
                  Histogram of statistical anomaly scores across [0.0, 1.0]
                </p>
              </div>
              <div className="mt-4 h-64">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart data={scoreHistogram}>
                    <CartesianGrid strokeDasharray="3 3" stroke="#1e293b" />
                    <XAxis
                      dataKey="range"
                      stroke="#94a3b8"
                      tick={{ fontSize: 10 }}
                    />
                    <YAxis stroke="#94a3b8" tick={{ fontSize: 11 }} />
                    <Tooltip contentStyle={TOOLTIP_STYLE} />
                    <Bar
                      dataKey="count"
                      name="Records"
                      fill="#22d3ee"
                      radius={[6, 6, 0, 0]}
                    />
                  </BarChart>
                </ResponsiveContainer>
              </div>
            </section>
          </div>

          {/* Charts Row 2: Feature Contribution Analysis + Protocol-wise Anomaly Distribution */}
          <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
            <section className="neon-panel rounded-2xl p-5">
              <div className="border-b border-slate-800/80 pb-3">
                <h3 className="text-base font-semibold text-slate-100">
                  Feature Contribution Analysis
                </h3>
                <p className="mt-0.5 text-xs text-slate-400">
                  Top features driving statistical deviations (cumulative
                  robust z-score)
                </p>
              </div>
              <div className="mt-4 h-72">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart
                    data={summaryStats!.topFeatures}
                    layout="vertical"
                    margin={{ left: 10, right: 16 }}
                  >
                    <CartesianGrid strokeDasharray="3 3" stroke="#1e293b" />
                    <XAxis
                      type="number"
                      stroke="#94a3b8"
                      tick={{ fontSize: 11 }}
                    />
                    <YAxis
                      type="category"
                      dataKey="feature"
                      width={110}
                      stroke="#94a3b8"
                      tick={{ fontSize: 11 }}
                    />
                    <Tooltip contentStyle={TOOLTIP_STYLE} />
                    <Bar
                      dataKey="cumulativeZ"
                      name="Cumulative Robust Z"
                      fill="#a78bfa"
                      radius={[0, 6, 6, 0]}
                    />
                  </BarChart>
                </ResponsiveContainer>
              </div>
            </section>

            <section className="neon-panel rounded-2xl p-5">
              <div className="border-b border-slate-800/80 pb-3">
                <h3 className="text-base font-semibold text-slate-100">
                  Protocol-wise Anomaly Distribution
                </h3>
                <p className="mt-0.5 text-xs text-slate-400">
                  Normal vs. Anomalous breakdown across top protocols
                </p>
              </div>
              <div className="mt-4 h-72">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart data={protocolAnomalyDist}>
                    <CartesianGrid strokeDasharray="3 3" stroke="#1e293b" />
                    <XAxis
                      dataKey="proto"
                      stroke="#94a3b8"
                      tick={{ fontSize: 11 }}
                    />
                    <YAxis stroke="#94a3b8" tick={{ fontSize: 11 }} />
                    <Tooltip contentStyle={TOOLTIP_STYLE} />
                    <Legend wrapperStyle={{ fontSize: '11px' }} />
                    <Bar
                      dataKey="normal"
                      stackId="p"
                      name="Normal"
                      fill="#34d399"
                    />
                    <Bar
                      dataKey="anomalous"
                      stackId="p"
                      name="Anomalous"
                      fill="#f43f5e"
                    />
                  </BarChart>
                </ResponsiveContainer>
              </div>
            </section>
          </div>

          {/* Top Anomalous & Scored Records Table */}
          <section className="neon-panel rounded-2xl p-5">
            <div className="flex flex-col gap-3 border-b border-slate-800/80 pb-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <h3 className="text-base font-semibold text-slate-100">
                    Analyzed Records &amp; Anomaly Explanations
                  </h3>
                  <p className="text-xs text-slate-400">
                    Showing {filteredAndSorted.length.toLocaleString()} of{' '}
                    {analyzedItems.length.toLocaleString()} scored records ·
                    Click any row to inspect feature deviations
                  </p>
                </div>

                <button
                  type="button"
                  onClick={() => {
                    setSearchQuery('')
                    setSeverityFilter('all')
                    setClassificationFilter('all')
                    setProtoFilter('all')
                    setPage(1)
                  }}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-slate-700 bg-slate-900 px-2.5 py-1.5 text-xs text-slate-300 hover:border-cyan-400/40"
                >
                  <FilterX className="h-3.5 w-3.5" />
                  Reset Filters
                </button>
              </div>

              <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2 lg:grid-cols-4">
                <div className="relative">
                  <Search className="pointer-events-none absolute top-1/2 left-3 h-3.5 w-3.5 -translate-y-1/2 text-slate-500" />
                  <input
                    type="search"
                    value={searchQuery}
                    onChange={(e) => {
                      setSearchQuery(e.target.value)
                      setPage(1)
                    }}
                    placeholder="Search proto, service, feature..."
                    className="w-full rounded-xl border border-slate-800 bg-slate-950/75 py-1.5 pr-3 pl-8 text-xs text-slate-200 placeholder:text-slate-500 focus:border-cyan-400/60 focus:outline-none"
                  />
                </div>

                <select
                  aria-label="Filter by classification"
                  value={classificationFilter}
                  onChange={(e) => {
                    setClassificationFilter(
                      e.target.value as 'all' | AnomalyClassification,
                    )
                    setPage(1)
                  }}
                  className="rounded-xl border border-slate-800 bg-slate-950/75 px-3 py-1.5 text-xs text-slate-200 focus:outline-none"
                >
                  <option value="all">Classification: All</option>
                  <option value="Anomalous">Anomalous</option>
                  <option value="Normal">Normal</option>
                </select>

                <select
                  aria-label="Filter by severity"
                  value={severityFilter}
                  onChange={(e) => {
                    setSeverityFilter(
                      e.target.value as 'all' | AnomalySeverity,
                    )
                    setPage(1)
                  }}
                  className="rounded-xl border border-slate-800 bg-slate-950/75 px-3 py-1.5 text-xs text-slate-200 focus:outline-none"
                >
                  <option value="all">Severity: All</option>
                  <option value="Critical">Critical</option>
                  <option value="High">High</option>
                  <option value="Moderate">Moderate</option>
                  <option value="Low">Low</option>
                </select>

                <select
                  aria-label="Filter by protocol"
                  value={protoFilter}
                  onChange={(e) => {
                    setProtoFilter(e.target.value)
                    setPage(1)
                  }}
                  className="rounded-xl border border-slate-800 bg-slate-950/75 px-3 py-1.5 text-xs text-slate-200 focus:outline-none"
                >
                  <option value="all">All Protocols ({protoOptions.length})</option>
                  {protoOptions.map((opt) => (
                    <option key={opt} value={opt}>
                      proto: {opt}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            <div className="mt-4 overflow-x-auto">
              <table className="w-full min-w-[820px] text-left text-xs">
                <thead>
                  <tr className="border-b border-slate-800 text-[11px] font-semibold tracking-wider text-slate-400 uppercase">
                    {(
                      [
                        ['rowNumber', '#'],
                        ['proto', 'Proto / Service'],
                        ['anomaly_score', 'Score'],
                        ['severity', 'Severity'],
                      ] as [SortKey, string][]
                    ).map(([key, label]) => (
                      <th key={key} className="px-3 py-2.5">
                        <button
                          type="button"
                          onClick={() => toggleSort(key)}
                          className="inline-flex items-center gap-1 hover:text-cyan-300"
                        >
                          <span>{label}</span>
                          <ArrowDownUp className="h-3 w-3 opacity-60" />
                        </button>
                      </th>
                    ))}
                    <th className="px-3 py-2.5">Classification</th>
                    <th className="px-3 py-2.5">Top Contributing Features</th>
                    <th className="px-3 py-2.5 text-right">Inspect</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-800/60">
                  {paginated.map(({ row, anomaly }) => (
                    <tr
                      key={row.rowNumber}
                      onClick={() => setSelectedItem({ row, anomaly })}
                      className="cursor-pointer transition-colors hover:bg-cyan-500/5"
                    >
                      <td className="px-3 py-2.5 font-mono text-slate-400">
                        {row.rowNumber}
                      </td>
                      <td className="px-3 py-2.5 font-mono text-slate-200">
                        <span className="text-cyan-200">
                          {String(row.features.proto)}
                        </span>{' '}
                        / {String(row.features.service)} /{' '}
                        <span className="text-slate-400">
                          {String(row.features.state)}
                        </span>
                      </td>
                      <td className="px-3 py-2.5 font-mono font-semibold text-cyan-200">
                        {anomaly.anomaly_score.toFixed(4)}
                      </td>
                      <td className="px-3 py-2.5">
                        <span
                          className={`rounded-full border px-2 py-0.5 text-[11px] font-medium ${SEVERITY_BADGE_CLASSES[anomaly.severity]}`}
                        >
                          {anomaly.severity}
                        </span>
                      </td>
                      <td className="px-3 py-2.5">
                        <span
                          className={`font-semibold ${
                            anomaly.classification === 'Anomalous'
                              ? 'text-rose-300'
                              : 'text-emerald-300'
                          }`}
                        >
                          {anomaly.classification}
                        </span>
                      </td>
                      <td className="px-3 py-2.5 font-mono text-[11px] text-slate-300">
                        {anomaly.top_contributors
                          .slice(0, 3)
                          .map((c) => `${c.feature} (${c.robust_z.toFixed(1)}σ)`)
                          .join(', ')}
                      </td>
                      <td className="px-3 py-2.5 text-right">
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation()
                            setSelectedItem({ row, anomaly })
                          }}
                          className="inline-flex items-center gap-1 rounded-lg border border-slate-700 bg-slate-900 px-2 py-1 text-[11px] text-slate-300 hover:border-cyan-400/40"
                        >
                          <Eye className="h-3 w-3" />
                          Inspect
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            <div className="mt-4 flex items-center justify-between border-t border-slate-800/80 pt-4 text-xs text-slate-400">
              <span>
                Page {currentPage} of {totalPages}
              </span>
              <div className="flex items-center gap-1">
                <button
                  type="button"
                  disabled={currentPage <= 1}
                  onClick={() => setPage((p) => Math.max(1, p - 1))}
                  className="rounded-lg border border-slate-800 bg-slate-900 p-1.5 text-slate-300 disabled:opacity-40"
                >
                  <ChevronLeft className="h-4 w-4" />
                </button>
                <button
                  type="button"
                  disabled={currentPage >= totalPages}
                  onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
                  className="rounded-lg border border-slate-800 bg-slate-900 p-1.5 text-slate-300 disabled:opacity-40"
                >
                  <ChevronRight className="h-4 w-4" />
                </button>
              </div>
            </div>
          </section>
        </>
      )}

      {/* Methodology & Limitations */}
      {anomalyInfo && (
        <section className="rounded-2xl border border-slate-800 bg-slate-950/60 p-5 text-xs text-slate-300">
          <div className="flex items-start gap-3">
            <Info className="mt-0.5 h-4 w-4 shrink-0 text-cyan-300" />
            <div className="space-y-2">
              <p className="font-semibold text-slate-100">
                Methodology &amp; Known Limitations
              </p>
              <p className="text-slate-400">
                <strong>Formula:</strong>{' '}
                <code className="text-cyan-300">{anomalyInfo.scoring_formula}</code>{' '}
                (fitted on {anomalyInfo.baseline_samples.toLocaleString()}{' '}
                unlabeled training rows).
              </p>
              <ul className="list-disc space-y-1 pl-4 text-slate-400">
                {anomalyInfo.limitations.map((lim) => (
                  <li key={lim}>{lim}</li>
                ))}
              </ul>
            </div>
          </div>
        </section>
      )}

      <AnomalyInspectorModal
        item={selectedItem}
        threshold={activeThreshold}
        onClose={() => setSelectedItem(null)}
      />
    </div>
  )
}
