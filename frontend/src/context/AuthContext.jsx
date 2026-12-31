import { createContext, useCallback, useContext, useEffect, useRef, useState } from 'react'
import { api, getToken, setToken, clearToken, UNAUTHORIZED_EVENT } from '../api/client'

const AuthContext = createContext(null)
const USER_KEY = 'orbitx_user'

function readStoredUser() {
  // A stored user without a token is a stale session.
  if (!getToken()) {
    localStorage.removeItem(USER_KEY)
    return null
  }
  const raw = localStorage.getItem(USER_KEY)
  if (!raw) return null
  try {
    return JSON.parse(raw)
  } catch {
    localStorage.removeItem(USER_KEY)
    return null
  }
}

export function AuthProvider({ children }) {
  const [user, setUser] = useState(readStoredUser)
  const [sessionExpired, setSessionExpired] = useState(false)

  const logout = useCallback(() => {
    clearToken()
    localStorage.removeItem(USER_KEY)
    setUser(null)
  }, [])

  const startSession = useCallback((res) => {
    setToken(res.access_token)
    localStorage.setItem(USER_KEY, JSON.stringify(res.user))
    setSessionExpired(false)
    setUser(res.user)
    return res.user
  }, [])

  // Any API call that gets a 401 signs the user out (see api/client.js).
  // A demo session ends whenever the free server restarts (the demo data is
  // recreated then), so a demo visitor is signed back in to the demo quietly
  // instead of seeing "session expired". Several 401s at once share one retry.
  const demoRetry = useRef(null)
  useEffect(() => {
    const onUnauthorized = () => {
      let stored = null
      try {
        stored = JSON.parse(localStorage.getItem(USER_KEY) || 'null')
      } catch {
        stored = null
      }
      if (stored?.is_demo || demoRetry.current) {
        if (!demoRetry.current) {
          demoRetry.current = api
            .post('/auth/demo')
            .then((res) => {
              startSession(res)
              // Reload so every page fetches with the new session. Old demo
              // analyses are gone after a restart, so their pages go home.
              if (window.location.pathname.startsWith('/analysis/')) window.location.replace('/')
              else window.location.reload()
            })
            .catch(() => {
              setSessionExpired(true)
              logout()
            })
            .finally(() => {
              demoRetry.current = null
            })
        }
        return
      }
      setSessionExpired(true)
      logout()
    }
    window.addEventListener(UNAUTHORIZED_EVENT, onUnauthorized)
    return () => window.removeEventListener(UNAUTHORIZED_EVENT, onUnauthorized)
  }, [logout, startSession])

  // Validate a stored session once on startup (token may have expired).
  useEffect(() => {
    if (!getToken()) return
    api
      .get('/auth/me')
      .then((me) => {
        localStorage.setItem(USER_KEY, JSON.stringify(me))
        setUser(me)
      })
      .catch(() => {
        // 401 is handled by the event above; network errors keep the session.
      })
  }, [])

  const register = useCallback(
    async (email, name, password) => startSession(await api.post('/auth/register', { email, name, password })),
    [startSession],
  )

  const login = useCallback(
    async (email, password) => startSession(await api.post('/auth/login', { email, password })),
    [startSession],
  )

  // Shared public demo account (only offered when the server enables it).
  const demoLogin = useCallback(async () => startSession(await api.post('/auth/demo')), [startSession])

  // Other devices are signed out; this one gets a fresh token and stays in.
  const changePassword = useCallback(
    async (currentPassword, newPassword) =>
      startSession(
        await api.post('/auth/change-password', { current_password: currentPassword, new_password: newPassword }),
      ),
    [startSession],
  )

  const logoutAll = useCallback(async () => {
    await api.post('/auth/logout-all')
    logout()
  }, [logout])

  const deleteAccount = useCallback(
    async (password) => {
      await api.del('/auth/me', { password })
      logout()
    },
    [logout],
  )

  return (
    <AuthContext.Provider
      value={{
        user,
        setUser,
        getToken,
        register,
        login,
        demoLogin,
        logout,
        logoutAll,
        changePassword,
        deleteAccount,
        sessionExpired,
      }}
    >
      {children}
    </AuthContext.Provider>
  )
}

export function useAuth() {
  return useContext(AuthContext)
}
