import { useId } from 'react'

// Simple accessible tab list. Tabs render as a segmented control.
export function Tabs({ tabs, active, onChange, className = '' }) {
  const id = useId()
  return (
    <div className={`flex flex-wrap items-center gap-1 p-1 rounded-lg bg-inset border border-border w-fit ${className}`} role="tablist">
      {tabs.map((tab) => {
        const key = typeof tab === 'string' ? tab : tab.value
        const label = typeof tab === 'string' ? tab : tab.label
        const icon = typeof tab === 'object' ? tab.icon : undefined
        const isActive = active === key
        return (
          <button
            key={key}
            role="tab"
            id={`${id}-${key}`}
            aria-selected={isActive}
            onClick={() => onChange(key)}
            className={`inline-flex items-center gap-1.5 rounded-md px-3 py-1.5 text-sm font-medium transition-colors duration-150 ${
              isActive ? 'bg-active text-ink shadow-sm' : 'text-muted hover:text-ink hover:bg-hover'
            }`}
          >
            {icon && <span className="flex">{icon}</span>}
            {label}
          </button>
        )
      })}
    </div>
  )
}
