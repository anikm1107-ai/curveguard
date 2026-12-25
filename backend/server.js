import express from 'express'
import cors from 'cors'
import dotenv from 'dotenv'

dotenv.config()

const app = express()
const PORT = process.env.PORT || 8000

const allowedOrigins = (process.env.ALLOWED_ORIGINS || '')
  .split(',')
  .map(o => o.trim())
  .filter(Boolean)

app.use(
  cors({
    origin: (origin, cb) => {
      if (!origin) return cb(null, true)
      if (allowedOrigins.length === 0) return cb(null, true)
      if (allowedOrigins.includes(origin)) return cb(null, true)
      return cb(new Error('Not allowed by CORS'))
    },
    credentials: true
  })
)

app.use(express.json({ limit: '2mb' }))

app.get('/api/health', (_req, res) => {
  res.json({ ok: true, ts: Date.now() })
})

// ------------------------------------------------------------
// Geocode proxy: Photon primary -> Nominatim fallback
// ------------------------------------------------------------
app.post('/api/geocode', async (req, res) => {
  try {
    const { query } = req.body || {}
    if (!query) return res.status(400).json({ error: 'query required' })

    // 1. Photon
    try {
      const r = await fetch(
        `https://photon.komoot.io/api/?q=${encodeURIComponent(query)}&limit=1`,
        { headers: { Accept: 'application/json', 'User-Agent': 'CurveGuard/1.0' } }
      )
      if (r.ok) {
        const data = await r.json()
        const f = data?.features?.[0]
        const coords = f?.geometry?.coordinates
        if (Array.isArray(coords) && coords.length >= 2) {
          const [lng, lat] = coords
          const p = f.properties || {}
          const label = [p.name, p.city || p.county || p.state]
            .filter(Boolean)
            .join(', ')
          return res.json({
            displayName: label || query,
            lat: Number(lat),
            lng: Number(lng),
            source: 'photon'
          })
        }
      }
    } catch (e) {
      console.warn('Photon error', e.message)
    }

    // 2. Nominatim fallback
    try {
      const r = await fetch(
        `https://nominatim.openstreetmap.org/search?format=json&limit=1&q=${encodeURIComponent(query)}`,
        { headers: { Accept: 'application/json', 'User-Agent': 'CurveGuard/1.0' } }
      )
      if (r.ok) {
        const results = await r.json()
        const hit = Array.isArray(results) ? results[0] : null
        if (hit) {
          return res.json({
            displayName: String(hit.display_name || query)
              .split(',')
              .slice(0, 2)
              .join(', '),
            lat: Number(hit.lat),
            lng: Number(hit.lon),
            source: 'nominatim'
          })
        }
      }
    } catch (e) {
      console.warn('Nominatim error', e.message)
    }

    res.status(404).json({ error: 'Location not found' })
  } catch (err) {
    console.error('Geocode proxy error', err)
    res.status(500).json({ error: 'Geocode failed' })
  }
})

// ------------------------------------------------------------
// Overpass proxy (server-side, avoids browser CORS)
// ------------------------------------------------------------
app.post('/api/overpass', async (req, res) => {
  try {
    const { lat, lng, radius = 2500 } = req.body || {}
    if (!Number.isFinite(Number(lat)) || !Number.isFinite(Number(lng))) {
      return res.status(400).json({ error: 'lat and lng are required' })
    }

    const ql = `[out:json][timeout:15];
(
  way["highway"~"^(trunk|primary|secondary|tertiary)$"](around:${radius},${lat},${lng});
  node["amenity"~"^(school|hospital)$"](around:${radius},${lat},${lng});
);
out geom 100;`

    const endpoints = [
      'https://maps.mail.ru/osm/tools/overpass/api/interpreter',
      'https://overpass-api.de/api/interpreter',
      'https://overpass.openstreetmap.ru/api/interpreter',
      'https://overpass.private.coffee/api/interpreter'
    ]

    for (const endpoint of endpoints) {
      try {
        const r = await fetch(endpoint, {
          method: 'POST',
          headers: {
            'Content-Type': 'application/x-www-form-urlencoded',
            'User-Agent': 'CurveGuard/1.0 (https://curveguard.netlify.app)'
          },
          body: `data=${encodeURIComponent(ql)}`
        })
        if (!r.ok) continue
        const data = await r.json()
        if (Array.isArray(data?.elements)) {
          return res.json({ elements: data.elements })
        }
      } catch (e) {
        console.warn(`Overpass ${endpoint} error`, e.message)
      }
    }

    res.status(503).json({ error: 'Overpass servers unavailable. Please retry.' })
  } catch (err) {
    console.error('Overpass proxy error', err)
    res.status(500).json({ error: 'Overpass proxy failed' })
  }
})

// ------------------------------------------------------------
// AI Advisory proxy: Groq primary -> Gemini fallback
// ------------------------------------------------------------
app.post('/api/advisory', async (req, res) => {
  try {
    const { location, telemetry, recalledMemory } = req.body || {}
    if (!location || !telemetry) {
      return res.status(400).json({ error: 'location and telemetry are required' })
    }

    const prompt = buildPrompt(location, telemetry, recalledMemory)

    // 1. Groq
    if (process.env.GROQ_API_KEY) {
      try {
        const r = await fetch('https://api.groq.com/openai/v1/chat/completions', {
          method: 'POST',
          headers: {
            Authorization: `Bearer ${process.env.GROQ_API_KEY}`,
            'Content-Type': 'application/json'
          },
          body: JSON.stringify({
            model: process.env.GROQ_MODEL || 'openai/gpt-oss-120b',
            temperature: 0.2,
            response_format: { type: 'json_object' },
            messages: [
              { role: 'system', content: 'Return strictly valid JSON.' },
              { role: 'user', content: prompt }
            ]
          })
        })
        if (r.ok) {
          const data = await r.json()
          const parsed = extractJson(data?.choices?.[0]?.message?.content || '')
          if (parsed) {
            return res.json({
              summary: String(parsed.summary || '').trim(),
              alerts: Array.isArray(parsed.alerts) ? parsed.alerts : null,
              aiLabel: 'OSM Physics + Groq',
              sources: []
            })
          }
        } else {
          console.warn('Groq status', r.status)
        }
      } catch (e) {
        console.warn('Groq error', e.message)
      }
    }

    // 2. Gemini fallback
    const geminiKeys = (process.env.GEMINI_API_KEY || '')
      .split(',')
      .map(k => k.trim())
      .filter(Boolean)

    for (const key of geminiKeys) {
      const url = `https://generativelanguage.googleapis.com/v1beta/models/${
        process.env.GEMINI_MODEL || 'gemini-3.1-flash-lite'
      }:generateContent?key=${encodeURIComponent(key)}`

      for (const useSearch of [false, true]) {
        try {
          const body = { contents: [{ role: 'user', parts: [{ text: prompt }] }] }
          if (useSearch) body.tools = [{ google_search: {} }]
          else body.generationConfig = { responseMimeType: 'application/json' }

          const r = await fetch(url, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify(body)
          })
          if (!r.ok) continue

          const data = await r.json()
          const candidate = data?.candidates?.[0]
          const raw = (candidate?.content?.parts || []).map(p => p?.text || '').join('\n')
          const parsed = extractJson(raw)
          if (parsed) {
            const sources = (candidate?.groundingMetadata?.groundingChunks || [])
              .map(ch => ({ title: ch?.web?.title || '', url: ch?.web?.uri || '' }))
              .filter(s => s.url)
              .slice(0, 5)
            return res.json({
              summary: String(parsed.summary || '').trim(),
              alerts: Array.isArray(parsed.alerts) ? parsed.alerts : null,
              aiLabel: useSearch ? 'OSM Physics + Gemini Search' : 'OSM Physics + Gemini',
              sources
            })
          }
        } catch (e) {
          console.warn('Gemini error', e.message)
        }
      }
    }

    return res.json({
      summary: '',
      alerts: null,
      aiLabel: 'OpenStreetMap + IRC Physics',
      sources: []
    })
  } catch (err) {
    console.error('Advisory error', err)
    res.status(500).json({ error: 'Advisory generation failed' })
  }
})

// ------------------------------------------------------------
// Geniffy recall proxy
// ------------------------------------------------------------
app.post('/api/geniffy/context', async (req, res) => {
  try {
    const apiKey = process.env.GENIFFY_API_KEY
    const space = process.env.GENIFFY_SPACE || 'curveguard_default'
    if (!apiKey) return res.json({ text: '', status: 'skipped' })

    const r = await fetch('https://api.geniffy.com/v1/context', {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${apiKey}`,
        'X-Geniffy-Space': space,
        'Content-Type': 'application/json'
      },
      body: JSON.stringify(req.body || {})
    })
    if (!r.ok) return res.json({ text: '', status: `http_${r.status}` })

    const data = await r.json()
    const text =
      (typeof data === 'string' && data) ||
      data?.context ||
      data?.text ||
      data?.summary ||
      (Array.isArray(data?.memories)
        ? data.memories.map(m => m?.text || m?.content || '').filter(Boolean).join('\n')
        : '')

    res.json({ text: text.trim(), status: text.trim() ? 'recalled' : 'empty' })
  } catch {
    res.json({ text: '', status: 'unavailable' })
  }
})

// ------------------------------------------------------------
// Geniffy memory save proxy
// ------------------------------------------------------------
app.post('/api/geniffy/memories', async (req, res) => {
  try {
    const apiKey = process.env.GENIFFY_API_KEY
    const space = process.env.GENIFFY_SPACE || 'curveguard_default'
    if (!apiKey) return res.json({ ok: false })

    const r = await fetch('https://api.geniffy.com/v1/memories', {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${apiKey}`,
        'X-Geniffy-Space': space,
        'Content-Type': 'application/json'
      },
      body: JSON.stringify(req.body || {})
    })
    res.json({ ok: r.ok })
  } catch {
    res.json({ ok: false })
  }
})

function buildPrompt(location, telemetry, recalledMemory) {
  const topCurvesText = (telemetry.curves || [])
    .slice(0, 4)
    .map(
      c =>
        `${c.name} (R=${c.radius}m, safe ${c.safeSpeed} km/h, approach ${c.approachSpeed} km/h, ${c.risk})`
    )
    .join('; ')

  return `You are a road-safety advisor for CurveGuard.
Real OpenStreetMap + physics measurements for "${location}":
- Measured curves: ${telemetry.dashboardData?.totalCurves ?? 0} (${telemetry.dashboardData?.highRisk ?? 0} High, ${telemetry.dashboardData?.mediumRisk ?? 0} Medium, ${telemetry.dashboardData?.lowRisk ?? 0} Low)
- Key measured bends: ${topCurvesText}
- Mapped schools: ${telemetry.dashboardData?.schools ?? 0}, hospitals: ${telemetry.dashboardData?.hospitals ?? 0}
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
}

function extractJson(rawText) {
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

app.listen(PORT, () => {
  console.log(`CurveGuard backend listening on port ${PORT}`)
})