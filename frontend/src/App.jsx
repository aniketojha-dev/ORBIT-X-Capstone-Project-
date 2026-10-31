import { Suspense, lazy } from 'react'
import { Routes, Route, Navigate, useLocation, useNavigate } from 'react-router-dom'
import { useAuth } from './context/AuthContext'
import AppShell from './components/layout/AppShell'
import ErrorBoundary from './components/ErrorBoundary'
import LoginPage from './pages/LoginPage'
import RegisterPage from './pages/RegisterPage'
import HistoryPage from './pages/HistoryPage'
import PlaceholderPage from './pages/PlaceholderPage'

const DashboardPage = lazy(() => import('./pages/DashboardPage'))
const NewAnalysisPage = lazy(() => import('./pages/NewAnalysisPage'))
const AnalysisPage = lazy(() => import('./pages/AnalysisPage'))

function RequireAuth({ children }) {
  const { user } = useAuth()
  const location = useLocation()
  if (!user) return <Navigate to="/login" state={{ from: location }} replace />
  return children
}

function Shelled({ children }) {
  const location = useLocation()
  const navigate = useNavigate()
  return (
    <AppShell>
      <ErrorBoundary
        // Reset the boundary whenever the route changes so a crash on one page
        // never persists into the next.
        key={location.pathname}
        onBack={() => navigate('/history')}
        fallback={{ message: 'We couldn’t load this view.', backLabel: 'Return to History' }}
      >
        <Suspense fallback={<div className="flex items-center justify-center h-full p-8"><div className="text-sm text-muted">Loading…</div></div>}>
          {children}
        </Suspense>
      </ErrorBoundary>
    </AppShell>
  )
}

export default function App() {
  return (
    <Routes>
      <Route path="/login" element={<LoginPage />} />
      <Route path="/register" element={<RegisterPage />} />

      <Route
        path="/"
        element={
          <RequireAuth>
            <Shelled>
              <DashboardPage />
            </Shelled>
          </RequireAuth>
        }
      />
      <Route
        path="/analysis"
        element={
          <RequireAuth>
            <Shelled>
              <NewAnalysisPage />
            </Shelled>
          </RequireAuth>
        }
      />
      <Route
        path="/analysis/:analysisUid"
        element={
          <RequireAuth>
            <Shelled>
              <AnalysisPage />
            </Shelled>
          </RequireAuth>
        }
      />
      <Route
        path="/history"
        element={
          <RequireAuth>
            <Shelled>
              <HistoryPage />
            </Shelled>
          </RequireAuth>
        }
      />
      <Route
        path="/areas"
        element={
          <RequireAuth>
            <Shelled>
              <PlaceholderPage title="Saved Areas" icon="saved" />
            </Shelled>
          </RequireAuth>
        }
      />
      <Route
        path="/reports"
        element={
          <RequireAuth>
            <Shelled>
              <PlaceholderPage title="Reports" icon="reports" />
            </Shelled>
          </RequireAuth>
        }
      />
      <Route
        path="/datasets"
        element={
          <RequireAuth>
            <Shelled>
              <PlaceholderPage title="Datasets" icon="datasets" />
            </Shelled>
          </RequireAuth>
        }
      />
      <Route
        path="/alerts"
        element={
          <RequireAuth>
            <Shelled>
              <PlaceholderPage title="Alerts" icon="alerts" />
            </Shelled>
          </RequireAuth>
        }
      />
      <Route
        path="/settings"
        element={
          <RequireAuth>
            <Shelled>
              <PlaceholderPage title="Settings" icon="settings" />
            </Shelled>
          </RequireAuth>
        }
      />

      <Route path="*" element={<Navigate to="/" replace />} />
    </Routes>
  )
}
