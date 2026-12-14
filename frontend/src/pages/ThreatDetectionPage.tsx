import {
  AlertTriangle,
  Braces,
  Clock,
  Eraser,
  FileText,
  Loader2,
  Play,
  Sparkles,
} from 'lucide-react'
import { useState, type FormEvent } from 'react'
import { ThreatAssessmentPanel } from '../components/detection/ThreatAssessmentPanel'
import { LocalExplanationPanel } from '../components/explain/LocalExplanationPanel'
import {
  createEmptyFormState,
  FEATURE_SECTIONS,
  validateFormValues,
  validateJsonPayload,
} from '../config/threatDetectionSchema'
import { useBackend } from '../context/useBackend'
import { explainPrediction, predictSingle } from '../services/api'
import type {
  LocalExplainResponse,
  PredictResponse,
  RiskLevel,
  TrafficFeatureRecord,
} from '../types/api'

type InputMode = 'form' | 'json'

interface DetectionHistoryEntry {
  id: string
  timestamp: string
  mode: InputMode
  record: TrafficFeatureRecord
  result: PredictResponse
}

const RISK_TEXT_COLORS: Record<RiskLevel, string> = {
  Low: 'text-emerald-300',
  Medium: 'text-amber-300',
  High: 'text-orange-300',
  Critical: 'text-rose-300',
}

export function ThreatDetectionPage() {
  const { connectionStatus } = useBackend()

  const [mode, setMode] = useState<InputMode>('form')
  const [formValues, setFormValues] = useState<Record<string, string>>(
    createEmptyFormState,
  )
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({})
  const [jsonInput, setJsonInput] = useState<string>('')
  const [jsonInfoNote, setJsonInfoNote] = useState<string | null>(null)

  const [isPredicting, setIsPredicting] = useState<boolean>(false)
  const [apiError, setApiError] = useState<string | null>(null)
  const [activeResult, setActiveResult] = useState<PredictResponse | null>(null)
  const [activeRecord, setActiveRecord] = useState<TrafficFeatureRecord | null>(
    null,
  )
  const [activeTimestamp, setActiveTimestamp] = useState<string | undefined>(
    undefined,
  )
  const [localExplanation, setLocalExplanation] =
    useState<LocalExplainResponse | null>(null)
  const [isExplaining, setIsExplaining] = useState<boolean>(false)
  const [explainError, setExplainError] = useState<string | null>(null)

  // Session-only history (never persisted or fabricated)
  const [history, setHistory] = useState<DetectionHistoryEntry[]>([])

  const executePrediction = async (
    record: TrafficFeatureRecord,
    sourceMode: InputMode,
  ) => {
    setIsPredicting(true)
    setApiError(null)

    try {
      const response = await predictSingle(record)
      const now = new Date().toLocaleTimeString()

      setActiveResult(response)
      setActiveRecord(record)
      setActiveTimestamp(now)
      setLocalExplanation(null)
      setExplainError(null)

      const entry: DetectionHistoryEntry = {
        id: `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
        timestamp: now,
        mode: sourceMode,
        record,
        result: response,
      }
      setHistory((prev) => [entry, ...prev])
    } catch (err) {
      setApiError(
        err instanceof Error ? err.message : 'Prediction request failed.',
      )
    } finally {
      setIsPredicting(false)
    }
  }

  const handleFormSubmit = (e: FormEvent) => {
    e.preventDefault()
    setApiError(null)

    const { errors, record } = validateFormValues(formValues)
    setFieldErrors(errors)

    if (!record) {
      setApiError(
        `Please fix ${Object.keys(errors).length} invalid or missing field(s) before running detection.`,
      )
      return
    }

    void executePrediction(record, 'form')
  }

  const handleJsonSubmit = (e: FormEvent) => {
    e.preventDefault()
    setApiError(null)
    setJsonInfoNote(null)

    const { record, strippedReferenceCols, error } =
      validateJsonPayload(jsonInput)

    if (error || !record) {
      setApiError(error || 'Invalid JSON traffic payload.')
      return
    }

    if (strippedReferenceCols.length > 0) {
      setJsonInfoNote(
        `Excluded reference column(s) before sending: ${strippedReferenceCols.join(', ')}`,
      )
    }

    void executePrediction(record, 'json')
  }

  const handleReset = () => {
    setFormValues(createEmptyFormState())
    setFieldErrors({})
    setJsonInput('')
    setJsonInfoNote(null)
    setApiError(null)
  }

  const errorCount = Object.keys(fieldErrors).length

  return (
    <div className="space-y-6">
      {/* Header & Mode Switcher */}
      <section className="neon-panel flex flex-col justify-between gap-4 rounded-2xl p-6 sm:flex-row sm:items-center">
        <div>
          <h2 className="text-lg font-semibold text-slate-100">
            Single-Record Threat Detection
          </h2>
          <p className="mt-1 text-xs text-slate-400">
            Submit all 42 UNSW-NB15 features via structured form or JSON to{' '}
            <code className="text-cyan-300">POST /api/predict</code>.
          </p>
        </div>

        <div className="inline-flex rounded-xl border border-slate-800 bg-slate-950/80 p-1">
          <button
            type="button"
            onClick={() => {
              setMode('form')
              setApiError(null)
            }}
            className={`inline-flex items-center gap-1.5 rounded-lg px-3.5 py-1.5 text-xs font-medium transition-colors ${
              mode === 'form'
                ? 'bg-cyan-500/20 text-cyan-200 shadow-[0_0_12px_-4px_rgba(34,211,238,0.5)]'
                : 'text-slate-400 hover:text-slate-200'
            }`}
          >
            <FileText className="h-3.5 w-3.5" />
            42-Feature Form
          </button>
          <button
            type="button"
            onClick={() => {
              setMode('json')
              setApiError(null)
            }}
            className={`inline-flex items-center gap-1.5 rounded-lg px-3.5 py-1.5 text-xs font-medium transition-colors ${
              mode === 'json'
                ? 'bg-violet-500/20 text-violet-200 shadow-[0_0_12px_-4px_rgba(139,92,246,0.5)]'
                : 'text-slate-400 hover:text-slate-200'
            }`}
          >
            <Braces className="h-3.5 w-3.5" />
            JSON Input
          </button>
        </div>
      </section>

      {connectionStatus !== 'connected' && (
        <div className="flex items-start gap-3 rounded-2xl border border-amber-500/35 bg-amber-950/25 px-5 py-3.5 text-xs text-amber-200">
          <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-amber-300" />
          <span>
            Backend is currently disconnected. Start FastAPI at{' '}
            <code>http://127.0.0.1:8000</code> and click Retry in the top bar
            to run predictions.
          </span>
        </div>
      )}

      {/* Main Split: Left = Input (Form/JSON), Right = Assessment + History */}
      <div className="grid grid-cols-1 gap-6 xl:grid-cols-12">
        <div className="xl:col-span-7">
          {mode === 'form' ? (
            <form onSubmit={handleFormSubmit} className="space-y-5">
              {FEATURE_SECTIONS.map((section) => (
                <section key={section.id} className="neon-panel rounded-2xl p-5">
                  <div className="border-b border-slate-800/80 pb-3">
                    <h3 className="text-sm font-semibold text-slate-100">
                      {section.title}
                    </h3>
                    <p className="mt-0.5 text-xs text-slate-400">
                      {section.subtitle}
                    </p>
                  </div>

                  <div className="mt-4 grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
                    {section.fields.map((field) => {
                      const err = fieldErrors[field.key]
                      return (
                        <div key={field.key}>
                          <label
                            htmlFor={`field-${field.key}`}
                            className="block truncate text-[11px] font-medium text-slate-300"
                          >
                            {field.label}
                          </label>

                          {field.type === 'select' && field.options ? (
                            <select
                              id={`field-${field.key}`}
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
                              }}
                              className={`mt-1 w-full rounded-xl border bg-slate-950/75 px-3 py-1.5 text-xs text-slate-100 focus:outline-none ${
                                err
                                  ? 'border-rose-500/70 focus:border-rose-400'
                                  : 'border-slate-800 focus:border-cyan-400/60'
                              }`}
                            >
                              <option value="">Select {field.key}...</option>
                              {field.options.map((opt) => (
                                <option key={opt} value={opt}>
                                  {opt}
                                </option>
                              ))}
                            </select>
                          ) : (
                            <input
                              id={`field-${field.key}`}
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
                              }}
                              placeholder="0"
                              className={`mt-1 w-full rounded-xl border bg-slate-950/75 px-3 py-1.5 font-mono text-xs text-slate-100 placeholder:text-slate-600 focus:outline-none ${
                                err
                                  ? 'border-rose-500/70 focus:border-rose-400'
                                  : 'border-slate-800 focus:border-cyan-400/60'
                              }`}
                            />
                          )}

                          {err && (
                            <p className="mt-1 text-[10px] text-rose-400">
                              {err}
                            </p>
                          )}
                        </div>
                      )
                    })}
                  </div>
                </section>
              ))}

              <div className="flex flex-wrap items-center justify-between gap-3">
                <div className="text-xs text-slate-400">
                  {errorCount > 0 && (
                    <span className="text-rose-300">
                      {errorCount} field(s) require attention
                    </span>
                  )}
                </div>

                <div className="flex items-center gap-2.5">
                  <button
                    type="button"
                    onClick={handleReset}
                    className="inline-flex items-center gap-1.5 rounded-xl border border-slate-700 bg-slate-900/80 px-3.5 py-2 text-xs font-medium text-slate-300 hover:border-slate-500"
                  >
                    <Eraser className="h-3.5 w-3.5" />
                    Clear Form
                  </button>

                  <button
                    type="submit"
                    disabled={isPredicting || connectionStatus !== 'connected'}
                    className="inline-flex items-center gap-2 rounded-xl border border-cyan-400/40 bg-gradient-to-r from-cyan-500/20 to-sky-500/20 px-4 py-2 text-xs font-semibold text-cyan-100 shadow-[0_0_18px_-6px_rgba(34,211,238,0.5)] hover:border-cyan-300 disabled:cursor-not-allowed disabled:opacity-45"
                  >
                    <Play className="h-3.5 w-3.5" />
                    {isPredicting ? 'Predicting...' : 'Run Threat Detection'}
                  </button>
                </div>
              </div>
            </form>
          ) : (
            <form onSubmit={handleJsonSubmit} className="neon-panel rounded-2xl p-5">
              <div className="border-b border-slate-800/80 pb-3">
                <h3 className="text-sm font-semibold text-slate-100">
                  JSON Traffic Record Input
                </h3>
                <p className="mt-0.5 text-xs text-slate-400">
                  Paste a JSON object with all 42 UNSW-NB15 features (for example,
                  from <code className="text-cyan-300">backend/export_sample_records.py</code>).
                  If <code className="text-cyan-300">id</code>,{' '}
                  <code className="text-cyan-300">label</code>, or{' '}
                  <code className="text-cyan-300">attack_cat</code> are present,
                  they are automatically excluded before inference.
                </p>
              </div>

              <textarea
                rows={18}
                value={jsonInput}
                onChange={(e) => setJsonInput(e.target.value)}
                placeholder='{\n  "dur": 0.000011,\n  "proto": "udp",\n  "service": "-",\n  "state": "INT",\n  ...\n}'
                className="mt-4 w-full rounded-xl border border-slate-800 bg-slate-950/80 p-3.5 font-mono text-xs text-slate-100 placeholder:text-slate-600 focus:border-violet-400/60 focus:outline-none"
              />

              {jsonInfoNote && (
                <p className="mt-2 text-xs text-violet-300">{jsonInfoNote}</p>
              )}

              <div className="mt-4 flex flex-wrap items-center justify-end gap-2.5">
                <button
                  type="button"
                  onClick={handleReset}
                  className="inline-flex items-center gap-1.5 rounded-xl border border-slate-700 bg-slate-900/80 px-3.5 py-2 text-xs font-medium text-slate-300 hover:border-slate-500"
                >
                  <Eraser className="h-3.5 w-3.5" />
                  Clear JSON
                </button>

                <button
                  type="submit"
                  disabled={isPredicting || connectionStatus !== 'connected'}
                  className="inline-flex items-center gap-2 rounded-xl border border-violet-400/40 bg-gradient-to-r from-violet-500/20 to-cyan-500/20 px-4 py-2 text-xs font-semibold text-violet-100 shadow-[0_0_18px_-6px_rgba(139,92,246,0.5)] hover:border-violet-300 disabled:cursor-not-allowed disabled:opacity-45"
                >
                  <Play className="h-3.5 w-3.5" />
                  {isPredicting ? 'Predicting...' : 'Run Threat Detection'}
                </button>
              </div>
            </form>
          )}
        </div>

        {/* Right Column: Assessment Result + Session Detection History */}
        <div className="space-y-6 xl:col-span-5">
          <ThreatAssessmentPanel
            result={activeResult}
            submittedRecord={activeRecord}
            isLoading={isPredicting}
            error={apiError}
            timestamp={activeTimestamp}
          />

          {activeResult && activeRecord && (
            <div className="space-y-3">
              <button
                type="button"
                disabled={isExplaining || connectionStatus !== 'connected'}
                onClick={async () => {
                  setIsExplaining(true)
                  setExplainError(null)
                  try {
                    const res = await explainPrediction(activeRecord, 10)
                    setLocalExplanation(res)
                  } catch (err) {
                    setExplainError(
                      err instanceof Error
                        ? err.message
                        : 'Failed to explain prediction.',
                    )
                  } finally {
                    setIsExplaining(false)
                  }
                }}
                className="inline-flex w-full items-center justify-center gap-2 rounded-xl border border-cyan-400/35 bg-cyan-500/15 px-4 py-2 text-xs font-semibold text-cyan-200 hover:bg-cyan-500/25 disabled:opacity-45"
              >
                {isExplaining ? (
                  <Loader2 className="h-4 w-4 animate-spin" />
                ) : (
                  <Sparkles className="h-4 w-4" />
                )}
                {isExplaining
                  ? 'Computing Native XGBoost Contributions...'
                  : 'Explain This Prediction'}
              </button>
              {explainError && (
                <p className="text-xs text-rose-300">{explainError}</p>
              )}
              {localExplanation && (
                <LocalExplanationPanel explanation={localExplanation} />
              )}
            </div>
          )}

          <section className="neon-panel rounded-2xl p-5">
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-800/80 pb-3">
              <div>
                <h3 className="text-sm font-semibold text-slate-100">
                  Detection History
                </h3>
                <p className="mt-0.5 text-[11px] text-slate-400">
                  Session-only · Cleared on page reload
                </p>
              </div>
              <span className="rounded-full border border-slate-700 bg-slate-900 px-2.5 py-0.5 text-[11px] text-slate-300">
                {history.length}
              </span>
            </div>

            {history.length === 0 ? (
              <div className="flex flex-col items-center justify-center py-8 text-center">
                <Clock className="h-6 w-6 text-slate-500" />
                <p className="mt-2 text-xs font-medium text-slate-300">
                  No predictions in this session
                </p>
                <p className="mt-1 text-[11px] text-slate-500">
                  Real API verdicts will appear here after you submit a record.
                </p>
              </div>
            ) : (
              <ul className="mt-3 max-h-80 space-y-2 overflow-y-auto pr-1">
                {history.map((item) => {
                  const isSelected = activeTimestamp === item.timestamp && activeResult === item.result
                  return (
                    <li key={item.id}>
                      <button
                        type="button"
                        onClick={() => {
                          setActiveResult(item.result)
                          setActiveRecord(item.record)
                          setActiveTimestamp(item.timestamp)
                          setApiError(null)
                        }}
                        className={`flex w-full items-center justify-between gap-3 rounded-xl border px-3.5 py-2.5 text-left text-xs transition-colors ${
                          isSelected
                            ? 'border-cyan-400/45 bg-cyan-500/10'
                            : 'border-slate-800 bg-slate-950/60 hover:border-slate-700'
                        }`}
                      >
                        <div className="min-w-0">
                          <div className="flex items-center gap-2">
                            <span
                              className={`font-semibold ${
                                item.result.prediction === 'Attack'
                                  ? 'text-rose-300'
                                  : 'text-emerald-300'
                              }`}
                            >
                              {item.result.prediction}
                            </span>
                            <span className="font-mono text-[11px] text-slate-400">
                              {String(item.record.proto)}/{String(item.record.service)}/{String(item.record.state)}
                            </span>
                          </div>
                          <p className="mt-0.5 text-[10px] text-slate-500">
                            {item.timestamp} · {item.mode.toUpperCase()}
                          </p>
                        </div>

                        <div className="shrink-0 text-right">
                          <p className="font-mono font-semibold text-cyan-200">
                            {(item.result.attack_probability * 100).toFixed(2)}%
                          </p>
                          <p
                            className={`text-[10px] font-medium ${RISK_TEXT_COLORS[item.result.risk_level]}`}
                          >
                            {item.result.risk_level}
                          </p>
                        </div>
                      </button>
                    </li>
                  )
                })}
              </ul>
            )}
          </section>
        </div>
      </div>
    </div>
  )
}
