import { useEffect, useRef, useState } from 'react'
import {
  Siren,
  Phone,
  MapPin,
  Building2,
  Save,
  CheckCircle2,
  UserRound,
  Pencil,
  Home,
  Shield,
  Stethoscope
} from 'lucide-react'

const STORAGE_KEY = 'curveguard-emergency-profile'

const DEFAULT_FORM = {
  houseNumber: '',
  houseAddress: '',
  hospitalPhone: '',
  policePhone: '',
  friendPhone: ''
}

function loadInitialForm() {
  if (typeof window === 'undefined') return DEFAULT_FORM
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY)
    if (!raw) return DEFAULT_FORM
    const parsed = JSON.parse(raw)
    return { ...DEFAULT_FORM, ...parsed }
  } catch {
    return DEFAULT_FORM
  }
}

function hasAnySavedContact(data) {
  return Boolean(
    data &&
      (data.houseNumber?.trim() ||
        data.houseAddress?.trim() ||
        data.hospitalPhone?.trim() ||
        data.policePhone?.trim() ||
        data.friendPhone?.trim())
  )
}

export default function EmergencyPanel() {
  const [location, setLocation] = useState(null)
  const [status, setStatus] = useState('Location not captured')
  const [isLocating, setIsLocating] = useState(false)
  const isMountedRef = useRef(true)

  const [form, setForm] = useState(loadInitialForm)
  const [hasSaved, setHasSaved] = useState(() => hasAnySavedContact(loadInitialForm()))
  const [editing, setEditing] = useState(false)
  const [savedToast, setSavedToast] = useState(false)

  useEffect(() => {
    isMountedRef.current = true
    return () => {
      isMountedRef.current = false
    }
  }, [])

  function captureLocation() {
    if (isLocating) return

    if (!navigator.geolocation) {
      setStatus('GPS is not supported by this browser')
      return
    }

    setIsLocating(true)
    setStatus('Requesting location...')

    navigator.geolocation.getCurrentPosition(
      position => {
        if (!isMountedRef.current) return

        const { latitude, longitude } = position.coords
        if (Number.isFinite(latitude) && Number.isFinite(longitude)) {
          setLocation({ lat: latitude, lng: longitude })
          setStatus('Location captured successfully')
        } else {
          setStatus('Received invalid GPS coordinates')
        }
        setIsLocating(false)
      },
      error => {
        if (!isMountedRef.current) return

        if (!error) {
          setStatus('Unable to retrieve location')
        } else if (error.code === error.PERMISSION_DENIED) {
          setStatus('Location permission denied')
        } else if (error.code === error.POSITION_UNAVAILABLE) {
          setStatus('Location information unavailable')
        } else if (error.code === error.TIMEOUT) {
          setStatus('Location request timed out — please try again')
        } else {
          setStatus('Unable to retrieve location')
        }
        setIsLocating(false)
      },
      {
        enableHighAccuracy: false,
        timeout: 15000,
        maximumAge: 60000
      }
    )
  }

  function updateField(key, value) {
    setForm(prev => ({ ...prev, [key]: value }))
  }

  function handleSaveContacts(e) {
    e.preventDefault()
    try {
      window.localStorage.setItem(STORAGE_KEY, JSON.stringify(form))
      setHasSaved(true)
      setEditing(false)
      setSavedToast(true)
      setTimeout(() => {
        if (isMountedRef.current) setSavedToast(false)
      }, 2500)
    } catch {
      // Ignore storage write errors
    }
  }

  function dialEmergencyAll() {
    const numbers = [
      '112',
      form.friendPhone?.trim(),
      form.hospitalPhone?.trim(),
      form.policePhone?.trim()
    ].filter(Boolean)

    // Dial each number sequentially with a slight delay so mobile dialers register them
    numbers.forEach((num, index) => {
      setTimeout(() => {
        const clean = num.replace(/[^\d+]/g, '')
        if (clean) {
          window.location.href = `tel:${clean}`
        }
      }, index * 350)
    })
  }

  const inputStyle = {
    width: '100%',
    padding: '10px 12px',
    borderRadius: 10,
    border: '1px solid var(--glass-border-strong)',
    background: 'var(--input-bg)',
    color: 'var(--text-primary)',
    fontSize: 13.5,
    outline: 'none'
  }

  const showForm = !hasSaved || editing

  return (
    <div className="dashboard-content">
      {/* Emergency Response Centre Card */}
      <section
        className="glass-panel emergency-console"
        aria-label="Emergency Response Centre"
      >
        <div className="emergency-top">
          <div className="emergency-identity">
            <div className="row-icon-badge tone-high" aria-hidden="true">
              <Siren size={20} strokeWidth={1.85} />
            </div>
            <div>
              <h2 className="panel-title">Emergency response centre</h2>
              <p className="panel-subtitle">
                Accident reporting and GPS location support
              </p>
            </div>
          </div>

          <span className="risk-pill tone-high">SOS support</span>
        </div>

        <div className="emergency-action-bar">
          <button
            type="button"
            className="btn-accent"
            onClick={dialEmergencyAll}
            title="Call 112 + saved emergency contacts"
          >
            <Phone size={16} strokeWidth={1.9} aria-hidden="true" />
            Call Emergency (112 + Contacts)
          </button>

          <a className="btn-glass" href="tel:112">
            <Phone size={16} strokeWidth={1.9} aria-hidden="true" />
            Call 112
          </a>

          <button
            type="button"
            className="btn-glass"
            onClick={captureLocation}
            disabled={isLocating}
          >
            <MapPin size={16} strokeWidth={1.9} aria-hidden="true" />
            {isLocating ? 'Locating...' : 'Capture GPS'}
          </button>
        </div>

        <div className="telemetry-strip">
          <div className="telemetry-cell">
            <span className="telemetry-label">Location status</span>
            <strong className="telemetry-value" role="status" aria-live="polite">
              {status}
            </strong>
          </div>

          <div className="telemetry-cell">
            <span className="telemetry-label">Latitude</span>
            <strong className="telemetry-value tabular-nums">
              {location ? location.lat.toFixed(5) : '—'}
            </strong>
          </div>

          <div className="telemetry-cell">
            <span className="telemetry-label">Longitude</span>
            <strong className="telemetry-value tabular-nums">
              {location ? location.lng.toFixed(5) : '—'}
            </strong>
          </div>
        </div>

        <p className="emergency-disclaimer">
          This is a frontend demonstration. Capturing GPS does not report an
          incident or dispatch an ambulance. Contact 112 directly in an emergency.
        </p>
      </section>

      {/* Contacts Section: Form OR Saved Summary */}
      {showForm ? (
        <section
          className="glass-panel emergency-console"
          style={{ borderLeftColor: 'var(--accent)' }}
          aria-label="House Address and Local Emergency Contacts"
        >
          <div className="emergency-top">
            <div className="emergency-identity">
              <div className="row-icon-badge" aria-hidden="true">
                <Building2 size={20} strokeWidth={1.85} />
              </div>
              <div>
                <h2 className="panel-title">
                  House Address &amp; Emergency Contacts
                </h2>
                <p className="panel-subtitle">
                  Save your house details, nearest hospital, police station, and
                  friend number for quick emergency access.
                </p>
              </div>
            </div>
          </div>

          <form onSubmit={handleSaveContacts} style={{ marginTop: 20 }}>
            <div
              style={{
                display: 'grid',
                gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))',
                gap: 16
              }}
            >
              <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
                <label className="telemetry-label" htmlFor="houseNumber">
                  House Number
                </label>
                <input
                  id="houseNumber"
                  type="text"
                  placeholder="e.g. 24B / Flat 302"
                  value={form.houseNumber}
                  onChange={e => updateField('houseNumber', e.target.value)}
                  style={inputStyle}
                />
              </div>

              <div
                style={{
                  display: 'flex',
                  flexDirection: 'column',
                  gap: 6,
                  gridColumn: '1 / -1'
                }}
              >
                <label className="telemetry-label" htmlFor="houseAddress">
                  House Address
                </label>
                <input
                  id="houseAddress"
                  type="text"
                  placeholder="Street, locality, landmark, city, PIN"
                  value={form.houseAddress}
                  onChange={e => updateField('houseAddress', e.target.value)}
                  style={inputStyle}
                />
              </div>

              <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
                <label className="telemetry-label" htmlFor="hospitalPhone">
                  Nearest Hospital Ph No
                </label>
                <input
                  id="hospitalPhone"
                  type="tel"
                  placeholder="e.g. 033-2345-6789"
                  value={form.hospitalPhone}
                  onChange={e => updateField('hospitalPhone', e.target.value)}
                  style={inputStyle}
                />
              </div>

              <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
                <label className="telemetry-label" htmlFor="policePhone">
                  Police Station Ph No
                </label>
                <input
                  id="policePhone"
                  type="tel"
                  placeholder="e.g. 100 / Local PS number"
                  value={form.policePhone}
                  onChange={e => updateField('policePhone', e.target.value)}
                  style={inputStyle}
                />
              </div>

              <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
                <label className="telemetry-label" htmlFor="friendPhone">
                  Friend / Emergency Contact No
                </label>
                <input
                  id="friendPhone"
                  type="tel"
                  placeholder="e.g. +91 98765 43210"
                  value={form.friendPhone}
                  onChange={e => updateField('friendPhone', e.target.value)}
                  style={inputStyle}
                />
              </div>
            </div>

            <div
              style={{
                display: 'flex',
                alignItems: 'center',
                gap: 12,
                marginTop: 20,
                flexWrap: 'wrap'
              }}
            >
              <button type="submit" className="btn-accent">
                <Save size={16} strokeWidth={1.9} aria-hidden="true" />
                Save Contacts
              </button>

              {hasSaved && (
                <button
                  type="button"
                  className="btn-glass"
                  onClick={() => setEditing(false)}
                >
                  Cancel
                </button>
              )}

              {savedToast && (
                <span
                  style={{
                    display: 'inline-flex',
                    alignItems: 'center',
                    gap: 6,
                    fontSize: 13,
                    color: 'var(--risk-low)'
                  }}
                >
                  <CheckCircle2 size={16} aria-hidden="true" />
                  Saved locally
                </span>
              )}
            </div>
          </form>
        </section>
      ) : (
        <section
          className="glass-panel emergency-console"
          style={{ borderLeftColor: 'var(--risk-low)' }}
          aria-label="Saved Emergency Contacts"
        >
          <div className="emergency-top">
            <div className="emergency-identity">
              <div className="row-icon-badge" aria-hidden="true">
                <CheckCircle2 size={20} strokeWidth={1.85} />
              </div>
              <div>
                <h2 className="panel-title">Saved Emergency Profile</h2>
                <p className="panel-subtitle">
                  Your contacts are saved locally and ready for one-tap emergency dialling.
                </p>
              </div>
            </div>

            <button
              type="button"
              className="demo-mini-btn"
              onClick={() => setEditing(true)}
            >
              <Pencil size={14} aria-hidden="true" />
              <span>Edit contacts</span>
            </button>
          </div>

          <div
            style={{
              marginTop: 20,
              display: 'grid',
              gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))',
              gap: 16
            }}
          >
            {form.houseNumber && (
              <div className="telemetry-cell" style={{ borderRight: 'none' }}>
                <span className="telemetry-label" style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}>
                  <Home size={14} /> House Number
                </span>
                <strong className="telemetry-value">{form.houseNumber}</strong>
              </div>
            )}

            {form.houseAddress && (
              <div className="telemetry-cell" style={{ borderRight: 'none', gridColumn: 'span 2' }}>
                <span className="telemetry-label">House Address</span>
                <strong className="telemetry-value">{form.houseAddress}</strong>
              </div>
            )}

            {form.hospitalPhone && (
              <div className="telemetry-cell" style={{ borderRight: 'none' }}>
                <span className="telemetry-label" style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}>
                  <Stethoscope size={14} /> Nearest Hospital
                </span>
                <strong className="telemetry-value">{form.hospitalPhone}</strong>
              </div>
            )}

            {form.policePhone && (
              <div className="telemetry-cell" style={{ borderRight: 'none' }}>
                <span className="telemetry-label" style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}>
                  <Shield size={14} /> Police Station
                </span>
                <strong className="telemetry-value">{form.policePhone}</strong>
              </div>
            )}

            {form.friendPhone && (
              <div className="telemetry-cell" style={{ borderRight: 'none' }}>
                <span className="telemetry-label" style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}>
                  <UserRound size={14} /> Friend / Emergency Contact
                </span>
                <strong className="telemetry-value">{form.friendPhone}</strong>
              </div>
            )}
          </div>

          <div
            style={{
              marginTop: 20,
              paddingTop: 16,
              borderTop: '1px solid var(--divider)',
              display: 'flex',
              flexWrap: 'wrap',
              gap: 10
            }}
          >
            <button
              type="button"
              className="btn-accent"
              onClick={dialEmergencyAll}
            >
              <Phone size={15} aria-hidden="true" />
              <span>Call All (112 + Contacts)</span>
            </button>

            {form.friendPhone && (
              <a href={`tel:${form.friendPhone}`} className="demo-mini-btn">
                <UserRound size={14} aria-hidden="true" />
                <span>Call Friend ({form.friendPhone})</span>
              </a>
            )}
            {form.hospitalPhone && (
              <a href={`tel:${form.hospitalPhone}`} className="demo-mini-btn">
                <Phone size={14} aria-hidden="true" />
                <span>Call Hospital ({form.hospitalPhone})</span>
              </a>
            )}
            {form.policePhone && (
              <a href={`tel:${form.policePhone}`} className="demo-mini-btn">
                <Phone size={14} aria-hidden="true" />
                <span>Call Police ({form.policePhone})</span>
              </a>
            )}
          </div>
        </section>
      )}
    </div>
  )
}