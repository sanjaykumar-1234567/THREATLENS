import {
  AlertTriangle,
  GitBranch,
  Info,
  Loader2,
  Play,
  Upload,
} from 'lucide-react'
import { useMemo, useRef, useState, type ChangeEvent } from 'react'
import {
  Bar,
  BarChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts'
import { EmptyStatePanel } from '../components/ui/EmptyStatePanel'
import { MetricCard } from '../components/ui/MetricCard'
import { useBackend } from '../context/useBackend'
import { useTrafficAnalysis } from '../context/useTrafficAnalysis'
import { correlatePatterns } from '../services/api'

const TOOLTIP_STYLE = {
  backgroundColor: '#070b1a',
  borderColor: 'rgba(34, 211, 238, 0.35)',
  borderRadius: '12px',
  color: '#e2e8f0',
  fontSize: '12px',
}

export function PatternCorrelationPage() {
  const { connectionStatus } = useBackend()
  const {
    fileName,
    rows,
    parseError,
    uploadCsvFile,
    patternReport,
    setPatternReport,
  } = useTrafficAnalysis()
  const fileInputRef = useRef<HTMLInputElement | null>(null)

  const [suspiciousOnly, setSuspiciousOnly] = useState<boolean>(true)
  const [maxClusters, setMaxClusters] = useState<number>(6)
  const [isRunning, setIsRunning] = useState<boolean>(false)
  const [error, setError] = useState<string | null>(null)
  const [selectedClusterId, setSelectedClusterId] = useState<number>(1)

  const handleRun = async () => {
    if (rows.length === 0 || isRunning) return
    setIsRunning(true)
    setError(null)
    try {
      const payload = rows.slice(0, 1500)
      const res = await correlatePatterns({
        records: payload.map((r) => r.features),
        reference_labels: payload.map((r) => r.reference.label ?? null),
        suspicious_only: suspiciousOnly,
        max_clusters: maxClusters,
      })
      setPatternReport(res)
      if (res.clusters.length > 0) {
        setSelectedClusterId(res.clusters[0].cluster_id)
      }
    } catch (err) {
      setError(
        err instanceof Error ? err.message : 'Pattern correlation failed.',
      )
    } finally {
      setIsRunning(false)
    }
  }

  const onFileChange = (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0]
    if (file) void uploadCsvFile(file)
    e.target.value = ''
  }

  const activeCluster = useMemo(() => {
    if (!patternReport || patternReport.clusters.length === 0) return null
    return (
      patternReport.clusters.find((c) => c.cluster_id === selectedClusterId) ??
      patternReport.clusters[0]
    )
  }, [patternReport, selectedClusterId])

  // Compute SVG node coordinates on a circle for the Attack Relationship Graph
  const graphNodes = useMemo(() => {
    if (!patternReport) return []
    const count = patternReport.clusters.length
    const cx = 210
    const cy = 140
    const radius = count <= 2 ? 75 : 95
    return patternReport.clusters.map((c, idx) => {
      const angle = (2 * Math.PI * idx) / Math.max(count, 1) - Math.PI / 2
      return {
        ...c,
        x: cx + radius * Math.cos(angle),
        y: cy + radius * Math.sin(angle),
      }
    })
  }, [patternReport])

  return (
    <div className="space-y-6">
      <section className="neon-panel rounded-2xl p-6">
        <div className="flex flex-col justify-between gap-4 lg:flex-row lg:items-center">
          <div>
            <div className="inline-flex items-center gap-2 rounded-full border border-violet-400/30 bg-violet-500/10 px-3 py-1 text-[11px] font-semibold tracking-wider text-violet-300 uppercase">
              <GitBranch className="h-3.5 w-3.5" />
              Behavioral Pattern Correlation
            </div>
            <h2 className="mt-2.5 text-lg font-semibold text-slate-100">
              NumPy K-Means++ Suspicious Flow Clustering
            </h2>
            <p className="mt-1 text-xs text-slate-400">
              Groups flows by protocol, service, state, and log-scaled traffic
              characteristics (up to 1,500 rows per run). Reflects behavioral
              similarity only—no IP addresses or attacker identities exist in
              UNSW-NB15.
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
              className="inline-flex items-center gap-2 rounded-xl border border-violet-400/35 bg-violet-500/15 px-3.5 py-2 text-xs font-medium text-violet-200 hover:bg-violet-500/25"
            >
              <Upload className="h-4 w-4" />
              {fileName ? 'Upload New CSV' : 'Upload CSV'}
            </button>

            <button
              type="button"
              disabled={
                rows.length === 0 ||
                isRunning ||
                connectionStatus !== 'connected'
              }
              onClick={() => void handleRun()}
              className="inline-flex items-center gap-2 rounded-xl border border-cyan-400/40 bg-gradient-to-r from-cyan-500/20 to-sky-500/20 px-4 py-2 text-xs font-semibold text-cyan-100 hover:border-cyan-300 disabled:opacity-45"
            >
              {isRunning ? (
                <Loader2 className="h-4 w-4 animate-spin" />
              ) : (
                <Play className="h-4 w-4" />
              )}
              {isRunning ? 'Clustering...' : 'Correlate Patterns'}
            </button>
          </div>
        </div>

        <div className="mt-4 flex flex-wrap items-center gap-4 text-xs text-slate-300">
          <label className="inline-flex items-center gap-2">
            <input
              type="checkbox"
              checked={suspiciousOnly}
              onChange={(e) => setSuspiciousOnly(e.target.checked)}
              className="accent-cyan-400"
            />
            <span>Cluster suspicious flows only (Attack or Anomalous)</span>
          </label>

          <label className="inline-flex items-center gap-2">
            <span>Max Clusters:</span>
            <select
              value={maxClusters}
              onChange={(e) => setMaxClusters(Number(e.target.value))}
              className="rounded-lg border border-slate-800 bg-slate-950 px-2 py-1 text-xs"
            >
              {[2, 3, 4, 5, 6, 8].map((k) => (
                <option key={k} value={k}>
                  {k}
                </option>
              ))}
            </select>
          </label>
        </div>

        {(parseError || error) && (
          <div className="mt-4 flex items-start gap-2 rounded-xl border border-rose-500/35 bg-rose-950/35 px-4 py-3 text-xs text-rose-200">
            <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
            <span>{parseError || error}</span>
          </div>
        )}
      </section>

      {!patternReport ? (
        <EmptyStatePanel
          title="Pattern Correlation Workspace"
          subtitle="Awaiting behavioral clustering"
          emptyTitle={
            rows.length > 0
              ? `Ready to Cluster ${Math.min(rows.length, 1500).toLocaleString()} Records`
              : 'No CSV Dataset Loaded'
          }
          emptyDescription="Upload a UNSW-NB15 CSV and click Correlate Patterns to group recurring suspicious traffic behaviors."
          icon={GitBranch}
          badgeText={rows.length > 0 ? 'Ready' : 'Awaiting CSV'}
        />
      ) : (
        <>
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
            <MetricCard
              title="Total Evaluated"
              value={patternReport.total_records.toLocaleString()}
              statusText={
                patternReport.suspicious_only
                  ? 'Suspicious filter active'
                  : 'All flows included'
              }
              icon={GitBranch}
              accent="cyan"
            />
            <MetricCard
              title="Clustered Records"
              value={patternReport.clustered_records.toLocaleString()}
              statusText={`${patternReport.cluster_count} behavioral cluster(s)`}
              icon={GitBranch}
              accent="violet"
            />
            <MetricCard
              title="Top Cluster Priority"
              value={
                patternReport.clusters[0]
                  ? `${patternReport.clusters[0].priority_score.toFixed(1)}`
                  : '—'
              }
              statusText={patternReport.clusters[0]?.label ?? 'None'}
              icon={AlertTriangle}
              accent="blue"
            />
          </div>

          {patternReport.clusters.length === 0 ? (
            <div className="neon-panel rounded-2xl p-8 text-center text-xs text-slate-400">
              {patternReport.note ?? 'No clusters formed for this batch.'}
            </div>
          ) : (
            <>
              {/* Relationship Graph + Cluster Distribution */}
              <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
                <section className="neon-panel rounded-2xl p-5">
                  <h3 className="text-base font-semibold text-slate-100">
                    Behavioral Cluster Relationship Graph
                  </h3>
                  <p className="mt-0.5 text-xs text-slate-400">
                    Click a cluster node to inspect its dominant protocol,
                    service, state, and member records
                  </p>
                  <div className="bg-cyber-grid mt-4 flex justify-center rounded-xl border border-slate-800 bg-[#060a18]/75 p-2">
                    <svg viewBox="0 0 420 280" className="h-64 w-full max-w-md">
                      {patternReport.links.map((lnk) => {
                        const src = graphNodes.find(
                          (n) => n.cluster_id === lnk.source_cluster,
                        )
                        const dst = graphNodes.find(
                          (n) => n.cluster_id === lnk.target_cluster,
                        )
                        if (!src || !dst) return null
                        return (
                          <line
                            key={`${lnk.source_cluster}-${lnk.target_cluster}`}
                            x1={src.x}
                            y1={src.y}
                            x2={dst.x}
                            y2={dst.y}
                            stroke="rgba(56, 189, 248, 0.35)"
                            strokeWidth={1 + lnk.similarity * 2.5}
                          />
                        )
                      })}

                      {graphNodes.map((node) => {
                        const isSel = node.cluster_id === activeCluster?.cluster_id
                        const r = Math.min(28, Math.max(14, 12 + Math.sqrt(node.record_count)))
                        return (
                          <g
                            key={node.cluster_id}
                            onClick={() => setSelectedClusterId(node.cluster_id)}
                            className="cursor-pointer"
                          >
                            <circle
                              cx={node.x}
                              cy={node.y}
                              r={r}
                              fill={
                                node.priority_score >= 70
                                  ? 'rgba(244, 63, 94, 0.3)'
                                  : 'rgba(34, 211, 238, 0.25)'
                              }
                              stroke={isSel ? '#22d3ee' : '#a78bfa'}
                              strokeWidth={isSel ? 3 : 1.5}
                            />
                            <text
                              x={node.x}
                              y={node.y + 4}
                              textAnchor="middle"
                              fill="#f8fafc"
                              fontSize="11"
                              fontWeight="bold"
                            >
                              C{node.cluster_id} ({node.record_count})
                            </text>
                          </g>
                        )
                      })}
                    </svg>
                  </div>
                </section>

                <section className="neon-panel rounded-2xl p-5">
                  <h3 className="text-base font-semibold text-slate-100">
                    Cluster Size &amp; Priority Ranking
                  </h3>
                  <div className="mt-4 h-64">
                    <ResponsiveContainer width="100%" height="100%">
                      <BarChart data={patternReport.clusters}>
                        <CartesianGrid strokeDasharray="3 3" stroke="#1e293b" />
                        <XAxis
                          dataKey="label"
                          stroke="#94a3b8"
                          tick={{ fontSize: 10 }}
                        />
                        <YAxis stroke="#94a3b8" tick={{ fontSize: 11 }} />
                        <Tooltip contentStyle={TOOLTIP_STYLE} />
                        <Bar
                          dataKey="record_count"
                          name="Records"
                          fill="#22d3ee"
                          radius={[6, 6, 0, 0]}
                        />
                      </BarChart>
                    </ResponsiveContainer>
                  </div>
                </section>
              </div>

              {/* Cluster Drill-Down */}
              {activeCluster && (
                <section className="neon-panel rounded-2xl p-5 space-y-4">
                  <div className="flex flex-wrap items-start justify-between gap-3 border-b border-slate-800/80 pb-3">
                    <div>
                      <h3 className="text-base font-semibold text-cyan-200">
                        Cluster #{activeCluster.cluster_id}: {activeCluster.label}
                      </h3>
                      <p className="mt-1 text-xs text-slate-300">
                        {activeCluster.grouping_reason}
                      </p>
                    </div>
                    <span className="rounded-full border border-violet-400/35 bg-violet-500/15 px-3 py-1 font-mono text-xs text-violet-200">
                      Priority: {activeCluster.priority_score.toFixed(1)} / 100
                    </span>
                  </div>

                  <div className="grid grid-cols-2 gap-3 text-xs sm:grid-cols-4">
                    <div className="rounded-xl border border-slate-800 bg-slate-950/65 p-3">
                      <p className="text-slate-400">Avg XGB Prob.</p>
                      <p className="mt-1 font-mono font-semibold text-cyan-200">
                        {(activeCluster.avg_attack_probability * 100).toFixed(2)}%
                      </p>
                    </div>
                    <div className="rounded-xl border border-slate-800 bg-slate-950/65 p-3">
                      <p className="text-slate-400">Avg Anomaly Score</p>
                      <p className="mt-1 font-mono font-semibold text-violet-200">
                        {activeCluster.avg_anomaly_score.toFixed(4)}
                      </p>
                    </div>
                    <div className="rounded-xl border border-slate-800 bg-slate-950/65 p-3">
                      <p className="text-slate-400">Median sttl / sbytes</p>
                      <p className="mt-1 font-mono text-slate-200">
                        {activeCluster.centroid_medians.sttl} /{' '}
                        {activeCluster.centroid_medians.sbytes.toLocaleString()}
                      </p>
                    </div>
                    <div className="rounded-xl border border-slate-800 bg-slate-950/65 p-3">
                      <p className="text-slate-400">Ref. Attack Ratio</p>
                      <p className="mt-1 font-mono text-slate-200">
                        {activeCluster.ground_truth_attack_ratio !== null
                          ? `${(activeCluster.ground_truth_attack_ratio * 100).toFixed(1)}%`
                          : 'No label column'}
                      </p>
                    </div>
                  </div>
                </section>
              )}

              <div className="flex items-start gap-2 rounded-xl border border-slate-800 bg-slate-950/60 px-4 py-3 text-[11px] text-slate-400">
                <Info className="mt-0.5 h-3.5 w-3.5 shrink-0 text-cyan-300" />
                <span>{patternReport.disclaimer}</span>
              </div>
            </>
          )}
        </>
      )}
    </div>
  )
}
