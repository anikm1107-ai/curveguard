// Real-data road-safety service (Render backend proxy version):
// 1. Render backend /api/geocode + /api/overpass -> real road polylines, schools & hospitals
// 2. Circumcircle geometry + IRC highway physics -> real curve radius (m) & safe speed (km/h)
// 3. Render backend /api/advisory -> Groq (primary) / Gemini (fallback) server-side keys
// 4. Render backend /api/geniffy/* -> per-space recall & long-term corridor memory

const API_BASE_URL = import.meta.env.VITE_API_URL || 'http://localhost:8000'

const DEFAULT_TIMEOUT_MS = 15000
const GRAVITY_MS2 = 9.81
const SUPERELEVATION = 0.07
const SIDE_FRICTION = 0.15

const scanCache = new Map()
const CACHE_TTL_MS = 30 * 60 * 1000

const HIGHWAY_DEFAULT_SPEEDS = {
  motorway: 100,
  trunk: 80,
  primary: 70,
  secondary: 60,
  tertiary: 50
}

async function fetchWithTimeout(url, options = {}, timeoutMs = DEFAULT_TIMEOUT_MS) {
  const controller = new AbortController()
  const timer = window.setTimeout(() => controller.abort(), timeoutMs)
  try {
    return await fetch(url, { ...options, signal: controller.signal })
  } finally {
    window.clearTimeout(timer)
  }
}

function haversineMeters(lat1, lng1, lat2, lng2) {
  const R = 6371000
  const toRad = d => (d * Math.PI) / 180
  const dLat = toRad(lat2 - lat1)
  const dLng = toRad(lng2 - lng1)
  const a =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLng / 2) ** 2
  return 2 * R * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a))
}

function parseMaxSpeed(rawMaxSpeed, highwayType) {
  if (typeof rawMaxSpeed === 'string') {
    const match = rawMaxSpeed.match(/(\d+)/)
    if (match) {
      const val = Number(match[1])
      if (Number.isFinite(val) && val >= 20 && val <= 130) {
        return rawMaxSpeed.toLowerCase().includes('mph')
          ? Math.round(val * 1.609)
          : Math.round(val)
      }
    }
  }
  return HIGHWAY_DEFAULT_SPEEDS[highwayType] || 65
}

export function computeCurveRadiusMeters(p1, p2, p3) {
  const cosLat = Math.cos((p2.lat * Math.PI) / 180)
  const x1 = (p1.lon - p2.lon) * cosLat * 111320
  const y1 = (p1.lat - p2.lat) * 110540
  const x3 = (p3.lon - p2.lon) * cosLat * 111320
  const y3 = (p3.lat - p2.lat) * 110540

  const a = Math.hypot(x1, y1)
  const b = Math.hypot(x3, y3)
  const c = Math.hypot(x3 - x1, y3 - y1)

  if (a < 12 || b < 12 || a > 350 || b > 350) return null

  const twiceArea = Math.abs(x1 * y3 - x3 * y1)
  if (twiceArea < 1e-3) return null

  const radius = (a * b * c) / (2 * twiceArea)
  if (!Number.isFinite(radius) || radius < 20 || radius > 450) return null
  return Math.round(radius)
}

export function computePhysicsSafeSpeedKmh(radiusMeters) {
  const vMetersPerSec = Math.sqrt(
    radiusMeters * GRAVITY_MS2 * (SUPERELEVATION + SIDE_FRICTION)
  )
  return Math.max(20, Math.min(100, Math.round(vMetersPerSec * 3.6)))
}

function classifyCurveRisk(radiusMeters, safeSpeed, approachSpeed) {
  const speedGap = approachSpeed - safeSpeed
  if (radiusMeters <= 100 || speedGap >= 20) return 'High'
  if (radiusMeters <= 220 || speedGap >= 8) return 'Medium'
  return 'Low'
}

export function extractRealTelemetryFromOverpass(elements) {
  const rawCurves = []
  const rawZones = []

  for (const el of elements || []) {
    const tags = el?.tags || {}

    if (el.type === 'node' && (tags.amenity === 'school' || tags.amenity === 'hospital')) {
      if (Number.isFinite(el.lat) && Number.isFinite(el.lon)) {
        rawZones.push({
          name:
            tags.name ||
            (tags.amenity === 'school' ? 'Mapped School Zone' : 'Mapped Hospital'),
          type: tags.amenity,
          lat: el.lat,
          lng: el.lon,
          risk: 'Medium'
        })
      }
      continue
    }

    if (el.type === 'way' && tags.highway && Array.isArray(el.geometry) && el.geometry.length >= 3) {
      const roadName =
        tags.name ||
        tags.ref ||
        `${tags.highway.charAt(0).toUpperCase()}${tags.highway.slice(1)} Road`
      const approachSpeed = parseMaxSpeed(tags.maxspeed, tags.highway)

      for (let i = 1; i < el.geometry.length - 1; i += 1) {
        const p1 = el.geometry[i - 1]
        const p2 = el.geometry[i]
        const p3 = el.geometry[i + 1]
        const radius = computeCurveRadiusMeters(p1, p2, p3)
        if (radius == null) continue

        const safeSpeed = computePhysicsSafeSpeedKmh(radius)
        const risk = classifyCurveRisk(radius, safeSpeed, approachSpeed)
        rawCurves.push({
          name: roadName,
          lat: p2.lat,
          lng: p2.lon,
          radius,
          safeSpeed,
          approachSpeed,
          risk,
          severityScore: (approachSpeed - safeSpeed) * 2 + (450 - radius) / 10
        })
      }
    }
  }

  rawCurves.sort((a, b) => b.severityScore - a.severityScore)
  const dedupedCurves = []
  for (const candidate of rawCurves) {
    const tooClose = dedupedCurves.some(
      existing => haversineMeters(existing.lat, existing.lng, candidate.lat, candidate.lng) < 180
    )
    if (!tooClose) {
      dedupedCurves.push(candidate)
    }
    if (dedupedCurves.length >= 12) break
  }

  const nameCounts = {}
  const curves = dedupedCurves.map((c, idx) => {
    nameCounts[c.name] = (nameCounts[c.name] || 0) + 1
    const suffix = nameCounts[c.name] > 1 ? ` · Bend ${nameCounts[c.name]}` : ''
    return {
      id: `OSM-${String(idx + 1).padStart(3, '0')}`,
      name: `${c.name}${suffix}`,
      lat: Number(c.lat.toFixed(5)),
      lng: Number(c.lng.toFixed(5)),
      radius: c.radius,
      safeSpeed: c.safeSpeed,
      approachSpeed: c.approachSpeed,
      risk: c.risk
    }
  })

  const dedupedZones = []
  for (const z of rawZones) {
    const tooClose = dedupedZones.some(
      existing =>
        existing.type === z.type &&
        haversineMeters(existing.lat, existing.lng, z.lat, z.lng) < 150
    )
    if (!tooClose) {
      dedupedZones.push({
        id: `Z-${String(dedupedZones.length + 1).padStart(2, '0')}`,
        name: z.name,
        type: z.type,
        lat: Number(z.lat.toFixed(5)),
        lng: Number(z.lng.toFixed(5)),
        risk: z.risk
      })
    }
    if (dedupedZones.length >= 10) break
  }

  const highRiskZones = curves
    .filter(c => c.risk === 'High')
    .slice(0, 3)
    .map((c, idx) => ({
      id: `HZ-${String(idx + 1).padStart(2, '0')}`,
      name: `${c.name} (Sharp Bend)`,
      type: 'crash',
      lat: c.lat,
      lng: c.lng,
      risk: 'High'
    }))

  const zones = [...highRiskZones, ...dedupedZones]

  const highRisk = curves.filter(c => c.risk === 'High').length
  const mediumRisk = curves.filter(c => c.risk === 'Medium').length
  const lowRisk = curves.filter(c => c.risk === 'Low').length
  const schools = zones.filter(z => z.type === 'school').length
  const hospitals = zones.filter(z => z.type === 'hospital').length
  const crashZones = zones.filter(z => z.type === 'crash').length

  const dashboardData = {
    totalCurves: curves.length,
    highRisk,
    mediumRisk,
    lowRisk,
    schools,
    hospitals,
    crashZones
  }

  const topSix = curves.slice(0, 6)
  const trendData = topSix.map((c, idx) => ({
    month: `Bend ${idx + 1}`,
    value: Math.max(10, Math.round(Math.max(0, c.approachSpeed - c.safeSpeed) + (450 - c.radius) / 8))
  }))

  return { dashboardData, curves, zones, trendData }
}

async function geocodeCorridor(rawQuery) {
  try {
    const res = await fetchWithTimeout(
      `${API_BASE_URL}/api/geocode`,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ query: rawQuery })
      },
      12000
    )
    if (!res.ok) return null
    const data = await res.json()
    return {
      displayName: data.displayName || rawQuery,
      lat: data.lat,
      lng: data.lng
    }
  } catch {
    return null
  }
}

async function fetchOverpassGeometry(lat, lng, radiusMeters = 2500) {
  try {
    const res = await fetchWithTimeout(
      `${API_BASE_URL}/api/overpass`,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ lat, lng, radius: radiusMeters })
      },
      22000
    )
    if (!res.ok) throw new Error(`HTTP ${res.status}`)
    const data = await res.json()
    if (!Array.isArray(data?.elements)) throw new Error('Invalid Overpass response')
    return data.elements
  } catch {
    throw new Error('OpenStreetMap road data unavailable. Please try again in a few seconds.')
  }
}

async function recallFromGeniffy(query) {
  try {
    const res = await fetchWithTimeout(
      `${API_BASE_URL}/api/geniffy/context`,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          question: `Road safety hazards and curves for ${query}`
        })
      },
      3000
    )
    if (!res.ok) return { text: '', status: `http_${res.status}` }
    const data = await res.json()
    return { text: data.text || '', status: data.status || 'empty' }
  } catch {
    return { text: '', status: 'unavailable' }
  }
}

async function saveToGeniffy(summaryText) {
  if (!summaryText) return false
  try {
    const res = await fetchWithTimeout(
      `${API_BASE_URL}/api/geniffy/memories`,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ text: summaryText })
      },
      3000
    )
    if (!res.ok) return false
    const data = await res.json()
    return Boolean(data.ok)
  } catch {
    return false
  }
}

async function fetchAiSafetyAdvisory(location, telemetry, recalledMemory) {
  try {
    const res = await fetchWithTimeout(
      `${API_BASE_URL}/api/advisory`,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ location, telemetry, recalledMemory })
      },
      15000
    )
    if (!res.ok) throw new Error(`HTTP ${res.status}`)
    const data = await res.json()
    return {
      summary: data.summary || '',
      alerts: Array.isArray(data.alerts) ? data.alerts : null,
      aiLabel: data.aiLabel || 'OpenStreetMap + IRC Physics',
      sources: Array.isArray(data.sources) ? data.sources : []
    }
  } catch {
    return {
      summary: '',
      alerts: null,
      aiLabel: 'OpenStreetMap + IRC Physics',
      sources: []
    }
  }
}

function buildDeterministicAlerts(telemetry) {
  const alerts = telemetry.curves.slice(0, 3).map((c, idx) => ({
    id: `AL-${idx + 1}`,
    title: `${c.name} (${c.risk} risk)`,
    message: `Measured radius ${c.radius} m — reduce speed from ${c.approachSpeed} km/h to ${c.safeSpeed} km/h.`,
    iconType: c.risk === 'High' ? 'crash' : 'curve',
    tone: c.risk === 'High' ? 'high' : c.risk === 'Medium' ? 'medium' : 'neutral',
    severity: c.risk === 'Medium' ? 'Moderate' : c.risk
  }))

  const firstSchool = telemetry.zones.find(z => z.type === 'school')
  if (firstSchool) {
    alerts.push({
      id: 'AL-SCHOOL',
      title: `School zone · ${firstSchool.name}`,
      message: 'Mapped school along this corridor. Slow down and watch for pedestrians.',
      iconType: 'school',
      tone: 'medium',
      severity: 'Moderate'
    })
  }
  return alerts
}

export async function analyzeRoadCorridor(rawQuery) {
  const query = String(rawQuery || '').trim()
  if (!query) {
    throw new Error('Enter a highway, ghat road, or city to analyze.')
  }

  const cacheKey = query.toLowerCase()
  const cached = scanCache.get(cacheKey)
  if (cached && Date.now() - cached.ts < CACHE_TTL_MS) {
    return cached.result
  }

  const geo = await geocodeCorridor(query)
  if (!geo) {
    throw new Error(
      `Could not find "${query}" on OpenStreetMap. Try a city or highway name (e.g. Darjeeling, Ooty, Durgapur).`
    )
  }

  const [elements, memory] = await Promise.all([
    fetchOverpassGeometry(geo.lat, geo.lng, 2500),
    recallFromGeniffy(geo.displayName)
  ])

  const telemetry = extractRealTelemetryFromOverpass(elements)

  if (telemetry.curves.length === 0) {
    const widerElements = await fetchOverpassGeometry(geo.lat, geo.lng, 6000)
    const widerTelemetry = extractRealTelemetryFromOverpass(widerElements)
    if (widerTelemetry.curves.length === 0) {
      throw new Error(
        `OpenStreetMap found "${geo.displayName}", but no curved highway segments were detected nearby. Try a nearby town or highway.`
      )
    }
    Object.assign(telemetry, widerTelemetry)
  }

  const advisory = await fetchAiSafetyAdvisory(geo.displayName, telemetry, memory.text)

  const sanitizedAlerts =
    Array.isArray(advisory.alerts) && advisory.alerts.length > 0
      ? advisory.alerts.map((a, idx) => {
          const toneNorm = String(a?.tone || '').trim().toLowerCase()
          const tone = ['high', 'medium', 'neutral'].includes(toneNorm) ? toneNorm : 'medium'
          const iconNorm = String(a?.iconType || '').trim().toLowerCase()
          const iconType = ['crash', 'curve', 'school', 'hospital'].includes(iconNorm)
            ? iconNorm
            : 'curve'
          return {
            id: String(a?.id || `AL-${idx + 1}`),
            title: String(a?.title || 'Road hazard advisory'),
            message: String(a?.message || 'Drive cautiously along this stretch.'),
            iconType,
            tone,
            severity: String(
              a?.severity || (tone === 'high' ? 'High' : tone === 'medium' ? 'Moderate' : 'Advisory')
            )
          }
        })
      : buildDeterministicAlerts(telemetry)

  const summary =
    advisory.summary ||
    `Measured ${telemetry.dashboardData.totalCurves} real OpenStreetMap curves (${telemetry.dashboardData.highRisk} high risk) using IRC safe-speed physics.`

  const memorySummary = `CurveGuard real OSM scan for ${geo.displayName}: ${telemetry.dashboardData.totalCurves} curves (${telemetry.dashboardData.highRisk} high, ${telemetry.dashboardData.mediumRisk} medium, ${telemetry.dashboardData.lowRisk} low), ${telemetry.dashboardData.schools} schools, ${telemetry.dashboardData.hospitals} hospitals. ${summary}`
  void saveToGeniffy(memorySummary)

  const result = {
    location: geo.displayName,
    summary,
    dashboardData: telemetry.dashboardData,
    curves: telemetry.curves,
    zones: telemetry.zones,
    trendData: telemetry.trendData,
    alerts: sanitizedAlerts,
    provider: advisory.aiLabel,
    sources: advisory.sources,
    geniffyStatus: memory.status,
    recalledMemory: memory.text
  }

  scanCache.set(cacheKey, { ts: Date.now(), result })
  return result
}