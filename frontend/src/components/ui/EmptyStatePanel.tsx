import type { LucideIcon } from 'lucide-react'

interface EmptyStatePanelProps {
  title: string
  subtitle: string
  emptyTitle: string
  emptyDescription: string
  icon: LucideIcon
  heightClass?: string
  badgeText?: string
}

export function EmptyStatePanel({
  title,
  subtitle,
  emptyTitle,
  emptyDescription,
  icon: Icon,
  heightClass = 'min-h-[260px]',
  badgeText = 'No Data',
}: EmptyStatePanelProps) {
  return (
    <section className="neon-panel flex flex-col rounded-2xl p-5">
      <div className="flex flex-wrap items-start justify-between gap-3 border-b border-slate-800/80 pb-4">
        <div>
          <h3 className="text-base font-semibold text-slate-100">{title}</h3>
          <p className="mt-0.5 text-xs text-slate-400">{subtitle}</p>
        </div>

        <span className="inline-flex items-center gap-1.5 rounded-full border border-violet-400/25 bg-violet-500/10 px-2.5 py-1 text-[11px] font-medium text-violet-300">
          <span className="h-1.5 w-1.5 rounded-full bg-violet-400" />
          {badgeText}
        </span>
      </div>

      <div
        className={`bg-cyber-grid mt-4 flex flex-1 flex-col items-center justify-center rounded-xl border border-dashed border-cyan-500/20 bg-[#060a18]/70 px-6 py-10 text-center ${heightClass}`}
      >
        <div className="flex h-12 w-12 items-center justify-center rounded-2xl border border-cyan-400/25 bg-cyan-500/10 shadow-[0_0_24px_-6px_rgba(34,211,238,0.4)]">
          <Icon className="h-6 w-6 text-cyan-300" />
        </div>
        <h4 className="mt-4 text-sm font-semibold text-slate-200">{emptyTitle}</h4>
        <p className="mt-1.5 max-w-md text-xs leading-relaxed text-slate-400">
          {emptyDescription}
        </p>
      </div>
    </section>
  )
}
