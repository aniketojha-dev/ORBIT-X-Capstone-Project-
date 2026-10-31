import { Component } from 'react'
import Card from './ui/Card'
import Button from './ui/Button'
import Icon from './ui/Icon'

// A production error boundary. Catches render/commit errors in the subtree so a
// single component failure can never unmount the entire ORBIT-X shell.
//
// Usage:
//   - Wrap the whole app (main.jsx) to guarantee recovery even if the shell breaks.
//   - Wrap each page inside the shell (App.jsx) so the sidebar/header survive a
//     page crash and stay usable.
//
// Parent should provide a `key` that changes on navigation so the boundary resets.
export default class ErrorBoundary extends Component {
  constructor(props) {
    super(props)
    this.state = { error: null, info: null }
  }

  static getDerivedStateFromError(error) {
    return { error }
  }

  componentDidCatch(error, info) {
    this.setState({ info })
    if (this.props.onError) {
      try {
        this.props.onError(error, info)
      } catch {
        /* never let reporting break recovery */
      }
    }
  }

  retry = () => {
    this.setState({ error: null, info: null })
  }

  reset = () => {
    this.retry()
  }

  render() {
    if (!this.state.error) {
      return this.props.children
    }

    const { message = 'We couldn’t load this view.', detail, onBack, backLabel = 'Return to History' } =
      this.props.fallback || {}

    return (
      <div className="max-w-2xl mx-auto px-4 sm:px-6 py-10 animate-[fadeInUp_.25s_ease]">
        <Card className="p-6">
          <div className="flex flex-col items-center text-center py-4">
            <div className="w-14 h-14 rounded-full bg-warning-soft flex items-center justify-center mb-4">
              <Icon name="warning" size={28} className="text-warning" />
            </div>
            <h2 className="text-lg font-semibold text-ink">Something went wrong</h2>
            <p className="text-sm text-muted mt-1 max-w-md">{message}</p>

            <div className="mt-6 flex flex-wrap items-center justify-center gap-2">
              <Button variant="primary" icon="refresh" onClick={this.retry}>
                Retry
              </Button>
              {onBack && (
                <Button variant="outline" icon="arrowLeft" onClick={onBack}>
                  {backLabel}
                </Button>
              )}
            </div>

            {/* Keep the full error available for development without exposing the UI to a confusing stack. */}
            {process.env.NODE_ENV !== 'production' && this.state.error && (
              <details className="mt-5 w-full text-left border-t border-border pt-3">
                <summary className="text-xs text-muted cursor-pointer select-none">Technical details</summary>
                <pre className="mt-2 text-[11px] text-danger/80 whitespace-pre-wrap break-all font-mono max-h-40 overflow-y-auto">
                  {String(this.state.error?.message || this.state.error)}
                  {detail || ''}
                </pre>
              </details>
            )}
          </div>
        </Card>
      </div>
    )
  }
}
