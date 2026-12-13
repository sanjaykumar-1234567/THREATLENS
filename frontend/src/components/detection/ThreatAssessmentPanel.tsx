import {
  AlertTriangle,
  ChevronDown,
  ChevronUp,
  Cpu,
  Loader2,
  Shield,
  ShieldAlert,
  ShieldCheck,
} from 'lucide-react'
import { useState } from 'react'
import { REQUIRED_INPUT_FEATURES } from '../../config/unswFeatures'
import type {
  PredictResponse,
  RiskLevel,
  TrafficFeatureRecord,
} from '../../types/api'

interface ThreatAssessmentPanelProps {
  result: PredictResponse | null
  submittedRecord: TrafficFeatureRecord | null
  isLoading: boolean
  error: string | null
  timestamp?: string
}

const RISK_BADGE_STYLES: Record<RiskLevel, string> = {
  Low: 'border-emerald-400/35 bg-emerald-500/15 text-emerald-300',
  Medium: 'border-amber-400/35 bg-amber-500/15 text-amber-300',
  High: 'border-orange-400/35 bg-orange-500/15 text-orange-300',
  Critical: 'border-rose-400/40 bg-rose-500/15 text-rose-300',
}

export function ThreatAssessmentPanel({
  result,
  submittedRecord,
  isLoading,
  error,
  timestamp,
}: ThreatAssessmentPanelProps) {
  const [featuresExpanded, setFeaturesExpanded] = useState<boolean>(false)

  if (isLoading) {
    return (
      <section className="neon-panel flex min-h-[280px] flex-col items-center justify-center rounded-2xl p-6 text-center">
        <Loader2 className="h-8 w-8 animate-spin text-cyan-300" />
        <h3 className="mt-3 text-sm font-semibold text-slate-100">
          Running XGBoost Inference...
        </h3>
        <p className="mt-1 text-xs text-slate-400">
          Sending 42 features to POST /api/predict
        </p>
      </section>
    )
  }

  if (error) {
    return (
      <section className="rounded-2xl border border-rose-500/35 bg-rose-950/30 p-6">
        <div className="flex items-start gap-3">
          <AlertTriangle className="mt-0.5 h-5 w-5 shrink-0 text-rose-300" />
          <div>
            <h3 className="text-sm font-semibold text-rose-200">
              Prediction Request Failed
            </h3>
            <p className="mt-1 text-xs leading-relaxed text-rose-300/90">
              {error}
            </p>
          </div>
        </div>
      </section>
    )
  }

  if (!result || !submittedRecord) {
    return (
      <section className="neon-panel flex min-h-[280px] flex-col items-center justify-center rounded-2xl p-6 text-center">
        <div className="flex h-12 w-12 items-center justify-center rounded-2xl border border-cyan-400/25 bg-cyan-500/10 text-cyan-300">
          <Shield className="h-6 w-6" />
        </div>
        <h3 className="mt-4 text-sm font-semibold text-slate-200">
          No Assessment Yet
        </h3>
        <p className="mt-1.5 max-w-sm text-xs leading-relaxed text-slate-400">
          Complete the 42-feature form or paste a JSON traffic record and click{' '}
          <span className="text-cyan-300">Run Threat Detection</span> to get a
          real XGBoost verdict.
        </p>
      </section>
    )
  }

  const pct = result.attack_probability * 100
  const isAttack = result.prediction === 'Attack'

  return (
    <section className="neon-panel rounded-2xl p-6">
      <div className="flex flex-wrap items-start justify-between gap-3 border-b border-slate-800/80 pb-4">
        <div>
          <p className="text-[11px] font-semibold tracking-wider text-cyan-300 uppercase">
            Threat Assessment
          </p>
          <div className="mt-1.5 flex items-center gap-2.5">
            {isAttack ? (
              <ShieldAlert className="h-6 w-6 text-rose-400" />
            ) : (
              <ShieldCheck className="h-6 w-6 text-emerald-400" />
            )}
            <h3
              className={`text-2xl font-bold tracking-tight ${
                isAttack ? 'text-rose-300' : 'text-emerald-300'
              }`}
            >
              {result.prediction}
            </h3>
          </div>
        </div>

        <span
          className={`rounded-full border px-3 py-1 text-xs font-semibold ${RISK_BADGE_STYLES[result.risk_level]}`}
        >
          {result.risk_level} Risk
        </span>
      </div>

      {/* Attack Probability Progress Bar */}
      <div className="mt-5 space-y-2">
        <div className="flex items-center justify-between text-xs">
          <span className="font-medium text-slate-300">Attack Probability</span>
          <span className="font-mono text-base font-semibold text-cyan-200">
            {pct.toFixed(2)}%
          </span>
        </div>
        <div className="h-3 overflow-hidden rounded-full border border-slate-800 bg-slate-950">
          <div
            className={`h-full rounded-full transition-all duration-300 ${
              pct >= 70
                ? 'bg-gradient-to-r from-orange-400 to-rose-500'
                : pct >= 30
                  ? 'bg-gradient-to-r from-amber-400 to-orange-400'
                  : 'bg-gradient-to-r from-emerald-400 to-cyan-400'
            }`}
            style={{ width: `${Math.min(100, Math.max(2, pct))}%` }}
          />
        </div>
      </div>

      {/* Model & Timestamp Metadata */}
      <div className="mt-5 grid grid-cols-1 gap-3 sm:grid-cols-2">
        <div className="rounded-xl border border-slate-800 bg-slate-950/60 p-3">
          <div className="flex items-center gap-1.5 text-[11px] text-slate-400">
            <Cpu className="h-3.5 w-3.5 text-cyan-300" />
            <span>Model</span>
          </div>
          <p className="mt-1 text-xs font-medium text-slate-200">
            {result.model_name}
          </p>
        </div>

        <div className="rounded-xl border border-slate-800 bg-slate-950/60 p-3">
          <p className="text-[11px] text-slate-400">Evaluated At</p>
          <p className="mt-1 font-mono text-xs text-slate-200">
            {timestamp ?? 'Just now'}
          </p>
        </div>
      </div>

      {/* Collapsible Submitted Feature Inspection */}
      <div className="mt-5 border-t border-slate-800/80 pt-4">
        <button
          type="button"
          onClick={() => setFeaturesExpanded((prev) => !prev)}
          className="flex w-full items-center justify-between rounded-xl border border-slate-800 bg-slate-950/60 px-3.5 py-2.5 text-xs font-medium text-slate-200 hover:border-cyan-400/40"
        >
          <span>Submitted Input Features ({REQUIRED_INPUT_FEATURES.length})</span>
          {featuresExpanded ? (
            <ChevronUp className="h-4 w-4 text-cyan-300" />
          ) : (
            <ChevronDown className="h-4 w-4 text-slate-400" />
          )}
        </button>

        {featuresExpanded && (
          <div className="mt-3 grid max-h-72 grid-cols-2 gap-2 overflow-y-auto pr-1 sm:grid-cols-3">
            {REQUIRED_INPUT_FEATURES.map((key) => (
              <div
                key={key}
                className="rounded-lg border border-slate-800/90 bg-slate-950/70 px-2.5 py-1.5"
              >
                <p className="truncate text-[10px] text-slate-400">{key}</p>
                <p className="mt-0.5 truncate font-mono text-xs text-slate-100">
                  {String(submittedRecord[key])}
                </p>
              </div>
            ))}
          </div>
        )}
      </div>
    </section>
  )
}
