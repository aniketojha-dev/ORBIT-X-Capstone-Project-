import { useId } from 'react'

// Simple accessible tab list. Tabs render as a segmented control.
export function Tabs({ tabs, active, onChange, className = '' }) {
  const id = useId()
  return (
    <div className={`segmented ${className}`} role="tablist">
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
            className="segment"
          >
            {icon && <span className="flex">{icon}</span>}
            {label}
          </button>
        )
      })}
    </div>
  )
}
