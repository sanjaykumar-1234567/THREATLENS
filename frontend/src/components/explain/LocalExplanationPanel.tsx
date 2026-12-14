import { CheckCircle2, Info, Sparkles } from 'lucide-react'
import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  ReferenceLine,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts'
import type { LocalExplainResponse } from '../../types/api'

interface LocalExplanationPanelProps {
  explanation: LocalExplainResponse
}

const TOOLTIP_STYLE = {
  backgroundColor: '#070b1a',
  borderColor: 'rgba(34, 211, 238, 0.35)',
  borderRadius: '12px',
  color: '#e2e8f0',
  fontSize: '12px',
}

export function LocalExplanationPanel({
  explanation,
}: LocalExplanationPanelProps) {
  const chartData = explanation.top_contributions.map((c) => ({
    feature: `${c.feature} (${c.feature_value ?? '—'})`,
    contribution: c.contribution,
  }))

  return (
    <div className="space-y-4">
      <div className="neon-panel rounded-2xl p-4">
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-800/80 pb-3">
          <div className="flex items-center gap-2">
            <Sparkles className="h-4 w-4 text-cyan-300" />
            <h4 className="text-sm font-semibold text-slate-100">
              {explanation.method}
            </h4>
          </div>
          {explanation.additivity_check.verified && (
            <span className="inline-flex items-center gap-1 rounded-full border border-emerald-400/35 bg-emerald-500/15 px-2.5 py-0.5 text-[10px] font-medium text-emerald-300">
              <CheckCircle2 className="h-3 w-3" />
              Margin Additivity Verified
            </span>
          )}
        </div>

        <div className="mt-3 grid grid-cols-2 gap-2.5 text-xs sm:grid-cols-4">
          <div className="rounded-xl border border-slate-800 bg-slate-950/65 p-2.5">
            <p className="text-[10px] text-slate-400">Verdict</p>
            <p
              className={`mt-0.5 font-semibold ${
                explanation.prediction === 'Attack'
                  ? 'text-rose-300'
                  : 'text-emerald-300'
              }`}
            >
              {explanation.prediction} (
              {(explanation.attack_probability * 100).toFixed(2)}%)
            </p>
          </div>
          <div className="rounded-xl border border-slate-800 bg-slate-950/65 p-2.5">
            <p className="text-[10px] text-slate-400">Base Bias Margin</p>
            <p className="mt-0.5 font-mono text-slate-200">
              {explanation.bias_margin.toFixed(4)}
            </p>
          </div>
          <div className="rounded-xl border border-slate-800 bg-slate-950/65 p-2.5">
            <p className="text-[10px] text-slate-400">Raw Model Margin</p>
            <p className="mt-0.5 font-mono text-cyan-200">
              {explanation.raw_margin.toFixed(4)}
            </p>
          </div>
          <div className="rounded-xl border border-slate-800 bg-slate-950/65 p-2.5">
            <p className="text-[10px] text-slate-400">Additivity Diff</p>
            <p className="mt-0.5 font-mono text-emerald-300">
              {explanation.additivity_check.abs_difference.toExponential(2)}
            </p>
          </div>
        </div>

        <div className="mt-3 flex items-start gap-2 rounded-xl border border-slate-800 bg-slate-950/60 p-3 text-[11px] text-slate-400">
          <Info className="mt-0.5 h-3.5 w-3.5 shrink-0 text-cyan-300" />
          <span>{explanation.note}</span>
        </div>
      </div>

      {/* Waterfall / Diverging Contribution Chart */}
      <div className="neon-panel rounded-2xl p-4">
        <h4 className="text-xs font-semibold tracking-wider text-slate-200 uppercase">
          Top Feature Contributions (Log-Odds Margin)
        </h4>
        <div className="mt-3 h-72">
          <ResponsiveContainer width="100%" height="100%">
            <BarChart
              data={chartData}
              layout="vertical"
              margin={{ left: 20, right: 16 }}
            >
              <CartesianGrid strokeDasharray="3 3" stroke="#1e293b" />
              <XAxis type="number" stroke="#94a3b8" tick={{ fontSize: 11 }} />
              <YAxis
                type="category"
                dataKey="feature"
                width={140}
                stroke="#94a3b8"
                tick={{ fontSize: 10 }}
              />
              <Tooltip contentStyle={TOOLTIP_STYLE} />
              <ReferenceLine x={0} stroke="#64748b" />
              <Bar dataKey="contribution" name="Margin Contribution">
                {chartData.map((entry) => (
                  <Cell
                    key={entry.feature}
                    fill={entry.contribution >= 0 ? '#f43f5e' : '#34d399'}
                  />
                ))}
              </Bar>
            </BarChart>
          </ResponsiveContainer>
        </div>
      </div>

      {/* Positive vs Negative Split */}
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
        <div className="neon-panel rounded-2xl p-4">
          <h5 className="text-xs font-semibold text-rose-300 uppercase">
            Pushing Toward Attack (+)
          </h5>
          <ul className="mt-2 space-y-1.5 text-xs">
            {explanation.top_positive_contributions.slice(0, 6).map((c) => (
              <li
                key={c.feature}
                className="flex justify-between font-mono text-slate-300"
              >
                <span>
                  {c.feature} ({String(c.feature_value)})
                </span>
                <span className="text-rose-300">
                  +{c.contribution.toFixed(4)}
                </span>
              </li>
            ))}
          </ul>
        </div>
        <div className="neon-panel rounded-2xl p-4">
          <h5 className="text-xs font-semibold text-emerald-300 uppercase">
            Pushing Toward Normal (-)
          </h5>
          <ul className="mt-2 space-y-1.5 text-xs">
            {explanation.top_negative_contributions.slice(0, 6).map((c) => (
              <li
                key={c.feature}
                className="flex justify-between font-mono text-slate-300"
              >
                <span>
                  {c.feature} ({String(c.feature_value)})
                </span>
                <span className="text-emerald-300">
                  {c.contribution.toFixed(4)}
                </span>
              </li>
            ))}
          </ul>
        </div>
      </div>
    </div>
  )
}
