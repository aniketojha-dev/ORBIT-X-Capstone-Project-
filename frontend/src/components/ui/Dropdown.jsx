import { useEffect, useRef, useState } from 'react'
import Icon from './Icon'

export default function Dropdown({ trigger, children, align = 'right', width = 'w-56' }) {
  const [open, setOpen] = useState(false)
  const ref = useRef(null)

  useEffect(() => {
    if (!open) return
    const onDoc = (e) => {
      if (ref.current && !ref.current.contains(e.target)) setOpen(false)
    }
    const onKey = (e) => {
      if (e.key === 'Escape') setOpen(false)
    }
    document.addEventListener('mousedown', onDoc)
    document.addEventListener('keydown', onKey)
    return () => {
      document.removeEventListener('mousedown', onDoc)
      document.removeEventListener('keydown', onKey)
    }
  }, [open])

  return (
    <div className="relative inline-block" ref={ref}>
      <div onClick={() => setOpen((o) => !o)}>{trigger}</div>
      {open && (
        <div
          className={`absolute ${align === 'right' ? 'right-0' : 'left-0'} top-full mt-2 ${width} card-elevated shadow-lg z-40 py-1.5 animate-[fadeIn_.15s_ease]`}
          onClick={() => setOpen(false)}
        >
          {children}
        </div>
      )}
    </div>
  )
}

export function DropdownItem({ icon, children, danger, onClick, ...props }) {
  return (
    <button
      onClick={onClick}
      className={`w-[calc(100%-0.75rem)] mx-1.5 rounded-md text-left px-3 py-2 text-sm flex items-center gap-2.5 transition-colors ${
        danger ? 'text-danger hover:bg-danger/10' : 'text-ink-secondary hover:text-ink hover:bg-white/[0.05]'
      }`}
      {...props}
    >
      {icon && <Icon name={icon} size={16} />}
      {children}
    </button>
  )
}

export function DropdownDivider() {
  return <div className="my-1.5 border-t border-border" />
}
