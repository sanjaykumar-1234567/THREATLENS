import { Shield, X } from 'lucide-react'
import { NavLink } from 'react-router-dom'
import { NAV_ITEMS } from '../../config/navigation'
import { useBackend } from '../../context/useBackend'

interface SidebarProps {
  mobileOpen: boolean
  onClose: () => void
}

export function Sidebar({ mobileOpen, onClose }: SidebarProps) {
  const { connectionStatus, health } = useBackend()

  const statusBadge =
    connectionStatus === 'connected'
      ? {
          label: 'Connected',
          classes: 'border-emerald-400/30 bg-emerald-500/15 text-emerald-300',
          note: health?.feature_count
            ? `FastAPI online · ${health.feature_count} features ready.`
            : 'FastAPI online and model loaded.',
        }
      : connectionStatus === 'checking'
        ? {
            label: 'Checking',
            classes: 'border-cyan-400/30 bg-cyan-500/15 text-cyan-300',
            note: 'Verifying FastAPI health endpoint...',
          }
        : {
            label: 'Disconnected',
            classes: 'border-rose-400/30 bg-rose-500/15 text-rose-300',
            note: 'Start FastAPI on 127.0.0.1:8000 and click Retry.',
          }

  const sidebarContent = (
    <div className="flex h-full flex-col border-r border-cyan-500/15 bg-[#060a19]/95 backdrop-blur-xl">
      {/* Brand header */}
      <div className="flex h-16 items-center justify-between border-b border-slate-800/80 px-5">
        <NavLink
          to="/"
          onClick={onClose}
          className="flex items-center gap-3 focus:outline-none"
        >
          <div className="relative flex h-9 w-9 items-center justify-center rounded-xl border border-cyan-400/40 bg-gradient-to-br from-cyan-500/25 via-sky-500/15 to-violet-600/25 shadow-[0_0_20px_-4px_rgba(34,211,238,0.55)]">
            <Shield className="h-5 w-5 text-cyan-300" />
          </div>
          <div>
            <span className="block bg-gradient-to-r from-cyan-300 via-sky-300 to-violet-300 bg-clip-text text-base font-bold tracking-wider text-transparent">
              THREATLENS
            </span>
            <span className="block text-[10px] font-medium tracking-widest text-slate-400 uppercase">
              Cyber Defense AI
            </span>
          </div>
        </NavLink>

        <button
          type="button"
          onClick={onClose}
          aria-label="Close navigation menu"
          className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-800/80 hover:text-slate-100 lg:hidden"
        >
          <X className="h-5 w-5" />
        </button>
      </div>

      {/* Navigation links */}
      <nav className="flex-1 space-y-1 overflow-y-auto px-3 py-5" aria-label="Primary">
        <p className="px-3 pb-2 text-[10px] font-semibold tracking-widest text-slate-500 uppercase">
          Security Modules
        </p>

        {NAV_ITEMS.map((item) => {
          const Icon = item.icon
          return (
            <NavLink
              key={item.id}
              to={item.path}
              end={item.path === '/'}
              onClick={onClose}
              className={({ isActive }) =>
                [
                  'group relative flex items-center gap-3 rounded-xl px-3.5 py-2.5 text-sm font-medium transition-all duration-150',
                  isActive
                    ? 'border border-cyan-400/35 bg-gradient-to-r from-cyan-500/15 via-sky-500/10 to-violet-500/10 text-cyan-200 shadow-[0_0_18px_-6px_rgba(34,211,238,0.45)]'
                    : 'border border-transparent text-slate-400 hover:border-slate-800 hover:bg-slate-900/70 hover:text-slate-100',
                ].join(' ')
              }
            >
              {({ isActive }) => (
                <>
                  <Icon
                    className={[
                      'h-4 w-4 shrink-0 transition-colors',
                      isActive
                        ? 'text-cyan-300'
                        : 'text-slate-400 group-hover:text-cyan-300',
                    ].join(' ')}
                  />
                  <span className="truncate">{item.label}</span>
                  {isActive && (
                    <span className="ml-auto h-1.5 w-1.5 rounded-full bg-cyan-300 shadow-[0_0_8px_rgba(34,211,238,0.9)]" />
                  )}
                </>
              )}
            </NavLink>
          )
        })}
      </nav>

      {/* Honest live backend status footer */}
      <div className="border-t border-slate-800/80 p-4">
        <div className="rounded-xl border border-violet-500/20 bg-gradient-to-br from-violet-500/10 via-slate-900/80 to-cyan-500/5 p-3">
          <div className="flex items-center justify-between">
            <span className="text-[11px] font-semibold tracking-wide text-slate-200">
              Inference Engine
            </span>
            <span
              className={`rounded-full border px-2 py-0.5 text-[10px] font-medium ${statusBadge.classes}`}
            >
              {statusBadge.label}
            </span>
          </div>
          <p className="mt-1.5 text-[11px] leading-relaxed text-slate-400">
            {statusBadge.note}
          </p>
        </div>
      </div>
    </div>
  )

  return (
    <>
      {/* Desktop fixed sidebar */}
      <aside className="hidden w-68 shrink-0 lg:block">{sidebarContent}</aside>

      {/* Mobile slide-over drawer */}
      {mobileOpen && (
        <div className="fixed inset-0 z-50 flex lg:hidden">
          <div
            className="fixed inset-0 bg-slate-950/75 backdrop-blur-sm"
            onClick={onClose}
            aria-hidden="true"
          />
          <aside className="relative z-10 w-72 max-w-[85vw]">{sidebarContent}</aside>
        </div>
      )}
    </>
  )
}
