import {
  Activity,
  AlertTriangle,
  ArrowDownUp,
  ChevronLeft,
  ChevronRight,
  Download,
  Eye,
  FileSpreadsheet,
  FilterX,
  Loader2,
  Play,
  Search,
  ShieldAlert,
  ShieldCheck,
  Trash2,
  Upload,
} from 'lucide-react'
import { useMemo, useRef, useState, type ChangeEvent, type DragEvent } from 'react'
import { RecordInspectorModal } from '../components/traffic/RecordInspectorModal'
import { EmptyStatePanel } from '../components/ui/EmptyStatePanel'
import { MetricCard } from '../components/ui/MetricCard'
import { useBackend } from '../context/useBackend'
import { BATCH_CHUNK_SIZE } from '../context/TrafficAnalysisContext'
import { useTrafficAnalysis } from '../context/useTrafficAnalysis'
import type { PredictionLabel, RiskLevel } from '../types/api'
import type { ParsedTrafficRow } from '../types/traffic'
import { exportAnalyzedRowsToCsv } from '../utils/csvTraffic'

type SortKey =
  | 'rowNumber'
  | 'proto'
  | 'service'
  | 'state'
  | 'dur'
  | 'spkts'
  | 'sbytes'
  | 'rate'
  | 'prediction'
  | 'attack_probability'
  | 'risk_level'

type SortDirection = 'asc' | 'desc'

const RISK_ORDER: Record<RiskLevel, number> = {
  Low: 1,
  Medium: 2,
  High: 3,
  Critical: 4,
}

const RISK_BADGE_CLASSES: Record<RiskLevel, string> = {
  Low: 'border-emerald-400/30 bg-emerald-500/15 text-emerald-300',
  Medium: 'border-amber-400/30 bg-amber-500/15 text-amber-300',
  High: 'border-orange-400/30 bg-orange-500/15 text-orange-300',
  Critical: 'border-rose-400/40 bg-rose-500/15 text-rose-300',
}

export function TrafficExplorerPage() {
  const { connectionStatus } = useBackend()
  const {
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
    clearDataset: clearSharedDataset,
  } = useTrafficAnalysis()

  const fileInputRef = useRef<HTMLInputElement | null>(null)
  const [isDragging, setIsDragging] = useState<boolean>(false)

  // Table search, filter, sort, pagination, and modal state
  const [searchQuery, setSearchQuery] = useState<string>('')
  const [protoFilter, setProtoFilter] = useState<string>('all')
  const [serviceFilter, setServiceFilter] = useState<string>('all')
  const [stateFilter, setStateFilter] = useState<string>('all')
  const [predictionFilter, setPredictionFilter] = useState<'all' | PredictionLabel>('all')
  const [riskFilter, setRiskFilter] = useState<'all' | RiskLevel>('all')

  const [sortKey, setSortKey] = useState<SortKey>('rowNumber')
  const [sortDir, setSortDir] = useState<SortDirection>('asc')
  const [page, setPage] = useState<number>(1)
  const [pageSize, setPageSize] = useState<number>(25)
  const [selectedRow, setSelectedRow] = useState<ParsedTrafficRow | null>(null)

  const handleFile = async (file: File) => {
    const ok = await uploadCsvFile(file)
    if (ok) {
      setProtoFilter('all')
      setServiceFilter('all')
      setStateFilter('all')
      setPredictionFilter('all')
      setRiskFilter('all')
      setSearchQuery('')
      setPage(1)
      setSelectedRow(null)
    }
  }

  const onFileInputChange = (event: ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0]
    if (file) {
      void handleFile(file)
    }
    event.target.value = ''
  }

  const onDrop = (event: DragEvent<HTMLDivElement>) => {
    event.preventDefault()
    setIsDragging(false)
    const file = event.dataTransfer.files?.[0]
    if (file) {
      void handleFile(file)
    }
  }

  const clearDataset = () => {
    clearSharedDataset()
    setSelectedRow(null)
  }

  const handleAnalyzeTraffic = () => analyzeTraffic()

  // Dynamic filter dropdown options derived strictly from uploaded CSV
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

  const filteredAndSortedRows = useMemo(() => {
    const q = searchQuery.trim().toLowerCase()

    const filtered = rows.filter((row) => {
      if (protoFilter !== 'all' && String(row.features.proto) !== protoFilter) {
        return false
      }
      if (serviceFilter !== 'all' && String(row.features.service) !== serviceFilter) {
        return false
      }
      if (stateFilter !== 'all' && String(row.features.state) !== stateFilter) {
        return false
      }
      if (predictionFilter !== 'all') {
        if (row.predictionResult?.prediction !== predictionFilter) {
          return false
        }
      }
      if (riskFilter !== 'all') {
        if (row.predictionResult?.risk_level !== riskFilter) {
          return false
        }
      }

      if (q) {
        const haystack = [
          String(row.rowNumber),
          String(row.features.proto),
          String(row.features.service),
          String(row.features.state),
          row.reference.id ?? '',
          row.reference.attack_cat ?? '',
          row.predictionResult?.prediction ?? '',
          row.predictionResult?.risk_level ?? '',
        ]
          .join(' ')
          .toLowerCase()
        if (!haystack.includes(q)) return false
      }

      return true
    })

    const sorted = [...filtered].sort((a, b) => {
      const dir = sortDir === 'asc' ? 1 : -1

      const getVal = (item: ParsedTrafficRow): string | number => {
        switch (sortKey) {
          case 'rowNumber':
            return item.rowNumber
          case 'proto':
            return String(item.features.proto)
          case 'service':
            return String(item.features.service)
          case 'state':
            return String(item.features.state)
          case 'dur':
          case 'spkts':
          case 'sbytes':
          case 'rate':
            return Number(item.features[sortKey])
          case 'prediction':
            return item.predictionResult?.prediction ?? ''
          case 'attack_probability':
            return item.predictionResult?.attack_probability ?? -1
          case 'risk_level':
            return item.predictionResult
              ? RISK_ORDER[item.predictionResult.risk_level]
              : -1
        }
      }

      const va = getVal(a)
      const vb = getVal(b)
      if (typeof va === 'number' && typeof vb === 'number') {
        return (va - vb) * dir
      }
      return String(va).localeCompare(String(vb)) * dir
    })

    return sorted
  }, [
    rows,
    protoFilter,
    serviceFilter,
    stateFilter,
    predictionFilter,
    riskFilter,
    searchQuery,
    sortKey,
    sortDir,
  ])

  const totalPages = Math.max(1, Math.ceil(filteredAndSortedRows.length / pageSize))
  const currentPage = Math.min(page, totalPages)
  const paginatedRows = useMemo(() => {
    const start = (currentPage - 1) * pageSize
    return filteredAndSortedRows.slice(start, start + pageSize)
  }, [filteredAndSortedRows, currentPage, pageSize])

  const toggleSort = (key: SortKey) => {
    if (sortKey === key) {
      setSortDir((prev) => (prev === 'asc' ? 'desc' : 'asc'))
    } else {
      setSortKey(key)
      setSortDir('asc')
    }
    setPage(1)
  }

  const resetFilters = () => {
    setSearchQuery('')
    setProtoFilter('all')
    setServiceFilter('all')
    setStateFilter('all')
    setPredictionFilter('all')
    setRiskFilter('all')
    setPage(1)
  }

  const progressPct =
    progress.total > 0 ? Math.round((progress.done / progress.total) * 100) : 0

  return (
    <div className="space-y-6">
      {/* CSV Upload & Action Controls */}
      <section className="neon-panel rounded-2xl p-6">
        <div className="flex flex-col justify-between gap-4 lg:flex-row lg:items-center">
          <div>
            <h2 className="text-lg font-semibold text-slate-100">
              UNSW-NB15 CSV Traffic Explorer
            </h2>
            <p className="mt-1 text-xs text-slate-400">
              Upload a CSV with the 42 UNSW-NB15 input features. Optional{' '}
              <code className="text-cyan-300">id</code>,{' '}
              <code className="text-cyan-300">label</code>, and{' '}
              <code className="text-cyan-300">attack_cat</code> columns are kept
              for reference only and excluded from inference.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2.5">
            <button
              type="button"
              onClick={() => void handleAnalyzeTraffic()}
              disabled={
                rows.length === 0 ||
                isAnalyzing ||
                connectionStatus !== 'connected'
              }
              title={
                connectionStatus !== 'connected'
                  ? 'Backend must be connected to analyze traffic'
                  : 'Send uploaded traffic to POST /api/predict-batch'
              }
              className="inline-flex items-center gap-2 rounded-xl border border-cyan-400/40 bg-gradient-to-r from-cyan-500/20 to-sky-500/20 px-4 py-2 text-xs font-semibold text-cyan-100 shadow-[0_0_18px_-6px_rgba(34,211,238,0.5)] transition-all hover:border-cyan-300 hover:from-cyan-500/30 hover:to-sky-500/30 disabled:cursor-not-allowed disabled:opacity-45"
            >
              {isAnalyzing ? (
                <Loader2 className="h-4 w-4 animate-spin" />
              ) : (
                <Play className="h-4 w-4" />
              )}
              {isAnalyzing ? 'Analyzing Traffic...' : 'Analyze Traffic'}
            </button>

            <button
              type="button"
              onClick={() =>
                exportAnalyzedRowsToCsv(
                  rows,
                  fileName
                    ? `threatlens_${fileName}`
                    : 'threatlens_analyzed_traffic.csv',
                )
              }
              disabled={!hasAnyPredictions || isAnalyzing}
              className="inline-flex items-center gap-2 rounded-xl border border-violet-400/35 bg-violet-500/15 px-3.5 py-2 text-xs font-medium text-violet-200 transition-colors hover:bg-violet-500/25 disabled:cursor-not-allowed disabled:opacity-45"
            >
              <Download className="h-4 w-4" />
              Export CSV
            </button>

            {rows.length > 0 && (
              <button
                type="button"
                onClick={clearDataset}
                disabled={isAnalyzing}
                className="inline-flex items-center gap-1.5 rounded-xl border border-slate-700 bg-slate-900/80 px-3 py-2 text-xs font-medium text-slate-300 hover:border-rose-400/40 hover:text-rose-200 disabled:opacity-45"
              >
                <Trash2 className="h-3.5 w-3.5" />
                Clear
              </button>
            )}
          </div>
        </div>

        {/* Drag-and-Drop Upload Zone */}
        <div
          onDragOver={(e) => {
            e.preventDefault()
            setIsDragging(true)
          }}
          onDragLeave={() => setIsDragging(false)}
          onDrop={onDrop}
          onClick={() => fileInputRef.current?.click()}
          role="button"
          tabIndex={0}
          onKeyDown={(e) => {
            if (e.key === 'Enter' || e.key === ' ') {
              e.preventDefault()
              fileInputRef.current?.click()
            }
          }}
          className={[
            'bg-cyber-grid mt-5 flex cursor-pointer flex-col items-center justify-center rounded-2xl border border-dashed px-6 py-7 text-center transition-colors',
            isDragging
              ? 'border-cyan-300 bg-cyan-500/10'
              : 'border-cyan-500/25 bg-[#060a18]/70 hover:border-cyan-400/50',
          ].join(' ')}
        >
          <input
            ref={fileInputRef}
            type="file"
            accept=".csv,text/csv"
            onChange={onFileInputChange}
            className="hidden"
          />
          <div className="flex h-11 w-11 items-center justify-center rounded-xl border border-cyan-400/30 bg-cyan-500/10 text-cyan-300">
            <Upload className="h-5 w-5" />
          </div>
          <p className="mt-3 text-sm font-medium text-slate-200">
            {fileName
              ? `Loaded: ${fileName} (${rows.length.toLocaleString()} records)`
              : 'Drop a UNSW-NB15 CSV file here or click to browse'}
          </p>
          <p className="mt-1 text-xs text-slate-400">
            Client-side validation for all 39 numerical + 3 categorical features ·
            Processed in batches of {BATCH_CHUNK_SIZE}
          </p>
          {detectedRefCols.length > 0 && (
            <p className="mt-2 rounded-full border border-violet-400/25 bg-violet-500/10 px-3 py-0.5 text-[11px] text-violet-300">
              Reference columns preserved (excluded from model):{' '}
              {detectedRefCols.join(', ')}
            </p>
          )}
        </div>

        {/* Batch Progress Bar */}
        {isAnalyzing && progress.total > 0 && (
          <div className="mt-4 rounded-xl border border-cyan-500/25 bg-slate-950/70 p-3.5">
            <div className="flex items-center justify-between text-xs text-cyan-200">
              <span>
                Analyzing records via POST /api/predict-batch...
              </span>
              <span className="font-mono">
                {progress.done.toLocaleString()} / {progress.total.toLocaleString()} (
                {progressPct}%)
              </span>
            </div>
            <div className="mt-2 h-2 overflow-hidden rounded-full bg-slate-800">
              <div
                className="h-full rounded-full bg-gradient-to-r from-cyan-400 via-sky-400 to-violet-400 transition-all duration-200"
                style={{ width: `${progressPct}%` }}
              />
            </div>
          </div>
        )}

        {/* Validation / API Error Alerts */}
        {parseError && (
          <div className="mt-4 flex items-start gap-3 rounded-xl border border-rose-500/35 bg-rose-950/35 px-4 py-3 text-xs text-rose-200">
            <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-rose-300" />
            <div>
              <p className="font-semibold">CSV Validation Error</p>
              <p className="mt-0.5 text-rose-300/90">{parseError}</p>
            </div>
          </div>
        )}

        {analysisError && (
          <div className="mt-4 flex items-start gap-3 rounded-xl border border-rose-500/35 bg-rose-950/35 px-4 py-3 text-xs text-rose-200">
            <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-rose-300" />
            <div>
              <p className="font-semibold">Batch Prediction Error</p>
              <p className="mt-0.5 text-rose-300/90">{analysisError}</p>
            </div>
          </div>
        )}
      </section>

      {/* Genuine Batch Summary Cards (only shown after real API responses) */}
      {summary && (
        <section aria-label="Batch Analysis Summary" className="space-y-4">
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
            <MetricCard
              title="Analyzed Records"
              value={summary.totalAnalyzed.toLocaleString()}
              statusText={summary.modelName}
              icon={Activity}
              accent="cyan"
            />
            <MetricCard
              title="Normal Flows"
              value={summary.normalCount.toLocaleString()}
              statusText={`${((summary.normalCount / summary.totalAnalyzed) * 100).toFixed(2)}% of batch`}
              icon={ShieldCheck}
              accent="emerald"
            />
            <MetricCard
              title="Attack Flows"
              value={summary.attackCount.toLocaleString()}
              statusText={`${((summary.attackCount / summary.totalAnalyzed) * 100).toFixed(2)}% of batch`}
              icon={ShieldAlert}
              accent="violet"
            />
            <MetricCard
              title="High + Critical Risk"
              value={(
                summary.riskSummary.High + summary.riskSummary.Critical
              ).toLocaleString()}
              statusText={`Critical: ${summary.riskSummary.Critical.toLocaleString()} · High: ${summary.riskSummary.High.toLocaleString()}`}
              icon={AlertTriangle}
              accent="blue"
            />
          </div>

          <div className="neon-panel flex flex-wrap items-center justify-between gap-3 rounded-2xl px-5 py-3 text-xs">
            <span className="font-semibold tracking-wider text-slate-300 uppercase">
              Risk Distribution
            </span>
            <div className="flex flex-wrap items-center gap-2">
              {(['Low', 'Medium', 'High', 'Critical'] as RiskLevel[]).map(
                (level) => (
                  <span
                    key={level}
                    className={`rounded-full border px-3 py-1 font-medium ${RISK_BADGE_CLASSES[level]}`}
                  >
                    {level}: {summary.riskSummary[level].toLocaleString()}
                  </span>
                ),
              )}
            </div>
          </div>
        </section>
      )}

      {/* Traffic Table or Honest Empty State */}
      {rows.length === 0 ? (
        <EmptyStatePanel
          title="Imported Traffic Table"
          subtitle="Awaiting CSV upload"
          emptyTitle="No Traffic Records Loaded"
          emptyDescription="Upload a UNSW-NB15 CSV file above to inspect flows, filter by protocol/service/state, and run batch intrusion detection."
          icon={FileSpreadsheet}
          heightClass="min-h-[240px]"
          badgeText="Empty"
        />
      ) : (
        <section className="neon-panel rounded-2xl p-5">
          {/* Search & Filters */}
          <div className="flex flex-col gap-3 border-b border-slate-800/80 pb-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <h3 className="text-base font-semibold text-slate-100">
                  Traffic Records
                </h3>
                <p className="text-xs text-slate-400">
                  Showing {filteredAndSortedRows.length.toLocaleString()} of{' '}
                  {rows.length.toLocaleString()} imported records · Click any row
                  to inspect all 42 features
                </p>
              </div>

              <button
                type="button"
                onClick={resetFilters}
                className="inline-flex items-center gap-1.5 rounded-lg border border-slate-700 bg-slate-900/80 px-2.5 py-1.5 text-xs text-slate-300 hover:border-cyan-400/40 hover:text-cyan-200"
              >
                <FilterX className="h-3.5 w-3.5" />
                Reset Filters
              </button>
            </div>

            <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2 lg:grid-cols-6">
              <div className="relative lg:col-span-2">
                <Search className="pointer-events-none absolute top-1/2 left-3 h-3.5 w-3.5 -translate-y-1/2 text-slate-500" />
                <input
                  type="search"
                  value={searchQuery}
                  onChange={(e) => {
                    setSearchQuery(e.target.value)
                    setPage(1)
                  }}
                  placeholder="Search proto, service, state, ID..."
                  className="w-full rounded-xl border border-slate-800 bg-slate-950/70 py-1.5 pr-3 pl-8 text-xs text-slate-200 placeholder:text-slate-500 focus:border-cyan-400/60 focus:outline-none"
                />
              </div>

              <select
                aria-label="Filter by protocol"
                value={protoFilter}
                onChange={(e) => {
                  setProtoFilter(e.target.value)
                  setPage(1)
                }}
                className="rounded-xl border border-slate-800 bg-slate-950/70 px-3 py-1.5 text-xs text-slate-200 focus:border-cyan-400/60 focus:outline-none"
              >
                <option value="all">All Protocols ({protoOptions.length})</option>
                {protoOptions.map((opt) => (
                  <option key={opt} value={opt}>
                    proto: {opt}
                  </option>
                ))}
              </select>

              <select
                aria-label="Filter by service"
                value={serviceFilter}
                onChange={(e) => {
                  setServiceFilter(e.target.value)
                  setPage(1)
                }}
                className="rounded-xl border border-slate-800 bg-slate-950/70 px-3 py-1.5 text-xs text-slate-200 focus:border-cyan-400/60 focus:outline-none"
              >
                <option value="all">All Services ({serviceOptions.length})</option>
                {serviceOptions.map((opt) => (
                  <option key={opt} value={opt}>
                    service: {opt}
                  </option>
                ))}
              </select>

              <select
                aria-label="Filter by state"
                value={stateFilter}
                onChange={(e) => {
                  setStateFilter(e.target.value)
                  setPage(1)
                }}
                className="rounded-xl border border-slate-800 bg-slate-950/70 px-3 py-1.5 text-xs text-slate-200 focus:border-cyan-400/60 focus:outline-none"
              >
                <option value="all">All States ({stateOptions.length})</option>
                {stateOptions.map((opt) => (
                  <option key={opt} value={opt}>
                    state: {opt}
                  </option>
                ))}
              </select>

              <div className="grid grid-cols-2 gap-2">
                <select
                  aria-label="Filter by prediction"
                  disabled={!hasAnyPredictions}
                  value={predictionFilter}
                  onChange={(e) => {
                    setPredictionFilter(
                      e.target.value as 'all' | PredictionLabel,
                    )
                    setPage(1)
                  }}
                  className="rounded-xl border border-slate-800 bg-slate-950/70 px-2 py-1.5 text-xs text-slate-200 focus:border-cyan-400/60 focus:outline-none disabled:opacity-45"
                >
                  <option value="all">Verdict: All</option>
                  <option value="Normal">Normal</option>
                  <option value="Attack">Attack</option>
                </select>

                <select
                  aria-label="Filter by risk level"
                  disabled={!hasAnyPredictions}
                  value={riskFilter}
                  onChange={(e) => {
                    setRiskFilter(e.target.value as 'all' | RiskLevel)
                    setPage(1)
                  }}
                  className="rounded-xl border border-slate-800 bg-slate-950/70 px-2 py-1.5 text-xs text-slate-200 focus:border-cyan-400/60 focus:outline-none disabled:opacity-45"
                >
                  <option value="all">Risk: All</option>
                  <option value="Low">Low</option>
                  <option value="Medium">Medium</option>
                  <option value="High">High</option>
                  <option value="Critical">Critical</option>
                </select>
              </div>
            </div>
          </div>

          {/* Responsive Table */}
          <div className="mt-4 overflow-x-auto">
            <table className="w-full min-w-[920px] text-left text-xs">
              <thead>
                <tr className="border-b border-slate-800 text-[11px] font-semibold tracking-wider text-slate-400 uppercase">
                  {(
                    [
                      ['rowNumber', '#'],
                      ['proto', 'Proto'],
                      ['service', 'Service'],
                      ['state', 'State'],
                      ['dur', 'Dur'],
                      ['spkts', 'Spkts'],
                      ['sbytes', 'Sbytes'],
                      ['rate', 'Rate'],
                      ['prediction', 'Prediction'],
                      ['attack_probability', 'Probability'],
                      ['risk_level', 'Risk'],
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
                  <th className="px-3 py-2.5 text-right">Inspect</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-800/60">
                {paginatedRows.map((row) => {
                  const pred = row.predictionResult
                  return (
                    <tr
                      key={row.rowNumber}
                      onClick={() => setSelectedRow(row)}
                      className="cursor-pointer transition-colors hover:bg-cyan-500/5"
                    >
                      <td className="px-3 py-2.5 font-mono text-slate-400">
                        {row.rowNumber}
                      </td>
                      <td className="px-3 py-2.5 font-mono font-medium text-cyan-200">
                        {String(row.features.proto)}
                      </td>
                      <td className="px-3 py-2.5 font-mono text-slate-200">
                        {String(row.features.service)}
                      </td>
                      <td className="px-3 py-2.5 font-mono text-slate-300">
                        {String(row.features.state)}
                      </td>
                      <td className="px-3 py-2.5 font-mono text-slate-300">
                        {Number(row.features.dur).toFixed(4)}
                      </td>
                      <td className="px-3 py-2.5 font-mono text-slate-300">
                        {row.features.spkts}
                      </td>
                      <td className="px-3 py-2.5 font-mono text-slate-300">
                        {Number(row.features.sbytes).toLocaleString()}
                      </td>
                      <td className="px-3 py-2.5 font-mono text-slate-300">
                        {Number(row.features.rate).toFixed(1)}
                      </td>
                      <td className="px-3 py-2.5">
                        {pred ? (
                          <span
                            className={`inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-[11px] font-semibold ${
                              pred.prediction === 'Attack'
                                ? 'border-rose-400/35 bg-rose-500/15 text-rose-300'
                                : 'border-emerald-400/35 bg-emerald-500/15 text-emerald-300'
                            }`}
                          >
                            {pred.prediction}
                          </span>
                        ) : (
                          <span className="text-slate-500">Pending</span>
                        )}
                      </td>
                      <td className="px-3 py-2.5 font-mono text-slate-200">
                        {pred
                          ? `${(pred.attack_probability * 100).toFixed(2)}%`
                          : '—'}
                      </td>
                      <td className="px-3 py-2.5">
                        {pred ? (
                          <span
                            className={`rounded-full border px-2 py-0.5 text-[11px] font-medium ${RISK_BADGE_CLASSES[pred.risk_level]}`}
                          >
                            {pred.risk_level}
                          </span>
                        ) : (
                          <span className="text-slate-500">—</span>
                        )}
                      </td>
                      <td className="px-3 py-2.5 text-right">
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation()
                            setSelectedRow(row)
                          }}
                          aria-label={`Inspect record ${row.rowNumber}`}
                          className="inline-flex items-center gap-1 rounded-lg border border-slate-700 bg-slate-900 px-2 py-1 text-[11px] text-slate-300 hover:border-cyan-400/40 hover:text-cyan-200"
                        >
                          <Eye className="h-3 w-3" />
                          View
                        </button>
                      </td>
                    </tr>
                  )
                })}
              </tbody>
            </table>
          </div>

          {/* Pagination */}
          <div className="mt-4 flex flex-wrap items-center justify-between gap-3 border-t border-slate-800/80 pt-4 text-xs text-slate-400">
            <div className="flex items-center gap-2">
              <span>Rows per page:</span>
              <select
                aria-label="Rows per page"
                value={pageSize}
                onChange={(e) => {
                  setPageSize(Number(e.target.value))
                  setPage(1)
                }}
                className="rounded-lg border border-slate-800 bg-slate-950 px-2 py-1 text-xs text-slate-200 focus:outline-none"
              >
                <option value={25}>25</option>
                <option value={50}>50</option>
                <option value={100}>100</option>
              </select>
            </div>

            <div className="flex items-center gap-3">
              <span>
                Page {currentPage} of {totalPages}
              </span>
              <div className="flex items-center gap-1">
                <button
                  type="button"
                  disabled={currentPage <= 1}
                  onClick={() => setPage((p) => Math.max(1, p - 1))}
                  aria-label="Previous page"
                  className="rounded-lg border border-slate-800 bg-slate-900 p-1.5 text-slate-300 hover:border-cyan-400/40 disabled:opacity-40"
                >
                  <ChevronLeft className="h-4 w-4" />
                </button>
                <button
                  type="button"
                  disabled={currentPage >= totalPages}
                  onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
                  aria-label="Next page"
                  className="rounded-lg border border-slate-800 bg-slate-900 p-1.5 text-slate-300 hover:border-cyan-400/40 disabled:opacity-40"
                >
                  <ChevronRight className="h-4 w-4" />
                </button>
              </div>
            </div>
          </div>
        </section>
      )}

      <RecordInspectorModal
        row={selectedRow}
        onClose={() => setSelectedRow(null)}
      />
    </div>
  )
}
