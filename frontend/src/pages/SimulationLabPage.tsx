import {
  AlertOctagon,
  AlertTriangle,
  Clock,
  Cpu,
  FlaskConical,
  Info,
  Loader2,
  Play,
  Radar,
  RotateCcw,
  ShieldAlert,
  ShieldCheck,
  SlidersHorizontal,
  Trash2,
} from 'lucide-react'
import { useMemo, useState, type FormEvent } from 'react'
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
  DEFAULT_SIMULATION_VALUES,
  FEATURE_TOOLTIPS,
  SIMULATION_PRESETS,
  type SimulationPreset,
} from '../config/simulationPresets'
import {
  FEATURE_SECTIONS,
  validateFormValues,
} from '../config/threatDetectionSchema'
import { useBackend } from '../context/useBackend'
import {
  useTrafficAnalysis,
  type SimulationHistoryEntry,
} from '../context/useTrafficAnalysis'
import { analyzeAnomalies, predictSingle } from '../services/api'
import type {
  AnomalyClassification,
  AnomalyRecordResult,
  AnomalySeverity,
  PredictResponse,
  RiskLevel,
} from '../types/api'

const TOOLTIP_STYLE = {
  backgroundColor: '#070b1a',
  borderColor: 'rgba(34, 211, 238, 0.35)',
  borderRadius: '12px',
  color: '#e2e8f0',
  fontSize: '12px',
}

const RISK_BADGE_STYLES: Record<RiskLevel, string> = {
  Low: 'border-emerald-400/35 bg-emerald-500/15 text-emerald-300',
  Medium: 'border-amber-400/35 bg-amber-500/15 text-amber-300',
  High: 'border-orange-400/35 bg-orange-500/15 text-orange-300',
  Critical: 'border-rose-400/40 bg-rose-500/15 text-rose-300',
}

const SEVERITY_BADGE_STYLES: Record<AnomalySeverity, string> = {
  Low: 'border-emerald-400/35 bg-emerald-500/15 text-emerald-300',
  Moderate: 'border-amber-400/35 bg-amber-500/15 text-amber-300',
  High: 'border-orange-400/35 bg-orange-500/15 text-orange-300',
  Critical: 'border-rose-400/40 bg-rose-500/15 text-rose-300',
}

function classifyAnomalyLocally(
  score: number,
  threshold: number,
): { classification: AnomalyClassification; severity: AnomalySeverity } {
  const classification: AnomalyClassification =
    score >= threshold ? 'Anomalous' : 'Normal'

  let severity: AnomalySeverity
  if (score < threshold * 0.75) {
    severity = 'Low'
  } else if (score < threshold) {
    severity = 'Moderate'
  } else {
    const criticalCutoff = Math.min(0.95, threshold + (1 - threshold) * 0.55)
    severity = score >= criticalCutoff ? 'Critical' : 'High'
  }

  return { classification, severity }
}

export function SimulationLabPage() {
  const { connectionStatus } = useBackend()
  const {
    simulationHistory: history,
    addSimulationEntry,
    clearSimulationHistory,
  } = useTrafficAnalysis()

  const [scenarioName, setScenarioName] = useState<string>('Custom Scenario')
  const [formValues, setFormValues] = useState<Record<string, string>>(
    () => ({ ...DEFAULT_SIMULATION_VALUES }),
  )
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({})
  const [activeSectionId, setActiveSectionId] = useState<string>(
    FEATURE_SECTIONS[0].id,
  )

  const [threshold, setThreshold] = useState<number>(0.55)

  const [isRunning, setIsRunning] = useState<boolean>(false)
  const [apiError, setApiError] = useState<string | null>(null)

  const [xgbResult, setXgbResult] = useState<PredictResponse | null>(null)
  const [anomalyResult, setAnomalyResult] =
    useState<AnomalyRecordResult | null>(null)

  const applyPreset = (preset: SimulationPreset) => {
    setScenarioName(preset.name)
    setFormValues({ ...preset.values })
    setFieldErrors({})
    setApiError(null)
  }

  const resetToDefaults = () => {
    setScenarioName('Ordinary Connection (Default)')
    setFormValues({ ...DEFAULT_SIMULATION_VALUES })
    setFieldErrors({})
    setApiError(null)
  }

  const runDualSimulation = async (e: FormEvent) => {
    e.preventDefault()
    setApiError(null)

    const { errors, record } = validateFormValues(formValues)
    setFieldErrors(errors)

    if (!record) {
      setApiError(
        `Please resolve ${Object.keys(errors).length} invalid or missing feature(s) before running simulation.`,
      )
      return
    }

    setIsRunning(true)
    try {
      const [xgbRes, anomalyRes] = await Promise.all([
        predictSingle(record),
        analyzeAnomalies([record], threshold),
      ])

      const firstAnomaly = anomalyRes.results[0]
      if (!firstAnomaly) {
        throw new Error('Anomaly engine returned an empty result list.')
      }

      const now = new Date().toLocaleTimeString()
      setXgbResult(xgbRes)
      setAnomalyResult(firstAnomaly)

      const entry: SimulationHistoryEntry = {
        id: `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
        scenarioName,
        timestamp: now,
        values: { ...formValues },
        record,
        xgbResult: xgbRes,
        anomalyResult: firstAnomaly,
        thresholdUsed: threshold,
      }
      addSimulationEntry(entry)
    } catch (err) {
      setApiError(
        err instanceof Error ? err.message : 'Dual-engine simulation failed.',
      )
    } finally {
      setIsRunning(false)
    }
  }

  // Derive threshold-dependent classification & severity locally without
  // mutating the preserved API anomaly_score or making extra API calls.
  const effectiveAnomaly = useMemo(() => {
    if (!anomalyResult) return null
    const { classification, severity } = classifyAnomalyLocally(
      anomalyResult.anomaly_score,
      threshold,
    )
    return {
      ...anomalyResult,
      classification,
      severity,
    }
  }, [anomalyResult, threshold])

  const activeSection =
    FEATURE_SECTIONS.find((s) => s.id === activeSectionId) ??
    FEATURE_SECTIONS[0]

  const comparisonData =
    xgbResult && effectiveAnomaly
      ? [
          {
            engine: 'XGBoost Intrusion Prob.',
            scorePct: Number((xgbResult.attack_probability * 100).toFixed(2)),
            fill: '#22d3ee',
          },
          {
            engine: 'Statistical Anomaly Score',
            scorePct: Number((effectiveAnomaly.anomaly_score * 100).toFixed(2)),
            fill: '#a78bfa',
          },
        ]
      : []

  const contributorChartData = effectiveAnomaly
    ? effectiveAnomaly.top_contributors.map((c) => ({
        feature: c.feature,
        robustZ: c.robust_z,
        observed: c.value,
        baseline: c.baseline_median,
      }))
    : []

  return (
    <div className="space-y-6">
      {/* Header & Preset Scenarios */}
      <section className="neon-panel rounded-2xl p-6">
        <div className="flex flex-col justify-between gap-4 lg:flex-row lg:items-center">
          <div>
            <div className="inline-flex items-center gap-2 rounded-full border border-cyan-400/30 bg-cyan-500/10 px-3 py-1 text-[11px] font-semibold tracking-wider text-cyan-300 uppercase">
              <FlaskConical className="h-3.5 w-3.5" />
              Dual-Engine Traffic Simulator
            </div>
            <h2 className="mt-2.5 text-lg font-semibold text-slate-100">
              Construct &amp; Evaluate Synthetic 42-Feature Flow Records
            </h2>
            <p className="mt-1 text-xs text-slate-400">
              Adjust any of the 42 UNSW-NB15 input features (never sending{' '}
              <code>id</code>, <code>label</code>, or <code>attack_cat</code>)
              and evaluate them simultaneously through{' '}
              <code className="text-cyan-300">POST /api/predict</code> and{' '}
              <code className="text-violet-300">POST /api/anomaly/analyze</code>.
              This is an offline payload simulator, not live packet generation.
            </p>
          </div>

          <button
            type="button"
            onClick={resetToDefaults}
            className="inline-flex shrink-0 items-center gap-1.5 rounded-xl border border-slate-700 bg-slate-900/80 px-3.5 py-2 text-xs font-medium text-slate-300 hover:border-cyan-400/40 hover:text-cyan-200"
          >
            <RotateCcw className="h-3.5 w-3.5" />
            Reset to Defaults
          </button>
        </div>

        {/* Illustrative Preset Scenarios */}
        <div className="mt-5 border-t border-slate-800/80 pt-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <p className="text-xs font-semibold tracking-wider text-slate-300 uppercase">
              Illustrative Input Scenarios
            </p>
            <span className="text-[11px] text-slate-400">
              Illustrative input presets only — not confirmed attacks or
              hardcoded verdicts
            </span>
          </div>

          <div className="mt-3 grid grid-cols-1 gap-2.5 sm:grid-cols-2 lg:grid-cols-5">
            {SIMULATION_PRESETS.map((preset) => {
              const isSelected = scenarioName === preset.name
              return (
                <button
                  key={preset.id}
                  type="button"
                  onClick={() => applyPreset(preset)}
                  className={`rounded-xl border p-3 text-left transition-all ${
                    isSelected
                      ? 'border-cyan-400/50 bg-cyan-500/15 shadow-[0_0_16px_-6px_rgba(34,211,238,0.45)]'
                      : 'border-slate-800 bg-slate-950/65 hover:border-slate-600'
                  }`}
                >
                  <p className="text-xs font-semibold text-slate-100">
                    {preset.name}
                  </p>
                  <p className="mt-1 line-clamp-2 text-[10px] leading-relaxed text-slate-400">
                    {preset.description}
                  </p>
                </button>
              )
            })}
          </div>
        </div>
      </section>

      {connectionStatus !== 'connected' && (
        <div className="flex items-start gap-3 rounded-2xl border border-amber-500/35 bg-amber-950/25 px-5 py-3.5 text-xs text-amber-200">
          <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-amber-300" />
          <span>
            Backend is disconnected. Start FastAPI at{' '}
            <code>http://127.0.0.1:8000</code> and click Retry in the top bar
            to run dual-engine simulations.
          </span>
        </div>
      )}

      {/* Main Split: Left = 42-Feature Builder, Right = Dual Results + Charts */}
      <div className="grid grid-cols-1 gap-6 xl:grid-cols-12">
        {/* Left: Feature Controls & Threshold */}
        <form
          onSubmit={runDualSimulation}
          className="space-y-4 xl:col-span-6"
        >
          <section className="neon-panel rounded-2xl p-5">
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-800/80 pb-3">
              <div>
                <h3 className="text-sm font-semibold text-slate-100">
                  42-Feature Traffic Builder
                </h3>
                <p className="text-[11px] text-slate-400">
                  Scenario:{' '}
                  <span className="text-cyan-300">{scenarioName}</span>
                </p>
              </div>
              {Object.keys(fieldErrors).length > 0 && (
                <span className="text-xs text-rose-300">
                  {Object.keys(fieldErrors).length} invalid field(s)
                </span>
              )}
            </div>

            {/* Section Tabs */}
            <div className="mt-4 flex flex-wrap gap-1.5">
              {FEATURE_SECTIONS.map((sec) => {
                const secErrors = sec.fields.filter(
                  (f) => fieldErrors[f.key],
                ).length
                return (
                  <button
                    key={sec.id}
                    type="button"
                    onClick={() => setActiveSectionId(sec.id)}
                    className={`inline-flex items-center gap-1.5 rounded-lg border px-2.5 py-1.5 text-xs font-medium transition-colors ${
                      activeSectionId === sec.id
                        ? 'border-cyan-400/50 bg-cyan-500/15 text-cyan-200'
                        : 'border-slate-800 bg-slate-950/70 text-slate-400 hover:text-slate-200'
                    }`}
                  >
                    <span>{sec.title}</span>
                    {secErrors > 0 && (
                      <span className="rounded-full bg-rose-500/30 px-1.5 text-[10px] text-rose-200">
                        {secErrors}
                      </span>
                    )}
                  </button>
                )
              })}
            </div>

            {/* Active Section Inputs */}
            <div className="mt-4">
              <p className="text-xs text-slate-400">
                {activeSection.subtitle}
              </p>

              <div className="mt-3 grid grid-cols-1 gap-3 sm:grid-cols-2">
                {activeSection.fields.map((field) => {
                  const err = fieldErrors[field.key]
                  const tip = FEATURE_TOOLTIPS[field.key]
                  return (
                    <div key={field.key}>
                      <div className="flex items-center justify-between gap-1">
                        <label
                          htmlFor={`sim-${field.key}`}
                          className="truncate text-[11px] font-medium text-slate-300"
                        >
                          {field.label}
                        </label>
                        {tip && (
                          <span title={tip} className="text-slate-500">
                            <Info className="h-3 w-3" />
                          </span>
                        )}
                      </div>

                      {field.type === 'select' && field.options ? (
                        <select
                          id={`sim-${field.key}`}
                          value={formValues[field.key] ?? ''}
                          onChange={(e) => {
                            const val = e.target.value
                            setFormValues((prev) => ({
                              ...prev,
                              [field.key]: val,
                            }))
                            setScenarioName('Custom Scenario')
                          }}
                          className="mt-1 w-full rounded-xl border border-slate-800 bg-slate-950/75 px-3 py-1.5 text-xs text-slate-100 focus:border-cyan-400/60 focus:outline-none"
                        >
                          {field.options.map((opt) => (
                            <option key={opt} value={opt}>
                              {opt}
                            </option>
                          ))}
                        </select>
                      ) : (
                        <input
                          id={`sim-${field.key}`}
                          type="number"
                          step="any"
                          value={formValues[field.key] ?? ''}
                          onChange={(e) => {
                            const val = e.target.value
                            setFormValues((prev) => ({
                              ...prev,
                              [field.key]: val,
                            }))
                            setFieldErrors((prev) => {
                              const next = { ...prev }
                              delete next[field.key]
                              return next
                            })
                            setScenarioName('Custom Scenario')
                          }}
                          className={`mt-1 w-full rounded-xl border bg-slate-950/75 px-3 py-1.5 font-mono text-xs text-slate-100 focus:outline-none ${
                            err
                              ? 'border-rose-500/70'
                              : 'border-slate-800 focus:border-cyan-400/60'
                          }`}
                        />
                      )}

                      {err && (
                        <p className="mt-1 text-[10px] text-rose-400">{err}</p>
                      )}
                    </div>
                  )
                })}
              </div>
            </div>
          </section>

          {/* Anomaly Sensitivity Control + Run Dual Simulation */}
          <section className="neon-panel rounded-2xl p-5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2 text-xs font-medium text-slate-200">
                <SlidersHorizontal className="h-4 w-4 text-violet-300" />
                <span>
                  Anomaly Cutoff Threshold:{' '}
                  <strong className="font-mono text-violet-300">
                    {threshold.toFixed(2)}
                  </strong>
                </span>
              </div>

              {effectiveAnomaly && (
                <span className="text-[11px] text-slate-400">
                  Recalculated locally (score unchanged)
                </span>
              )}
            </div>

            <input
              aria-label="Simulation anomaly cutoff threshold"
              type="range"
              min={0.15}
              max={0.9}
              step={0.05}
              value={threshold}
              onChange={(e) => setThreshold(Number(e.target.value))}
              className="mt-2.5 w-full accent-violet-400"
            />
            <div className="flex justify-between text-[10px] text-slate-500">
              <span>0.15 (High Sensitivity)</span>
              <span>0.55 (Balanced)</span>
              <span>0.90 (Strict)</span>
            </div>

            <div className="mt-4 flex justify-end">
              <button
                type="submit"
                disabled={isRunning || connectionStatus !== 'connected'}
                className="inline-flex w-full items-center justify-center gap-2 rounded-xl border border-cyan-400/40 bg-gradient-to-r from-cyan-500/25 via-sky-500/20 to-violet-500/25 px-5 py-2.5 text-xs font-semibold text-cyan-100 shadow-[0_0_20px_-6px_rgba(34,211,238,0.55)] hover:border-cyan-300 disabled:cursor-not-allowed disabled:opacity-45 sm:w-auto"
              >
                {isRunning ? (
                  <Loader2 className="h-4 w-4 animate-spin" />
                ) : (
                  <Play className="h-4 w-4" />
                )}
                {isRunning ? 'Running Both Engines...' : 'Run Dual Simulation'}
              </button>
            </div>
          </section>
        </form>

        {/* Right: Dual Detection Results & Visualizations */}
        <div className="space-y-6 xl:col-span-6">
          {apiError && (
            <div className="flex items-start gap-2.5 rounded-2xl border border-rose-500/35 bg-rose-950/35 px-4 py-3 text-xs text-rose-200">
              <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-rose-300" />
              <span>{apiError}</span>
            </div>
          )}

          {/* Side-by-Side Engine Cards */}
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            {/* Engine A: XGBoost */}
            <section className="neon-panel rounded-2xl p-5">
              <div className="flex items-center justify-between">
                <span className="inline-flex items-center gap-1.5 text-[11px] font-semibold tracking-wider text-cyan-300 uppercase">
                  <Cpu className="h-3.5 w-3.5" />
                  Engine A · XGBoost
                </span>
                {xgbResult && (
                  <span
                    className={`rounded-full border px-2.5 py-0.5 text-[10px] font-semibold ${RISK_BADGE_STYLES[xgbResult.risk_level]}`}
                  >
                    {xgbResult.risk_level} Risk
                  </span>
                )}
              </div>

              {xgbResult ? (
                <div className="mt-4 space-y-3">
                  <div className="flex items-center gap-2">
                    {xgbResult.prediction === 'Attack' ? (
                      <ShieldAlert className="h-6 w-6 text-rose-400" />
                    ) : (
                      <ShieldCheck className="h-6 w-6 text-emerald-400" />
                    )}
                    <span
                      className={`text-2xl font-bold ${
                        xgbResult.prediction === 'Attack'
                          ? 'text-rose-300'
                          : 'text-emerald-300'
                      }`}
                    >
                      {xgbResult.prediction}
                    </span>
                  </div>

                  <div>
                    <div className="flex justify-between text-xs text-slate-300">
                      <span>Attack Probability</span>
                      <span className="font-mono font-semibold text-cyan-200">
                        {(xgbResult.attack_probability * 100).toFixed(2)}%
                      </span>
                    </div>
                    <div className="mt-1.5 h-2.5 overflow-hidden rounded-full bg-slate-800">
                      <div
                        className="h-full rounded-full bg-gradient-to-r from-cyan-400 to-rose-400"
                        style={{
                          width: `${Math.min(100, Math.max(2, xgbResult.attack_probability * 100))}%`,
                        }}
                      />
                    </div>
                  </div>
                </div>
              ) : (
                <p className="mt-6 text-xs text-slate-400">
                  Run simulation to view supervised XGBoost classification.
                </p>
              )}
            </section>

            {/* Engine B: Statistical Anomaly */}
            <section className="neon-panel rounded-2xl p-5">
              <div className="flex items-center justify-between">
                <span className="inline-flex items-center gap-1.5 text-[11px] font-semibold tracking-wider text-violet-300 uppercase">
                  <Radar className="h-3.5 w-3.5" />
                  Engine B · Anomaly
                </span>
                {effectiveAnomaly && (
                  <span
                    className={`rounded-full border px-2.5 py-0.5 text-[10px] font-semibold ${SEVERITY_BADGE_STYLES[effectiveAnomaly.severity]}`}
                  >
                    {effectiveAnomaly.severity}
                  </span>
                )}
              </div>

              {effectiveAnomaly ? (
                <div className="mt-4 space-y-3">
                  <div className="flex items-center gap-2">
                    {effectiveAnomaly.classification === 'Anomalous' ? (
                      <AlertOctagon className="h-6 w-6 text-rose-400" />
                    ) : (
                      <ShieldCheck className="h-6 w-6 text-emerald-400" />
                    )}
                    <span
                      className={`text-2xl font-bold ${
                        effectiveAnomaly.classification === 'Anomalous'
                          ? 'text-rose-300'
                          : 'text-emerald-300'
                      }`}
                    >
                      {effectiveAnomaly.classification}
                    </span>
                  </div>

                  <div>
                    <div className="flex justify-between text-xs text-slate-300">
                      <span>
                        Anomaly Score (Cutoff {threshold.toFixed(2)})
                      </span>
                      <span className="font-mono font-semibold text-violet-200">
                        {(effectiveAnomaly.anomaly_score * 100).toFixed(2)}%
                      </span>
                    </div>
                    <div className="mt-1.5 h-2.5 overflow-hidden rounded-full bg-slate-800">
                      <div
                        className="h-full rounded-full bg-gradient-to-r from-emerald-400 via-amber-400 to-violet-500"
                        style={{
                          width: `${Math.min(100, Math.max(2, effectiveAnomaly.anomaly_score * 100))}%`,
                        }}
                      />
                    </div>
                  </div>
                </div>
              ) : (
                <p className="mt-6 text-xs text-slate-400">
                  Run simulation to view unsupervised Log-MAD anomaly score.
                </p>
              )}
            </section>
          </div>

          {/* Non-Comparability Explanation */}
          <div className="rounded-xl border border-slate-800 bg-slate-950/65 px-4 py-3 text-[11px] leading-relaxed text-slate-400">
            <strong className="text-slate-200">Note:</strong> XGBoost attack
            probability (supervised classification trained on labeled UNSW-NB15
            attacks) and Statistical Anomaly Score (unsupervised Log-MAD
            distance from training medians) measure fundamentally different
            signals and are not directly comparable on the same scale.
          </div>

          {/* Visualizations when results exist */}
          {xgbResult && effectiveAnomaly && (
            <>
              <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
                <section className="neon-panel rounded-2xl p-4">
                  <h4 className="text-xs font-semibold tracking-wider text-slate-200 uppercase">
                    Engine Output Comparison (%)
                  </h4>
                  <div className="mt-3 h-48">
                    <ResponsiveContainer width="100%" height="100%">
                      <BarChart data={comparisonData}>
                        <CartesianGrid strokeDasharray="3 3" stroke="#1e293b" />
                        <XAxis
                          dataKey="engine"
                          stroke="#94a3b8"
                          tick={{ fontSize: 10 }}
                        />
                        <YAxis
                          domain={[0, 100]}
                          stroke="#94a3b8"
                          tick={{ fontSize: 10 }}
                        />
                        <Tooltip contentStyle={TOOLTIP_STYLE} />
                        <Bar dataKey="scorePct" name="Score (%)" radius={[6, 6, 0, 0]}>
                          {comparisonData.map((item) => (
                            <Cell key={item.engine} fill={item.fill} />
                          ))}
                        </Bar>
                      </BarChart>
                    </ResponsiveContainer>
                  </div>
                </section>

                <section className="neon-panel rounded-2xl p-4">
                  <h4 className="text-xs font-semibold tracking-wider text-slate-200 uppercase">
                    Top Anomaly Contributors (Robust Z)
                  </h4>
                  <div className="mt-3 h-48">
                    <ResponsiveContainer width="100%" height="100%">
                      <BarChart
                        data={contributorChartData}
                        layout="vertical"
                        margin={{ left: 8, right: 12 }}
                      >
                        <CartesianGrid strokeDasharray="3 3" stroke="#1e293b" />
                        <XAxis
                          type="number"
                          stroke="#94a3b8"
                          tick={{ fontSize: 10 }}
                        />
                        <YAxis
                          type="category"
                          dataKey="feature"
                          width={85}
                          stroke="#94a3b8"
                          tick={{ fontSize: 10 }}
                        />
                        <Tooltip contentStyle={TOOLTIP_STYLE} />
                        <Bar
                          dataKey="robustZ"
                          name="Robust Z (σ)"
                          fill="#a78bfa"
                          radius={[0, 6, 6, 0]}
                        />
                      </BarChart>
                    </ResponsiveContainer>
                  </div>
                </section>
              </div>

              {/* Feature Comparison: Observed vs Training Median */}
              <section className="neon-panel rounded-2xl p-4">
                <h4 className="text-xs font-semibold tracking-wider text-slate-200 uppercase">
                  Top Deviating Features: Simulated vs. Training Median
                </h4>
                <div className="mt-3 h-52">
                  <ResponsiveContainer width="100%" height="100%">
                    <BarChart data={contributorChartData}>
                      <CartesianGrid strokeDasharray="3 3" stroke="#1e293b" />
                      <XAxis
                        dataKey="feature"
                        stroke="#94a3b8"
                        tick={{ fontSize: 10 }}
                      />
                      <YAxis stroke="#94a3b8" tick={{ fontSize: 10 }} />
                      <Tooltip contentStyle={TOOLTIP_STYLE} />
                      <Legend wrapperStyle={{ fontSize: '11px' }} />
                      <Bar
                        dataKey="observed"
                        name="Simulated Value"
                        fill="#22d3ee"
                        radius={[4, 4, 0, 0]}
                      />
                      <Bar
                        dataKey="baseline"
                        name="Training Median"
                        fill="#64748b"
                        radius={[4, 4, 0, 0]}
                      />
                    </BarChart>
                  </ResponsiveContainer>
                </div>
              </section>
            </>
          )}

          {/* Session-Only Simulation History */}
          <section className="neon-panel rounded-2xl p-5">
            <div className="flex items-center justify-between border-b border-slate-800/80 pb-3">
              <div>
                <h3 className="text-sm font-semibold text-slate-100">
                  Simulation History
                </h3>
                <p className="text-[11px] text-slate-400">
                  Session-only · Cleared on page reload
                </p>
              </div>
              {history.length > 0 && (
                <button
                  type="button"
                  onClick={clearSimulationHistory}
                  className="inline-flex items-center gap-1 rounded-lg border border-slate-700 bg-slate-900 px-2.5 py-1 text-[11px] text-slate-300 hover:border-rose-400/40 hover:text-rose-200"
                >
                  <Trash2 className="h-3 w-3" />
                  Clear
                </button>
              )}
            </div>

            {history.length === 0 ? (
              <div className="flex flex-col items-center justify-center py-6 text-center">
                <Clock className="h-5 w-5 text-slate-500" />
                <p className="mt-2 text-xs text-slate-400">
                  No simulations executed in this session yet.
                </p>
              </div>
            ) : (
              <ul className="mt-3 max-h-64 space-y-2 overflow-y-auto pr-1">
                {history.map((item) => (
                  <li key={item.id}>
                    <button
                      type="button"
                      onClick={() => {
                        setScenarioName(item.scenarioName)
                        setFormValues({ ...item.values })
                        setXgbResult(item.xgbResult)
                        setAnomalyResult(item.anomalyResult)
                        setThreshold(item.thresholdUsed)
                        setApiError(null)
                      }}
                      className="flex w-full items-center justify-between gap-3 rounded-xl border border-slate-800 bg-slate-950/65 px-3.5 py-2.5 text-left text-xs hover:border-cyan-400/40"
                    >
                      <div>
                        <p className="font-semibold text-slate-200">
                          {item.scenarioName}
                        </p>
                        <p className="mt-0.5 text-[10px] text-slate-500">
                          {item.timestamp} · Cutoff {item.thresholdUsed.toFixed(2)}
                        </p>
                      </div>
                      <div className="text-right font-mono text-[11px]">
                        <p
                          className={
                            item.xgbResult.prediction === 'Attack'
                              ? 'text-rose-300'
                              : 'text-emerald-300'
                          }
                        >
                          XGB: {item.xgbResult.prediction} (
                          {(item.xgbResult.attack_probability * 100).toFixed(1)}
                          %)
                        </p>
                        <p
                          className={
                            item.anomalyResult.classification === 'Anomalous'
                              ? 'text-amber-300'
                              : 'text-cyan-300'
                          }
                        >
                          ANOM: {item.anomalyResult.classification} (
                          {(item.anomalyResult.anomaly_score * 100).toFixed(1)}%)
                        </p>
                      </div>
                    </button>
                  </li>
                ))}
              </ul>
            )}
          </section>
        </div>
      </div>
    </div>
  )
}
