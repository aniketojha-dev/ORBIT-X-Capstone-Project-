import Icon from './Icon'

const variants = {
  primary: 'btn-primary',
  secondary: 'btn-secondary',
  ghost: 'btn-ghost',
  outline: 'btn-outline',
  danger: 'btn-danger',
}

const sizes = {
  sm: 'px-3 py-1.5 text-xs',
  md: 'px-4 py-2 text-sm',
  lg: 'px-5 py-2.5 text-sm',
}

export default function Button({
  variant = 'primary',
  size = 'md',
  icon,
  loading = false,
  children,
  className = '',
  ...props
}) {
  return (
    <button
      {...props}
      className={`btn ${variants[variant]} ${sizes[size]} ${className}`}
      disabled={loading || props.disabled}
      aria-busy={loading || undefined}
    >
      {loading && <Icon name="refresh" size={16} className="animate-spin" />}
      {!loading && icon && <Icon name={icon} size={16} />}
      {children}
    </button>
  )
}
