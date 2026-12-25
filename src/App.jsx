import { useEffect, useMemo, useRef, useState } from 'react'
import { Clock, Loader2, MapPin, RotateCcw, Sparkles } from 'lucide-react'

import AtmosphericBackground from './components/AtmosphericBackground'
import Sidebar from './components/Sidebar'
import Header from './components/Header'
import StatCards from './components/StatCards'
import RiskMap from './components/RiskMap'
import ZoneMonitor from './components/ZoneMonitor'
import RiskCharts from './components/RiskCharts'
import CurveTable from './components/CurveTable'
import DriverAlerts from './components/DriverAlerts'
import EmergencyPanel from './components/EmergencyPanel'
import AuthPanel from './components/AuthPanel'
import { useAuth } from './hooks/useAuth'
import {
  dashboardData as demoDashboard,
  curves as demoCurves,
  zones as demoZones,
  trendData as demoTrend
} from './data/demoData'
import { analyzeRoadCorridor } from './services/aiRoadService'
import {
  getCorridorSuggestions,
  loadRecentCorridors,
  saveRecentCorridor
} from './utils/corridorSuggestions'
import { stopAlertCue, unlockAudio } from './utils/hazardEngine'

const THEME_STORAGE_KEY = 'curveguard-theme'

const DEMO_SNAPSHOT = {
  isLive: false,
  location: 'Demo Corridor (Kolkata)',
  summary: '',
  provider: 'demo',
  geniffyStatus: '',
  sources: [],
  dashboardData: demoDashboard,
  curves: demoCurves,
  zones: demoZones,
  trendData: demoTrend,
  alerts: undefined
}

function getInitialTheme() {
  if (typeof window === 'undefined') return 'dark'
  try {
    const saved = window.localStorage.getItem(THEME_STORAGE_KEY)
    if (saved === 'light' || saved === 'dark') return saved
    if (
      window.matchMedia &&
      window.matchMedia('(prefers-color-scheme: light)').matches
    ) {
      return 'light'
    }
  } catch {
    // Ignore storage access errors
  }
  return 'dark'
}

function App() {
  const { session } = useAuth()
  const [showAuth, setShowAuth] = useState(false)

  const [activePage, setActivePage] = useState('Overview')
  const [theme, setTheme] = useState(getInitialTheme)
  const [globalSearch, setGlobalSearch] = useState('')
  const [riskFilter, setRiskFilter] = useState('all')
  const [demoMode, setDemoMode] = useState(false)
  const [rideMode, setRideMode] = useState(false)

  const [roadData, setRoadData] = useState(DEMO_SNAPSHOT)
  const [corridorQuery, setCorridorQuery] = useState('')
  const [lastScannedQuery, setLastScannedQuery] = useState('')
  const [isAnalyzing, setIsAnalyzing] = useState(false)
  const [analysisError, setAnalysisError] = useState(null)
  const [showSuggestions, setShowSuggestions] = useState(false)
  const [activeSuggestionIdx, setActiveSuggestionIdx] = useState(-1)
  const [recentCorridors, setRecentCorridors] = useState(loadRecentCorridors)

  const scanWrapRef = useRef(null)

  useEffect(() => {
    document.documentElement.setAttribute('data-theme', theme)
    try {
      window.localStorage.setItem(THEME_STORAGE_KEY, theme)
    } catch {
      // Ignore storage access errors
    }
    const metaTheme = document.querySelector('meta[name="theme-color"]')
    if (metaTheme) {
      metaTheme.setAttribute('content', theme === 'light' ? '#CFE2F7' : '#070D1C')
    }
  }, [theme])

  useEffect(() => {
    function handleOutsideClick(e) {
      if (scanWrapRef.current && !scanWrapRef.current.contains(e.target)) {
        setShowSuggestions(false)
      }
    }
    document.addEventListener('mousedown', handleOutsideClick)
    return () => document.removeEventListener('mousedown', handleOutsideClick)
  }, [])

  const suggestions = useMemo(
    () => getCorridorSuggestions(corridorQuery, 6, recentCorridors),
    [corridorQuery, recentCorridors]
  )

  const summaryFilters = useMemo(
    () => [
      { key: 'all', label: 'All curves', count: roadData.dashboardData.totalCurves },
      { key: 'high', label: 'High', count: roadData.dashboardData.highRisk },
      { key: 'medium', label: 'Moderate', count: roadData.dashboardData.mediumRisk },
      { key: 'low', label: 'Lower', count: roadData.dashboardData.lowRisk }
    ],
    [roadData.dashboardData]
  )

  function toggleTheme() {
    setTheme(prev => (prev === 'dark' ? 'light' : 'dark'))
  }

  function toggleDemoMode() {
    const next = !demoMode
    setDemoMode(next)
    if (next) {
      setRideMode(false)
      unlockAudio()
      if (activePage !== 'Overview' && activePage !== 'Road Analysis') {
        setActivePage('Overview')
      }
    } else {
      stopAlertCue()
    }
  }

  function toggleRideMode() {
    const next = !rideMode
    setRideMode(next)
    if (next) {
      setDemoMode(false)
      unlockAudio()
      if (activePage !== 'Overview' && activePage !== 'Road Analysis') {
        setActivePage('Overview')
      }
    } else {
      stopAlertCue()
    }
  }

  function handleInspectHighRisk() {
    setRiskFilter('high')
    setActivePage('Road Analysis')
  }

  async function runCorridorScan(queryText) {
    const trimmed = String(queryText || '').trim()
    if (!trimmed) {
      setAnalysisError('Enter a highway, ghat road, or city name to scan.')
      return
    }

    setShowSuggestions(false)
    setActiveSuggestionIdx(-1)
    setIsAnalyzing(true)
    setAnalysisError(null)
    setLastScannedQuery(trimmed)

    try {
      const result = await analyzeRoadCorridor(trimmed)
      const nextRecents = saveRecentCorridor(result.location || trimmed)
      setRecentCorridors(nextRecents)
      setRoadData({
        isLive: true,
        ...result
      })
      setRiskFilter('all')
    } catch (err) {
      setAnalysisError(err?.message || 'Failed to analyze road corridor.')
    } finally {
      setIsAnalyzing(false)
    }
  }

  function handleSelectSuggestion(label) {
    setCorridorQuery(label)
    setShowSuggestions(false)
    setActiveSuggestionIdx(-1)
    void runCorridorScan(label)
  }

  function handleScanKeyDown(event) {
    if (!showSuggestions || suggestions.length === 0) return

    if (event.key === 'ArrowDown') {
      event.preventDefault()
      setActiveSuggestionIdx(prev => (prev + 1) % suggestions.length)
    } else if (event.key === 'ArrowUp') {
      event.preventDefault()
      setActiveSuggestionIdx(prev => (prev <= 0 ? suggestions.length - 1 : prev - 1))
    } else if (event.key === 'Escape') {
      setShowSuggestions(false)
      setActiveSuggestionIdx(-1)
    } else if (event.key === 'Enter' && activeSuggestionIdx >= 0) {
      event.preventDefault()
      handleSelectSuggestion(suggestions[activeSuggestionIdx].label)
    }
  }

  function handleScanSubmit(event) {
    event.preventDefault()
    void runCorridorScan(corridorQuery)
  }

  function handleResetToDemo() {
    setRoadData(DEMO_SNAPSHOT)
    setCorridorQuery('')
    setAnalysisError(null)
    setRiskFilter('all')
  }

  const showSummaryBar =
    activePage === 'Overview' || activePage === 'Road Analysis'

  function renderPage() {
    switch (activePage) {
      case 'Road Analysis':
        return (
          <>
            <RiskMap
              curveList={roadData.curves}
              zoneList={roadData.zones}
              loading={isAnalyzing}
              riskFilter={riskFilter}
              onRiskFilterChange={setRiskFilter}
              demoMode={demoMode}
              rideMode={rideMode}
              onToggleRide={toggleRideMode}
            />
            <RiskCharts
              data={roadData.dashboardData}
              trend={roadData.trendData}
              loading={isAnalyzing}
            />
            <CurveTable
              curveList={roadData.curves}
              loading={isAnalyzing}
              searchQuery={globalSearch}
              onSearchQueryChange={setGlobalSearch}
              riskFilter={riskFilter}
              onRiskFilterChange={setRiskFilter}
            />
          </>
        )
      case 'Driver Alerts':
        return (
          <>
            <DriverAlerts
              alertList={roadData.alerts}
              loading={isAnalyzing}
            />
            <ZoneMonitor
              data={roadData.dashboardData}
              loading={isAnalyzing}
            />
          </>
        )
      case 'Emergency Centre':
        return <EmergencyPanel />
      case 'Overview':
      default:
        return (
          <>
            <StatCards
              data={roadData.dashboardData}
              trend={roadData.trendData}
              loading={isAnalyzing}
              onInspectHighRisk={handleInspectHighRisk}
            />
            <div className="main-grid">
              <RiskMap
                curveList={roadData.curves}
                zoneList={roadData.zones}
                loading={isAnalyzing}
                riskFilter={riskFilter}
                onRiskFilterChange={setRiskFilter}
                demoMode={demoMode}
                rideMode={rideMode}
                onToggleRide={toggleRideMode}
              />
              <ZoneMonitor
                data={roadData.dashboardData}
                loading={isAnalyzing}
              />
            </div>
            <RiskCharts
              data={roadData.dashboardData}
              trend={roadData.trendData}
              loading={isAnalyzing}
            />
          </>
        )
    }
  }

  return (
    <div className="app-backdrop">
      <AtmosphericBackground theme={theme} />

      <div className="app-frame">
        <Sidebar
          activePage={activePage}
          setActivePage={setActivePage}
        />

        <div className="app-shell">
          <Header
            activePage={activePage}
            setActivePage={setActivePage}
            onOpenAlerts={() => setActivePage('Driver Alerts')}
            theme={theme}
            onToggleTheme={toggleTheme}
            globalSearch={globalSearch}
            onGlobalSearchChange={setGlobalSearch}
            demoMode={demoMode}
            onToggleDemo={toggleDemoMode}
            session={session}
            onOpenAuth={() => setShowAuth(true)}
          />

          <main className="shell-main">
            <div className="page-title-row">
              <h1 className="page-heading">{activePage}</h1>

              {showSummaryBar && (
                <div
                  className="segmented-filter summary-filter-bar"
                  role="group"
                  aria-label="Filter road network by risk severity"
                >
                  {summaryFilters.map(item => (
                    <button
                      key={item.key}
                      type="button"
                      onClick={() => setRiskFilter(item.key)}
                      aria-pressed={riskFilter === item.key}
                      className={`segmented-btn ${riskFilter === item.key ? 'is-active' : ''}`}
                    >
                      <span>{item.label}</span>
                      <span className="segmented-count tabular-nums">
                        {item.count}
                      </span>
                    </button>
                  ))}
                </div>
              )}
            </div>

            {showSummaryBar && (
              <section
                ref={scanWrapRef}
                className="glass-panel ai-scan-bar"
                aria-label="AI road corridor scan"
              >
                <form className="ai-scan-form" onSubmit={handleScanSubmit}>
                  <div className="ai-scan-autocomplete">
                    <div className="glass-search ai-scan-input-wrap">
                      <label htmlFor="ai-corridor-input" className="sr-only">
                        Enter a highway, ghat road, or city to analyze with AI
                      </label>
                      <Sparkles size={15} strokeWidth={1.9} aria-hidden="true" />
                      <input
                        id="ai-corridor-input"
                        type="text"
                        autoComplete="off"
                        role="combobox"
                        aria-expanded={showSuggestions && suggestions.length > 0}
                        aria-controls="ai-corridor-suggestions"
                        placeholder="Scan any road or city (e.g. Darjeeling Hill Cart Road, Ooty Ghat Road)..."
                        value={corridorQuery}
                        onFocus={() => setShowSuggestions(true)}
                        onChange={e => {
                          setCorridorQuery(e.target.value)
                          setShowSuggestions(true)
                          setActiveSuggestionIdx(-1)
                        }}
                        onKeyDown={handleScanKeyDown}
                        disabled={isAnalyzing}
                      />
                    </div>

                    {showSuggestions && suggestions.length > 0 && !isAnalyzing && (
                      <ul
                        id="ai-corridor-suggestions"
                        className="ai-suggestions-menu"
                        role="listbox"
                      >
                        {suggestions.map((item, idx) => (
                          <li key={item.label} role="option" aria-selected={idx === activeSuggestionIdx}>
                            <button
                              type="button"
                              className={`ai-suggestion-item ${idx === activeSuggestionIdx ? 'is-active' : ''}`}
                              onMouseDown={e => {
                                e.preventDefault()
                                handleSelectSuggestion(item.label)
                              }}
                            >
                              {item.isRecent ? (
                                <Clock size={14} strokeWidth={1.9} aria-hidden="true" />
                              ) : (
                                <MapPin size={14} strokeWidth={1.9} aria-hidden="true" />
                              )}
                              <span className="ai-suggestion-label">{item.label}</span>
                              <span className="ai-suggestion-region">{item.region}</span>
                            </button>
                          </li>
                        ))}
                      </ul>
                    )}
                  </div>

                  <button
                    type="submit"
                    className="btn-accent ai-scan-submit"
                    disabled={isAnalyzing}
                  >
                    {isAnalyzing ? (
                      <>
                        <Loader2 size={15} className="ai-spin" aria-hidden="true" />
                        <span>Scanning...</span>
                      </>
                    ) : (
                      <span>Analyze road</span>
                    )}
                  </button>

                  {roadData.isLive && (
                    <button
                      type="button"
                      className="demo-mini-btn"
                      onClick={handleResetToDemo}
                      disabled={isAnalyzing}
                    >
                      <RotateCcw size={14} aria-hidden="true" />
                      <span>Demo data</span>
                    </button>
                  )}
                </form>

                {analysisError && (
                  <p className="ai-scan-error" role="alert">
                    {analysisError}
                    {lastScannedQuery && (
                      <button
                        type="button"
                        className="ai-retry-link"
                        onClick={() => void runCorridorScan(lastScannedQuery)}
                      >
                        Retry
                      </button>
                    )}
                  </p>
                )}

                {roadData.isLive && !analysisError && (
                  <div className="ai-scan-meta">
                    <span className="risk-pill tone-low">{roadData.provider}</span>
                    <span className="ai-scan-location">
                      <strong>{roadData.location}</strong>
                      {roadData.summary ? ` — ${roadData.summary}` : ''}
                    </span>
                    {roadData.geniffyStatus === 'recalled' && (
                      <span className="risk-pill tone-neutral">Geniffy memory recalled</span>
                    )}
                  </div>
                )}
              </section>
            )}

            <div className="dashboard-content" key={activePage}>
              {renderPage()}
            </div>
          </main>

          <footer className="shell-footer">
            <span>CurveGuard · Road Safety Intelligence</span>
            <span>{roadData.isLive ? `Live AI scan · ${roadData.location}` : 'Demonstration version'}</span>
          </footer>
        </div>
      </div>

      {showAuth && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-sm p-4"
          onClick={() => setShowAuth(false)}
        >
          <div onClick={e => e.stopPropagation()}>
            <AuthPanel onClose={() => setShowAuth(false)} />
          </div>
        </div>
      )}
    </div>
  )
}

export default App