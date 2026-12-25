const RECENT_STORAGE_KEY = 'curveguard-recent-corridors'
const MAX_RECENT = 6

export const POPULAR_CORRIDORS = [
  // West Bengal corridors
  { label: 'Darjeeling Hill Cart Road (NH-110), West Bengal', region: 'Hill highway & hairpin bends' },
  { label: 'NH-19 Durgapur Expressway, West Bengal', region: 'Dankuni–Durgapur stretch' },
  { label: 'Sevoke–Kalimpong Road (NH-10), West Bengal', region: 'Teesta valley bends' },
  { label: 'Rohini Road to Kurseong, West Bengal', region: 'Steep hill switchbacks' },
  { label: 'Mirik–Siliguri Road (SH-12), West Bengal', region: 'Tea-garden hill curves' },
  { label: 'Delhi Road (SH-13, Dankuni–Chandannagar–Bandel), West Bengal', region: 'Hooghly arterial' },
  { label: 'GT Road (Howrah–Serampore–Chinsurah), West Bengal', region: 'Urban bends & crossings' },
  { label: 'Kalyani Expressway, West Bengal', region: 'North Kolkata corridor' },
  { label: 'Vidyasagar Setu & Kona Expressway, Kolkata', region: 'Urban expressway' },
  { label: 'EM Bypass & Maa Flyover, Kolkata', region: 'Elevated ramps & curves' },
  { label: 'NH-16 Howrah–Kharagpur Highway, West Bengal', region: 'Heavy-freight corridor' },
  { label: 'NH-12 Kolkata–Krishnanagar–Malda Highway, West Bengal', region: 'North Bengal route' },
  { label: 'Diamond Harbour Road (NH-12), West Bengal', region: 'South 24 Parganas' },
  { label: 'Digha–Nandakumar Highway (NH-116B), West Bengal', region: 'Coastal highway' },
  { label: 'Asansol–Raniganj Bypass (NH-19), West Bengal', region: 'Industrial highway' },
  { label: 'Purulia–Ajodhya Hills Road, West Bengal', region: 'Forest ghat curves' },
  { label: 'Dooars Corridor (NH-17, Sevoke–Alipurduar), West Bengal', region: 'Forest & wildlife zone' },

  // Other major Indian ghat & expressway corridors
  { label: 'Ooty Ghat Road, Tamil Nadu', region: '36 hairpin bends' },
  { label: 'Mumbai-Pune Expressway, Maharashtra', region: 'Khandala Ghat section' },
  { label: 'Kodaikanal Ghat Road, Tamil Nadu', region: 'Western Ghats' },
  { label: 'Nandi Hills Road, Karnataka', region: 'Hairpin climb' },
  { label: 'Valparai 40 Hairpin Bends, Tamil Nadu', region: 'Pollachi–Valparai' },
  { label: 'Yercaud 20 Hairpin Bends, Tamil Nadu', region: 'Salem Ghat' },
  { label: 'Munnar Gap Road (NH-85), Kerala', region: 'Mountain highway' },
  { label: 'Shimla-Kalka Highway (NH-5), Himachal Pradesh', region: 'Himalayan stretch' },
  { label: 'Dehradun-Mussoorie Road, Uttarakhand', region: 'Ghat bends' },
  { label: 'Kasara Ghat (NH-160), Maharashtra', region: 'Thal Ghat' },
  { label: 'Tamhini Ghat, Maharashtra', region: 'Pune–Konkan' },
  { label: 'Chorla Ghat, Goa-Karnataka', region: 'Forest bends' },
  { label: 'Coorg Madikeri Ghat (SH-88), Karnataka', region: 'Hill curves' },
  { label: 'Leh-Manali Highway (NH-3), Ladakh', region: 'High-altitude passes' },
  { label: 'Bengaluru-Mysuru Expressway (NH-275), Karnataka', region: 'Expressway' },
  { label: 'ECR Chennai to Mahabalipuram, Tamil Nadu', region: 'Coastal highway' },
  { label: 'Yamuna Expressway, Uttar Pradesh', region: 'Agra–Greater Noida' }
]

export function loadRecentCorridors() {
  if (typeof window === 'undefined') return []
  try {
    const raw = window.localStorage.getItem(RECENT_STORAGE_KEY)
    const parsed = JSON.parse(raw || '[]')
    return Array.isArray(parsed)
      ? parsed.filter(item => typeof item === 'string' && item.trim())
      : []
  } catch {
    return []
  }
}

export function saveRecentCorridor(label) {
  const clean = String(label || '').trim()
  if (!clean) return loadRecentCorridors()
  const existing = loadRecentCorridors().filter(
    item => item.toLowerCase() !== clean.toLowerCase()
  )
  const updated = [clean, ...existing].slice(0, MAX_RECENT)
  if (typeof window !== 'undefined') {
    try {
      window.localStorage.setItem(RECENT_STORAGE_KEY, JSON.stringify(updated))
    } catch {
      // Ignore storage errors
    }
  }
  return updated
}

function levenshtein(a, b) {
  if (a === b) return 0
  if (!a.length) return b.length
  if (!b.length) return a.length

  const prev = Array.from({ length: b.length + 1 }, (_, i) => i)
  const curr = new Array(b.length + 1)

  for (let i = 1; i <= a.length; i += 1) {
    curr[0] = i
    for (let j = 1; j <= b.length; j += 1) {
      const cost = a[i - 1] === b[j - 1] ? 0 : 1
      curr[j] = Math.min(
        prev[j] + 1,
        curr[j - 1] + 1,
        prev[j - 1] + cost
      )
    }
    for (let j = 0; j <= b.length; j += 1) prev[j] = curr[j]
  }
  return prev[b.length]
}

function normalizeText(str) {
  return String(str || '')
    .toLowerCase()
    .replace(/[^a-z0-9\s]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
}

function scoreMatch(query, candidateLabel) {
  const q = normalizeText(query)
  const target = normalizeText(candidateLabel)
  if (!q) return 0
  if (target === q) return 100
  if (target.startsWith(q)) return 92
  if (target.includes(q)) return 82

  // Match compact highway codes like "nh19", "sh13", "nh110", "embypass"
  const qCompact = q.replace(/\s+/g, '')
  const targetCompact = target.replace(/\s+/g, '')
  if (qCompact.length >= 3 && targetCompact.includes(qCompact)) {
    return 86
  }

  const qTokens = q.split(' ').filter(Boolean)
  const tTokens = target.split(' ').filter(Boolean)
  if (!qTokens.length || !tTokens.length) return 0

  let totalScore = 0
  let matchedTokens = 0

  for (const qt of qTokens) {
    let bestTokenScore = 0
    for (const tt of tTokens) {
      if (tt === qt) {
        bestTokenScore = Math.max(bestTokenScore, 1)
      } else if (tt.startsWith(qt) && qt.length >= 2) {
        bestTokenScore = Math.max(bestTokenScore, 0.9)
      } else if (tt.includes(qt) && qt.length >= 3) {
        bestTokenScore = Math.max(bestTokenScore, 0.78)
      } else if (qt.length >= 3) {
        const dist = levenshtein(qt, tt)
        const maxLen = Math.max(qt.length, tt.length)
        const maxAllowed = qt.length <= 4 ? 1 : 2
        if (dist <= maxAllowed) {
          bestTokenScore = Math.max(bestTokenScore, 1 - dist / maxLen)
        }
      }
    }
    if (bestTokenScore > 0) {
      matchedTokens += 1
      totalScore += bestTokenScore
    }
  }

  if (matchedTokens === 0) return 0
  const coverage = matchedTokens / qTokens.length
  return Math.round((totalScore / qTokens.length) * coverage * 76)
}

export function getCorridorSuggestions(query, limit = 6, recentList = null) {
  const sourceRecents = Array.isArray(recentList) ? recentList : loadRecentCorridors()
  const recents = sourceRecents.map(label => ({
    label,
    region: 'Recent scan',
    isRecent: true
  }))

  const seen = new Set(recents.map(r => r.label.toLowerCase()))
  const pool = [
    ...recents,
    ...POPULAR_CORRIDORS.filter(c => !seen.has(c.label.toLowerCase())).map(c => ({
      ...c,
      isRecent: false
    }))
  ]

  const trimmed = String(query || '').trim()
  if (!trimmed) {
    return pool.slice(0, limit)
  }

  return pool
    .map(item => ({
      ...item,
      score: scoreMatch(trimmed, `${item.label} ${item.region}`)
    }))
    .filter(item => item.score >= 28)
    .sort((a, b) => b.score - a.score)
    .slice(0, limit)
}
