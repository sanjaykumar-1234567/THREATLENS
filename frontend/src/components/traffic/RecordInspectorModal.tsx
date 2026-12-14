import { Loader2, ShieldAlert, ShieldCheck, Sparkles, X } from 'lucide-react'
import { useState } from 'react'
import {
  CATEGORICAL_FEATURES,
  NUMERICAL_FEATURES,
} from '../../config/unswFeatures'
import { explainPrediction } from '../../services/api'
import type { LocalExplainResponse, RiskLevel } from '../../types/api'
import type { ParsedTrafficRow } from '../../types/traffic'
import { LocalExplanationPanel } from '../explain/LocalExplanationPanel'

interface RecordInspectorModalProps {
  row: ParsedTrafficRow | null
  onClose: () => void
}

const RISK_BADGE_STYLES: Record<RiskLevel, string> = {
  Low: 'border-emerald-400/35 bg-emerald-500/15 text-emerald-300',
  Medium: 'border-amber-400/35 bg-amber-500/15 text-amber-300',
  High: 'border-orange-400/35 bg-orange-500/15 text-orange-300',
  Critical: 'border-rose-400/40 bg-rose-500/15 text-rose-300',
}

export function RecordInspectorModal({
  row,
  onClose,
}: RecordInspectorModalProps) {
  const [explanation, setExplanation] = useState<LocalExplainResponse | null>(
    null,
  )
  const [explaining, setExplaining] = useState<boolean>(false)
  const [explainError, setExplainError] = useState<string | null>(null)

  if (!row) return null

  const handleExplain = async () => {
    setExplaining(true)
    setExplainError(null)
    try {
      const res = await explainPrediction(row.features, 10)
      setExplanation(res)
    } catch (err) {
      setExplainError(
        err instanceof Error ? err.message : 'Failed to explain prediction.',
      )
    } finally {
      setExplaining(false)
    }
  }

  const pred = row.predictionResult
  const hasReference =
    row.reference.id !== undefined ||
    row.reference.label !== undefined ||
    row.reference.attack_cat !== undefined

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-end bg-slate-950/75 backdrop-blur-sm"
      onClick={onClose}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-label={`Inspect traffic record ${row.rowNumber}`}
        className="flex h-full w-full max-w-2xl flex-col border-l border-cyan-500/25 bg-[#070b1a] shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="flex items-center justify-between border-b border-slate-800/80 px-6 py-4">
          <div>
            <p className="text-[11px] font-semibold tracking-widest text-cyan-300 uppercase">
              Flow Record Inspector
            </p>
            <h2 className="mt-0.5 text-lg font-semibold text-slate-100">
              Record #{row.rowNumber}
              {row.reference.id ? ` (Ref ID: ${row.reference.id})` : ''}
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close record inspector"
            className="rounded-xl border border-slate-800 bg-slate-900/80 p-2 text-slate-400 hover:border-cyan-400/40 hover:text-slate-100"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* Body */}
        <div className="flex-1 space-y-6 overflow-y-auto p-6">
          {/* Prediction Status */}
          <section className="neon-panel rounded-2xl p-4">
            <h3 className="text-xs font-semibold tracking-wider text-slate-400 uppercase">
              XGBoost Inference Result
            </h3>

            {pred ? (
              <div className="mt-3 space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div className="flex items-center gap-2.5">
                    {pred.prediction === 'Attack' ? (
                      <ShieldAlert className="h-5 w-5 text-rose-400" />
                    ) : (
                      <ShieldCheck className="h-5 w-5 text-emerald-400" />
                    )}
                    <span
                      className={`text-lg font-bold ${
                        pred.prediction === 'Attack'
                          ? 'text-rose-300'
                          : 'text-emerald-300'
                      }`}
                    >
                      {pred.prediction}
                    </span>
                  </div>

                  <span
                    className={`rounded-full border px-3 py-1 text-xs font-semibold ${RISK_BADGE_STYLES[pred.risk_level]}`}
                  >
                    {pred.risk_level} Risk
                  </span>
                </div>

                <div>
                  <div className="flex items-center justify-between text-xs text-slate-300">
                    <span>Attack Probability</span>
                    <span className="font-mono font-semibold text-cyan-200">
                      {(pred.attack_probability * 100).toFixed(2)}%
                    </span>
                  </div>
                  <div className="mt-1.5 h-2 overflow-hidden rounded-full bg-slate-800">
                    <div
                      className={`h-full rounded-full ${
                        pred.attack_probability >= 0.7
                          ? 'bg-gradient-to-r from-orange-400 to-rose-500'
                          : pred.attack_probability >= 0.3
                            ? 'bg-gradient-to-r from-amber-400 to-orange-400'
                            : 'bg-gradient-to-r from-emerald-400 to-cyan-400'
                      }`}
                      style={{
                        width: `${Math.min(100, Math.max(2, pred.attack_probability * 100))}%`,
                      }}
                    />
                  </div>
                </div>

                <p className="text-[11px] text-slate-400">
                  Model: {pred.model_name}
                </p>
              </div>
            ) : (
              <p className="mt-2 text-sm text-slate-400">
                Not analyzed yet. Click <span className="text-cyan-300">Analyze Traffic</span> to
                send this batch to <code className="text-xs">POST /api/predict-batch</code>.
              </p>
            )}

            <div className="mt-4 border-t border-slate-800/80 pt-3">
              <button
                type="button"
                disabled={explaining}
                onClick={() => void handleExplain()}
                className="inline-flex items-center gap-1.5 rounded-xl border border-cyan-400/35 bg-cyan-500/15 px-3 py-1.5 text-xs font-medium text-cyan-200 hover:bg-cyan-500/25 disabled:opacity-50"
              >
                {explaining ? (
                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                ) : (
                  <Sparkles className="h-3.5 w-3.5" />
                )}
                {explaining
                  ? 'Computing Native Contributions...'
                  : 'Explain Prediction (Native XGBoost)'}
              </button>
              {explainError && (
                <p className="mt-2 text-xs text-rose-300">{explainError}</p>
              )}
            </div>
          </section>

          {explanation && <LocalExplanationPanel explanation={explanation} />}

          {/* Optional Reference Metadata */}
          {hasReference && (
            <section className="neon-panel rounded-2xl p-4">
              <div className="flex items-center justify-between">
                <h3 className="text-xs font-semibold tracking-wider text-slate-400 uppercase">
                  CSV Reference Metadata
                </h3>
                <span className="rounded-full border border-violet-400/25 bg-violet-500/10 px-2 py-0.5 text-[10px] text-violet-300">
                  Excluded from Model Input
                </span>
              </div>
              <div className="mt-3 grid grid-cols-3 gap-3 text-xs">
                <div className="rounded-xl border border-slate-800 bg-slate-950/60 p-2.5">
                  <span className="text-slate-500">id</span>
                  <p className="mt-0.5 font-mono text-slate-200">
                    {row.reference.id ?? '—'}
                  </p>
                </div>
                <div className="rounded-xl border border-slate-800 bg-slate-950/60 p-2.5">
                  <span className="text-slate-500">label</span>
                  <p className="mt-0.5 font-mono text-slate-200">
                    {row.reference.label ?? '—'}
                  </p>
                </div>
                <div className="rounded-xl border border-slate-800 bg-slate-950/60 p-2.5">
                  <span className="text-slate-500">attack_cat</span>
                  <p className="mt-0.5 font-mono text-slate-200">
                    {row.reference.attack_cat ?? '—'}
                  </p>
                </div>
              </div>
            </section>
          )}

          {/* Categorical Features */}
          <section>
            <h3 className="mb-2.5 text-xs font-semibold tracking-wider text-slate-400 uppercase">
              Categorical Features (3)
            </h3>
            <div className="grid grid-cols-3 gap-3">
              {CATEGORICAL_FEATURES.map((col) => (
                <div
                  key={col}
                  className="rounded-xl border border-cyan-500/20 bg-slate-900/70 p-3"
                >
                  <p className="text-[11px] font-medium text-cyan-300">{col}</p>
                  <p className="mt-1 font-mono text-sm font-semibold text-slate-100">
                    {String(row.features[col])}
                  </p>
                </div>
              ))}
            </div>
          </section>

          {/* Numerical Features */}
          <section>
            <h3 className="mb-2.5 text-xs font-semibold tracking-wider text-slate-400 uppercase">
              Numerical Features ({NUMERICAL_FEATURES.length})
            </h3>
            <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-3">
              {NUMERICAL_FEATURES.map((col) => (
                <div
                  key={col}
                  className="rounded-xl border border-slate-800/90 bg-slate-950/60 px-3 py-2"
                >
                  <p className="truncate text-[11px] text-slate-400">{col}</p>
                  <p className="mt-0.5 font-mono text-xs font-medium text-slate-100">
                    {row.features[col]}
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
