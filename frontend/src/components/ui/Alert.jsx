import Icon from './Icon'

const variants = {
  info: { tone: 'info', icon: 'info', text: 'text-info', bg: 'bg-info/10 border-info/25' },
  success: { tone: 'success', icon: 'checkCircle', text: 'text-success', bg: 'bg-success/10 border-success/25' },
  warning: { tone: 'warning', icon: 'warning', text: 'text-warning', bg: 'bg-warning/10 border-warning/25' },
  danger: { tone: 'danger', icon: 'warning', text: 'text-danger', bg: 'bg-danger/10 border-danger/25' },
}

export default function Alert({ variant = 'info', title, children, className = '', action, icon }) {
  const v = variants[variant]
  return (
    <div
      role={variant === 'danger' ? 'alert' : 'status'}
      className={`flex items-start gap-3 rounded-lg border px-4 py-3 backdrop-blur-md ${v.bg} ${className}`}
    >
      <span className="neu-icon w-8 h-8 -my-0.5"><Icon name={icon || v.icon} size={16} className={v.text} /></span>
      <div className="min-w-0 flex-1">
        {title && <div className={`text-sm font-semibold ${v.text}`}>{title}</div>}
        {children && <div className={`text-sm ${title ? 'mt-0.5 text-ink-secondary' : v.text}`}>{children}</div>}
      </div>
      {action && <div className="shrink-0">{action}</div>}
    </div>
  )
}
