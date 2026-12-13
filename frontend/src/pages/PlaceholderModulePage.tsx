import type { NavItem } from '../types/navigation'
import { EmptyStatePanel } from '../components/ui/EmptyStatePanel'

interface PlaceholderModulePageProps {
  module: NavItem
}

export function PlaceholderModulePage({ module }: PlaceholderModulePageProps) {
  const Icon = module.icon

  return (
    <div className="space-y-6">
      <section className="neon-panel rounded-2xl p-6">
        <div className="flex items-start gap-4">
          <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl border border-cyan-400/30 bg-cyan-500/10 text-cyan-300">
            <Icon className="h-6 w-6" />
          </div>
          <div>
            <span className="inline-flex items-center rounded-full border border-violet-400/25 bg-violet-500/10 px-2.5 py-0.5 text-[11px] font-medium text-violet-300">
              Module Shell
            </span>
            <h2 className="mt-2 text-xl font-semibold text-slate-100">
              {module.label}
            </h2>
            <p className="mt-1 text-sm text-slate-400">{module.description}</p>
          </div>
        </div>
      </section>

      <EmptyStatePanel
        title={`${module.label} Workspace`}
        subtitle="Ready for backend API integration"
        emptyTitle="Awaiting Live Data & Controls"
        emptyDescription={`The ${module.label} interface shell is initialized. Backend API calls and interactive controls will be wired in the next step without fabricated data.`}
        icon={Icon}
        heightClass="min-h-[300px]"
        badgeText="Pending Integration"
      />
    </div>
  )
}
