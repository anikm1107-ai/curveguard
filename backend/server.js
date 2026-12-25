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

// AI Advisory proxy: Groq primary -> Gemini fallback -> deterministic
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
    console.error(err)
    res.status(500).json({ error: 'Advisory failed' })
  }
})

// Geniffy recall proxy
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

// Geniffy save proxy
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
    .map(c => `${c.name} (R=${c.radius}m, safe ${c.safeSpeed} km/h, approach ${c.approachSpeed} km/h, ${c.risk})`)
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