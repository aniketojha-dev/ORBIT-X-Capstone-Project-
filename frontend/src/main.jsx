import React from 'react'
import ReactDOM from 'react-dom/client'
import { BrowserRouter } from 'react-router-dom'
import App from './App'
import ErrorBoundary from './components/ErrorBoundary'
import { AuthProvider } from './context/AuthContext'
import { ServerStatusProvider } from './context/ServerStatusContext'
import { ToastProvider } from './components/ui/Toast'
import './index.css'

ReactDOM.createRoot(document.getElementById('root')).render(
  <React.StrictMode>
    <ErrorBoundary
      fallback={{ message: 'A critical error occurred. Please retry, or refresh the application.' }}
    >
      <div className="aurora" aria-hidden="true" />
      <BrowserRouter>
        <ServerStatusProvider>
          <AuthProvider>
            <ToastProvider>
              <App />
            </ToastProvider>
          </AuthProvider>
        </ServerStatusProvider>
      </BrowserRouter>
    </ErrorBoundary>
  </React.StrictMode>,
)
