export default function Card({ title, subtitle, actions, children, className = '', bodyClassName = '', elevated = false }) {
  return (
    <div className={`${elevated ? 'card-elevated' : 'card'} ${className}`}>
      {(title || actions) && (
        <div className="flex items-center justify-between px-5 pt-4 pb-3">
          <div className="min-w-0">
            {title && <h3 className="text-sm font-semibold text-ink truncate">{title}</h3>}
            {subtitle && <p className="text-xs text-muted mt-0.5">{subtitle}</p>}
          </div>
          {actions && <div className="flex items-center gap-2 shrink-0 ml-3">{actions}</div>}
        </div>
      )}
      <div className={`px-5 pb-5 ${bodyClassName}`}>{children}</div>
    </div>
  )
}
