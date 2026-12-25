import { ShieldCheck } from 'lucide-react'
import LogoMark from './LogoMark'
import { NAV_ITEMS } from '../constants/navigation'

export default function Sidebar({ activePage, setActivePage }) {
  return (
    <aside className="rail-sidebar" aria-label="Primary navigation">
      <button
        type="button"
        onClick={() => setActivePage('Overview')}
        className="rail-brand-btn"
        aria-label="CurveGuard — go to Overview"
        title="CurveGuard · Road Safety Intelligence"
      >
        <LogoMark size={26} />
      </button>

      <nav className="rail-nav" aria-label="Dashboard sections">
        {NAV_ITEMS.map(item => {
          const Icon = item.icon
          const isActive = activePage === item.name

          return (
            <button
              key={item.name}
              type="button"
              onClick={() => setActivePage(item.name)}
              aria-label={item.name}
              aria-current={isActive ? 'page' : undefined}
              title={item.name}
              className={`rail-nav-btn ${isActive ? 'is-active' : ''}`}
            >
              <Icon size={19} strokeWidth={1.85} />
            </button>
          )
        })}
      </nav>

      <div
        className="rail-footer-badge"
        title="Safety First — Intelligent road curve risk assessment"
        aria-label="Safety First: Intelligent road curve risk assessment"
      >
        <ShieldCheck size={18} strokeWidth={1.8} />
      </div>
    </aside>
  )
}
