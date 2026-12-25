export default function LogoMark({ size = 28, className = '' }) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 32 32"
      fill="none"
      aria-hidden="true"
      className={className}
    >
      <path
        d="M16 3.5L26.5 7.75V15.35C26.5 21.6 22.05 26.75 16 28.5C9.95 26.75 5.5 21.6 5.5 15.35V7.75L16 3.5Z"
        stroke="currentColor"
        strokeOpacity="0.28"
        strokeWidth="1.6"
        fill="var(--logo-shield-fill)"
      />
      <path
        d="M11.5 22.5V16.2C11.5 13.4 13.7 11.2 16.5 11.2H20.5"
        stroke="var(--accent)"
        strokeWidth="2.4"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
      <path
        d="M18 8.7L20.8 11.2L18 13.7"
        stroke="var(--accent)"
        strokeWidth="2.2"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  )
}
