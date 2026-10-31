import { useEffect, useState, useCallback } from 'react'
import { NavLink, Link, useNavigate } from 'react-router-dom'
import { useAuth } from '../../context/AuthContext'
import { api } from '../../api/client'
import { NAV_SECTIONS } from '../../lib/navigation'
import Icon from '../ui/Icon'
import Tooltip from '../ui/Tooltip'
import Dropdown, { DropdownItem, DropdownDivider } from '../ui/Dropdown'

function BrandMark() {
  return (
    <div className="flex items-center gap-2.5">
      <div className="w-9 h-9 rounded-lg bg-gradient-to-br from-primary to-secondary flex items-center justify-center shadow-md shrink-0">
        <Icon name="satellite" size={20} className="text-ink-inverse" strokeWidth={1.6} />
      </div>
      <div className="leading-tight">
        <div className="text-[15px] font-bold tracking-tight text-ink">ORBIT-X</div>
        <div className="text-[10px] font-medium uppercase tracking-[0.18em] text-muted">
          AI Satellite Intelligence
        </div>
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
            <div className="px-3 mb-2 text-[10px] font-semibold uppercase tracking-[0.15em] text-muted">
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
                  className={({ isActive }) =>
                    `flex items-center gap-3 rounded-lg px-3 py-2 text-sm font-medium transition-colors duration-150 ${
                      isActive
                        ? 'bg-active text-ink border-l-2 border-primary shadow-sm'
                        : 'text-muted hover:text-ink hover:bg-hover border-l-2 border-transparent'
                    }`
                  }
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

function ProviderPill({ providerStatus, onCheck }) {
  const ready = providerStatus?.ready
  return (
    <div
      className={`flex items-center gap-2 rounded-lg px-3 py-2 border ${
        ready
          ? 'bg-success-soft/30 border-success/30'
          : 'bg-warning-soft/30 border-warning/30'
      }`}
    >
      <span
        className={`w-2 h-2 rounded-full shrink-0 ${ready ? 'bg-success' : 'bg-warning'} ${
          ready ? '' : 'animate-pulse'
        }`}
      />
      <div className="min-w-0 flex-1">
        <div className="text-xs font-medium text-ink truncate">
          {ready ? 'Satellite online' : 'Satellite unavailable'}
        </div>
        <div className="text-[10px] text-muted truncate">
          {ready ? 'Provider connected' : 'Tap to re-check'}
        </div>
      </div>
      <button
        onClick={onCheck}
        className="text-muted hover:text-ink p-1 rounded"
        aria-label="Re-check satellite status"
        title="Re-check"
      >
        <Icon name="refresh" size={14} />
      </button>
    </div>
  )
}

export default function AppShell({ children }) {
  const { user, logout } = useAuth()
  const navigate = useNavigate()
  const [collapsed, setCollapsed] = useState(false)
  const [mobileOpen, setMobileOpen] = useState(false)
  const [providerStatus, setProviderStatus] = useState(null)
  const [searchQ, setSearchQ] = useState('')

  const checkProvider = useCallback(async () => {
    try {
      setProviderStatus(await api.get('/satellite/status'))
    } catch {
      setProviderStatus({ ready: false })
    }
  }, [])

  useEffect(() => {
    checkProvider()
  }, [checkProvider])

  const handleLogout = () => {
    logout()
    navigate('/login', { replace: true })
  }

  const nav = (
    <div className="flex flex-col h-full">
      <div className="px-4 py-5 flex items-center justify-between">
        <BrandMark />
        {collapsed && (
          <Tooltip label={undefined}>
            <span className="hidden">{collapsed ? '' : ''}</span>
          </Tooltip>
        )}
      </div>
      <div className="flex-1 overflow-y-auto">
        <Sidebar collapsed={collapsed} onNavigate={() => setMobileOpen(false)} />
      </div>
      <div className="px-3 pb-4 border-t border-border pt-4 space-y-3">
        <ProviderPill providerStatus={providerStatus} onCheck={checkProvider} />
      </div>
    </div>
  )

  return (
    <div className="h-screen flex overflow-hidden bg-base">
      {/* Desktop sidebar */}
      <aside
        className={`hidden lg:flex flex-col bg-root border-r border-border shrink-0 transition-[width] duration-200 ease-out ${
          collapsed ? 'w-16' : 'w-64'
        }`}
      >
        {nav}
      </aside>

      {/* Mobile drawer */}
      {mobileOpen && (
        <div className="fixed inset-0 z-50 lg:hidden">
          <div
            className="absolute inset-0 bg-black/60 backdrop-blur-sm"
            onClick={() => setMobileOpen(false)}
          />
          <aside className="absolute left-0 top-0 h-full w-64 bg-root border-r border-border">
            {nav}
          </aside>
        </div>
      )}

      {/* Main column */}
      <div className="flex-1 flex flex-col min-w-0">
        {/* Header */}
        <header className="h-14 shrink-0 border-b border-border bg-root/90 backdrop-blur flex items-center gap-3 px-3 sm:px-4">
          <button
            className="lg:hidden p-2 text-muted hover:text-ink rounded-md"
            onClick={() => setMobileOpen(true)}
            aria-label="Open navigation"
          >
            <Icon name="menu" size={20} />
          </button>
          <button
            className="hidden lg:flex p-2 text-muted hover:text-ink rounded-md"
            onClick={() => setCollapsed((c) => !c)}
            aria-label={collapsed ? 'Expand sidebar' : 'Collapse sidebar'}
          >
            <Icon name={collapsed ? 'chevronRight' : 'chevronLeft'} size={20} />
          </button>

          {/* Search */}
          <div className="hidden md:flex flex-1 max-w-md mx-auto">
            <div className="relative w-full">
              <span className="absolute left-3 top-1/2 -translate-y-1/2 text-muted">
                <Icon name="search" size={16} />
              </span>
              <input
                className="input pl-9 py-1.5 bg-inset/60"
                placeholder="Search analyses, areas, reports…"
                aria-label="Search"
                value={searchQ}
                onChange={(e) => setSearchQ(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' && searchQ.trim()) {
                    navigate(`/history?q=${encodeURIComponent(searchQ.trim())}`)
                  }
                }}
              />
            </div>
          </div>
          <div className="flex-1 md:hidden" />

          <div className="flex items-center gap-1">
            <HeaderIconButton icon="bell" label="Notifications" />
            <HeaderIconButton icon="help" label="Help" />
            <HeaderIconButton icon="settings" label="Settings" onClick={() => navigate('/settings')} />
          </div>

          <div className="ml-1 h-8 w-px bg-border" />

          <Dropdown
            trigger={
              <button className="flex items-center gap-2 rounded-md p-1.5 hover:bg-hover">
                <span className="w-8 h-8 rounded-full bg-gradient-to-br from-primary-soft to-secondary-soft border border-border-strong flex items-center justify-center">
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
            <DropdownItem icon="user">My Profile</DropdownItem>
            <DropdownItem icon="settings" onClick={() => navigate('/settings')}>
              Settings
            </DropdownItem>
            <DropdownDivider />
            <DropdownItem icon="logout" danger onClick={handleLogout}>
              Sign out
            </DropdownItem>
          </Dropdown>
        </header>

        {/* Page content */}
        <main className="flex-1 overflow-y-auto">{children}</main>
      </div>
    </div>
  )
}

function HeaderIconButton({ icon, label, onClick }) {
  return (
    <button
      onClick={onClick}
      className="p-2 text-muted hover:text-ink rounded-md relative"
      aria-label={label}
      title={label}
    >
      <Icon name={icon} size={19} />
    </button>
  )
}
