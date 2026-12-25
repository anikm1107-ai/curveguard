import { AlertCircle, Inbox, RefreshCw } from 'lucide-react'

export function LoadingState({
  label = 'Loading road safety data...',
  rows = 3
}) {
  return (
    <div
      className="state-view state-loading"
      role="status"
      aria-live="polite"
      aria-label={label}
    >
      <div className="state-skeleton-group" aria-hidden="true">
        {Array.from({ length: rows }).map((_, index) => (
          <div
            key={index}
            className="state-skeleton-bar"
            style={{ width: index === rows - 1 ? '68%' : '100%' }}
          />
        ))}
      </div>
      <p className="state-caption">{label}</p>
    </div>
  )
}

export function EmptyState({
  title = 'No records available',
  description = 'Data will appear here once road segments or alerts are loaded.',
  actionLabel,
  onAction
}) {
  return (
    <div className="state-view" role="status">
      <div className="state-icon" aria-hidden="true">
        <Inbox size={20} strokeWidth={1.75} />
      </div>
      <h4 className="state-title">{title}</h4>
      <p className="state-description">{description}</p>
      {actionLabel && onAction && (
        <button
          type="button"
          onClick={onAction}
          className="btn-accent"
        >
          {actionLabel}
        </button>
      )}
    </div>
  )
}

export function ErrorState({
  title = 'Unable to load data',
  description = 'Check your connection or backend service and try again.',
  onRetry
}) {
  return (
    <div className="state-view state-error" role="alert">
      <div className="state-icon is-error" aria-hidden="true">
        <AlertCircle size={20} strokeWidth={1.75} />
      </div>
      <h4 className="state-title">{title}</h4>
      <p className="state-description">{description}</p>
      {onRetry && (
        <button
          type="button"
          onClick={onRetry}
          className="btn-accent"
        >
          <RefreshCw size={14} strokeWidth={2} />
          Retry
        </button>
      )}
    </div>
  )
}
