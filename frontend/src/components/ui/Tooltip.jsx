import { useState, useRef } from 'react'

// Simple accessible tooltip wrapper. Use the `tip` prop on children via Tooltip.
export default function Tooltip({ label, children, side = 'top' }) {
  const [show, setShow] = useState(false)
  const timer = useRef(null)

  const position = {
    top: 'bottom-full left-1/2 -translate-x-1/2 mb-2',
    bottom: 'top-full left-1/2 -translate-x-1/2 mt-2',
    right: 'left-full top-1/2 -translate-y-1/2 ml-2',
    left: 'right-full top-1/2 -translate-y-1/2 mr-2',
  }[side]

  return (
    <span
      className="relative inline-flex"
      onMouseEnter={() => {
        clearTimeout(timer.current)
        timer.current = setTimeout(() => setShow(true), 350)
      }}
      onMouseLeave={() => {
        clearTimeout(timer.current)
        setShow(false)
      }}
      onFocus={() => setShow(true)}
      onBlur={() => setShow(false)}
    >
      {children}
      {show && label && (
        <span
          role="tooltip"
          className={`absolute ${position} z-30 whitespace-nowrap rounded-md bg-elevated border border-border-strong px-2.5 py-1.5 text-xs text-ink shadow-lg`}
        >
          {label}
        </span>
      )}
    </span>
  )
}
