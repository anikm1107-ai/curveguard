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
- Generate actionable driver alerts and corridor summaries using Groq/Gemini AI via the Render backend.
- Save and recall corridor memory across sessions using Geniffy.
- Provide an Emergency Centre with saved house address and local emergency contacts (hospital, police, friend) and one-tap dialling (112 + contacts).

**AI explains the risk; road geometry and physics measure it.**

## Architecture

```mermaid
flowchart TD
    U[Driver / Road Safety Officer / Guest] --> FE[CurveGuard Frontend<br/>React • Vite • Tailwind CSS]

    FE -->|/api/advisory| BE[Render Backend<br/>Node.js + Express]

    BE -->|Server-side key + JSON prompt| AI[Groq API<br/>Primary Advisory]
    AI -.->|Fallback if rate-limited| GEM[Gemini API<br/>Backup Advisory]

    FE -->|HTTPS| OSM[OpenStreetMap Data Layer<br/>Photon • Nominatim • Overpass]
    OSM --> PHY[Circumcircle Radius + IRC Safe Speed]
    PHY --> FE

    FE -->|/api/geniffy/*| BE
    BE -->|Server-side key| MEM[Geniffy Memory Layer<br/>Corridor Recall + Save]
    MEM --> BE

    FE -->|Optional Sign In / OTP| AUTH[Supabase Auth]
    AUTH --> DB[(Supabase PostgreSQL<br/>profiles + RLS)]

    FE --> MAP[Leaflet Risk Map • Recharts • Curve Table • Driver Alerts]
    FE --> EMG[Emergency Centre<br/>localStorage + tel: dialling]
