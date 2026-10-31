import Icon from './Icon'

// Horizontal (or vertical on narrow) step indicator for guided workflows.
export default function Stepper({ steps, current, onStepClick, clickable = true }) {
  const currentIndex = Math.max(0, current)

  return (
    <ol className="flex items-center overflow-x-auto" aria-label="Progress">
      {steps.map((step, i) => {
        const isDone = i < currentIndex
        const isActive = i === currentIndex
        return (
          <li key={step.id} className={`flex items-center ${i < steps.length - 1 ? 'flex-1' : ''}`}>
            <button
              onClick={() => clickable && onStepClick?.(i)}
              disabled={!clickable || (i > currentIndex)}
              className={`flex items-center gap-2.5 group ${clickable && i <= currentIndex ? 'cursor-pointer' : 'cursor-default'} ${!clickable || i > currentIndex ? 'opacity-60' : ''}`}
              aria-current={isActive ? 'step' : undefined}
            >
              <span
                className={`w-8 h-8 rounded-full flex items-center justify-center text-sm font-semibold border-2 shrink-0 transition-colors ${
                  isDone
                    ? 'bg-primary border-primary text-primary-contrast'
                    : isActive
                    ? 'bg-elevated border-primary text-primary'
                    : 'bg-inset border-border-strong text-muted'
                }`}
              >
                {isDone ? <Icon name="check" size={15} strokeWidth={2.5} /> : `0${i + 1}`}
              </span>
              <span
                className={`text-sm font-medium whitespace-nowrap hidden sm:block ${
                  isActive ? 'text-ink' : isDone ? 'text-ink-secondary' : 'text-muted'
                }`}
              >
                {step.label}
              </span>
            </button>
            {i < steps.length - 1 && (
              <div className={`flex-1 h-px mx-3 ${isDone ? 'bg-primary' : 'bg-border-strong'}`} />
            )}
          </li>
        )
      })}
    </ol>
  )
}
