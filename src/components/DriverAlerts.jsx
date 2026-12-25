import {
  GraduationCap,
  Hospital,
  AlertTriangle,
  Route
} from 'lucide-react'

import { EmptyState, ErrorState, LoadingState } from './StateView'

const ICON_BY_TYPE = {
  crash: AlertTriangle,
  curve: Route,
  school: GraduationCap,
  hospital: Hospital
}

const DEFAULT_ALERTS = [
  {
    id: 'default-crash',
    title: 'High crash zone',
    message: 'Accident-prone location. Drive carefully.',
    iconType: 'crash',
    tone: 'high',
    severity: 'High'
  },
  {
    id: 'default-curve',
    title: 'Sharp curve ahead',
    message: 'Prepare to reduce speed before the bend.',
    iconType: 'curve',
    tone: 'high',
    severity: 'High'
  },
  {
    id: 'default-school',
    title: 'School zone ahead',
    message: 'Reduce speed and watch for pedestrians.',
    iconType: 'school',
    tone: 'medium',
    severity: 'Moderate'
  },
  {
    id: 'default-hospital',
    title: 'Hospital zone',
    message: 'Watch for ambulances and pedestrians.',
    iconType: 'hospital',
    tone: 'neutral',
    severity: 'Advisory'
  }
]

export default function DriverAlerts({
  alertList = DEFAULT_ALERTS,
  loading = false,
  error = null,
  onRetry
}) {
  const safeAlerts = Array.isArray(alertList) ? alertList : []

  return (
    <section className="glass-panel alerts-panel" aria-label="Driver Alert Centre">
      <div className="panel-header">
        <div>
          <h2 className="panel-title">Driver alert centre</h2>
          <p className="panel-subtitle">Road hazard notification preview</p>
        </div>
      </div>

      {loading ? (
        <LoadingState label="Loading driver alerts..." rows={4} />
      ) : error ? (
        <ErrorState
          title="Driver alerts unavailable"
          description={typeof error === 'string' ? error : undefined}
          onRetry={onRetry}
        />
      ) : safeAlerts.length === 0 ? (
        <EmptyState
          title="No active driver alerts"
          description="Hazard warnings for upcoming curves and zones will appear here."
        />
      ) : (
        <ul className="alerts-feed">
          {safeAlerts.map((alert, index) => {
            const Icon = alert.icon || ICON_BY_TYPE[alert.iconType] || AlertTriangle
            const tone = alert.tone || 'neutral'

            return (
              <li className="alert-row" key={alert.id || `${alert.title}-${index}`}>
                <div className={`row-icon-badge tone-${tone}`} aria-hidden="true">
                  <Icon size={18} strokeWidth={1.8} />
                </div>

                <div className="alert-row-body">
                  <h3 className="row-title">{alert.title}</h3>
                  <p className="row-subtitle">{alert.message}</p>
                </div>

                {alert.severity && (
                  <span className={`risk-pill tone-${tone}`}>
                    {alert.severity}
                  </span>
                )}
              </li>
            )
          })}
        </ul>
      )}
    </section>
  )
}
