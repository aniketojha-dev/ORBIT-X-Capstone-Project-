import Icon from './Icon'

const toneStyles = {
  solid: 'bg-primary text-primary-contrast',
  outline: 'bg-transparent text-ink-secondary border border-border-strong',
  success: 'bg-success-soft text-success',
  warning: 'bg-warning-soft text-warning',
  danger: 'bg-danger-soft text-danger',
  info: 'bg-info-soft text-info',
  muted: 'bg-hover text-muted',
  primary: 'bg-primary-soft text-primary',
  secondary: 'bg-secondary-soft text-secondary',
}

export default function Badge({ tone = 'outline', icon, children, className = '' }) {
  return (
    <span className={`badge ${toneStyles[tone]} ${className}`}>
      {icon && <Icon name={icon} size={12} />}
      {children}
    </span>
  )
}
