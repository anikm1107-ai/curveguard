# CurveGuard

**Real-time rural road curve intelligence and safe-speed advisory platform**

## The problem

In 2024, over-speeding was linked to roughly **70% of road crashes**, and rural areas accounted for **70.8% of all road deaths**. National Highways alone carried 36.6% of fatalities despite holding only a fraction of total road length.

Yet speed management on rural highways and ghat roads remains broken. Enforcement is sparse, static speed signs are ignored, and drivers approach sharp, unmarked bends at 80+ km/h without knowing the curve's actual safe speed. High-speed rural crashes are not just accidents—they are engineering and information failures.

CurveGuard changes that.

## Our solution

CurveGuard turns any road, ghat, or city into a real-time curve-risk profile using open map data and highway physics. A user enters a corridor, and the platform fetches real OpenStreetMap road geometry, measures each bend's radius, calculates its safe speed using IRC highway physics, and generates grounded safety advisories.

The platform is designed to:
- Measure real curve radii (in meters) from actual road coordinates.
- Compute safe speeds using the IRC highway formula `v = √(R × g × (e + f))`.
- Classify bends as High, Medium, or Low risk based on radius and approach-speed gap.
- Identify mapped school and hospital zones along the corridor.
- Generate actionable driver alerts and corridor summaries using Groq/Gemini AI.
- Save and recall corridor memory across sessions using Geniffy.
- Provide an Emergency Centre with saved house address and local emergency contacts (hospital, police, friend) and one-tap dialling (112 + contacts).

**AI explains the risk; road geometry and physics measure it.**

## Architecture

```mermaid
flowchart TD
    U[Driver / Road Safety Officer / Guest] --> FE[CurveGuard Frontend<br/>React • Vite • Tailwind CSS]

    FE -->|Env key + JSON prompt| AI[Groq API<br/>Primary Advisory]
    AI -.->|Fallback if rate-limited| GEM[Gemini API<br/>Backup Advisory]

    FE -->|HTTPS| OSM[OpenStreetMap Data Layer<br/>Photon • Nominatim • Overpass]
    OSM --> PHY[Circumcircle Radius + IRC Safe Speed]
    PHY --> FE

    FE -->|Vite proxy /geniffy| MEM[Geniffy Memory Layer<br/>Corridor Recall + Save]
    MEM --> FE

    FE -->|Optional Sign In / OTP| AUTH[Supabase Auth]
    AUTH --> DB[(Supabase PostgreSQL<br/>profiles + RLS)]

    FE --> MAP[Leaflet Risk Map • Recharts • Curve Table • Driver Alerts]
    FE --> EMG[Emergency Centre<br/>localStorage + tel: dialling]

    Main components
Component	Responsibility
Frontend	Overview dashboard, AI corridor scanner, interactive Leaflet risk map, curve register table, risk charts, driver alerts feed, dark/light atmospheric UI
OpenStreetMap Data Layer	Geocode road/city via Photon + Nominatim fallback; fetch real highway ways, schools, and hospitals via multi-mirror Overpass API
IRC Physics Engine	Compute curve radius from 3-point circumcircle geometry; calculate safe speed using v = √(R·g·(e+f)); classify High/Medium/Low risk
Groq AI Advisory	Primary fast JSON advisory generator (openai/gpt-oss-120b) grounded in real measured curves, schools, hospitals
Gemini AI Advisory	Fallback advisory (gemini-3.1-flash-lite, multi-key rotation, search grounding optional) when Groq rate-limits
Geniffy Memory Layer	Per-space corridor recall via /geniffy/context and background memory save via /geniffy/memories
Supabase Auth + DB	Optional non-blocking email + 6-digit OTP registration/sign-in; profiles table with RLS and auto-create trigger
Emergency Centre	Saves house number, house address, nearest hospital, police station, and friend contact in localStorage; hides form after save; one-tap Call Emergency (112 + Contacts)
Current frontend
src/App.jsx — main shell, AI corridor scanner, page switching, theme + demo + ride state.

src/components/RiskMap.jsx — Leaflet map with curve and zone markers, risk filter, demo/ride controls.

src/components/StatCards.jsx — KPI strip (total curves, high risk, schools, hospitals).

src/components/RiskCharts.jsx — Recharts curve severity profile and risk distribution.

src/components/CurveTable.jsx — priority curve register with search and risk filter.

src/components/DriverAlerts.jsx — AI-generated hazard alerts feed.

src/components/EmergencyPanel.jsx — GPS capture + Call 112 + saved house/contact form + one-tap multi-contact dialling.

src/components/AuthPanel.jsx — optional Sign In / Sign Up modal with email + password and 6-digit OTP flow.

src/components/Header.jsx — pill navigation, global search, demo toggle, theme toggle, Sign In / Sign Out button.

src/services/aiRoadService.js — OSM geocoding, Overpass fetch, physics engine, AI advisory (Groq → Gemini), Geniffy memory, scan cache.

src/hooks/useAuth.js — Supabase session hook.

src/lib/supabase.js — Supabase client.

src/index.css — full glassmorphic design system, atmospheric night/day backgrounds, responsive layout.

MVP scope
The first working MVP demonstrates one complete flow:

User enters a road, ghat, or city in the AI corridor scanner (e.g., "Rohini Road to Kurseong, West Bengal" or "Delhi Road, West Bengal").

Frontend geocodes the location via Photon / Nominatim.

Frontend fetches real road geometry, schools, and hospitals from Overpass API mirrors.

Physics engine measures curve radii and computes IRC safe speeds.

Groq (primary) or Gemini (fallback) generates a grounded JSON summary and 3–4 driver alerts.

Dashboard updates with real curves, risk counts, interactive map, charts, and curve register.

Geniffy recall/save runs in parallel to preserve corridor memory across sessions.

Optionally, a guest can sign in via email + 6-digit OTP to persist a profile; the dashboard remains fully browsable without login.