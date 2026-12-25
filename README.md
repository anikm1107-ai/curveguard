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
    Main components
<div style="border: 1px solid #30363d; border-radius: 10px; padding: 16px; background: #0d1117; color: #c9d1d9;"><table style="width: 100%; border-collapse: collapse; margin: 0; color: #c9d1d9;"> <thead> <tr style="border-bottom: 1px solid #30363d; text-align: left;"> <th style="padding: 10px 12px; border-bottom: 1px solid #30363d;">Component</th> <th style="padding: 10px 12px; border-bottom: 1px solid #30363d;">Responsibility</th> </tr> </thead> <tbody> <tr> <td style="padding: 10px 12px; border-bottom: 1px solid #21262d;"><strong>Frontend</strong></td> <td style="padding: 10px 12px; border-bottom: 1px solid #21262d;">Overview dashboard, AI corridor scanner, interactive Leaflet risk map, curve register table, risk charts, driver alerts feed, dark/light atmospheric UI</td> </tr> <tr> <td style="padding: 10px 12px; border-bottom: 1px solid #21262d;"><strong>Render Backend</strong></td> <td style="padding: 10px 12px; border-bottom: 1px solid #21262d;">Node.js + Express API proxy hiding Groq, Gemini, and Geniffy keys from the browser; <code>/api/advisory</code>, <code>/api/geniffy/context</code>, <code>/api/geniffy/memories</code>, <code>/api/health</code></td> </tr> <tr> <td style="padding: 10px 12px; border-bottom: 1px solid #21262d;"><strong>OpenStreetMap Data Layer</strong></td> <td style="padding: 10px 12px; border-bottom: 1px solid #21262d;">Geocode road/city via Photon + Nominatim fallback; fetch real highway ways, schools, and hospitals via multi-mirror Overpass API</td> </tr> <tr> <td style="padding: 10px 12px; border-bottom: 1px solid #21262d;"><strong>IRC Physics Engine</strong></td> <td style="padding: 10px 12px; border-bottom: 1px solid #21262d;">Compute curve radius from 3-point circumcircle geometry; calculate safe speed using <code>v = √(R·g·(e+f))</code>; classify High/Medium/Low risk</td> </tr> <tr> <td style="padding: 10px 12px; border-bottom: 1px solid #21262d;"><strong>Groq AI Advisory</strong></td> <td style="padding: 10px 12px; border-bottom: 1px solid #21262d;">Primary fast JSON advisory generator (<code>openai/gpt-oss-120b</code>) grounded in real measured curves, schools, hospitals</td> </tr> <tr> <td style="padding: 10px 12px; border-bottom: 1px solid #21262d;"><strong>Gemini AI Advisory</strong></td> <td style="padding: 10px 12px; border-bottom: 1px solid #21262d;">Fallback advisory (<code>gemini-3.1-flash-lite</code>, multi-key rotation, search grounding optional) when Groq rate-limits</td> </tr> <tr> <td style="padding: 10px 12px; border-bottom: 1px solid #21262d;"><strong>Geniffy Memory Layer</strong></td> <td style="padding: 10px 12px; border-bottom: 1px solid #21262d;">Per-space corridor recall via <code>/api/geniffy/context</code> and background memory save via <code>/api/geniffy/memories</code></td> </tr> <tr> <td style="padding: 10px 12px; border-bottom: 1px solid #21262d;"><strong>Supabase Auth + DB</strong></td> <td style="padding: 10px 12px; border-bottom: 1px solid #21262d;">Optional non-blocking email + 6-digit OTP registration/sign-in; <code>profiles</code> table with RLS and auto-create trigger</td> </tr> <tr> <td style="padding: 10px 12px;"><strong>Emergency Centre</strong></td> <td style="padding: 10px 12px;">Saves house number, house address, nearest hospital, police station, and friend contact in <code>localStorage</code>; hides form after save; one-tap <code>Call Emergency (112 + Contacts)</code></td> </tr> </tbody> </table></div>
