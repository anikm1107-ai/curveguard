import {
  PieChart,
  Pie,
  Cell,
  Tooltip,
  ResponsiveContainer,
  AreaChart,
  Area,
  CartesianGrid,
  XAxis,
  YAxis
} from 'recharts'

import {
  dashboardData,
  trendData
} from '../data/demoData'
import { EmptyState, ErrorState, LoadingState } from './StateView'

const RISK_SERIES = [
  { key: 'highRisk', name: 'High', color: '#f05252' },
  { key: 'mediumRisk', name: 'Moderate', color: '#eab308' },
  { key: 'lowRisk', name: 'Lower', color: '#16b37d' }
]

function GlassTooltip({ active, payload, label }) {
  if (!active || !payload || payload.length === 0) return null
  const entry = payload[0]

  return (
    <div className="chart-tooltip">
      {label && <div className="chart-tooltip-label">{label}</div>}
      <div className="chart-tooltip-row tabular-nums">
        <span>{entry.name || 'Assessed curves'}</span>
        <strong>{entry.value}</strong>
      </div>
    </div>
  )
}

export default function RiskCharts({
  data = dashboardData,
  trend = trendData,
  loading = false,
  error = null,
  onRetry
}) {
  const riskData = data
    ? RISK_SERIES.map(item => ({
        name: item.name,
        value: Number.isFinite(data[item.key]) ? data[item.key] : 0,
        color: item.color
      }))
    : []

  const totalAssessed = riskData.reduce((sum, item) => sum + item.value, 0)
  const safeTrend = Array.isArray(trend) ? trend : []

  return (
    <section className="charts-grid" aria-label="Risk analytics charts">
      <div className="glass-panel chart-panel">
        <div className="panel-header compact">
          <div>
            <h2 className="panel-title">Risk distribution</h2>
            <p className="panel-subtitle">Curve classification breakdown</p>
          </div>
        </div>

        {loading ? (
          <LoadingState label="Loading distribution..." rows={3} />
        ) : error ? (
          <ErrorState
            title="Distribution unavailable"
            description={typeof error === 'string' ? error : undefined}
            onRetry={onRetry}
          />
        ) : totalAssessed === 0 ? (
          <EmptyState
            title="No classification data"
            description="Risk distribution appears once curves are assessed."
          />
        ) : (
          <>
            <div className="chart-area donut-wrap">
              <ResponsiveContainer width="100%" height="100%">
                <PieChart>
                  <Pie
                    data={riskData}
                    dataKey="value"
                    nameKey="name"
                    innerRadius={58}
                    outerRadius={84}
                    paddingAngle={4}
                    stroke="none"
                  >
                    {riskData.map(entry => (
                      <Cell key={entry.name} fill={entry.color} />
                    ))}
                  </Pie>
                  <Tooltip content={<GlassTooltip />} />
                </PieChart>
              </ResponsiveContainer>

              <div className="donut-center" aria-hidden="true">
                <span className="donut-total tabular-nums">{totalAssessed}</span>
                <span className="donut-caption">curves</span>
              </div>
            </div>

            <div className="chart-legend-row">
              {riskData.map(item => (
                <span className="legend-chip tabular-nums" key={item.name}>
                  <i
                    className="legend-dot"
                    style={{ background: item.color }}
                    aria-hidden="true"
                  />
                  {item.name}: <strong>{item.value}</strong>
                </span>
              ))}
            </div>
          </>
        )}
      </div>

      <div className="glass-panel chart-panel">
        <div className="panel-header compact">
          <div>
            <h2 className="panel-title">Risk trend</h2>
            <p className="panel-subtitle">Illustrative assessment trend</p>
          </div>
        </div>

        {loading ? (
          <LoadingState label="Loading trend..." rows={3} />
        ) : error ? (
          <ErrorState
            title="Trend unavailable"
            description={typeof error === 'string' ? error : undefined}
            onRetry={onRetry}
          />
        ) : safeTrend.length === 0 ? (
          <EmptyState
            title="No trend history"
            description="Monthly assessment trends will display here."
          />
        ) : (
          <div className="chart-area">
            <ResponsiveContainer width="100%" height="100%">
              <AreaChart
                data={safeTrend}
                margin={{ top: 10, right: 10, left: -16, bottom: 0 }}
              >
                <defs>
                  <linearGradient id="curveTrendGradient" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="5%" stopColor="var(--accent)" stopOpacity={0.34} />
                    <stop offset="95%" stopColor="var(--accent)" stopOpacity={0.02} />
                  </linearGradient>
                </defs>
                <CartesianGrid
                  stroke="var(--divider)"
                  strokeDasharray="3 3"
                  vertical={false}
                />
                <XAxis
                  dataKey="month"
                  stroke="var(--text-muted)"
                  tick={{ fill: 'var(--text-muted)', fontSize: 12 }}
                  axisLine={false}
                  tickLine={false}
                />
                <YAxis
                  stroke="var(--text-muted)"
                  tick={{ fill: 'var(--text-muted)', fontSize: 12 }}
                  axisLine={false}
                  tickLine={false}
                />
                <Tooltip content={<GlassTooltip />} />
                <Area
                  type="monotone"
                  dataKey="value"
                  name="Assessed index"
                  stroke="var(--accent)"
                  strokeWidth={2.2}
                  fill="url(#curveTrendGradient)"
                  activeDot={{ r: 5, fill: 'var(--accent)', strokeWidth: 0 }}
                />
              </AreaChart>
            </ResponsiveContainer>
          </div>
        )}
      </div>
    </section>
  )
}
