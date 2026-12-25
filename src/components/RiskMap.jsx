import { useEffect, useMemo, useRef, useState } from 'react'
import L from 'leaflet'
import {
  AlertTriangle,
  Navigation,
  Pause,
  Play,
  RotateCcw,
  Square,
  Volume2,
  VolumeX,
  X
} from 'lucide-react'
import {
  Circle,
  CircleMarker,
  MapContainer,
  Marker,
  Polyline,
  Popup,
  TileLayer,
  useMap
} from 'react-leaflet'

import { curves, zones } from '../data/demoData'
import { EmptyState, ErrorState, LoadingState } from './StateView'
import {
  DEMO_ROUTE,
  bearingDeg,
  buildRouteSegments,
  distanceMeters,
  evaluateHazard,
  playAlertCue,
  positionAlongRoute,
  stopAlertCue
} from '../utils/hazardEngine'

const DEFAULT_COLOR = '#94a3b8'

const RISK_COLORS = {
  high: '#f05252',
  medium: '#eab308',
  low: '#16b37d'
}

const FILTER_OPTIONS = [
  { key: 'all', label: 'All' },
  { key: 'high', label: 'High' },
  { key: 'medium', label: 'Moderate' },
  { key: 'low', label: 'Lower' }
]

function normalizeRisk(risk) {
  if (typeof risk !== 'string') return ''
  return risk.trim().toLowerCase()
}

function getRiskColor(risk) {
  return RISK_COLORS[normalizeRisk(risk)] ?? DEFAULT_COLOR
}

function hasValidCoords(item) {
  return (
    item != null &&
    Number.isFinite(item.lat) &&
    Number.isFinite(item.lng) &&
    item.lat >= -90 &&
    item.lat <= 90 &&
    item.lng >= -180 &&
    item.lng <= 180
  )
}

function createVehicleIcon(headingDeg, isAlert) {
  const fill = '#2563EB'
  const ring = isAlert ? '#f05252' : '#ffffff'
  const rotation = Number.isFinite(headingDeg) ? Math.round(headingDeg) : 0

  return L.divIcon({
    className: 'demo-vehicle-icon',
    iconSize: [34, 34],
    iconAnchor: [17, 17],
    html: `
      <div style="width:34px;height:34px;display:flex;align-items:center;justify-content:center;transform:rotate(${rotation}deg);filter:drop-shadow(0 3px 6px rgba(15,23,42,0.45));">
        <svg width="28" height="28" viewBox="0 0 28 28" fill="none" xmlns="http://www.w3.org/2000/svg">
          <path d="M14 2.5L23.5 23.5L14 18.8L4.5 23.5L14 2.5Z" fill="${fill}" stroke="${ring}" stroke-width="2.2" stroke-linejoin="round"/>
        </svg>
      </div>
    `
  })
}

function MapViewportUpdater({
  curves: curveItems,
  zones: zoneItems,
  demoMode,
  demoRoutePoints,
  ridePos
}) {
  const map = useMap()
  const hasLockedRideZoomRef = useRef(false)

  useEffect(() => {
    if (!ridePos) {
      hasLockedRideZoomRef.current = false
    }
  }, [ridePos])

  useEffect(() => {
    if (ridePos) {
      if (!hasLockedRideZoomRef.current) {
        hasLockedRideZoomRef.current = true
        map.flyTo([ridePos.lat, ridePos.lng], Math.max(map.getZoom(), 15), {
          duration: 0.7
        })
      } else {
        map.panTo([ridePos.lat, ridePos.lng], { animate: true, duration: 0.4 })
      }
      return
    }

    if (demoMode && demoRoutePoints.length >= 2) {
      map.fitBounds(demoRoutePoints, { padding: [32, 32], maxZoom: 14 })
      return
    }

    const points = [...curveItems, ...zoneItems].map(item => [item.lat, item.lng])
    if (points.length === 0) return

    if (points.length === 1) {
      map.flyTo(points[0], 13, { duration: 0.8 })
    } else {
      map.fitBounds(points, { padding: [36, 36], maxZoom: 14 })
    }
  }, [map, curveItems, zoneItems, demoMode, demoRoutePoints, ridePos])

  return null
}

export default function RiskMap({
  curveList = curves,
  zoneList = zones,
  loading = false,
  error = null,
  onRetry,
  riskFilter: controlledFilter,
  onRiskFilterChange,
  demoMode = false,
  rideMode = false,
  onToggleRide
}) {
  const [selected, setSelected] = useState(null)
  const [internalFilter, setInternalFilter] = useState('all')

  const [speedKmh, setSpeedKmh] = useState(65)
  const [isPaused, setIsPaused] = useState(false)
  const [isMuted, setIsMuted] = useState(false)
  const [distanceTraveled, setDistanceTraveled] = useState(0)

  const [ridePos, setRidePos] = useState(null)
  const [rideError, setRideError] = useState(null)

  const speedRef = useRef(speedKmh)
  const lastAlertKeyRef = useRef('')
  const resetOnNextStartRef = useRef(false)
  const lastGpsFixRef = useRef(null)

  useEffect(() => {
    speedRef.current = speedKmh
  }, [speedKmh])

  const validCurves = useMemo(
    () => (Array.isArray(curveList) ? curveList.filter(hasValidCoords) : []),
    [curveList]
  )
  const validZones = useMemo(
    () => (Array.isArray(zoneList) ? zoneList.filter(hasValidCoords) : []),
    [zoneList]
  )

  // Dynamically adapt Demo Mode route to whatever corridor is currently loaded
  const activeDemoRoute = useMemo(() => {
    const isDefaultKolkataDemo =
      validCurves.length === curves.length &&
      validCurves.every((c, idx) => c.id === curves[idx]?.id)
    if (isDefaultKolkataDemo || validCurves.length < 2) {
      return DEMO_ROUTE
    }
    return validCurves.map(c => [c.lat, c.lng])
  }, [validCurves])

  const routeData = useMemo(
    () => buildRouteSegments(activeDemoRoute),
    [activeDemoRoute]
  )

  useEffect(() => {
    if (!demoMode) {
      if (!rideMode) {
        stopAlertCue()
        lastAlertKeyRef.current = ''
      }
      resetOnNextStartRef.current = true
      return undefined
    }

    if (isPaused) return undefined

    let lastTime = performance.now()
    const interval = window.setInterval(() => {
      if (resetOnNextStartRef.current) {
        resetOnNextStartRef.current = false
        setDistanceTraveled(0)
        lastTime = performance.now()
        return
      }
      const now = performance.now()
      const dtSeconds = Math.min(0.25, (now - lastTime) / 1000)
      lastTime = now
      const metersPerSec = speedRef.current / 3.6
      setDistanceTraveled(prev => prev + metersPerSec * dtSeconds)
    }, 80)

    return () => window.clearInterval(interval)
  }, [demoMode, rideMode, isPaused])

  useEffect(() => {
    if (!rideMode) {
      lastGpsFixRef.current = null
      return undefined
    }

    if (typeof navigator === 'undefined' || !navigator.geolocation) {
      const timer = window.setTimeout(() => {
        setRidePos(null)
        setRideError('GPS geolocation is not supported by this browser.')
      }, 0)
      return () => window.clearTimeout(timer)
    }

    const watchId = navigator.geolocation.watchPosition(
      position => {
        const { latitude, longitude, speed, heading, accuracy } = position.coords
        const now = position.timestamp || Date.now()
        const prev = lastGpsFixRef.current

        let computedSpeedKmh = 0
        let computedHeading = prev?.heading ?? null

        if (Number.isFinite(speed) && speed >= 0) {
          computedSpeedKmh = Math.round(speed * 3.6)
        } else if (prev) {
          const dtSec = (now - prev.timestamp) / 1000
          const movedMeters = distanceMeters(prev.lat, prev.lng, latitude, longitude)
          const jitterFloor = Math.max(8, (accuracy || 15) * 0.5)
          if (dtSec >= 0.8 && movedMeters >= jitterFloor) {
            computedSpeedKmh = Math.min(160, Math.round((movedMeters / dtSec) * 3.6))
          }
        }

        if (Number.isFinite(heading) && heading >= 0) {
          computedHeading = heading
        } else if (prev) {
          const movedMeters = distanceMeters(prev.lat, prev.lng, latitude, longitude)
          if (movedMeters >= 6) {
            computedHeading = bearingDeg(prev.lat, prev.lng, latitude, longitude)
          }
        }

        const nextFix = {
          lat: latitude,
          lng: longitude,
          speedKmh: computedSpeedKmh,
          heading: computedHeading,
          accuracy: Number.isFinite(accuracy) ? Math.round(accuracy) : null,
          timestamp: now
        }

        lastGpsFixRef.current = nextFix
        setRideError(null)
        setRidePos(nextFix)
      },
      err => {
        lastGpsFixRef.current = null
        lastAlertKeyRef.current = ''
        stopAlertCue()
        setRidePos(null)

        if (err.code === 1) {
          setRideError('Location permission denied. Allow GPS access in browser settings.')
        } else if (err.code === 2) {
          setRideError('GPS signal unavailable. Move outdoors or check device location.')
        } else {
          setRideError('GPS timed out while acquiring your location. Retrying...')
        }
      },
      {
        enableHighAccuracy: true,
        maximumAge: 1000,
        timeout: 15000
      }
    )

    return () => {
      navigator.geolocation.clearWatch(watchId)
      stopAlertCue()
      lastAlertKeyRef.current = ''
      lastGpsFixRef.current = null
    }
  }, [rideMode])

  const activeRidePos = rideMode ? ridePos : null
  const activeRideError = rideMode ? rideError : null

  const demoVehiclePos = useMemo(
    () => positionAlongRoute(routeData, distanceTraveled),
    [routeData, distanceTraveled]
  )

  const activeVehicle = rideMode
    ? activeRidePos
    : demoMode
      ? { ...demoVehiclePos, speedKmh, accuracy: null }
      : null

  const evaluation = useMemo(() => {
    if (!activeVehicle) return null
    return evaluateHazard({
      lat: activeVehicle.lat,
      lng: activeVehicle.lng,
      speedKmh: activeVehicle.speedKmh,
      heading: activeVehicle.heading ?? null,
      accuracyMeters: activeVehicle.accuracy ?? null,
      curves: validCurves,
      zones: validZones
    })
  }, [activeVehicle, validCurves, validZones])

  const vehicleIcon = useMemo(
    () => createVehicleIcon(activeVehicle?.heading ?? 0, evaluation?.status === 'ALERT'),
    [activeVehicle?.heading, evaluation?.status]
  )

  useEffect(() => {
    if ((!demoMode && !rideMode) || !evaluation) return

    if (evaluation.status === 'ALERT' && evaluation.nearest) {
      const alertKey = `${evaluation.nearest.id}`
      if (lastAlertKeyRef.current !== alertKey) {
        lastAlertKeyRef.current = alertKey
        if (!isMuted) {
          playAlertCue(evaluation.nearest.spokenText)
        }
      }
    } else if (!evaluation.inRange) {
      lastAlertKeyRef.current = ''
    }
  }, [demoMode, rideMode, evaluation, isMuted])

  const riskFilter = controlledFilter ?? internalFilter
  const setRiskFilter = next => {
    setInternalFilter(next)
    onRiskFilterChange?.(next)
  }

  const matchesFilter = item =>
    riskFilter === 'all' || normalizeRisk(item.risk) === riskFilter

  const visibleCurves = validCurves.filter(matchesFilter)
  const visibleZones = validZones.filter(matchesFilter)

  function handleResetDemo() {
    stopAlertCue()
    lastAlertKeyRef.current = ''
    resetOnNextStartRef.current = false
    setDistanceTraveled(0)
    setIsPaused(false)
  }

  return (
    <section className="glass-panel map-panel" aria-label="Road Risk Map">
      <div className="panel-header">
        <div>
          <h2 className="panel-title">Road risk map</h2>
          <p className="panel-subtitle">
            {rideMode
              ? 'Live GPS tracking active'
              : demoMode
                ? 'Simulated vehicle running live hazard logic'
                : 'Assessed curves and safety zones'}
          </p>
        </div>

        <div className="map-header-actions">
          {onToggleRide && (
            <button
              type="button"
              onClick={onToggleRide}
              aria-pressed={rideMode}
              className={`ride-toggle-btn ${rideMode ? 'is-active' : ''}`}
            >
              {rideMode ? (
                <>
                  <Square size={12} strokeWidth={2.4} aria-hidden="true" />
                  <span>Stop ride</span>
                </>
              ) : (
                <>
                  <Navigation size={13} strokeWidth={2.2} aria-hidden="true" />
                  <span>Start ride</span>
                </>
              )}
            </button>
          )}

          <div
            className="segmented-filter"
            role="group"
            aria-label="Filter map markers by risk level"
          >
            {FILTER_OPTIONS.map(option => (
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
        </div>
      </div>

      {rideMode && (
        <div className="demo-console" aria-label="Live GPS ride telemetry">
          {activeRideError && (
            <div className="demo-alert-banner" role="alert">
              <AlertTriangle size={17} strokeWidth={2.1} aria-hidden="true" />
              <span>{activeRideError}</span>
            </div>
          )}

          {evaluation?.status === 'ALERT' && (
            <div className="demo-alert-banner" role="alert">
              <AlertTriangle size={17} strokeWidth={2.1} aria-hidden="true" />
              <span>{evaluation.message}</span>
            </div>
          )}

          <div className="ride-gps-meta">
            <span
              className={`risk-pill ${
                evaluation?.status === 'LOW_ACCURACY'
                  ? 'tone-medium'
                  : activeRidePos
                    ? 'tone-low'
                    : 'tone-neutral'
              }`}
            >
              {evaluation?.status === 'LOW_ACCURACY'
                ? 'Low GPS accuracy'
                : activeRidePos
                  ? 'GPS locked'
                  : 'Acquiring GPS...'}
            </span>
            {activeRidePos?.accuracy != null && (
              <span className="tabular-nums">Accuracy: ±{activeRidePos.accuracy} m</span>
            )}
            <button
              type="button"
              className="demo-mini-btn"
              onClick={() => {
                if (!isMuted) stopAlertCue()
                setIsMuted(m => !m)
              }}
              aria-label={isMuted ? 'Unmute voice alerts' : 'Mute voice alerts'}
              aria-pressed={isMuted}
            >
              {isMuted ? <VolumeX size={14} /> : <Volume2 size={14} />}
              <span>{isMuted ? 'Muted' : 'Sound'}</span>
            </button>
          </div>

          {evaluation && (
            <div className="demo-reasoning-box" role="status" aria-live="polite">
              <div className="demo-reason-item">
                <span>Hazard</span>
                <strong className="tabular-nums">
                  {evaluation.status === 'LOW_ACCURACY'
                    ? evaluation.message
                    : evaluation.nearest
                      ? `${evaluation.nearest.kindLabel} in ${evaluation.nearest.distance} m`
                      : 'None ahead'}
                </strong>
              </div>

              <div className="demo-reason-item">
                <span>Your speed</span>
                <strong className="tabular-nums">{activeVehicle.speedKmh} km/h</strong>
              </div>

              <div className="demo-reason-item">
                <span>Safe speed</span>
                <strong className="tabular-nums">
                  {evaluation.nearest ? `${evaluation.nearest.safeSpeed} km/h` : '—'}
                </strong>
              </div>

              <div className="demo-reason-item">
                <span>Result</span>
                <span
                  className={`risk-pill ${
                    evaluation.status === 'ALERT'
                      ? 'tone-high'
                      : evaluation.status === 'LOW_ACCURACY'
                        ? 'tone-medium'
                        : evaluation.status === 'SAFE'
                          ? 'tone-low'
                          : 'tone-neutral'
                  }`}
                >
                  {evaluation.status === 'LOW_ACCURACY' ? 'LOW GPS' : evaluation.status}
                </span>
              </div>
            </div>
          )}
        </div>
      )}

      {demoMode && !rideMode && evaluation && (
        <div className="demo-console" aria-label="Demo mode controls and hazard reasoning">
          {evaluation.status === 'ALERT' && (
            <div className="demo-alert-banner" role="alert">
              <AlertTriangle size={17} strokeWidth={2.1} aria-hidden="true" />
              <span>{evaluation.message}</span>
            </div>
          )}

          <div className="demo-controls-row">
            <div className="demo-slider-group">
              <div className="demo-slider-labels">
                <label htmlFor="demo-speed-slider">Vehicle speed</label>
                <strong className="tabular-nums">{speedKmh} km/h</strong>
              </div>
              <input
                id="demo-speed-slider"
                type="range"
                min={20}
                max={100}
                step={1}
                value={speedKmh}
                onChange={e => setSpeedKmh(Number(e.target.value))}
                className="demo-speed-slider"
              />
              <div className="demo-slider-hints tabular-nums">
                <span>20 km/h (safe)</span>
                <span>100 km/h (fast)</span>
              </div>
            </div>

            <div className="demo-action-buttons">
              <button
                type="button"
                className="demo-mini-btn"
                onClick={() => setIsPaused(p => !p)}
                aria-label={isPaused ? 'Resume demo vehicle' : 'Pause demo vehicle'}
              >
                {isPaused ? <Play size={14} /> : <Pause size={14} />}
                <span>{isPaused ? 'Resume' : 'Pause'}</span>
              </button>

              <button
                type="button"
                className="demo-mini-btn"
                onClick={handleResetDemo}
                aria-label="Reset demo vehicle to start"
              >
                <RotateCcw size={14} />
                <span>Reset</span>
              </button>

              <button
                type="button"
                className="demo-mini-btn"
                onClick={() => {
                  if (!isMuted) stopAlertCue()
                  setIsMuted(m => !m)
                }}
                aria-label={isMuted ? 'Unmute voice alerts' : 'Mute voice alerts'}
                aria-pressed={isMuted}
              >
                {isMuted ? <VolumeX size={14} /> : <Volume2 size={14} />}
                <span>{isMuted ? 'Muted' : 'Sound'}</span>
              </button>
            </div>
          </div>

          <div className="demo-reasoning-box" role="status" aria-live="polite">
            <div className="demo-reason-item">
              <span>Hazard</span>
              <strong className="tabular-nums">
                {evaluation.nearest
                  ? `${evaluation.nearest.kindLabel} in ${evaluation.nearest.distance} m`
                  : 'None ahead'}
              </strong>
            </div>

            <div className="demo-reason-item">
              <span>Your speed</span>
              <strong className="tabular-nums">{speedKmh} km/h</strong>
            </div>

            <div className="demo-reason-item">
              <span>Safe speed</span>
              <strong className="tabular-nums">
                {evaluation.nearest ? `${evaluation.nearest.safeSpeed} km/h` : '—'}
              </strong>
            </div>

            <div className="demo-reason-item">
              <span>Result</span>
              <span
                className={`risk-pill ${
                  evaluation.status === 'ALERT'
                    ? 'tone-high'
                    : evaluation.status === 'SAFE'
                      ? 'tone-low'
                      : 'tone-neutral'
                }`}
              >
                {evaluation.status}
              </span>
            </div>
          </div>
        </div>
      )}

      {loading ? (
        <LoadingState label="Loading road network map..." rows={4} />
      ) : error ? (
        <ErrorState
          title="Map data unavailable"
          description={typeof error === 'string' ? error : undefined}
          onRetry={onRetry}
        />
      ) : validCurves.length === 0 && validZones.length === 0 ? (
        <EmptyState
          title="No mapped locations yet"
          description="Valid curve and zone coordinates will be plotted here."
        />
      ) : (
        <>
          <div className="map-stage">
            <MapContainer
              center={[22.58, 88.37]}
              zoom={13}
            >
              <TileLayer
                attribution='&copy; OpenStreetMap'
                url="https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png"
              />

              <MapViewportUpdater
                curves={validCurves}
                zones={validZones}
                demoMode={demoMode}
                demoRoutePoints={activeDemoRoute}
                ridePos={activeRidePos}
              />

              {demoMode && !rideMode && (
                <Polyline
                  positions={activeDemoRoute}
                  pathOptions={{
                    color: '#2563EB',
                    weight: 3,
                    opacity: 0.8,
                    dashArray: '6 8'
                  }}
                />
              )}

              {activeRidePos && activeRidePos.accuracy != null && activeRidePos.accuracy <= 200 && (
                <Circle
                  center={[activeRidePos.lat, activeRidePos.lng]}
                  radius={activeRidePos.accuracy}
                  pathOptions={{
                    color: '#2563EB',
                    fillColor: '#2563EB',
                    fillOpacity: 0.12,
                    weight: 1
                  }}
                />
              )}

              {activeVehicle && (
                <Marker
                  position={[activeVehicle.lat, activeVehicle.lng]}
                  icon={vehicleIcon}
                >
                  <Popup>
                    <strong>{rideMode ? 'Your Live Location' : 'Simulated Vehicle'}</strong>
                    <br />
                    Speed: {activeVehicle.speedKmh} km/h
                    <br />
                    Status: {evaluation?.status || 'CLEAR'}
                  </Popup>
                </Marker>
              )}

              {visibleCurves.map((curve, index) => {
                const markerColor = getRiskColor(curve.risk)

                return (
                  <CircleMarker
                    key={curve.id ?? `curve-${index}`}
                    center={[curve.lat, curve.lng]}
                    radius={9}
                    pathOptions={{
                      color: markerColor,
                      fillColor: markerColor,
                      fillOpacity: 0.82,
                      weight: 2
                    }}
                    eventHandlers={{
                      click: () => setSelected({ kind: 'curve', data: curve })
                    }}
                  >
                    <Popup>
                      <strong>{curve.name || 'Unnamed curve'}</strong>
                      <br />
                      Risk: {curve.risk || 'Unknown'}
                      <br />
                      Safe speed:{' '}
                      {Number.isFinite(curve.safeSpeed)
                        ? `${curve.safeSpeed} km/h`
                        : '—'}
                    </Popup>
                  </CircleMarker>
                )
              })}

              {visibleZones.map((zone, index) => {
                const markerColor = getRiskColor(zone.risk)

                return (
                  <CircleMarker
                    key={zone.id ?? `zone-${index}`}
                    center={[zone.lat, zone.lng]}
                    radius={7}
                    pathOptions={{
                      color: markerColor,
                      fillColor: markerColor,
                      fillOpacity: 0.9,
                      weight: 2
                    }}
                    eventHandlers={{
                      click: () => setSelected({ kind: 'zone', data: zone })
                    }}
                  >
                    <Popup>{zone.name || 'Unnamed zone'}</Popup>
                  </CircleMarker>
                )
              })}
            </MapContainer>
          </div>

          {selected && (
            <div className="map-selection-bar" role="status" aria-live="polite">
              <div className="map-selection-info">
                <strong className="map-selection-title">
                  {selected.data.name ||
                    (selected.kind === 'zone' ? 'Unnamed zone' : 'Unnamed curve')}
                </strong>

                {selected.kind === 'curve' ? (
                  <div className="map-selection-meta tabular-nums">
                    <span>
                      Radius:{' '}
                      {Number.isFinite(selected.data.radius)
                        ? `${selected.data.radius} m`
                        : '—'}
                    </span>
                    <span>
                      Estimated safe speed:{' '}
                      {Number.isFinite(selected.data.safeSpeed)
                        ? `${selected.data.safeSpeed} km/h`
                        : '—'}
                    </span>
                  </div>
                ) : (
                  <div className="map-selection-meta">
                    <span>Type: {selected.data.type || '—'}</span>
                    <span>Risk: {selected.data.risk || 'Unknown'}</span>
                  </div>
                )}
              </div>

              <button
                type="button"
                className="selection-close-btn"
                aria-label="Clear selected location"
                onClick={() => setSelected(null)}
              >
                <X size={15} strokeWidth={2} />
              </button>
            </div>
          )}

          <div className="map-footer-legend" aria-label="Risk level legend">
            <span className="legend-chip">
              <i className="legend-dot tone-high" aria-hidden="true" />
              High risk
            </span>
            <span className="legend-chip">
              <i className="legend-dot tone-medium" aria-hidden="true" />
              Moderate risk
            </span>
            <span className="legend-chip">
              <i className="legend-dot tone-low" aria-hidden="true" />
              Lower risk
            </span>
            {(demoMode || rideMode) && (
              <span className="legend-chip">
                <i className="legend-dot tone-vehicle" aria-hidden="true" />
                {rideMode ? 'Live vehicle' : 'Demo vehicle'}
              </span>
            )}
          </div>
        </>
      )}
    </section>
  )
}