import { Bell, CircleDot, Play, Search, Square, X } from 'lucide-react'
import LogoMark from './LogoMark'
import ThemeToggle from './ThemeToggle'
import { NAV_ITEMS } from '../constants/navigation'
import { supabase } from '../lib/supabase'

export default function Header({
  activePage,
  setActivePage,
  onOpenAlerts,
  theme,
  onToggleTheme,
  globalSearch = '',
  onGlobalSearchChange,
  demoMode = false,
  onToggleDemo,
  session,
  onOpenAuth
}) {
  const current = activePage || 'Overview'

  function handleSearchChange(value) {
    onGlobalSearchChange?.(value)
    if (value.trim() && current !== 'Road Analysis') {
      setActivePage?.('Road Analysis')
    }
  }

  return (
    <header className="shell-header">
      <div className="shell-header-top">
        <div className="mobile-brand">
          <div className="mobile-brand-mark">
            <LogoMark size={22} />
          </div>
          <span className="mobile-brand-name">CurveGuard</span>
        </div>

        <button
          type="button"
          className="desktop-brand-btn"
          onClick={() => setActivePage?.('Overview')}
          aria-label="CurveGuard — go to Overview"
        >
          CurveGuard
        </button>

        <nav
          className="header-pill-nav desktop-only-nav"
          aria-label="Primary views"
        >
          {NAV_ITEMS.map(item => {
            const Icon = item.icon
            const isActive = current === item.name

            return (
              <button
                key={item.name}
                type="button"
                onClick={() => setActivePage?.(item.name)}
                aria-current={isActive ? 'page' : undefined}
                className={`pill-nav-btn ${isActive ? 'is-active' : ''}`}
              >
                <Icon size={15} strokeWidth={1.9} aria-hidden="true" />
                <span>{item.name}</span>
              </button>
            )
          })}
        </nav>

        <div className="header-utilities">
          <div className="glass-search header-search">
            <label htmlFor="global-curve-search" className="sr-only">
              Search curves or risk levels
            </label>
            <Search size={15} strokeWidth={1.9} aria-hidden="true" />
            <input
              id="global-curve-search"
              type="search"
              placeholder="Search curves..."
              value={globalSearch}
              onChange={e => handleSearchChange(e.target.value)}
            />
            {globalSearch && (
              <button
                type="button"
                className="search-clear-btn"
                aria-label="Clear global search"
                onClick={() => onGlobalSearchChange?.('')}
              >
                <X size={14} strokeWidth={2} />
              </button>
            )}
          </div>

          {session ? (
            <button
              type="button"
              onClick={() => supabase.auth.signOut()}
              className="demo-toggle-btn"
              title="Sign out"
            >
              Sign out
            </button>
          ) : (
            <button
              type="button"
              onClick={onOpenAuth}
              className="demo-toggle-btn is-active"
              title="Sign in"
            >
              Sign in
            </button>
          )}

          <button
            type="button"
            onClick={() => onToggleDemo?.()}
            aria-pressed={demoMode}
            className={`demo-toggle-btn ${demoMode ? 'is-active' : ''}`}
            title={
              demoMode
                ? 'Stop live vehicle demo'
                : 'System online — click to try interactive vehicle demo'
            }
          >
            {demoMode ? (
              <>
                <Square size={11} strokeWidth={2.4} aria-hidden="true" />
                <span>Stop demo</span>
              </>
            ) : (
              <>
                <CircleDot
                  size={11}
                  strokeWidth={2.4}
                  className="demo-online-dot"
                  aria-hidden="true"
                />
                <span className="demo-status-prefix">System online ·</span>
                <Play size={11} strokeWidth={2.4} aria-hidden="true" />
                <span>Try demo</span>
              </>
            )}
          </button>

          <ThemeToggle theme={theme} onToggle={onToggleTheme} />

          <button
            type="button"
            className={`icon-action-btn ${
              current === 'Driver Alerts' ? 'is-active' : ''
            }`}
            aria-label="Open Driver Alerts"
            title="Driver Alerts"
            onClick={() => onOpenAlerts?.()}
          >
            <Bell size={17} strokeWidth={1.85} aria-hidden="true" />
            <span className="action-dot" aria-hidden="true" />
          </button>
        </div>
      </div>

      <nav className="mobile-pill-nav" aria-label="Dashboard sections">
        {NAV_ITEMS.map(item => {
          const Icon = item.icon
          const isActive = current === item.name

          return (
            <button
              key={item.name}
              type="button"
              onClick={() => setActivePage?.(item.name)}
              aria-current={isActive ? 'page' : undefined}
              className={`pill-nav-btn ${isActive ? 'is-active' : ''}`}
            >
              <Icon size={15} strokeWidth={1.9} aria-hidden="true" />
              <span>{item.name}</span>
            </button>
          )
        })}
      </nav>
    </header>
  )
}