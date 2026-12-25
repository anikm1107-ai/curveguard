import { Moon, Sun } from 'lucide-react'

export default function ThemeToggle({ theme, onToggle }) {
  const isLight = theme === 'light'

  return (
    <button
      type="button"
      role="switch"
      aria-checked={isLight}
      aria-label={isLight ? 'Switch to dark mode' : 'Switch to light mode'}
      title={isLight ? 'Switch to dark mode' : 'Switch to light mode'}
      onClick={onToggle}
      className="theme-toggle"
      data-state={isLight ? 'light' : 'dark'}
    >
      <span className="theme-toggle-thumb" aria-hidden="true" />
      <span
        className={`theme-toggle-icon ${!isLight ? 'is-active' : ''}`}
        aria-hidden="true"
      >
        <Moon size={14} strokeWidth={1.9} />
      </span>
      <span
        className={`theme-toggle-icon ${isLight ? 'is-active' : ''}`}
        aria-hidden="true"
      >
        <Sun size={14} strokeWidth={1.9} />
      </span>
    </button>
  )
}
