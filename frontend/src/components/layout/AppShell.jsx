import { useEffect, useState } from 'react'
import { NavLink, useNavigate } from 'react-router-dom'
import { useAuth } from '../../context/AuthContext'
import { SatelliteStatusProvider, useSatelliteStatus } from '../../context/SatelliteStatusContext'
import { NAV_SECTIONS } from '../../lib/navigation'
import ServerStatusBadge from '../ServerStatusBadge'
import Icon from '../ui/Icon'
import Tooltip from '../ui/Tooltip'
import Dropdown, { DropdownItem, DropdownDivider } from '../ui/Dropdown'
import { REPO_URL } from '../../lib/links'
import { importWithRetry } from '../../lib/lazyWithRetry'

function BrandMark() {
  return (
    <div className="flex items-center gap-2.5">
      <div className="w-9 h-9 rounded-xl bg-gradient-to-br from-primary to-secondary flex items-center justify-center shadow-glow shrink-0">
        <Icon name="satellite" size={20} className="text-ink-inverse" strokeWidth={1.6} />
      </div>
      <div className="leading-tight">
        <div className="text-[15px] font-bold tracking-tight text-gradient">ORBIT-X</div>
        <div className="text-[11px] font-medium text-muted whitespace-nowrap">Satellite change detection</div>
      </div>
    </div>
  )
}

function Sidebar({ collapsed, onNavigate }) {
  return (
    <nav className="flex flex-col gap-6 py-5 px-3" aria-label="Primary">
      {NAV_SECTIONS.map((section) => (
        <div key={section.label}>
          {!collapsed && (
            <div className="px-3 mb-2 text-[11px] font-semibold uppercase tracking-[0.14em] text-muted">
              {section.label}
            </div>
          )}
          <ul className="space-y-1">
            {section.items.map((item) => {
              const content = (
                <NavLink
                  key={item.path}
                  to={item.path}
                  end={item.exact}
                  onClick={onNavigate}
                  className={({ isActive }) => `nav-item ${isActive ? 'active' : ''}`}
                >
                  <Icon name={item.icon} size={19} className="shrink-0" />
                  {!collapsed && <span className="truncate">{item.label}</span>}
                </NavLink>
              )
              return (
                <li key={item.path}>
                  {collapsed ? (
                    <Tooltip label={item.label} side="right">
                      <span className="block">{content}</span>
                    </Tooltip>
                  ) : (
                    content
                  )}
                </li>
              )
            })}
          </ul>
        </div>
      ))}
    </nav>
  )
}

// Sidebar footer: the single place that shows whether satellite data can be
// searched. Pages that need it read the same shared check.
function SatellitePill({ collapsed }) {
  const { ready, checking, recheck } = useSatelliteStatus()
  const tone = ready == null || checking ? 'bg-white/40 animate-pulse' : ready ? 'bg-success' : 'bg-warning'
  const title = ready == null ? 'Checking satellite data' : ready ? 'Satellite data online' : 'Satellite data unavailable'
  const detail = ready == null ? 'One moment…' : ready ? 'Sentinel-2 and Landsat' : 'Analyses can’t run right now'
  if (collapsed) {
    return (
      <Tooltip label={title} side="right">
        <button onClick={recheck} className="icon-btn mx-auto" aria-label={`${title}. Check again`}>
          <span className={`w-2.5 h-2.5 rounded-full ${tone}`} />
        </button>
      </Tooltip>
    )
  }
  return (
    <div className="flex items-center gap-2.5 rounded-xl px-3 py-2.5 neu-inset-sm" role="status">
      <span className={`w-2.5 h-2.5 rounded-full shrink-0 ${tone}`} aria-hidden="true" />
      <div className="min-w-0 flex-1">
        <div className="text-xs font-medium text-ink truncate">{title}</div>
        <div className="text-[11px] text-muted truncate">{detail}</div>
      </div>
      <button onClick={recheck} className="icon-btn p-1.5" aria-label="Check satellite data again" title="Check again">
        <Icon name="refresh" size={14} className={checking ? 'animate-spin' : ''} />
      </button>
    </div>
  )
}

export default function AppShell({ children }) {
  return (
    <SatelliteStatusProvider>
      <Shell>{children}</Shell>
    </SatelliteStatusProvider>
  )
}

function Shell({ children }) {
  const { user, logout } = useAuth()
  const navigate = useNavigate()
  const [collapsed, setCollapsed] = useState(false)
  const [mobileOpen, setMobileOpen] = useState(false)

  // The map library is the biggest download in the app. Fetch it in the
  // background once the current page is idle, so New Analysis and the results
  // page open without waiting for it. The browser caches it for a year.
  useEffect(() => {
    const prefetch = () => importWithRetry(() => import('../MapView')).catch(() => {})
    if ('requestIdleCallback' in window) {
      const id = window.requestIdleCallback(prefetch, { timeout: 5000 })
      return () => window.cancelIdleCallback(id)
    }
    const id = setTimeout(prefetch, 2500)
    return () => clearTimeout(id)
  }, [])

  const handleLogout = () => {
    logout()
    navigate('/login', { replace: true })
  }

  const nav = (
    <div className="flex flex-col h-full">
      <div className="px-4 py-5 flex items-center justify-between">
        <BrandMark />
      </div>
      <div className="flex-1 overflow-y-auto">
        <Sidebar collapsed={collapsed} onNavigate={() => setMobileOpen(false)} />
      </div>
      <div className="px-3 pb-4 pt-4 space-y-3">
        <SatellitePill collapsed={collapsed} />
      </div>
    </div>
  )

  return (
    <div className="relative h-screen flex overflow-hidden gap-3 p-0 lg:p-3">
      {/* Desktop sidebar */}
      <aside
        className={`hidden lg:flex flex-col glass rounded-2xl shrink-0 transition-[width] duration-200 ease-out ${
          collapsed ? 'w-16' : 'w-64'
        }`}
      >
        {nav}
      </aside>

      {/* Mobile drawer */}
      {mobileOpen && (
        <div className="fixed inset-0 z-50 lg:hidden">
          <div
            className="absolute inset-0 bg-root/50 backdrop-blur-md"
            onClick={() => setMobileOpen(false)}
          />
          <aside className="absolute left-0 top-0 h-full w-64 glass-strong rounded-r-2xl">
            {nav}
          </aside>
        </div>
      )}

      {/* Main column */}
      <div className="flex-1 flex flex-col min-w-0 gap-3">
        {/* Header */}
        <header className="h-16 shrink-0 glass lg:rounded-2xl flex items-center gap-3 px-3 sm:px-4 relative z-30">
          <button
            className="lg:hidden icon-btn"
            onClick={() => setMobileOpen(true)}
            aria-label="Open navigation"
          >
            <Icon name="menu" size={20} />
          </button>
          <button
            className="hidden lg:inline-flex icon-btn"
            onClick={() => setCollapsed((c) => !c)}
            aria-label={collapsed ? 'Expand sidebar' : 'Collapse sidebar'}
          >
            <Icon name={collapsed ? 'chevronRight' : 'chevronLeft'} size={20} />
          </button>

          <div className="flex-1" />

          <div className="flex items-center gap-1">
            <ServerStatusBadge compact className="mr-1" />
            <a
              href={`${REPO_URL}#readme`}
              target="_blank"
              rel="noopener noreferrer"
              className="icon-btn"
              aria-label="Help and documentation (opens in a new tab)"
              title="Help and documentation"
            >
              <Icon name="help" size={19} />
            </a>
          </div>

          <div className="ml-1 h-8 w-px bg-white/10" />

          <Dropdown
            trigger={
              <button className="flex items-center gap-2 rounded-xl p-1.5 pr-2.5 transition-shadow hover:shadow-neu-sm">
                <span className="w-8 h-8 rounded-full neu-sm flex items-center justify-center">
                  <span className="text-sm font-semibold text-secondary">
                    {(user?.name || 'U').slice(0, 1).toUpperCase()}
                  </span>
                </span>
                <span className="hidden sm:block text-left">
                  <span className="block text-sm font-medium text-ink leading-tight truncate max-w-[10rem]">
                    {user?.name || 'User'}
                  </span>
                  <span className="block text-[11px] text-muted truncate max-w-[10rem]">
                    {user?.email}
                  </span>
                </span>
                <Icon name="chevronDown" size={16} className="hidden sm:block text-muted" />
              </button>
            }
            width="w-60"
          >
            <DropdownItem icon="user" onClick={() => navigate('/account')}>
              Account
            </DropdownItem>
            <DropdownDivider />
            <DropdownItem icon="logout" danger onClick={handleLogout}>
              Sign out
            </DropdownItem>
          </Dropdown>
        </header>

        {/* Page content */}
        {user?.is_demo && (
          <div className="shrink-0 glass-subtle lg:rounded-xl px-4 py-2 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-ink-secondary">
            <Icon name="info" size={14} className="text-secondary shrink-0" />
            <span className="flex-1 min-w-[12rem]">
              You are in the shared demo workspace. Anything you create here is visible to other visitors.
            </span>
            <button
              onClick={() => {
                logout()
                navigate('/register')
              }}
              className="font-semibold text-secondary hover:text-secondary-hover"
            >
              Create your own account →
            </button>
          </div>
        )}
        <main className="flex-1 overflow-y-auto lg:rounded-2xl">{children}</main>
      </div>
    </div>
  )
}
