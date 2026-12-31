import { Children, cloneElement, isValidElement, useId } from 'react'
import Icon from './Icon'

/**
 * Label, control, hint and error for one form field. The first child element
 * (the input) gets the label's id, plus aria-describedby/aria-invalid, so
 * screen readers announce the label, hint and error with the control.
 */
function FieldShell({ label, hint, error, required, children }) {
  const id = useId()
  const noteId = `${id}-note`
  const note = error || hint
  let linked = false
  const controls = Children.map(children, (child) => {
    if (linked || !isValidElement(child)) return child
    linked = true
    return cloneElement(child, {
      id: child.props.id || id,
      'aria-describedby': note ? noteId : child.props['aria-describedby'],
      'aria-invalid': error ? true : child.props['aria-invalid'],
      'aria-required': required || child.props['aria-required'],
    })
  })
  const controlId = linked ? Children.toArray(children).find(isValidElement)?.props.id || id : undefined
  return (
    <div className="space-y-1">
      {label && (
        <label htmlFor={controlId} className="block text-sm font-medium text-ink-secondary">
          {label}
          {required && <span className="text-danger ml-0.5">*</span>}
        </label>
      )}
      {controls && <div className="flex items-center gap-2">{controls}</div>}
      {error ? (
        <p id={noteId} className="text-xs text-danger flex items-center gap-1 mt-1" role="alert">
          <Icon name="info" size={12} /> {error}
        </p>
      ) : hint ? (
        <p id={noteId} className="text-xs text-muted mt-1">
          {hint}
        </p>
      ) : null}
    </div>
  )
}

export function Field({ label, hint, error, required, children }) {
  return (
    <FieldShell label={label} hint={hint} error={error} required={required}>
      {children}
    </FieldShell>
  )
}

export function TextInput({ className = '', invalid, ...props }) {
  return (
    <input
      className={`input ${invalid ? 'border-danger focus:border-danger' : ''} ${className}`}
      {...props}
    />
  )
}

export function TextArea({ rows = 3, className = '', ...props }) {
  return <textarea className={`input resize-none ${className}`} rows={rows} {...props} />
}

export function Select({ className = '', children, ...props }) {
  return (
    <select
      className={`input appearance-none bg-no-repeat pr-8 ${className}`}
      style={{
        backgroundImage:
          "url(\"data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' fill='none' stroke='%239db2cc' stroke-width='2' viewBox='0 0 24 24'%3E%3Cpath d='M6 9l6 6 6-6'/%3E%3C/svg%3E\")",
        backgroundPosition: 'right 0.5rem center',
        backgroundSize: '1rem',
      }}
      {...props}
    >
      {children}
    </select>
  )
}

export function Slider({ label, value, min = 0, max = 100, step = 1, unit = '%', onChange, hint }) {
  return (
    <div className="space-y-2">
      <div className="flex items-center justify-between">
        <label className="text-sm font-medium text-ink-secondary">{label}</label>
        <span className="text-sm font-semibold text-primary tabular-nums">
          {value}
          {unit}
        </span>
      </div>
      <input
        type="range"
        min={min}
        max={max}
        step={step}
        value={value}
        onChange={(e) => onChange(Number(e.target.value))}
        className="w-full"
        aria-label={label}
      />
      {hint && <p className="text-xs text-muted">{hint}</p>}
    </div>
  )
}
