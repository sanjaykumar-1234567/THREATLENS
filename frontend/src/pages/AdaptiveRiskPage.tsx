import {
  Activity,
  AlertTriangle,
  Gauge,
  Info,
  Loader2,
  Play,
  SlidersHorizontal,
  Upload,
} from 'lucide-react'
import { useMemo, useRef, useState, type ChangeEvent } from 'react'
import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts'
import { EmptyStatePanel } from '../components/ui/EmptyStatePanel'
import { MetricCard } from '../components/ui/MetricCard'
import { useBackend } from '../context/useBackend'
import { useTrafficAnalysis } from '../context/useTrafficAnalysis'
import { scoreAdaptiveRisk } from '../services/api'
import type { RiskLevel, RiskScoredRecord } from '../types/api'

const TOOLTIP_STYLE = {
  backgroundColor: '#070b1a',
  borderColor: 'rgba(34, 211, 238, 0.35)',
  borderRadius: '12px',
  color: '#e2e8f0',
  fontSize: '12px',
}

const TIER_COLORS: Record<RiskLevel, string> = {
  Low: '#34d399',
  Medium: '#fbbf24',
  High: '#fb923c',
  Critical: '#f43f5e',
}

const TIER_BADGES: Record<RiskLevel, string> = {
  Low: 'border-emerald-400/30 bg-emerald-500/15 text-emerald-300',
  Medium: 'border-amber-400/30 bg-amber-500/15 text-amber-300',
  High: 'border-orange-400/30 bg-orange-500/15 text-orange-300',
  Critical: 'border-rose-400/40 bg-rose-500/15 text-rose-300',
}

export function AdaptiveRiskPage() {
  const { connectionStatus } = useBackend()
  const {
    fileName,
    rows,
    parseError,
    uploadCsvFile,
    riskReport,
    setRiskReport,
    simulationHistory,
  } = useTrafficAnalysis()
  const fileInputRef = useRef<HTMLInputElement | null>(null)

  const [weightXgb, setWeightXgb] = useState<number>(0.55)
  const [weightAnom, setWeightAnom] = useState<number>(0.3)
  const [weightTraffic, setWeightTraffic] = useState<number>(0.15)
  const [isScoring, setIsScoring] = useState<boolean>(false)
  const [error, setError] = useState<string | null>(null)
  const [selectedRecord, setSelectedRecord] =
    useState<RiskScoredRecord | null>(null)

  const totalW = weightXgb + weightAnom + weightTraffic
  const normPct = (w: number) =>
    totalW > 0 ? `${((w / totalW) * 100).toFixed(1)}%` : '0%'

  const handleRunRiskScoring = async () => {
    if (rows.length === 0 || isScoring) return
    setIsScoring(true)
    setError(null)
    try {
      const payload = rows.slice(0, 1500).map((r) => r.features)
      const res = await scoreAdaptiveRisk({
        records: payload,
        weight_xgb: weightXgb,
        weight_anomaly: weightAnom,
        weight_traffic: weightTraffic,
      })
      setRiskReport(res)
      const sorted = [...res.results].sort(
        (a, b) => b.composite_risk_score - a.composite_risk_score,
      )
      setSelectedRecord(sorted[0] ?? null)
    } catch (err) {
      setError(
        err instanceof Error ? err.message : 'Adaptive risk scoring failed.',
      )
    } finally {
      setIsScoring(false)
    }
  }

  const onFileChange = (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0]
    if (file) void uploadCsvFile(file)
    e.target.value = ''
  }

  const rankedResults = useMemo(() => {
    if (!riskReport) return []
    return [...riskReport.results].sort(
      (a, b) => b.composite_risk_score - a.composite_risk_score,
    )
  }, [riskReport])

  const simSessionRiskTrend = useMemo(
    () =>
      [...simulationHistory].reverse().map((s, idx) => ({
        run: `#${idx + 1}`,
        xgbPct: Number((s.xgbResult.attack_probability * 100).toFixed(1)),
        anomPct: Number((s.anomalyResult.anomaly_score * 100).toFixed(1)),
      })),
    [simulationHistory],
  )

  return (
    <div className="space-y-6">
      <section className="neon-panel rounded-2xl p-6">
        <div className="flex flex-col justify-between gap-4 lg:flex-row lg:items-center">
          <div>
            <div className="inline-flex items-center gap-2 rounded-full border border-cyan-400/30 bg-cyan-500/10 px-3 py-1 text-[11px] font-semibold tracking-wider text-cyan-300 uppercase">
              <Gauge className="h-3.5 w-3.5" />
              Adaptive Composite Risk Engine
            </div>
            <h2 className="mt-2.5 text-lg font-semibold text-slate-100">
              Configurable 0–100 Triage Risk Prioritization
            </h2>
            <p className="mt-1 text-xs text-slate-400">
              Combines XGBoost probability, statistical anomaly score, and
              behavioral flow indicators into a normalized 0–100 triage score
              (up to 1,500 rows per run). This is a prioritization index, not a
              calibrated probability.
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
                isScoring ||
                connectionStatus !== 'connected'
              }
              onClick={() => void handleRunRiskScoring()}
              className="inline-flex items-center gap-2 rounded-xl border border-cyan-400/40 bg-gradient-to-r from-cyan-500/20 to-sky-500/20 px-4 py-2 text-xs font-semibold text-cyan-100 hover:border-cyan-300 disabled:opacity-45"
            >
              {isScoring ? (
                <Loader2 className="h-4 w-4 animate-spin" />
              ) : (
                <Play className="h-4 w-4" />
              )}
              {isScoring ? 'Scoring...' : 'Compute Risk Scores'}
            </button>
          </div>
        </div>

        {/* Interactive Weight Controls */}
        <div className="mt-5 grid grid-cols-1 gap-4 rounded-xl border border-slate-800 bg-slate-950/65 p-4 sm:grid-cols-3">
          <div>
            <div className="flex justify-between text-xs text-slate-300">
              <span className="inline-flex items-center gap-1">
                <SlidersHorizontal className="h-3.5 w-3.5 text-cyan-300" />
                XGBoost Weight
              </span>
              <span className="font-mono text-cyan-200">
                {normPct(weightXgb)}
              </span>
            </div>
            <input
              type="range"
              min={0}
              max={1}
              step={0.05}
              value={weightXgb}
              onChange={(e) => setWeightXgb(Number(e.target.value))}
              className="mt-2 w-full accent-cyan-400"
            />
          </div>

          <div>
            <div className="flex justify-between text-xs text-slate-300">
              <span className="inline-flex items-center gap-1">
                <SlidersHorizontal className="h-3.5 w-3.5 text-violet-300" />
                Anomaly Weight
              </span>
              <span className="font-mono text-violet-200">
                {normPct(weightAnom)}
              </span>
            </div>
            <input
              type="range"
              min={0}
              max={1}
              step={0.05}
              value={weightAnom}
              onChange={(e) => setWeightAnom(Number(e.target.value))}
              className="mt-2 w-full accent-violet-400"
            />
          </div>

          <div>
            <div className="flex justify-between text-xs text-slate-300">
              <span className="inline-flex items-center gap-1">
                <SlidersHorizontal className="h-3.5 w-3.5 text-amber-300" />
                Traffic Indicator Weight
              </span>
              <span className="font-mono text-amber-200">
                {normPct(weightTraffic)}
              </span>
            </div>
            <input
              type="range"
              min={0}
              max={1}
              step={0.05}
              value={weightTraffic}
              onChange={(e) => setWeightTraffic(Number(e.target.value))}
              className="mt-2 w-full accent-amber-400"
            />
          </div>
        </div>

        {(parseError || error) && (
          <div className="mt-4 flex items-start gap-2 rounded-xl border border-rose-500/35 bg-rose-950/35 px-4 py-3 text-xs text-rose-200">
            <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
            <span>{parseError || error}</span>
          </div>
        )}
      </section>

      {!riskReport ? (
        <EmptyStatePanel
          title="Adaptive Risk Workspace"
          subtitle="Awaiting composite risk scoring"
          emptyTitle={
            rows.length > 0
              ? `Ready to Score ${Math.min(rows.length, 1500).toLocaleString()} Records`
              : 'No CSV Dataset Loaded'
          }
          emptyDescription="Upload a UNSW-NB15 CSV and click Compute Risk Scores to rank traffic by composite risk."
          icon={Gauge}
          badgeText={rows.length > 0 ? 'Ready' : 'Awaiting CSV'}
        />
      ) : (
        <>
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
            <MetricCard
              title="Mean Risk Score"
              value={`${riskReport.summary.mean_risk_score.toFixed(1)} / 100`}
              statusText={`${riskReport.summary.total_records.toLocaleString()} records`}
              icon={Activity}
              accent="cyan"
            />
            <MetricCard
              title="Critical Tier"
              value={riskReport.summary.tier_counts.Critical.toLocaleString()}
              statusText="Composite >= 85"
              icon={AlertTriangle}
              accent="violet"
            />
            <MetricCard
              title="High Tier"
              value={riskReport.summary.tier_counts.High.toLocaleString()}
              statusText="Composite 60 – 84.9"
              icon={Gauge}
              accent="blue"
            />
            <MetricCard
              title="Low + Medium"
              value={(
                riskReport.summary.tier_counts.Low +
                riskReport.summary.tier_counts.Medium
              ).toLocaleString()}
              statusText="Composite < 60"
              icon={Activity}
              accent="emerald"
            />
          </div>

          <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
            {/* Risk Tier Distribution */}
            <section className="neon-panel rounded-2xl p-5">
              <h3 className="text-base font-semibold text-slate-100">
                Composite Risk Tier Distribution
              </h3>
              <div className="mt-4 h-64">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart
                    data={(['Low', 'Medium', 'High', 'Critical'] as RiskLevel[]).map(
                      (tier) => ({
                        tier,
                        count: riskReport.summary.tier_counts[tier],
                      }),
                    )}
                  >
                    <CartesianGrid strokeDasharray="3 3" stroke="#1e293b" />
                    <XAxis dataKey="tier" stroke="#94a3b8" tick={{ fontSize: 12 }} />
                    <YAxis stroke="#94a3b8" tick={{ fontSize: 12 }} />
                    <Tooltip contentStyle={TOOLTIP_STYLE} />
                    <Bar dataKey="count" name="Records" radius={[6, 6, 0, 0]}>
                      {(['Low', 'Medium', 'High', 'Critical'] as RiskLevel[]).map(
                        (tier) => (
                          <Cell key={tier} fill={TIER_COLORS[tier]} />
                        ),
                      )}
                    </Bar>
                  </BarChart>
                </ResponsiveContainer>
              </div>
            </section>

            {/* Selected Record Gauge & Component Breakdown */}
            {selectedRecord && (
              <section className="neon-panel rounded-2xl p-5 space-y-4">
                <div className="flex items-center justify-between border-b border-slate-800/80 pb-3">
                  <div>
                    <h3 className="text-base font-semibold text-slate-100">
                      Record #{selectedRecord.record_index + 1} Risk Breakdown
                    </h3>
                    <p className="text-xs text-slate-400">
                      Raw XGB: {(selectedRecord.raw_xgb_probability * 100).toFixed(2)}% ·
                      Raw Anomaly: {selectedRecord.raw_anomaly_score.toFixed(4)}
                    </p>
                  </div>
                  <span
                    className={`rounded-full border px-3 py-1 text-xs font-semibold ${TIER_BADGES[selectedRecord.risk_tier]}`}
                  >
                    {selectedRecord.composite_risk_score.toFixed(1)} ·{' '}
                    {selectedRecord.risk_tier}
                  </span>
                </div>

                {/* Gauge Bar */}
                <div className="h-3 overflow-hidden rounded-full bg-slate-800">
                  <div
                    className="h-full rounded-full bg-gradient-to-r from-emerald-400 via-amber-400 to-rose-500"
                    style={{
                      width: `${Math.min(100, Math.max(2, selectedRecord.composite_risk_score))}%`,
                    }}
                  />
                </div>

                <div className="space-y-2 text-xs">
                  <div className="flex justify-between">
                    <span className="text-cyan-300">Weighted XGBoost</span>
                    <span className="font-mono">
                      +{selectedRecord.components.weighted_xgb.toFixed(2)} pts
                    </span>
                  </div>
                  <div className="flex justify-between">
                    <span className="text-violet-300">Weighted Anomaly</span>
                    <span className="font-mono">
                      +{selectedRecord.components.weighted_anomaly.toFixed(2)} pts
                    </span>
                  </div>
                  <div className="flex justify-between">
                    <span className="text-amber-300">Weighted Traffic Indicators</span>
                    <span className="font-mono">
                      +{selectedRecord.components.weighted_traffic.toFixed(2)} pts
                    </span>
                  </div>
                </div>

                {selectedRecord.traffic_triggers.length > 0 && (
                  <div className="flex flex-wrap gap-1.5">
                    {selectedRecord.traffic_triggers.map((t) => (
                      <span
                        key={t}
                        className="rounded-full border border-amber-400/30 bg-amber-500/10 px-2.5 py-0.5 text-[10px] text-amber-200"
                      >
                        {t}
                      </span>
                    ))}
                  </div>
                )}
              </section>
            )}
          </div>

          {/* Risk-Ranked Table (Top 50) */}
          <section className="neon-panel rounded-2xl p-5">
            <h3 className="text-base font-semibold text-slate-100">
              Top Risk-Ranked Traffic Records (Click to Inspect Breakdown)
            </h3>
            <div className="mt-4 overflow-x-auto">
              <table className="w-full min-w-[700px] text-left text-xs">
                <thead>
                  <tr className="border-b border-slate-800 text-[11px] text-slate-400 uppercase">
                    <th className="px-3 py-2">#</th>
                    <th className="px-3 py-2">Composite Risk</th>
                    <th className="px-3 py-2">Tier</th>
                    <th className="px-3 py-2">XGBoost</th>
                    <th className="px-3 py-2">Anomaly</th>
                    <th className="px-3 py-2">Triggers</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-800/60">
                  {rankedResults.slice(0, 50).map((item) => (
                    <tr
                      key={item.record_index}
                      onClick={() => setSelectedRecord(item)}
                      className="cursor-pointer hover:bg-cyan-500/5"
                    >
                      <td className="px-3 py-2 font-mono text-slate-400">
                        {item.record_index + 1}
                      </td>
                      <td className="px-3 py-2 font-mono font-semibold text-cyan-200">
                        {item.composite_risk_score.toFixed(2)}
                      </td>
                      <td className="px-3 py-2">
                        <span
                          className={`rounded-full border px-2 py-0.5 text-[10px] ${TIER_BADGES[item.risk_tier]}`}
                        >
                          {item.risk_tier}
                        </span>
                      </td>
                      <td className="px-3 py-2 font-mono text-slate-200">
                        {item.xgb_prediction} (
                        {(item.raw_xgb_probability * 100).toFixed(1)}%)
                      </td>
                      <td className="px-3 py-2 font-mono text-slate-300">
                        {item.anomaly_classification} (
                        {item.raw_anomaly_score.toFixed(3)})
                      </td>
                      <td className="px-3 py-2 text-[11px] text-slate-400">
                        {item.traffic_triggers.join(', ') || 'None'}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </section>

          <div className="flex items-start gap-2 rounded-xl border border-slate-800 bg-slate-950/60 px-4 py-3 text-[11px] text-slate-400">
            <Info className="mt-0.5 h-3.5 w-3.5 shrink-0 text-cyan-300" />
            <span>{riskReport.disclaimer}</span>
          </div>
        </>
      )}

      {/* Session Simulation Risk History (Real Session Data Only) */}
      {simSessionRiskTrend.length > 0 && (
        <section className="neon-panel rounded-2xl p-5">
          <h3 className="text-base font-semibold text-slate-100">
            Simulation Lab Session Risk History ({simSessionRiskTrend.length}{' '}
            runs)
          </h3>
          <div className="mt-4 h-56">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={simSessionRiskTrend}>
                <CartesianGrid strokeDasharray="3 3" stroke="#1e293b" />
                <XAxis dataKey="run" stroke="#94a3b8" tick={{ fontSize: 11 }} />
                <YAxis
                  domain={[0, 100]}
                  stroke="#94a3b8"
                  tick={{ fontSize: 11 }}
                  unit="%"
                />
                <Tooltip contentStyle={TOOLTIP_STYLE} />
                <Bar
                  dataKey="xgbPct"
                  name="XGBoost Prob (%)"
                  fill="#22d3ee"
                />
                <Bar
                  dataKey="anomPct"
                  name="Anomaly Score (%)"
                  fill="#a78bfa"
                />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </section>
      )}
    </div>
  )
}
