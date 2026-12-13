import type { LucideIcon } from 'lucide-react'

interface MetricCardProps {
  title: string
  value: string
  statusText: string
  icon: LucideIcon
  accent?: 'cyan' | 'blue' | 'violet' | 'emerald'
}

const ACCENT_STYLES: Record<
  NonNullable<MetricCardProps['accent']>,
  { iconBg: string; iconText: string; topBar: string }
> = {
  cyan: {
    iconBg: 'bg-cyan-500/10 border-cyan-400/25',
    iconText: 'text-cyan-300',
    topBar: 'from-cyan-400/70 via-sky-400/40 to-transparent',
  },
  blue: {
    iconBg: 'bg-sky-500/10 border-sky-400/25',
    iconText: 'text-sky-300',
    topBar: 'from-sky-400/70 via-blue-500/40 to-transparent',
  },
  violet: {
    iconBg: 'bg-violet-500/10 border-violet-400/25',
    iconText: 'text-violet-300',
    topBar: 'from-violet-400/70 via-fuchsia-500/40 to-transparent',
  },
  emerald: {
    iconBg: 'bg-emerald-500/10 border-emerald-400/25',
    iconText: 'text-emerald-300',
    topBar: 'from-emerald-400/70 via-cyan-400/40 to-transparent',
  },
}

export function MetricCard({
  title,
  value,
  statusText,
  icon: Icon,
  accent = 'cyan',
}: MetricCardProps) {
  const styles = ACCENT_STYLES[accent]

  return (
    <div className="neon-panel neon-panel-hover relative overflow-hidden rounded-2xl p-5">
      <div
        className={`pointer-events-none absolute inset-x-0 top-0 h-[2px] bg-gradient-to-r ${styles.topBar}`}
      />

      <div className="flex items-start justify-between gap-3">
        <div>
          <p className="text-xs font-medium tracking-wider text-slate-400 uppercase">
            {title}
          </p>
          <p className="mt-3 text-3xl font-semibold tracking-tight text-slate-100">
            {value}
          </p>
        </div>

        <div
          className={`flex h-11 w-11 shrink-0 items-center justify-center rounded-xl border ${styles.iconBg}`}
        >
          <Icon className={`h-5 w-5 ${styles.iconText}`} />
        </div>
      </div>

      <div className="mt-4 flex items-center gap-2 border-t border-slate-800/80 pt-3">
        <span className="h-1.5 w-1.5 rounded-full bg-slate-500" />
        <span className="text-xs text-slate-400">{statusText}</span>
      </div>
    </div>
  )
}
