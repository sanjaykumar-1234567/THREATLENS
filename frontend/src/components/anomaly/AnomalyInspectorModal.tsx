import { AlertOctagon, Radar, ShieldCheck, X } from 'lucide-react'
import { REQUIRED_INPUT_FEATURES } from '../../config/unswFeatures'
import type { AnomalyRecordResult, AnomalySeverity } from '../../types/api'
import type { ParsedTrafficRow } from '../../types/traffic'

export interface AnalyzedAnomalyRow {
  row: ParsedTrafficRow
  anomaly: AnomalyRecordResult
}

interface AnomalyInspectorModalProps {
  item: AnalyzedAnomalyRow | null
  threshold: number
  onClose: () => void
}

const SEVERITY_STYLES: Record<AnomalySeverity, string> = {
  Low: 'border-emerald-400/35 bg-emerald-500/15 text-emerald-300',
  Moderate: 'border-amber-400/35 bg-amber-500/15 text-amber-300',
  High: 'border-orange-400/35 bg-orange-500/15 text-orange-300',
  Critical: 'border-rose-400/40 bg-rose-500/15 text-rose-300',
}

export function AnomalyInspectorModal({
  item,
  threshold,
  onClose,
}: AnomalyInspectorModalProps) {
  if (!item) return null

  const { row, anomaly } = item
  const isAnomalous = anomaly.classification === 'Anomalous'

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-end bg-slate-950/75 backdrop-blur-sm"
      onClick={onClose}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-label={`Inspect anomaly record ${row.rowNumber}`}
        className="flex h-full w-full max-w-2xl flex-col border-l border-cyan-500/25 bg-[#070b1a] shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between border-b border-slate-800/80 px-6 py-4">
          <div>
            <p className="text-[11px] font-semibold tracking-widest text-cyan-300 uppercase">
              Unsupervised Anomaly Inspector
            </p>
            <h2 className="mt-0.5 text-lg font-semibold text-slate-100">
              Record #{row.rowNumber} ({String(row.features.proto)} /{' '}
              {String(row.features.service)} / {String(row.features.state)})
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close anomaly inspector"
            className="rounded-xl border border-slate-800 bg-slate-900/80 p-2 text-slate-400 hover:border-cyan-400/40 hover:text-slate-100"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="flex-1 space-y-6 overflow-y-auto p-6">
          {/* Score & Classification */}
          <section className="neon-panel rounded-2xl p-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="flex items-center gap-2.5">
                {isAnomalous ? (
                  <AlertOctagon className="h-5 w-5 text-rose-400" />
                ) : (
                  <ShieldCheck className="h-5 w-5 text-emerald-400" />
                )}
                <span
                  className={`text-lg font-bold ${
                    isAnomalous ? 'text-rose-300' : 'text-emerald-300'
                  }`}
                >
                  {anomaly.classification}
                </span>
              </div>

              <span
                className={`rounded-full border px-3 py-1 text-xs font-semibold ${SEVERITY_STYLES[anomaly.severity]}`}
              >
                {anomaly.severity} Severity
              </span>
            </div>

            <div className="mt-4">
              <div className="flex items-center justify-between text-xs text-slate-300">
                <span>
                  Statistical Anomaly Score (Cutoff: {threshold.toFixed(2)})
                </span>
                <span className="font-mono font-semibold text-cyan-200">
                  {anomaly.anomaly_score.toFixed(4)}
                </span>
              </div>
              <div className="mt-1.5 h-2.5 overflow-hidden rounded-full bg-slate-800">
                <div
                  className={`h-full rounded-full ${
                    isAnomalous
                      ? 'bg-gradient-to-r from-orange-400 to-rose-500'
                      : 'bg-gradient-to-r from-emerald-400 to-cyan-400'
                  }`}
                  style={{
                    width: `${Math.min(100, Math.max(2, anomaly.anomaly_score * 100))}%`,
                  }}
                />
              </div>
            </div>
          </section>

          {/* Top Contributing Features */}
          <section className="neon-panel rounded-2xl p-4">
            <div className="flex items-center gap-2 border-b border-slate-800/80 pb-3">
              <Radar className="h-4 w-4 text-cyan-300" />
              <h3 className="text-xs font-semibold tracking-wider text-slate-200 uppercase">
                Top Contributing Features (Robust Log-MAD Z-Score)
              </h3>
            </div>

            <div className="mt-3 space-y-3">
              {anomaly.top_contributors.map((contrib) => (
                <div
                  key={contrib.feature}
                  className="rounded-xl border border-slate-800 bg-slate-950/70 p-3 text-xs"
                >
                  <div className="flex items-center justify-between">
                    <span className="font-mono font-semibold text-cyan-200">
                      {contrib.feature}
                    </span>
                    <span className="font-mono text-violet-300">
                      z = {contrib.robust_z.toFixed(2)}σ
                    </span>
                  </div>
                  <div className="mt-1 flex flex-wrap justify-between gap-2 text-[11px] text-slate-400">
                    <span>
                      Observed:{' '}
                      <strong className="font-mono text-slate-200">
                        {contrib.value.toLocaleString()}
                      </strong>
                    </span>
                    <span>
                      Training Median:{' '}
                      <strong className="font-mono text-slate-300">
                        {contrib.baseline_median.toLocaleString()}
                      </strong>
                    </span>
                  </div>
                  <div className="mt-2 h-1.5 overflow-hidden rounded-full bg-slate-800">
                    <div
                      className="h-full rounded-full bg-gradient-to-r from-cyan-400 to-violet-400"
                      style={{
                        width: `${Math.min(100, (contrib.robust_z / 15) * 100)}%`,
                      }}
                    />
                  </div>
                </div>
              ))}
            </div>
          </section>

          {/* Raw 42 Input Features */}
          <section>
            <h3 className="mb-2.5 text-xs font-semibold tracking-wider text-slate-400 uppercase">
              All Input Features ({REQUIRED_INPUT_FEATURES.length})
            </h3>
            <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
              {REQUIRED_INPUT_FEATURES.map((col) => (
                <div
                  key={col}
                  className="rounded-lg border border-slate-800/90 bg-slate-950/60 px-2.5 py-1.5"
                >
                  <p className="truncate text-[10px] text-slate-400">{col}</p>
                  <p className="mt-0.5 truncate font-mono text-xs text-slate-100">
                    {String(row.features[col])}
                  </p>
                </div>
              ))}
            </div>
          </section>
        </div>
      </div>
    </div>
  )
}
