import { useState } from 'react'
import { Search, X } from 'lucide-react'

import { curves } from '../data/demoData'
import { EmptyState, ErrorState, LoadingState } from './StateView'

const RISK_FILTERS = [
  { key: 'all', label: 'All' },
  { key: 'high', label: 'High' },
  { key: 'medium', label: 'Moderate' },
  { key: 'low', label: 'Lower' }
]

export default function CurveTable({
  curveList = curves,
  loading = false,
  error = null,
  onRetry,
  searchQuery,
  onSearchQueryChange,
  riskFilter: controlledFilter,
  onRiskFilterChange
}) {
  const [internalSearch, setInternalSearch] = useState('')
  const [internalFilter, setInternalFilter] = useState('all')

  const search = searchQuery !== undefined ? searchQuery : internalSearch
  const setSearch = next => {
    setInternalSearch(next)
    onSearchQueryChange?.(next)
  }

  const riskFilter = controlledFilter ?? internalFilter
  const setRiskFilter = next => {
    setInternalFilter(next)
    onRiskFilterChange?.(next)
  }

  const safeCurves = Array.isArray(curveList) ? curveList : []
  const query = search.trim().toLowerCase()

  const filtered = safeCurves.filter(curve => {
    const riskValue = String(curve?.risk ?? '').trim().toLowerCase()
    if (riskFilter !== 'all' && riskValue !== riskFilter) return false
    if (!query) return true

    const name = String(curve?.name ?? '').toLowerCase()
    const id = String(curve?.id ?? '').toLowerCase()
    return name.includes(query) || id.includes(query) || riskValue.includes(query)
  })

  return (
    <section className="glass-panel table-panel" aria-label="Priority Curve Register">
      <div className="table-toolbar">
        <div>
          <h2 className="panel-title">Priority curve register</h2>
          <p className="panel-subtitle">Locations requiring geometry and speed assessment</p>
        </div>

        <div className="table-controls">
          <div
            className="segmented-filter"
            role="group"
            aria-label="Filter register by risk level"
          >
            {RISK_FILTERS.map(option => (
              <button
                key={option.key}
                type="button"
                onClick={() => setRiskFilter(option.key)}
                aria-pressed={riskFilter === option.key}
                className={`segmented-btn ${riskFilter === option.key ? 'is-active' : ''}`}
              >
                {option.label}
              </button>
            ))}
          </div>

          <div className="glass-search">
            <label htmlFor="curve-register-search" className="sr-only">
              Search curves by name, ID, or risk level
            </label>
            <Search size={15} strokeWidth={1.9} aria-hidden="true" />
            <input
              id="curve-register-search"
              type="search"
              placeholder="Search name, ID, risk..."
              value={search}
              onChange={e => setSearch(e.target.value)}
            />
            {search && (
              <button
                type="button"
                className="search-clear-btn"
                aria-label="Clear search"
                onClick={() => setSearch('')}
              >
                <X size={14} strokeWidth={2} />
              </button>
            )}
          </div>
        </div>
      </div>

      {loading ? (
        <LoadingState label="Loading curve register..." rows={4} />
      ) : error ? (
        <ErrorState
          title="Curve register unavailable"
          description={typeof error === 'string' ? error : undefined}
          onRetry={onRetry}
        />
      ) : safeCurves.length === 0 ? (
        <EmptyState
          title="No curves available"
          description="Assessed curves will appear in this register once data is loaded."
        />
      ) : (
        <div className="table-scroll">
          <table className="data-table">
            <thead>
              <tr>
                <th scope="col">Location</th>
                <th scope="col">Radius</th>
                <th scope="col">Safe speed</th>
                <th scope="col">Approach speed</th>
                <th scope="col">Risk</th>
              </tr>
            </thead>
            <tbody>
              {filtered.length === 0 ? (
                <tr>
                  <td colSpan={5} className="table-empty-cell">
                    No curves matching{' '}
                    {query ? `"${search.trim()}"` : 'the selected filter'}.
                  </td>
                </tr>
              ) : (
                filtered.map((curve, index) => {
                  const name = curve?.name || 'Unnamed curve'
                  const id = curve?.id ?? `curve-${index}`
                  const risk =
                    typeof curve?.risk === 'string' && curve.risk.trim()
                      ? curve.risk.trim()
                      : 'Unknown'
                  const normalized = risk.toLowerCase()
                  const tone = ['high', 'medium', 'low'].includes(normalized)
                    ? normalized
                    : 'neutral'

                  return (
                    <tr key={id}>
                      <td>
                        <strong className="cell-primary">{name}</strong>
                        <span className="cell-sub tabular-nums">
                          {curve?.id ?? '—'}
                        </span>
                      </td>
                      <td className="tabular-nums">
                        {Number.isFinite(curve?.radius) ? `${curve.radius} m` : '—'}
                      </td>
                      <td className="tabular-nums">
                        {Number.isFinite(curve?.safeSpeed)
                          ? `${curve.safeSpeed} km/h`
                          : '—'}
                      </td>
                      <td className="tabular-nums">
                        {Number.isFinite(curve?.approachSpeed)
                          ? `${curve.approachSpeed} km/h`
                          : '—'}
                      </td>
                      <td>
                        <span className={`risk-pill tone-${tone}`}>
                          {risk}
                        </span>
                      </td>
                    </tr>
                  )
                })
              )}
            </tbody>
          </table>
        </div>
      )}
    </section>
  )
}