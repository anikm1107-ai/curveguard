// Shared road-hazard evaluation engine.
// Works identically whether location + speed come from Demo Mode or live device GPS.

export const DEMO_ROUTE = [
  [22.5735, 88.3445],
  [22.5772, 88.3474],
  [22.5800, 88.3500], // North Highway Bend (CG-001 · High · Safe 53 km/h)
  [22.5778, 88.3528],
  [22.5750, 88.3550], // School Zone (Z-01 · Moderate · Safe 35 km/h)
  [22.5825, 88.3625],
  [22.5900, 88.3700], // Riverside Curve (CG-002 · Moderate · Safe 68 km/h)
  [22.5820, 88.3785],
  [22.5700, 88.3900]  // East Road Turn (CG-003 · Lower · Safe 82 km/h)
]

const ZONE_SAFE_SPEEDS = {
  school: 35,
  hospital: 40,
  crash: 45
}

const WARNING_RANGE_METERS = 380
const FORWARD_CONE_HALF_ANGLE_DEG = 75
const MAX_USABLE_GPS_ACCURACY_METERS = 100
const MAX_ACCURACY_RANGE_BUFFER_METERS = 60

export function distanceMeters(lat1, lng1, lat2, lng2) {
  const R = 6371000
  const toRad = deg => (deg * Math.PI) / 180
  const dLat = toRad(lat2 - lat1)
  const dLng = toRad(lng2 - lng1)
  const a =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(toRad(lat1)) *
      Math.cos(toRad(lat2)) *
      Math.sin(dLng / 2) ** 2
  return 2 * R * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a))
}

export function bearingDeg(lat1, lng1, lat2, lng2) {
  const toRad = deg => (deg * Math.PI) / 180
  const toDeg = rad => (rad * 180) / Math.PI
  const rLat1 = toRad(lat1)
  const rLat2 = toRad(lat2)
  const dLng = toRad(lng2 - lng1)
  const y = Math.sin(dLng) * Math.cos(rLat2)
  const x =
    Math.cos(rLat1) * Math.sin(rLat2) -
    Math.sin(rLat1) * Math.cos(rLat2) * Math.cos(dLng)
  return (toDeg(Math.atan2(y, x)) + 360) % 360
}

export function angularDifferenceDeg(a, b) {
  const diff = (((a - b) % 360) + 540) % 360 - 180
  return Math.abs(diff)
}

export function buildRouteSegments(points = DEMO_ROUTE) {
  const segments = []
  let totalLength = 0
  for (let i = 0; i < points.length - 1; i += 1) {
    const start = points[i]
    const end = points[i + 1]
    const length = distanceMeters(start[0], start[1], end[0], end[1])
    const heading = bearingDeg(start[0], start[1], end[0], end[1])
    segments.push({ start, end, length, heading, cumulativeStart: totalLength })
    totalLength += length
  }
  return { segments, totalLength }
}

export function positionAlongRoute(routeData, distanceTraveled) {
  const { segments, totalLength } = routeData
  if (!segments.length || totalLength <= 0) {
    return { lat: DEMO_ROUTE[0][0], lng: DEMO_ROUTE[0][1], heading: 0 }
  }

  const wrapped = ((distanceTraveled % totalLength) + totalLength) % totalLength
  for (let i = 0; i < segments.length; i += 1) {
    const seg = segments[i]
    if (wrapped <= seg.cumulativeStart + seg.length || i === segments.length - 1) {
      const t = seg.length > 0 ? (wrapped - seg.cumulativeStart) / seg.length : 0
      const clamped = Math.max(0, Math.min(1, t))
      return {
        lat: seg.start[0] + (seg.end[0] - seg.start[0]) * clamped,
        lng: seg.start[1] + (seg.end[1] - seg.start[1]) * clamped,
        heading: seg.heading
      }
    }
  }
  return { lat: DEMO_ROUTE[0][0], lng: DEMO_ROUTE[0][1], heading: 0 }
}

function isHazardAhead(lat, lng, targetLat, targetLng, distMeters, heading) {
  if (!Number.isFinite(heading)) return true
  if (distMeters <= 15) return true
  const targetBearing = bearingDeg(lat, lng, targetLat, targetLng)
  return angularDifferenceDeg(heading, targetBearing) <= FORWARD_CONE_HALF_ANGLE_DEG
}

export function evaluateHazard({
  lat,
  lng,
  speedKmh,
  heading = null,
  accuracyMeters = null,
  curves = [],
  zones = []
}) {
  if (!Number.isFinite(lat) || !Number.isFinite(lng)) {
    return {
      nearest: null,
      inRange: false,
      status: 'CLEAR',
      message: 'Waiting for valid position'
    }
  }

  if (
    Number.isFinite(accuracyMeters) &&
    accuracyMeters > MAX_USABLE_GPS_ACCURACY_METERS
  ) {
    return {
      nearest: null,
      inRange: false,
      status: 'LOW_ACCURACY',
      message: `GPS accuracy too low for alerts (±${Math.round(accuracyMeters)} m)`
    }
  }

  const safeCurrentSpeed = Number.isFinite(speedKmh) ? speedKmh : 0
  const candidates = []

  for (const curve of curves) {
    if (!Number.isFinite(curve?.lat) || !Number.isFinite(curve?.lng)) continue
    const dist = distanceMeters(lat, lng, curve.lat, curve.lng)
    if (!isHazardAhead(lat, lng, curve.lat, curve.lng, dist, heading)) continue
    const safeSpeed = Number.isFinite(curve.safeSpeed) ? curve.safeSpeed : 50
    candidates.push({
      id: curve.id || curve.name,
      name: curve.name || 'Sharp curve',
      kindLabel: 'sharp curve',
      distance: Math.round(dist),
      safeSpeed,
      risk: String(curve.risk || 'Medium').toLowerCase(),
      spokenText: `Slow down, sharp curve ahead at ${curve.name || 'upcoming bend'}`
    })
  }

  for (const zone of zones) {
    if (!Number.isFinite(zone?.lat) || !Number.isFinite(zone?.lng)) continue
    const dist = distanceMeters(lat, lng, zone.lat, zone.lng)
    if (!isHazardAhead(lat, lng, zone.lat, zone.lng, dist, heading)) continue
    const typeKey = String(zone.type || '').toLowerCase()
    const safeSpeed = ZONE_SAFE_SPEEDS[typeKey] ?? 45
    const kindLabel =
      typeKey === 'school'
        ? 'school zone'
        : typeKey === 'hospital'
          ? 'hospital zone'
          : 'high crash zone'

    candidates.push({
      id: zone.id || zone.name,
      name: zone.name || kindLabel,
      kindLabel,
      distance: Math.round(dist),
      safeSpeed,
      risk: String(zone.risk || 'Medium').toLowerCase(),
      spokenText: `Slow down, ${kindLabel} ahead`
    })
  }

  candidates.sort((a, b) => a.distance - b.distance)
  const nearest = candidates[0] || null

  if (!nearest) {
    return {
      nearest: null,
      inRange: false,
      status: 'CLEAR',
      message: 'Monitoring road ahead'
    }
  }

  const accuracyBuffer =
    Number.isFinite(accuracyMeters) && accuracyMeters > 0
      ? Math.min(accuracyMeters, MAX_ACCURACY_RANGE_BUFFER_METERS)
      : 0
  const effectiveWarningRange = WARNING_RANGE_METERS + accuracyBuffer

  const inRange = nearest.distance <= effectiveWarningRange
  const isOverSpeed = safeCurrentSpeed > nearest.safeSpeed

  if (inRange && isOverSpeed) {
    return {
      nearest,
      inRange: true,
      status: 'ALERT',
      message: `Slow down, ${nearest.kindLabel} ahead (${nearest.name})`
    }
  }

  if (inRange) {
    return {
      nearest,
      inRange: true,
      status: 'SAFE',
      message: `Safe approach speed for ${nearest.name}`
    }
  }

  return {
    nearest,
    inRange: false,
    status: 'CLEAR',
    message: `Approaching ${nearest.name}`
  }
}

let sharedAudioCtx = null

export function unlockAudio() {
  try {
    const AudioCtx = window.AudioContext || window.webkitAudioContext
    if (AudioCtx) {
      if (!sharedAudioCtx) sharedAudioCtx = new AudioCtx()
      if (sharedAudioCtx.state === 'suspended') {
        sharedAudioCtx.resume()
      }
    }
  } catch {
    // AudioContext unavailable
  }
}

export function playAlertCue(spokenText) {
  try {
    const AudioCtx = window.AudioContext || window.webkitAudioContext
    if (AudioCtx) {
      if (!sharedAudioCtx) sharedAudioCtx = new AudioCtx()
      if (sharedAudioCtx.state === 'suspended') {
        sharedAudioCtx.resume()
      }
      const now = sharedAudioCtx.currentTime
      const osc = sharedAudioCtx.createOscillator()
      const gain = sharedAudioCtx.createGain()
      osc.type = 'sine'
      osc.frequency.setValueAtTime(780, now)
      osc.frequency.setValueAtTime(620, now + 0.14)
      gain.gain.setValueAtTime(0.001, now)
      gain.gain.exponentialRampToValueAtTime(0.14, now + 0.02)
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.3)
      osc.connect(gain)
      gain.connect(sharedAudioCtx.destination)
      osc.start(now)
      osc.stop(now + 0.32)
    }
  } catch {
    // Ignore audio errors
  }

  try {
    if (typeof window !== 'undefined' && 'speechSynthesis' in window && spokenText) {
      window.speechSynthesis.cancel()
      const utterance = new SpeechSynthesisUtterance(spokenText)
      utterance.rate = 1.05
      utterance.volume = 0.9
      window.speechSynthesis.speak(utterance)
    }
  } catch {
    // Ignore speech errors
  }
}

export function stopAlertCue() {
  try {
    if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
      window.speechSynthesis.cancel()
    }
  } catch {
    // Ignore
  }
}
