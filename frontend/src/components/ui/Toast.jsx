import { createContext, useContext, useState, useCallback } from 'react'
import Icon from './Icon'

const ToastContext = createContext(null)

const toneIcon = {
  success: 'checkCircle',
  error: 'warning',
  warning: 'warning',
  info: 'info',
}
const toneColor = {
  success: 'text-success',
  error: 'text-danger',
  warning: 'text-warning',
  info: 'text-info',
}

export function ToastProvider({ children }) {
  const [toasts, setToasts] = useState([])

  const dismiss = useCallback((id) => {
    setToasts((t) => t.filter((x) => x.id !== id))
  }, [])

  const push = useCallback(
    (message, { tone = 'info', title, duration = 4000 } = {}) => {
      const id = Date.now() + Math.random()
      setToasts((t) => [...t, { id, message, tone, title }])
      setTimeout(() => dismiss(id), duration)
      return id
    },
    [dismiss]
  )

  const toast = {
    success: (m, o) => push(m, { ...o, tone: 'success' }),
    error: (m, o) => push(m, { ...o, tone: 'error' }),
    warning: (m, o) => push(m, { ...o, tone: 'warning' }),
    info: (m, o) => push(m, { ...o, tone: 'info' }),
  }

  return (
    <ToastContext.Provider value={toast}>
      {children}
      <div className="fixed top-20 right-4 z-[60] flex flex-col gap-2 w-80 max-w-[calc(100vw-2rem)]">
        {toasts.map((t) => (
          <div
            key={t.id}
            className="card-elevated shadow-lg p-3 flex items-start gap-3 animate-[fadeIn_.2s_ease]"
            role="status"
          >
            <Icon name={toneIcon[t.tone]} size={18} className={`${toneColor[t.tone]} mt-0.5 shrink-0`} />
            <div className="min-w-0 flex-1">
              {t.title && <div className="text-sm font-semibold text-ink">{t.title}</div>}
              <div className="text-sm text-ink-secondary">{t.message}</div>
            </div>
            <button
              onClick={() => dismiss(t.id)}
              className="text-muted hover:text-ink shrink-0"
              aria-label="Dismiss"
            >
              <Icon name="close" size={16} />
            </button>
          </div>
        ))}
      </div>
    </ToastContext.Provider>
  )
}

export function useToast() {
  return useContext(ToastContext)
}
