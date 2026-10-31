import Icon from './Icon'

const variants = {
  info: { tone: 'info', icon: 'info', text: 'text-info', bg: 'bg-info-soft/30 border-info/30' },
  success: { tone: 'success', icon: 'checkCircle', text: 'text-success', bg: 'bg-success-soft/30 border-success/30' },
  warning: { tone: 'warning', icon: 'warning', text: 'text-warning', bg: 'bg-warning-soft/30 border-warning/30' },
  danger: { tone: 'danger', icon: 'warning', text: 'text-danger', bg: 'bg-danger-soft/30 border-danger/30' },
}

export default function Alert({ variant = 'info', title, children, className = '', action, icon }) {
  const v = variants[variant]
  return (
    <div
      role={variant === 'danger' ? 'alert' : 'status'}
      className={`flex items-start gap-3 rounded-lg border px-4 py-3 ${v.bg} ${className}`}
    >
      <Icon name={icon || v.icon} size={18} className={`${v.text} mt-0.5 shrink-0`} />
      <div className="min-w-0 flex-1">
        {title && <div className={`text-sm font-semibold ${v.text}`}>{title}</div>}
        {children && <div className={`text-sm ${title ? 'mt-0.5' : ''} ${v.text}`}>{children}</div>}
      </div>
      {action && <div className="shrink-0">{action}</div>}
    </div>
  )
}
