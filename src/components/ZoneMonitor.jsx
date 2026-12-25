import {
  GraduationCap,
  Hospital,
  AlertTriangle
} from 'lucide-react'

import { dashboardData } from '../data/demoData'
import { EmptyState, ErrorState, LoadingState } from './StateView'

export default function ZoneMonitor({
  data = dashboardData,
  loading = false,
  error = null,
  onRetry
}) {
  const items = data
    ? [
        {
          title: 'High crash zones',
          count: Number.isFinite(data.crashZones) ? data.crashZones : 0,
          icon: AlertTriangle,
          description: 'Drive with extra caution',
          tone: 'high',
          badge: 'High'
        },
        {
          title: 'School zones',
          count: Number.isFinite(data.schools) ? data.schools : 0,
          icon: GraduationCap,
          description: 'Slow down near schools',
          tone: 'medium',
          badge: 'Moderate'
        },
        {
          title: 'Hospital zones',
          count: Number.isFinite(data.hospitals) ? data.hospitals : 0,
          icon: Hospital,
          description: 'Watch for emergency vehicles',
          tone: 'neutral',
          badge: 'Monitored'
        }
      ]
    : []

  return (
    <section className="glass-panel zone-panel" aria-label="Zone Monitoring">
      <div className="panel-header">
        <div>
          <h2 className="panel-title">Zone monitoring</h2>
          <p className="panel-subtitle">Driver awareness locations</p>
        </div>
      </div>

      {loading ? (
        <LoadingState label="Loading monitored zones..." rows={3} />
      ) : error ? (
        <ErrorState
          title="Zone data unavailable"
          description={typeof error === 'string' ? error : undefined}
          onRetry={onRetry}
        />
      ) : items.length === 0 ? (
        <EmptyState
          title="No zones configured"
          description="Monitored school, hospital, and crash zones will appear here."
        />
      ) : (
        <ul className="divided-list">
          {items.map(item => {
            const Icon = item.icon

            return (
              <li className="zone-row" key={item.title}>
                <div className={`row-icon-badge tone-${item.tone}`} aria-hidden="true">
                  <Icon size={18} strokeWidth={1.8} />
                </div>

                <div className="zone-row-body">
                  <h3 className="row-title">{item.title}</h3>
                  <p className="row-subtitle">{item.description}</p>
                </div>

                <div className="zone-row-end">
                  <span className="zone-count tabular-nums">{item.count}</span>
                  <span className={`risk-pill tone-${item.tone}`}>
                    {item.badge}
                  </span>
                </div>
              </li>
            )
          })}
        </ul>
      )}
    </section>
  )
}
