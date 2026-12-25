
const API_BASE_URL =
  import.meta.env.VITE_API_URL || 'http://localhost:8000'

async function apiRequest(endpoint, options = {}) {
  const response = await fetch(
    `${API_BASE_URL}${endpoint}`,
    options
  )

  if (!response.ok) {
    throw new Error(`Request failed: ${response.status}`)
  }

  return response.json()
}

export const getDashboard = () =>
  apiRequest('/api/dashboard')

export const getCurves = () =>
  apiRequest('/api/curves')

export const getZones = () =>
  apiRequest('/api/zones')

export const getIncidents = () =>
  apiRequest('/api/incidents')

export const reportIncident = (incident) =>
  apiRequest('/api/incidents', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json'
    },
    body: JSON.stringify(incident)
  })
