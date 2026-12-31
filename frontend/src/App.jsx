import { Suspense } from 'react'
import { Routes, Route, Navigate, useLocation, useNavigate } from 'react-router-dom'
import { useAuth } from './context/AuthContext'
import AppShell from './components/layout/AppShell'
import ErrorBoundary from './components/ErrorBoundary'
import lazyWithRetry from './lib/lazyWithRetry'
import LoginPage from './pages/LoginPage'
import RegisterPage from './pages/RegisterPage'

const DashboardPage = lazyWithRetry(() => import('./pages/DashboardPage'))
const NewAnalysisPage = lazyWithRetry(() => import('./pages/NewAnalysisPage'))
const AnalysisPage = lazyWithRetry(() => import('./pages/AnalysisPage'))
const HistoryPage = lazyWithRetry(() => import('./pages/HistoryPage'))
const AccountPage = lazyWithRetry(() => import('./pages/AccountPage'))
const PrivacyPage = lazyWithRetry(() => import('./pages/PrivacyPage'))
const NotFoundPage = lazyWithRetry(() => import('./pages/NotFoundPage'))
const AboutPage = lazyWithRetry(() => import('./pages/AboutPage'))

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

function NotFound() {
  const { user } = useAuth()
  if (!user) {
    return (
      <Suspense fallback={null}>
        <NotFoundPage />
      </Suspense>
    )
  }
  return (
    <Shelled>
      <NotFoundPage signedIn />
    </Shelled>
  )
}

// Public page; signed-in users see it inside the app frame.
function About() {
  const { user } = useAuth()
  if (!user) {
    return (
      <Suspense fallback={null}>
        <AboutPage />
      </Suspense>
    )
  }
  return (
    <Shelled>
      <AboutPage embedded />
    </Shelled>
  )
}

export default function App() {
  return (
    <Routes>
      <Route path="/login" element={<LoginPage />} />
      <Route path="/register" element={<RegisterPage />} />
      <Route path="/about" element={<About />} />
      <Route
        path="/privacy"
        element={
          <Suspense fallback={null}>
            <PrivacyPage />
          </Suspense>
        }
      />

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
        path="/account"
        element={
          <RequireAuth>
            <Shelled>
              <AccountPage />
            </Shelled>
          </RequireAuth>
        }
      />
      {/* Old links to removed placeholder pages land on the closest real page. */}
      <Route path="/settings" element={<Navigate to="/account" replace />} />

      <Route path="*" element={<NotFound />} />
    </Routes>
  )
}
