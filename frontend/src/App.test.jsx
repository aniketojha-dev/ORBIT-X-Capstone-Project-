import { describe, expect, it, vi } from 'vitest'
import { render, screen } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import { AuthProvider } from './context/AuthContext'
import { ServerStatusProvider } from './context/ServerStatusContext'
import { ToastProvider } from './components/ui/Toast'
import App from './App'

function renderAt(path) {
  // The login page checks whether the server is awake; answer "healthy".
  vi.stubGlobal(
    'fetch',
    vi.fn(() => Promise.resolve(new Response(JSON.stringify({ status: 'ok', demo: true }), { status: 200 }))),
  )
  return render(
    <MemoryRouter initialEntries={[path]}>
      <ServerStatusProvider>
        <AuthProvider>
          <ToastProvider>
            <App />
          </ToastProvider>
        </AuthProvider>
      </ServerStatusProvider>
    </MemoryRouter>,
  )
}

describe('routing', () => {
  it('shows the privacy page without signing in', async () => {
    renderAt('/privacy')
    expect(await screen.findByRole('heading', { name: 'Privacy and data' })).toBeInTheDocument()
  })

  it('shows the about page without signing in', async () => {
    renderAt('/about')
    expect(await screen.findByRole('heading', { name: 'About ORBIT-X' })).toBeInTheDocument()
    for (const name of ['About the project', 'Workflow', 'Things implemented', 'What it would take to be a product', 'Technology and architecture']) {
      expect(screen.getByRole('heading', { name })).toBeInTheDocument()
    }
  })

  it('sends signed-out visitors from private pages to sign in', async () => {
    renderAt('/account')
    expect(await screen.findByRole('link', { name: /create account/i })).toBeInTheDocument()
    expect(screen.queryByRole('heading', { name: 'Account' })).not.toBeInTheDocument()
  })

  it('redirects the old settings address to sign in when signed out', async () => {
    renderAt('/settings')
    expect(await screen.findByRole('link', { name: /create account/i })).toBeInTheDocument()
  })
})
