const STARS = [
  { x: 6, y: 9, r: 1.1, o: 0.52 },
  { x: 14, y: 18, r: 0.9, o: 0.36 },
  { x: 21, y: 7, r: 1.4, o: 0.62, twinkle: true },
  { x: 28, y: 24, r: 0.85, o: 0.34 },
  { x: 35, y: 12, r: 1.2, o: 0.48 },
  { x: 42, y: 6, r: 0.9, o: 0.38 },
  { x: 48, y: 19, r: 1.35, o: 0.56, twinkle: true },
  { x: 54, y: 10, r: 0.85, o: 0.32 },
  { x: 61, y: 16, r: 1.1, o: 0.46 },
  { x: 67, y: 7, r: 1.45, o: 0.64, twinkle: true },
  { x: 74, y: 22, r: 0.9, o: 0.35 },
  { x: 81, y: 11, r: 1.25, o: 0.54 },
  { x: 88, y: 8, r: 1.0, o: 0.44 },
  { x: 93, y: 19, r: 1.35, o: 0.58, twinkle: true },
  { x: 10, y: 34, r: 0.85, o: 0.28 },
  { x: 19, y: 41, r: 1.1, o: 0.34 },
  { x: 32, y: 36, r: 0.9, o: 0.26 },
  { x: 45, y: 31, r: 1.0, o: 0.32 },
  { x: 58, y: 38, r: 1.25, o: 0.42, twinkle: true },
  { x: 71, y: 33, r: 0.85, o: 0.28 },
  { x: 84, y: 29, r: 1.1, o: 0.38 },
  { x: 91, y: 37, r: 0.9, o: 0.30 },
  { x: 25, y: 49, r: 0.8, o: 0.22 },
  { x: 64, y: 47, r: 0.85, o: 0.24 },
  { x: 78, y: 45, r: 1.0, o: 0.28 }
]

export default function AtmosphericBackground({ theme }) {
  const isLight = theme === 'light'

  return (
    <div
      className="atmosphere-root"
      data-mode={isLight ? 'day' : 'night'}
      aria-hidden="true"
    >
      {/* Nighttime Atmosphere */}
      <div className={`atmosphere-layer atmosphere-night ${!isLight ? 'is-visible' : ''}`}>
        <div className="night-moon-glow" />
        <div className="night-horizon-glow" />

        <svg
          className="night-starfield"
          viewBox="0 0 100 60"
          preserveAspectRatio="xMidYMin slice"
        >
          {STARS.map((star, idx) => (
            <circle
              key={idx}
              cx={star.x}
              cy={star.y}
              r={star.r * 0.14}
              fill="#E2ECFF"
              fillOpacity={star.o}
              className={star.twinkle ? `star-twinkle star-twinkle-${(idx % 3) + 1}` : undefined}
            />
          ))}
        </svg>

        <div className="night-horizon-haze" />
      </div>

      {/* Daytime Atmosphere */}
      <div className={`atmosphere-layer atmosphere-day ${isLight ? 'is-visible' : ''}`}>
        <div className="day-sun-glow" />
        <div className="day-cloud day-cloud-1" />
        <div className="day-cloud day-cloud-2" />
        <div className="day-cloud day-cloud-3" />
        <div className="day-horizon-mist" />
      </div>
    </div>
  )
}
