import Icon from './Icon'

const toneStyles = {
  solid: 'bg-primary text-primary-contrast shadow-glow',
  outline: 'bg-white/[0.03] text-ink-secondary !border-border-strong',
  success: 'bg-success/15 text-success !border-success/25',
  warning: 'bg-warning/15 text-warning !border-warning/25',
  danger: 'bg-danger/15 text-danger !border-danger/25',
  info: 'bg-info/15 text-info !border-info/25',
  muted: 'bg-white/[0.05] text-ink-secondary',
  primary: 'bg-primary/15 text-primary-hover !border-primary/25',
  secondary: 'bg-secondary/15 text-secondary-hover !border-secondary/25',
}

export default function Badge({ tone = 'outline', icon, children, className = '' }) {
  return (
    <span className={`badge ${toneStyles[tone]} ${className}`}>
      {icon && <Icon name={icon} size={12} />}
      {children}
    </span>
  )
}
