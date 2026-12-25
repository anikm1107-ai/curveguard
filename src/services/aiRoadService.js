// Real-data road-safety service:
// 1. OpenStreetMap Nominatim/Photon + Overpass API -> real road polylines, schools & hospitals
// 2. Circumcircle geometry + IRC highway physics -> real curve radius (m) & safe speed (km/h)
// 3. Groq (primary) / Gemini (fallback) -> grounded safety advisories only
// 4. Geniffy -> per-space recall & long-term corridor memory

const GEMINI_MODEL = 'gemini-3.1-flash-lite'
const GROQ_URL = 'https://api.groq.com/openai/v1/chat/completions'
const GROQ_MODEL = 'openai/gpt-oss-120b'
const GENIFFY_BASE_URL = '/geniffy'
const PHOTON_URL = 'https://photon.komoot.io/api/'
const NOMINATIM_URL = 'https://nominatim.openstreetmap.org/search'

// Independent working Overpass mirrors (removed broken overpass.ch and duplicate kumi alias)
const OVERPASS_ENDPOINTS = [
  'https://maps.mail.ru/osm/tools/overpass/api/interpreter',
  'https://overpass-api.de/api/interpreter',
  'https://overpass.openstreetmap.ru/api/interpreter',
  'https://overpass.private.coffee/api/interpreter'
]

const DEFAULT_TIMEOUT_MS = 15000
const GRAVITY_MS2 = 9.81
const SUPERELEVATION = 0.07
const SIDE_FRICTION = 0.15

// 30-minute scan cache so repeat searches are instant without hammering Overpass
const scanCache = new Map()
const CACHE_TTL_MS = 30 * 60 * 1000

const HIGHWAY_DEFAULT_SPEEDS = {
  motorway: 100,
  trunk: 80,
  primary: 70,
  secondary: 60,
  tertiary: 50
}

function sleep(ms) {
  return new Promise(resolve => window.setTimeout(resolve, ms))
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

function extractJsonObject(rawText) {
  if (typeof rawText !== 'string' || !rawText.trim()) return null
  const cleaned = rawText
    .replace(/^```(?:json)?\s*/i, '')
    .replace(/\s*```$/i, '')
    .trim()

  try {
    return JSON.parse(cleaned)
  } catch {
    const start = cleaned.indexOf('{')
    const end = cleaned.lastIndexOf('}')
    if (start !== -1 && end > start) {
      try {
        return JSON.parse(cleaned.slice(start, end + 1))
      } catch {
        return null
      }
    }
    return null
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

export function buildNominatimCandidates(rawQuery) {
  const clean = String(rawQuery || '').trim()
  if (!clean) return []

  const candidates = []
  const seen = new Set()
  const add = val => {
    const normalized = String(val || '')
      .replace(/\s+/g, ' ')
      .replace(/\s*,\s*/g, ', ')
      .replace(/^,\s*|,\s*$/g, '')
      .trim()
    if (!normalized || normalized.length < 2) return
    const key = normalized.toLowerCase()
    if (!seen.has(key)) {
      seen.add(key)
      candidates.push(normalized)
    }
  }

  add(clean)

  const withoutParens = clean.replace(/\([^)]*\)/g, ' ').replace(/\s+/g, ' ').trim()
  const commaParts = withoutParens.split(',').map(s => s.trim()).filter(Boolean)
  const regionSuffix = commaParts.length >= 2 ? commaParts[commaParts.length - 1] : ''
  const mainPart = commaParts[0] || withoutParens

  if (withoutParens !== clean) {
    add(withoutParens)
  }

  const noCodeMain = mainPart
    .replace(/^(?:NH|SH|AH|ECR)[-\s]*\d*[A-Z]?\s+/i, '')
    .replace(/\b\d+\s+Hairpin\s+Bends\b/i, '')
    .trim()
  if (noCodeMain && noCodeMain !== mainPart) {
    add(regionSuffix ? `${noCodeMain}, ${regionSuffix}` : noCodeMain)
  }

  if (/\s+&\s+|\s+to\s+/i.test(noCodeMain)) {
    const parts = noCodeMain.split(/\s+&\s+|\s+to\s+/i).map(s => s.trim()).filter(Boolean)
    for (const part of parts) {
      add(regionSuffix ? `${part}, ${regionSuffix}` : part)
    }
  }

  const parenMatches = [...clean.matchAll(/\(([^)]+)\)/g)]
  for (const match of parenMatches) {
    const cleanedParen = match[1].replace(/\b(?:NH|SH|AH)[-\s]*\d+[A-Z]?\b/gi, ' ')
    const tokens = cleanedParen
      .split(/[,–—/-]+/)
      .map(s => s.trim())
      .filter(s => s.length >= 3 && !/^\d+$/.test(s))
    if (tokens.length > 0) {
      const midIdx = Math.floor(tokens.length / 2)
      const ordered = [tokens[midIdx], ...tokens.filter((_, i) => i !== midIdx)]
      for (const token of ordered) {
        add(regionSuffix ? `${token}, ${regionSuffix}` : token)
      }
    }
  }

  const strippedRoadSuffix = noCodeMain
    .replace(/\b(?:Road|Highway|Expressway|Bypass|Corridor|Ghat|Setu|Flyover|Gap)\b/gi, '')
    .trim()
  if (/[–—-]/.test(strippedRoadSuffix)) {
    const towns = strippedRoadSuffix
      .split(/[–—-]+/)
      .map(s => s.trim())
      .filter(s => s.length >= 3 && !/^\d+$/.test(s))
    for (const town of towns) {
      add(regionSuffix ? `${town}, ${regionSuffix}` : town)
    }
  } else if (strippedRoadSuffix && strippedRoadSuffix !== noCodeMain) {
    add(regionSuffix ? `${strippedRoadSuffix}, ${regionSuffix}` : strippedRoadSuffix)
  }

  const firstWord = strippedRoadSuffix.split(/\s+/).find(w => w.length >= 4)
  if (firstWord && regionSuffix) {
    add(`${firstWord}, ${regionSuffix}`)
  }

  if (regionSuffix && /[–—-]/.test(regionSuffix)) {
    const primaryRegion = regionSuffix.split(/[–—-]+/)[0].trim()
    if (primaryRegion) {
      add(`${noCodeMain}, ${primaryRegion}`)
      if (firstWord) add(`${firstWord}, ${primaryRegion}`)
    }
  }

  return candidates.slice(0, 6)
}

async function geocodeWithPhoton(query) {
  try {
    const url = `${PHOTON_URL}?q=${encodeURIComponent(query)}&limit=1`
    const res = await fetchWithTimeout(
      url,
      { headers: { Accept: 'application/json' } },
      7000
    )
    if (!res.ok) return null
    const data = await res.json()
    const feature = Array.isArray(data?.features) ? data.features[0] : null
    const coords = feature?.geometry?.coordinates
    if (!Array.isArray(coords) || coords.length < 2) return null

    const lng = Number(coords[0])
    const lat = Number(coords[1])
    if (!Number.isFinite(lat) || !Number.isFinite(lng)) return null

    const props = feature?.properties || {}
    const label = [props.name, props.city || props.county || props.state]
      .filter(Boolean)
      .join(', ')

    return {
      displayName: label || query,
      lat,
      lng
    }
  } catch {
    return null
  }
}

async function geocodeWithNominatim(query) {
  try {
    const url = `${NOMINATIM_URL}?format=json&limit=1&q=${encodeURIComponent(query)}`
    const res = await fetchWithTimeout(
      url,
      { headers: { Accept: 'application/json' } },
      7000
    )
    if (!res.ok) return null
    const results = await res.json()
    const hit = Array.isArray(results) ? results[0] : null
    if (!hit) return null

    const lat = Number(hit.lat)
    const lng = Number(hit.lon)
    if (!Number.isFinite(lat) || !Number.isFinite(lng)) return null

    return {
      displayName: String(hit.display_name || query).split(',').slice(0, 2).join(', '),
      lat,
      lng
    }
  } catch {
    return null
  }
}

async function geocodeCorridor(rawQuery) {
  const candidates = buildNominatimCandidates(rawQuery)
  for (const candidate of candidates) {
    const hit = (await geocodeWithPhoton(candidate)) || (await geocodeWithNominatim(candidate))
    if (hit) {
      return {
        ...hit,
        displayName: rawQuery.length <= 72 ? rawQuery : hit.displayName
      }
    }
  }
  return null
}

// Sequential Overpass with polite backoff + cooldown on 429/5xx
async function fetchOverpassGeometry(lat, lng, radiusMeters = 2500) {
  const ql = `[out:json][timeout:15];
(
  way["highway"~"^(trunk|primary|secondary|tertiary)$"](around:${radiusMeters},${lat},${lng});
  node["amenity"~"^(school|hospital)$"](around:${radiusMeters},${lat},${lng});
);
out geom 100;`

  let lastStatus = ''

  for (const endpoint of OVERPASS_ENDPOINTS) {
    try {
      const res = await fetchWithTimeout(
        endpoint,
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
          body: `data=${encodeURIComponent(ql)}`
        },
        12000
      )

      if (res.status === 429) {
        lastStatus = 'HTTP 429'
        // Polite backoff so we don't get IP-banned
        await sleep(2500)
        continue
      }

      if (res.status >= 500) {
        lastStatus = `HTTP ${res.status}`
        await sleep(800)
        continue
      }

      if (!res.ok) {
        lastStatus = `HTTP ${res.status}`
        continue
      }

      const data = await res.json()
      if (Array.isArray(data?.elements) && data.elements.length > 0) {
        return data.elements
      }
      if (Array.isArray(data?.elements)) {
        // Empty result is still a valid response from the server
        return data.elements
      }
    } catch (err) {
      lastStatus = err?.name === 'AbortError' ? 'timeout' : 'network'
    }
  }

  throw new Error(
    `OpenStreetMap road data servers are busy${lastStatus ? ` (${lastStatus})` : ''}. Please click Retry in a few seconds.`
  )
}

async function recallFromGeniffy(query) {
  const apiKey = import.meta.env.VITE_GENIFFY_API_KEY
  const space = import.meta.env.VITE_GENIFFY_SPACE || 'curveguard_default'
  if (!apiKey) return { text: '', status: 'skipped' }

  try {
    const res = await fetchWithTimeout(
      `${GENIFFY_BASE_URL}/context`,
      {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${apiKey}`,
          'X-Geniffy-Space': space,
          'Content-Type': 'application/json'
        },
        body: JSON.stringify({
          question: `Road safety hazards and curves for ${query}`
        })
      },
      3000
    )
    if (!res.ok) return { text: '', status: `http_${res.status}` }

    const data = await res.json()
    const text =
      (typeof data === 'string' && data) ||
      data?.context ||
      data?.text ||
      data?.summary ||
      (Array.isArray(data?.memories)
        ? data.memories.map(m => m?.text || m?.content || '').filter(Boolean).join('\n')
        : '')

    return { text: text.trim(), status: text.trim() ? 'recalled' : 'empty' }
  } catch {
    return { text: '', status: 'unavailable_in_browser' }
  }
}

async function saveToGeniffy(summaryText) {
  const apiKey = import.meta.env.VITE_GENIFFY_API_KEY
  const space = import.meta.env.VITE_GENIFFY_SPACE || 'curveguard_default'
  if (!apiKey || !summaryText) return false

  try {
    const res = await fetchWithTimeout(
      `${GENIFFY_BASE_URL}/memories`,
      {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${apiKey}`,
          'X-Geniffy-Space': space,
          'Content-Type': 'application/json'
        },
        body: JSON.stringify({ text: summaryText })
      },
      3000
    )
    return res.ok
  } catch {
    return false
  }
}

async function resolveTypoWithGemini(query) {
  const apiKey = import.meta.env.VITE_GEMINI_API_KEY
  if (!apiKey) return null

  const url = `https://generativelanguage.googleapis.com/v1beta/models/${GEMINI_MODEL}:generateContent?key=${encodeURIComponent(apiKey)}`
  try {
    const res = await fetchWithTimeout(
      url,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          contents: [
            {
              role: 'user',
              parts: [
                {
                  text: `Correct any spelling mistake in this road or place name and return ONLY JSON {"place": "Canonical Place Name, State, Country"} for: "${query}"`
                }
              ]
            }
          ],
          generationConfig: { responseMimeType: 'application/json' }
        })
      },
      6000
    )
    if (!res.ok) return null
    const data = await res.json()
    const raw = (data?.candidates?.[0]?.content?.parts || []).map(p => p?.text || '').join('')
    const parsed = extractJsonObject(raw)
    return typeof parsed?.place === 'string' && parsed.place.trim() ? parsed.place.trim() : null
  } catch {
    return null
  }
}

async function fetchAiSafetyAdvisory(location, telemetry, recalledMemory) {
  const topCurvesText = telemetry.curves
    .slice(0, 4)
    .map(c => `${c.name} (R=${c.radius}m, safe ${c.safeSpeed} km/h, approach ${c.approachSpeed} km/h, ${c.risk})`)
    .join('; ')

  const prompt = `You are a road-safety advisor for CurveGuard.
Real OpenStreetMap + physics measurements for "${location}":
- Measured curves: ${telemetry.dashboardData.totalCurves} (${telemetry.dashboardData.highRisk} High, ${telemetry.dashboardData.mediumRisk} Medium, ${telemetry.dashboardData.lowRisk} Low)
- Key measured bends: ${topCurvesText}
- Mapped schools: ${telemetry.dashboardData.schools}, hospitals: ${telemetry.dashboardData.hospitals}
${recalledMemory ? `- Recalled Geniffy memory: ${recalledMemory}` : ''}

Return ONLY valid JSON:
{
  "summary": "1-2 concise sentences combining these real measurements with known local driving hazards (fog, rain, heavy trucks, ghat visibility).",
  "alerts": [
    {
      "id": "AL-1",
      "title": "Short hazard title",
      "message": "Actionable 1-sentence warning referencing the real bends or zones above",
      "iconType": "crash",
      "tone": "high",
      "severity": "High"
    }
  ]
}
Provide 3 to 4 alerts with iconType strictly "crash", "curve", "school", or "hospital" and tone strictly "high", "medium", or "neutral". Do NOT invent fake coordinates or alter the measured numbers.`

  // 1. Groq FIRST (fast)
  const groqKey = import.meta.env.VITE_GROQ_API_KEY
  if (groqKey) {
    try {
      const res = await fetchWithTimeout(
        GROQ_URL,
        {
          method: 'POST',
          headers: {
            Authorization: `Bearer ${groqKey}`,
            'Content-Type': 'application/json'
          },
          body: JSON.stringify({
            model: GROQ_MODEL,
            temperature: 0.2,
            response_format: { type: 'json_object' },
            messages: [
              { role: 'system', content: 'Return strictly valid JSON.' },
              { role: 'user', content: prompt }
            ]
          })
        },
        9000
      )
      if (res.ok) {
        const data = await res.json()
        const parsed = extractJsonObject(data?.choices?.[0]?.message?.content || '')
        if (parsed) {
          return {
            summary: String(parsed.summary || '').trim(),
            alerts: Array.isArray(parsed.alerts) ? parsed.alerts : null,
            aiLabel: 'OSM Physics + Groq',
            sources: []
          }
        }
      } else {
        console.warn(`Groq -> ${res.status}`)
      }
    } catch {
      // Fall through to Gemini
    }
  }

  // 2. Gemini fallback (comma-separated keys supported)
  const rawKeys = import.meta.env.VITE_GEMINI_API_KEY || ''
  const geminiKeys = rawKeys
    .split(',')
    .map(k => k.trim())
    .filter(Boolean)

  for (const geminiKey of geminiKeys) {
    const url = `https://generativelanguage.googleapis.com/v1beta/models/${GEMINI_MODEL}:generateContent?key=${encodeURIComponent(geminiKey)}`
    for (const useSearch of [false, true]) {
      try {
        const body = { contents: [{ role: 'user', parts: [{ text: prompt }] }] }
        if (useSearch) body.tools = [{ google_search: {} }]
        else body.generationConfig = { responseMimeType: 'application/json' }

        const res = await fetchWithTimeout(
          url,
          {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify(body)
          },
          9000
        )
        if (!res.ok) {
          console.warn(`Gemini ...${geminiKey.slice(-4)} search=${useSearch} -> ${res.status}`)
          continue
        }
        const data = await res.json()
        const candidate = data?.candidates?.[0]
        const rawText = (candidate?.content?.parts || []).map(p => p?.text || '').join('\n')
        const parsed = extractJsonObject(rawText)
        if (parsed) {
          const sources = (candidate?.groundingMetadata?.groundingChunks || [])
            .map(ch => ({ title: ch?.web?.title || '', url: ch?.web?.uri || '' }))
            .filter(s => s.url)
            .slice(0, 5)
          return {
            summary: String(parsed.summary || '').trim(),
            alerts: Array.isArray(parsed.alerts) ? parsed.alerts : null,
            aiLabel: useSearch ? 'OSM Physics + Gemini Search' : 'OSM Physics + Gemini',
            sources
          }
        }
      } catch (err) {
        console.warn(`Gemini ...${geminiKey.slice(-4)} error`, err)
      }
    }
  }

  return { summary: '', alerts: null, aiLabel: 'OpenStreetMap + IRC Physics', sources: [] }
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

  // Instant cache hit (30 min)
  const cacheKey = query.toLowerCase()
  const cached = scanCache.get(cacheKey)
  if (cached && Date.now() - cached.ts < CACHE_TTL_MS) {
    return cached.result
  }

  let geo = await geocodeCorridor(query)
  if (!geo) {
    const corrected = await resolveTypoWithGemini(query)
    if (corrected) {
      geo = await geocodeCorridor(corrected)
    }
  }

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