import {
  Route,
  AlertTriangle,
  Activity,
  ShieldCheck,
  ArrowRight
} from 'lucide-react'

import { dashboardData, trendData } from '../data/demoData'
import { EmptyState, ErrorState, LoadingState } from './StateView'

const MINI_BARS = [46, 62, 54, 78, 68, 86]

function buildSparklinePoints(values) {
  if (!Array.isArray(values) || values.length < 2) return ''
  const max = Math.max(...values)
  const min = Math.min(...values)
  const span = max - min || 1
  return values
    .map((v, i) => {
      const x = (i / (values.length - 1)) * 120
      const y = 30 - ((v - min) / span) * 24
      return `${x.toFixed(1)},${y.toFixed(1)}`
    })
    .join(' ')
}

export default function StatCards({
  data = dashboardData,
  trend = trendData,
  loading = false,
  error = null,
  onRetry,
  onInspectHighRisk
}) {
  if (loading) {
    return (
      <section className="glass-panel" aria-label="Network summary metrics">
        <LoadingState label="Loading road network metrics..." rows={2} />
      </section>
    )
  }

  if (error) {
    return (
      <section className="glass-panel" aria-label="Network summary metrics">
        <ErrorState
          title="Could not load network metrics"
          description={typeof error === 'string' ? error : undefined}
          onRetry={onRetry}
        />
      </section>
    )
  }

  if (!data) {
    return (
      <section className="glass-panel" aria-label="Network summary metrics">
        <EmptyState
          title="No summary metrics available"
          description="Road curve counts will appear once analysis completes."
        />
      </section>
    )
  }

  const total = Number.isFinite(data.totalCurves) ? data.totalCurves : 0
  const high = Number.isFinite(data.highRisk) ? data.highRisk : 0
  const medium = Number.isFinite(data.mediumRisk) ? data.mediumRisk : 0
  const low = Number.isFinite(data.lowRisk) ? data.lowRisk : 0

  const safePercent = value =>
    total > 0 ? Math.min(100, Math.round((value / total) * 100)) : 0

  const safetyScore =
    total > 0 ? Math.round(((low + medium * 0.5) / total) * 100) : 0
  const scoreTone =
    safetyScore >= 75 ? 'low' : safetyScore >= 50 ? 'medium' : 'high'
  const scoreLabel =
    safetyScore >= 75 ? 'Strong' : safetyScore >= 50 ? 'Moderate' : 'Attention needed'

  const sparkValues = Array.isArray(trend)
    ? trend.map(item => Number(item?.value) || 0)
    : []
  const sparkPoints = buildSparklinePoints(sparkValues)

  const stats = [
    {
      title: 'Curves analysed',
      value: total,
      note: 'Across selected network',
      icon: Route,
      tone: 'neutral',
      percent: 100,
      visual: 'bars'
    },
    {
      title: 'High risk',
      value: high,
      note: 'Priority assessment',
      icon: AlertTriangle,
      tone: 'high',
      percent: safePercent(high),
      visual: 'spark'
    },
    {
      title: 'Moderate risk',
      value: medium,
      note: 'Requires monitoring',
      icon: Activity,
      tone: 'medium',
      percent: safePercent(medium),
      visual: 'bar'
    },
    {
      title: 'Lower risk',
      value: low,
      note: 'Lower assessed risk',
      icon: ShieldCheck,
      tone: 'low',
      percent: safePercent(low),
      visual: 'bar'
    }
  ]

  return (
    <div className="overview-metrics-stack">
      <section className="kpi-strip glass-panel" aria-label="Network summary metrics">
        {stats.map(stat => {
          const Icon = stat.icon

          return (
            <div className="kpi-cell" key={stat.title}>
              <div className="kpi-top">
                <span className="kpi-label">{stat.title}</span>
                <span className={`kpi-icon tone-${stat.tone}`} aria-hidden="true">
                  <Icon size={17} strokeWidth={1.8} />
                </span>
              </div>

              <div className="kpi-body-row">
                <div className={`kpi-value tabular-nums tone-${stat.tone}`}>
                  {stat.value}
                </div>

                {stat.visual === 'spark' && sparkPoints && (
                  <svg
                    className="kpi-sparkline"
                    viewBox="0 0 120 34"
                    fill="none"
                    aria-hidden="true"
                  >
                    <polyline
                      points={sparkPoints}
                      stroke="var(--risk-high)"
                      strokeWidth="2"
                      strokeLinecap="round"
                      strokeLinejoin="round"
                    />
                  </svg>
                )}

                {stat.visual === 'bars' && (
                  <div className="kpi-mini-bars" aria-hidden="true">
                    {MINI_BARS.map((height, idx) => (
                      <span
                        key={idx}
                        className={`kpi-mini-bar ${idx === 3 ? 'is-accent' : ''}`}
                        style={{ height: `${height}%` }}
                      />
                    ))}
                  </div>
                )}
              </div>

              <div className="kpi-meta">
                <span className="kpi-note">{stat.note}</span>
                {stat.tone !== 'neutral' && (
                  <span className="kpi-share tabular-nums">{stat.percent}%</span>
                )}
              </div>

              <div className="kpi-bar-track" aria-hidden="true">
                <div
                  className={`kpi-bar-fill tone-${stat.tone}`}
                  style={{ width: `${stat.percent}%` }}
                />
              </div>
            </div>
          )
        })}
      </section>

      <section
        className="glass-panel safety-score-bar"
        aria-label="Network safety score"
      >
        <div className="safety-score-main">
          <div className="safety-score-header">
            <span className="safety-score-title">Network safety index</span>
            <span className={`risk-pill tone-${scoreTone}`}>{scoreLabel}</span>
          </div>

          <div className="safety-score-value tabular-nums">
            <span>{safetyScore}</span>
            <span className="safety-score-denom">/100</span>
          </div>

          <div className="safety-score-track" aria-hidden="true">
            <div
              className={`safety-score-fill tone-${scoreTone}`}
              style={{ width: `${safetyScore}%` }}
            />
          </div>
        </div>

        <div className="safety-score-action">
          <p className="safety-score-note">
            <strong className="tabular-nums">{high}</strong> high-risk curves
            require priority speed and geometry review.
          </p>
          {onInspectHighRisk && (
            <button
              type="button"
              className="btn-accent"
              onClick={onInspectHighRisk}
            >
              Review high-risk curves
              <ArrowRight size={15} strokeWidth={2} aria-hidden="true" />
            </button>
          )}
        </div>
      </section>
    </div>
  )
}
