import { AlertTriangle, Loader2, Sparkles } from 'lucide-react'
import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import {
  Bar,
  BarChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts'
import { LocalExplanationPanel } from '../components/explain/LocalExplanationPanel'
import { EmptyStatePanel } from '../components/ui/EmptyStatePanel'
import { useBackend } from '../context/useBackend'
import { useTrafficAnalysis } from '../context/useTrafficAnalysis'
import { explainPrediction, fetchGlobalExplanations } from '../services/api'
import type { GlobalExplainResponse, LocalExplainResponse } from '../types/api'

const TOOLTIP_STYLE = {
  backgroundColor: '#070b1a',
  borderColor: 'rgba(34, 211, 238, 0.35)',
  borderRadius: '12px',
  color: '#e2e8f0',
  fontSize: '12px',
}

export function ExplainabilityPage() {
  const { connectionStatus } = useBackend()
  const { rows, fileName } = useTrafficAnalysis()

  const [globalData, setGlobalData] = useState<GlobalExplainResponse | null>(
    null,
  )
  const [globalLoading, setGlobalLoading] = useState<boolean>(false)
  const [globalError, setGlobalError] = useState<string | null>(null)

  const [selectedRowNum, setSelectedRowNum] = useState<number>(1)
  const [localData, setLocalData] = useState<LocalExplainResponse | null>(null)
  const [localLoading, setLocalLoading] = useState<boolean>(false)
  const [localError, setLocalError] = useState<string | null>(null)

  useEffect(() => {
    if (connectionStatus !== 'connected') return
    let cancelled = false
    async function loadGlobal() {
      setGlobalLoading(true)
      setGlobalError(null)
      try {
        const res = await fetchGlobalExplanations()
        if (!cancelled) setGlobalData(res)
      } catch (err) {
        if (!cancelled) {
          setGlobalError(
            err instanceof Error
              ? err.message
              : 'Failed to load global feature contributions.',
          )
        }
      } finally {
        if (!cancelled) setGlobalLoading(false)
      }
    }
    void loadGlobal()
    return () => {
      cancelled = true
    }
  }, [connectionStatus])

  const handleExplainRow = async (rowNum: number) => {
    const found = rows.find((r) => r.rowNumber === rowNum)
    if (!found) return
    setLocalLoading(true)
    setLocalError(null)
    try {
      const res = await explainPrediction(found.features, 14)
      setLocalData(res)
    } catch (err) {
      setLocalError(
        err instanceof Error ? err.message : 'Failed to explain record.',
      )
    } finally {
      setLocalLoading(false)
    }
  }

  return (
    <div className="space-y-6">
      <section className="neon-panel rounded-2xl p-6">
        <div className="inline-flex items-center gap-2 rounded-full border border-cyan-400/30 bg-cyan-500/10 px-3 py-1 text-[11px] font-semibold tracking-wider text-cyan-300 uppercase">
          <Sparkles className="h-3.5 w-3.5" />
          Explainable AI Threat Investigator
        </div>
        <h2 className="mt-2.5 text-lg font-semibold text-slate-100">
          Native XGBoost Feature Contributions (pred_contribs=True)
        </h2>
        <p className="mt-1 text-xs text-slate-400">
          Inspects exact TreeSHAP-style path contributions from the promoted
          XGBoost model. Encoded one-hot contributions for <code>proto</code>,{' '}
          <code>service</code>, and <code>state</code> are summed back to their
          original feature names while preserving exact margin additivity.
        </p>
      </section>

      {/* Global Feature Impact */}
      <section className="neon-panel rounded-2xl p-5">
        <div className="border-b border-slate-800/80 pb-3">
          <h3 className="text-base font-semibold text-slate-100">
            Global Feature Impact (Mean |Margin Contribution|)
          </h3>
          <p className="text-xs text-slate-400">
            {globalData
              ? `Computed on ${globalData.sample_size.toLocaleString()} training records · Mean bias margin: ${globalData.mean_bias_margin}`
              : 'Fetched from GET /api/explain/global'}
          </p>
        </div>

        {globalLoading ? (
          <div className="flex h-72 items-center justify-center gap-2 text-xs text-cyan-200">
            <Loader2 className="h-4 w-4 animate-spin" />
            <span>Loading global contributions...</span>
          </div>
        ) : globalError || !globalData ? (
          <div className="flex h-56 items-center justify-center text-xs text-slate-400">
            {globalError ||
              'Connect to FastAPI to inspect global XGBoost feature contributions.'}
          </div>
        ) : (
          <div className="mt-4 h-80">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart
                data={globalData.features.slice(0, 15)}
                layout="vertical"
                margin={{ left: 16, right: 16 }}
              >
                <CartesianGrid strokeDasharray="3 3" stroke="#1e293b" />
                <XAxis type="number" stroke="#94a3b8" tick={{ fontSize: 11 }} />
                <YAxis
                  type="category"
                  dataKey="feature"
                  width={120}
                  stroke="#94a3b8"
                  tick={{ fontSize: 11 }}
                />
                <Tooltip contentStyle={TOOLTIP_STYLE} />
                <Bar
                  dataKey="mean_abs_contribution"
                  name="Mean |Margin|"
                  fill="#22d3ee"
                  radius={[0, 6, 6, 0]}
                />
              </BarChart>
            </ResponsiveContainer>
          </div>
        )}
      </section>

      {/* Local Record Explanation */}
      <section className="neon-panel rounded-2xl p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-800/80 pb-3">
          <div>
            <h3 className="text-base font-semibold text-slate-100">
              Local Record Explanation
            </h3>
            <p className="text-xs text-slate-400">
              {rows.length > 0
                ? `Select a record from ${fileName ?? 'uploaded CSV'} (${rows.length.toLocaleString()} rows)`
                : 'Upload a CSV in Traffic Explorer or use Threat Detection to explain individual records.'}
            </p>
          </div>

          {rows.length > 0 && (
            <div className="flex items-center gap-2">
              <select
                aria-label="Select uploaded record to explain"
                value={selectedRowNum}
                onChange={(e) => setSelectedRowNum(Number(e.target.value))}
                className="rounded-xl border border-slate-800 bg-slate-950 px-3 py-1.5 text-xs text-slate-200"
              >
                {rows.slice(0, 200).map((r) => (
                  <option key={r.rowNumber} value={r.rowNumber}>
                    Row #{r.rowNumber} ({String(r.features.proto)}/
                    {String(r.features.service)}/{String(r.features.state)})
                    {r.predictionResult
                      ? ` — ${r.predictionResult.prediction}`
                      : ''}
                  </option>
                ))}
              </select>
              <button
                type="button"
                disabled={localLoading || connectionStatus !== 'connected'}
                onClick={() => void handleExplainRow(selectedRowNum)}
                className="inline-flex items-center gap-1.5 rounded-xl border border-cyan-400/40 bg-cyan-500/15 px-3.5 py-1.5 text-xs font-semibold text-cyan-200 hover:bg-cyan-500/25 disabled:opacity-45"
              >
                {localLoading ? (
                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                ) : (
                  <Sparkles className="h-3.5 w-3.5" />
                )}
                Explain Record
              </button>
            </div>
          )}
        </div>

        {localError && (
          <div className="flex items-start gap-2 rounded-xl border border-rose-500/35 bg-rose-950/35 px-4 py-3 text-xs text-rose-200">
            <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
            <span>{localError}</span>
          </div>
        )}

        {localData ? (
          <LocalExplanationPanel explanation={localData} />
        ) : rows.length === 0 ? (
          <EmptyStatePanel
            title="No Uploaded Records"
            subtitle="Local explanations require a traffic record"
            emptyTitle="Upload a CSV or Run Threat Detection"
            emptyDescription="Upload a CSV in Traffic Explorer or submit a record in Threat Detection to inspect local feature contributions."
            icon={Sparkles}
            heightClass="min-h-[180px]"
            badgeText="Awaiting Record"
          />
        ) : (
          <p className="py-6 text-center text-xs text-slate-400">
            Select a record above and click <strong>Explain Record</strong>, or
            inspect any row inside{' '}
            <Link to="/traffic-explorer" className="text-cyan-300 underline">
              Traffic Explorer
            </Link>
            .
          </p>
        )}
      </section>
    </div>
  )
}
