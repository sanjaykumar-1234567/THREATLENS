import {
  Loader2,
  Menu,
  RefreshCw,
  Search,
  User,
  Wifi,
  WifiOff,
} from 'lucide-react'
import { useBackend } from '../../context/useBackend'

interface TopNavProps {
  pageTitle: string
  pageDescription: string
  onOpenMobileMenu: () => void
}

export function TopNav({
  pageTitle,
  pageDescription,
  onOpenMobileMenu,
}: TopNavProps) {
  const { connectionStatus, health, healthError, retryConnection } = useBackend()

  return (
    <header className="sticky top-0 z-30 border-b border-cyan-500/15 bg-[#060a18]/85 backdrop-blur-xl">
      <div className="flex h-16 items-center justify-between gap-4 px-4 sm:px-6 lg:px-8">
        {/* Left: mobile menu button + dynamic page title */}
        <div className="flex min-w-0 items-center gap-3">
          <button
            type="button"
            onClick={onOpenMobileMenu}
            aria-label="Open navigation menu"
            className="inline-flex h-9 w-9 items-center justify-center rounded-xl border border-slate-800 bg-slate-900/80 text-slate-300 hover:border-cyan-400/40 hover:text-cyan-200 lg:hidden"
          >
            <Menu className="h-5 w-5" />
          </button>

          <div className="min-w-0">
            <h1 className="truncate text-base font-semibold tracking-tight text-slate-100 sm:text-lg">
              {pageTitle}
            </h1>
            <p className="hidden truncate text-xs text-slate-400 md:block">
              {pageDescription}
            </p>
          </div>
        </div>

        {/* Right: search bar, live backend status + retry, profile placeholder */}
        <div className="flex items-center gap-2.5 sm:gap-3">
          {/* Search interface */}
          <div className="relative hidden sm:block">
            <Search className="pointer-events-none absolute top-1/2 left-3 h-4 w-4 -translate-y-1/2 text-slate-500" />
            <input
              type="search"
              placeholder="Search traffic, features, models..."
              aria-label="Search dashboard"
              className="w-52 rounded-xl border border-slate-800 bg-slate-950/70 py-1.5 pr-12 pl-9 text-xs text-slate-200 placeholder:text-slate-500 focus:border-cyan-400/60 focus:ring-2 focus:ring-cyan-500/20 focus:outline-none lg:w-64"
            />
            <kbd className="pointer-events-none absolute top-1/2 right-2.5 -translate-y-1/2 rounded border border-slate-700 bg-slate-900 px-1.5 py-0.5 text-[10px] font-medium text-slate-400">
              /
            </kbd>
          </div>

          {/* Live backend connection indicator */}
          {connectionStatus === 'checking' && (
            <div className="inline-flex items-center gap-2 rounded-full border border-cyan-500/30 bg-cyan-500/10 px-3 py-1.5 text-xs font-medium text-cyan-200">
              <Loader2 className="h-3.5 w-3.5 animate-spin text-cyan-300" />
              <span className="hidden md:inline">Checking API...</span>
            </div>
          )}

          {connectionStatus === 'connected' && (
            <div
              title={
                health?.feature_count
                  ? `Connected · ${health.feature_count} features loaded (XGBoost ${health.xgboost_version ?? ''})`
                  : 'Connected to FastAPI backend'
              }
              className="inline-flex items-center gap-2 rounded-full border border-emerald-400/30 bg-emerald-500/10 px-3 py-1.5 text-xs font-medium text-emerald-200"
            >
              <Wifi className="h-3.5 w-3.5 text-emerald-300" />
              <span className="hidden md:inline">Connected</span>
            </div>
          )}

          {connectionStatus === 'disconnected' && (
            <div className="flex items-center gap-1.5">
              <div
                title={healthError || 'FastAPI backend unreachable'}
                className="inline-flex items-center gap-2 rounded-full border border-rose-500/35 bg-rose-500/10 px-3 py-1.5 text-xs font-medium text-rose-200"
              >
                <WifiOff className="h-3.5 w-3.5 text-rose-300" />
                <span className="hidden md:inline">Disconnected</span>
              </div>
              <button
                type="button"
                onClick={() => void retryConnection()}
                title="Retry backend connection"
                aria-label="Retry backend connection"
                className="inline-flex items-center gap-1 rounded-full border border-cyan-400/35 bg-cyan-500/10 px-2.5 py-1.5 text-xs font-medium text-cyan-200 transition-colors hover:bg-cyan-500/20"
              >
                <RefreshCw className="h-3 w-3" />
                <span className="hidden sm:inline">Retry</span>
              </button>
            </div>
          )}

          {/* Profile / avatar placeholder */}
          <button
            type="button"
            aria-label="Analyst profile placeholder"
            className="flex h-9 items-center gap-2.5 rounded-xl border border-slate-800 bg-slate-900/80 px-2.5 text-left transition-colors hover:border-violet-400/40"
          >
            <div className="flex h-6 w-6 items-center justify-center rounded-lg bg-gradient-to-br from-cyan-500/30 to-violet-500/30 text-cyan-200">
              <User className="h-3.5 w-3.5" />
            </div>
            <div className="hidden xl:block">
              <p className="text-xs font-medium text-slate-200">SOC Analyst</p>
              <p className="text-[10px] text-slate-400">Local Session</p>
            </div>
          </button>
        </div>
      </div>
    </header>
  )
}
